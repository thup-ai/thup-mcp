import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { inspectImageBytes, QUICK_RESTORE_MAX_UPLOAD_BYTES, } from "./image-header.js";
export const DEFAULT_API_ORIGIN = "https://api.thup.ai";
export const PRICING_URL = "https://thup.ai/en/pricing";
export const SETTINGS_URL = "https://thup.ai/en/dashboard/settings";
export const QUICK_OPERATIONS = [
    "denoise",
    "damage_cleanup",
    "clarity",
    "color_correction",
    "colorize",
    "lighting_glare",
    "descreen",
    "dehaze",
];
export class ThupApiError extends Error {
    code;
    status;
    extra;
    constructor(code, status, message, extra) {
        super(message);
        this.code = code;
        this.status = status;
        this.extra = extra;
    }
}
/** Convert THUP internal 0.1-credit units into user-facing decimal credits. */
export function unitsToCredits(units) {
    return Math.round(units) / 10;
}
export class ThupQuickRestoreClient {
    apiOrigin;
    apiKey;
    fetchImpl;
    constructor(config = {}) {
        this.apiOrigin = (config.apiOrigin ??
            process.env.THUP_API_ORIGIN ??
            DEFAULT_API_ORIGIN).replace(/\/+$/, "");
        this.apiKey = (config.apiKey ?? process.env.THUP_API_KEY)?.trim() || undefined;
        this.fetchImpl = config.fetchImpl ?? fetch;
    }
    requireKey() {
        if (!this.apiKey) {
            throw new ThupApiError("MISSING_API_KEY", 401, `THUP_API_KEY is not set. Create a personal API key at ${SETTINGS_URL} (Settings -> API key) and set THUP_API_KEY in your MCP configuration.`, { settingsUrl: SETTINGS_URL });
        }
        if (!this.apiKey.startsWith("thup_sk_")) {
            throw new ThupApiError("INVALID_API_KEY_FORMAT", 401, `THUP_API_KEY must start with "thup_sk_". Generate a valid key at ${SETTINGS_URL}.`, { settingsUrl: SETTINGS_URL });
        }
        return this.apiKey;
    }
    async requestJson(path, init = {}) {
        const key = this.requireKey();
        const headers = new Headers(init.headers);
        headers.set("Authorization", `Bearer ${key}`);
        const res = await this.fetchImpl(`${this.apiOrigin}/v1/restoration${path}`, {
            ...init,
            headers,
        });
        const text = await res.text();
        let body = {};
        try {
            body = text ? JSON.parse(text) : {};
        }
        catch {
            body = {};
        }
        if (!res.ok) {
            const code = typeof body.error === "string" ? body.error : `HTTP_${res.status}`;
            if (code === "INSUFFICIENT_PURCHASED_CREDITS" || code === "INSUFFICIENT_CREDITS") {
                throw new ThupApiError("OUT_OF_CREDITS", res.status, `Not enough purchased THUP.AI credits for this restoration. Top up non-expiring credit packs at ${PRICING_URL}.`, { pricingUrl: PRICING_URL });
            }
            throw new ThupApiError(code, res.status, `THUP.AI API returned ${res.status} (${code}).`, body);
        }
        return body;
    }
    async getAccountBalance() {
        const cap = await this.requestJson("/account/capabilities", { method: "GET" });
        const availableUnits = cap.purchasedCredits?.available ?? 0;
        const reservedUnits = cap.purchasedCredits?.reserved ?? 0;
        return {
            availableCredits: unitsToCredits(availableUnits),
            reservedCredits: unitsToCredits(reservedUnits),
            pricing: {
                "1K_or_2K_credits": 2,
                "4K_credits": 4,
            },
            pricingUrl: PRICING_URL,
            notes: "MCP uses purchased credits only (no free 1K quota). Credits never expire and failed restorations are refunded automatically.",
        };
    }
    async quoteRestore(params) {
        const filePath = resolve(params.imagePath);
        const bytes = new Uint8Array(await readFile(filePath));
        if (bytes.byteLength === 0 || bytes.byteLength > QUICK_RESTORE_MAX_UPLOAD_BYTES) {
            throw new ThupApiError("IMAGE_TOO_LARGE", 413, `Image must be between 1 byte and ${QUICK_RESTORE_MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`);
        }
        const info = inspectImageBytes(bytes);
        // 1. Upload original bytes directly to THUP.AI R2 worker (zero Base64 in LLM context)
        const key = this.requireKey();
        const uploadRes = await this.fetchImpl(`${this.apiOrigin}/v1/restoration/uploads`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${key}`,
                "Content-Type": info.mime,
                "X-File-Name": encodeURIComponent(basename(filePath)),
            },
            body: bytes,
        });
        const uploadJson = (await uploadRes.json().catch(() => ({})));
        if (!uploadRes.ok || !uploadJson.id) {
            throw new ThupApiError(uploadJson.error ?? `HTTP_${uploadRes.status}`, uploadRes.status, `Photo upload failed (${uploadJson.error ?? uploadRes.status}).`);
        }
        // 2. Request read-only signed Quick Restore paid quote (no charge yet)
        const imageSize = params.imageSize ?? "4K";
        const operations = params.operations && params.operations.length > 0
            ? [...new Set(params.operations)]
            : ["denoise", "damage_cleanup", "clarity", "color_correction"];
        const quick = {
            schemaVersion: 1,
            priority: "quality",
            references: [],
            defaultOperations: operations,
        };
        if (operations.includes("denoise") &&
            params.denoiseMode &&
            params.denoiseMode !== "auto") {
            quick.denoiseMode = params.denoiseMode;
        }
        if (operations.includes("colorize") && params.colorizeStyle) {
            quick.colorizeStyle = params.colorizeStyle;
        }
        if (!operations.includes("colorize") && params.monochromeTone) {
            quick.monochromeTone = params.monochromeTone;
        }
        if (params.supplement?.trim()) {
            quick.supplement = params.supplement.trim().slice(0, 2000);
        }
        const quoteBody = {
            schemaVersion: 1,
            sourceId: uploadJson.id,
            serviceKind: "paid_manual",
            imageSize,
            lang: "en",
            outputFormat: params.outputFormat ?? "jpeg",
            quick,
        };
        const res = await this.requestJson("/quotes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(quoteBody),
        });
        return {
            status: "quote_ready",
            confirmationRequired: true,
            sourceId: uploadJson.id,
            inputDimensions: `${info.width}x${info.height}`,
            outputDimensions: `${res.quote.outputWidth}x${res.quote.outputHeight}`,
            imageSize,
            operations,
            denoiseMode: operations.includes("denoise")
                ? (params.denoiseMode ?? "auto")
                : "off",
            creditCost: unitsToCredits(res.quote.totalReservedCredits),
            quoteId: res.quote.quoteId,
            quoteToken: res.quoteToken,
            expiresAt: res.quote.expiresAt,
            nextStep: "Show the exact creditCost and outputDimensions to the user. Only call thup_start_restore with userConfirmedCost=true after the user explicitly confirms.",
        };
    }
    async startRestore(params) {
        if (params.userConfirmedCost !== true) {
            throw new ThupApiError("USER_CONFIRMATION_REQUIRED", 400, "Refused to spend credits without explicit user confirmation. Ask the user to approve the quoted credit cost first, then call thup_start_restore with userConfirmedCost: true.");
        }
        const runId = randomUUID();
        const run = await this.requestJson("/runs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                schemaVersion: 1,
                id: runId,
                serviceKind: "paid_manual",
                quoteToken: params.quoteToken,
                acceptedQuoteId: params.acceptedQuoteId,
            }),
        });
        return {
            runId: run.id,
            state: run.state,
            generationTaskId: run.generationTaskId ?? null,
            pollIntervalSeconds: 5,
            nextStep: "Wait at least 5 seconds between polls using thup_get_restore_result until state is 'completed' or 'failed'.",
        };
    }
    async getRestoreResult(params) {
        const run = await this.requestJson(`/runs/${encodeURIComponent(params.runId)}`, { method: "GET" });
        if (run.state !== "completed" || !run.generationTaskId) {
            return {
                runId: run.id,
                state: run.state,
                errorCode: run.errorCode ?? null,
                pollIntervalSeconds: run.state === "failed" || run.state === "cancelled" ? null : 5,
            };
        }
        if (!params.saveToPath) {
            return {
                runId: run.id,
                state: "completed",
                generationTaskId: run.generationTaskId,
                outputSize: run.outputSize ?? null,
                outputFormat: run.outputFormat ?? null,
                nextStep: "Pass saveToPath to thup_get_restore_result to download the restored image directly to disk.",
            };
        }
        const key = this.requireKey();
        const dlRes = await this.fetchImpl(`${this.apiOrigin}/v1/restoration/tasks/${encodeURIComponent(run.generationTaskId)}/result`, {
            method: "GET",
            headers: { Authorization: `Bearer ${key}` },
        });
        if (!dlRes.ok) {
            throw new ThupApiError(`DOWNLOAD_HTTP_${dlRes.status}`, dlRes.status, `Could not download restored image (HTTP ${dlRes.status}).`);
        }
        const outBytes = new Uint8Array(await dlRes.arrayBuffer());
        const dest = resolve(params.saveToPath);
        await mkdir(dirname(dest), { recursive: true });
        await writeFile(dest, outBytes);
        let dimensions = null;
        try {
            const info = inspectImageBytes(outBytes);
            dimensions = `${info.width}x${info.height}`;
        }
        catch {
            dimensions = null;
        }
        return {
            runId: run.id,
            state: "completed",
            savedPath: dest,
            bytes: outBytes.byteLength,
            dimensions,
            contentType: dlRes.headers.get("Content-Type") ?? "image/jpeg",
        };
    }
}
