import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";

import {
  authorizeDeviceInBrowser,
  clearStoredCredentials,
  DEFAULT_WEB_ORIGIN,
  readStoredCredentials,
  resolveCredentialsPath,
  ThupAuthError,
  type StoredDeviceCredentials,
} from "./auth.js";
import {
  inspectImageBytes,
  QUICK_RESTORE_MAX_UPLOAD_BYTES,
} from "./image-header.js";

export const DEFAULT_API_ORIGIN = "https://api.thup.ai";
export const PRICING_URL = "https://thup.ai/en/pricing";
export const SETTINGS_URL = "https://thup.ai/en/dashboard/settings#settings-api-key";

export const QUICK_OPERATIONS = [
  "denoise",
  "damage_cleanup",
  "clarity",
  "color_correction",
  "colorize",
  "lighting_glare",
  "descreen",
  "dehaze",
] as const;

export type QuickOperation = (typeof QUICK_OPERATIONS)[number];
export type DenoiseMode = "auto" | "light" | "strong";
export type ImageSize = "1K" | "2K" | "4K";
export type OutputFormat = "jpeg" | "png";
export type ColorizeStyle = "natural" | "warm_vintage" | "soft_pastel";
export type MonochromeTone = "clean_bw" | "warm_sepia";

export interface ThupClientConfig {
  /** Optional legacy override; normal users authenticate automatically via browser single-device sign-in. */
  apiKey?: string;
  apiOrigin?: string;
  webOrigin?: string;
  credentialsPath?: string;
  /** Automatically open thup.ai in the browser when cloud 2K/4K tools are called without saved device credentials (default: true). */
  autoAuthorize?: boolean;
  authTimeoutMs?: number;
  openBrowser?: (url: string) => boolean | Promise<boolean>;
  onAuthorizeUrl?: (info: {
    authorizeUrl: string;
    verifyCode: string;
    deviceName: string;
    callbackPort: number;
  }) => void;
  fetchImpl?: typeof fetch;
}

export interface QuoteRestoreParams {
  imagePath: string;
  imageSize?: ImageSize;
  operations?: QuickOperation[];
  denoiseMode?: DenoiseMode;
  colorizeStyle?: ColorizeStyle;
  monochromeTone?: MonochromeTone;
  outputFormat?: OutputFormat;
  supplement?: string;
}

export interface StartRestoreParams {
  quoteToken: string;
  acceptedQuoteId: string;
  userConfirmedCost: boolean;
}

export interface GetRestoreResultParams {
  runId: string;
  saveToPath?: string;
}

export class ThupApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** Convert THUP internal 0.1-credit units into user-facing decimal credits. */
export function unitsToCredits(units: number): number {
  return Math.round(units) / 10;
}

export class ThupQuickRestoreClient {
  private readonly apiOrigin: string;
  private readonly webOrigin: string;
  private readonly explicitApiKey: string | undefined;
  private readonly credentialsPath: string | undefined;
  private readonly autoAuthorize: boolean;
  private readonly authTimeoutMs: number | undefined;
  private readonly openBrowser:
    | ((url: string) => boolean | Promise<boolean>)
    | undefined;
  private readonly onAuthorizeUrl: ThupClientConfig["onAuthorizeUrl"];
  private readonly fetchImpl: typeof fetch;

  constructor(config: ThupClientConfig = {}) {
    this.apiOrigin = (
      config.apiOrigin ??
      process.env.THUP_API_ORIGIN ??
      DEFAULT_API_ORIGIN
    ).replace(/\/+$/, "");
    this.webOrigin = (
      config.webOrigin ??
      process.env.THUP_WEB_ORIGIN ??
      DEFAULT_WEB_ORIGIN
    ).replace(/\/+$/, "");
    this.explicitApiKey =
      (config.apiKey ?? process.env.THUP_API_KEY)?.trim() || undefined;
    this.credentialsPath = config.credentialsPath;
    this.autoAuthorize = config.autoAuthorize ?? true;
    this.authTimeoutMs = config.authTimeoutMs;
    this.openBrowser = config.openBrowser;
    this.onAuthorizeUrl = config.onAuthorizeUrl;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  private async runInteractiveAuthorize(
    deviceName?: string,
  ): Promise<StoredDeviceCredentials> {
    try {
      return await authorizeDeviceInBrowser({
        apiOrigin: this.apiOrigin,
        webOrigin: this.webOrigin,
        credentialsPath: this.credentialsPath,
        deviceName,
        timeoutMs: this.authTimeoutMs,
        fetchImpl: this.fetchImpl,
        openBrowser: this.openBrowser,
        onAuthorizeUrl: this.onAuthorizeUrl,
      });
    } catch (err) {
      if (err instanceof ThupAuthError) {
        throw new ThupApiError(err.code, err.status, err.message, {
          settingsUrl: SETTINGS_URL,
          ...(err.extra ?? {}),
        });
      }
      throw err;
    }
  }

  private async resolveAuthToken(options?: {
    allowAutoAuthorize?: boolean;
  }): Promise<{ token: string; source: "env" | "device" }> {
    if (this.explicitApiKey) {
      if (!this.explicitApiKey.startsWith("thup_sk_")) {
        throw new ThupApiError(
          "INVALID_AUTH_TOKEN",
          401,
          `Invalid THUP credential format. Remove THUP_API_KEY and use automatic browser authorization instead.`,
          { settingsUrl: SETTINGS_URL },
        );
      }
      return { token: this.explicitApiKey, source: "env" };
    }

    const stored = await readStoredCredentials(
      this.apiOrigin,
      this.credentialsPath,
    );
    if (stored) {
      return { token: stored.accessToken, source: "device" };
    }

    const shouldAuto = options?.allowAutoAuthorize ?? this.autoAuthorize;
    if (shouldAuto) {
      const creds = await this.runInteractiveAuthorize();
      return { token: creds.accessToken, source: "device" };
    }

    throw new ThupApiError(
      "AUTH_REQUIRED",
      401,
      `This computer is not authorized with THUP.AI yet. Call thup_connect_account (or run "npx -y @thup-ai/mcp login") to open thup.ai in your browser and authorize this single device.`,
      { settingsUrl: SETTINGS_URL },
    );
  }

  async getConnectionStatus() {
    if (this.explicitApiKey) {
      return {
        connected: true,
        source: "env" as const,
        deviceName: "Environment variable override",
        credentialsPath: null,
        settingsUrl: SETTINGS_URL,
      };
    }
    const stored = await readStoredCredentials(
      this.apiOrigin,
      this.credentialsPath,
    );
    if (!stored) {
      return {
        connected: false,
        source: "none" as const,
        deviceName: null,
        createdAt: null,
        credentialsPath: resolveCredentialsPath(this.credentialsPath),
        settingsUrl: SETTINGS_URL,
      };
    }
    return {
      connected: true,
      source: "device" as const,
      deviceName: stored.deviceName,
      createdAt: stored.createdAt,
      credentialsPath: resolveCredentialsPath(this.credentialsPath),
      settingsUrl: SETTINGS_URL,
    };
  }

  async connectDevice(options?: {
    forceReauthorize?: boolean;
    deviceName?: string;
  }) {
    if (!options?.forceReauthorize) {
      const stored = await readStoredCredentials(
        this.apiOrigin,
        this.credentialsPath,
      );
      if (stored) {
        return {
          status: "already_connected" as const,
          deviceName: stored.deviceName,
          createdAt: stored.createdAt,
          settingsUrl: SETTINGS_URL,
          note: "This computer is already authorized. Pass forceReauthorize=true to authorize again (replaces any previous device).",
        };
      }
    }
    const creds = await this.runInteractiveAuthorize(options?.deviceName);
    return {
      status: "connected" as const,
      deviceName: creds.deviceName,
      createdAt: creds.createdAt,
      settingsUrl: SETTINGS_URL,
      note: "Single-device authorization succeeded. You can disconnect this computer anytime in THUP.AI Settings.",
    };
  }

  async disconnectDevice() {
    const removed = await clearStoredCredentials(this.credentialsPath);
    return {
      disconnectedLocally: removed,
      settingsUrl: SETTINGS_URL,
      note: removed
        ? "Removed saved local authorization from this computer. You can also revoke active device access anytime in THUP.AI Settings."
        : "No saved local authorization file was found on this computer.",
    };
  }

  private async fetchWithAutoAuth(
    url: string,
    makeInit: (token: string) => RequestInit,
  ): Promise<Response> {
    const resolved = await this.resolveAuthToken();
    const res = await this.fetchImpl(url, makeInit(resolved.token));
    if (res.status === 401 && resolved.source === "device") {
      // Device was disconnected in Settings or superseded by another computer:
      // wipe stale local token immediately, then re-authorize automatically if enabled.
      await clearStoredCredentials(this.credentialsPath);
      if (this.autoAuthorize) {
        const fresh = await this.runInteractiveAuthorize();
        return this.fetchImpl(url, makeInit(fresh.accessToken));
      }
      throw new ThupApiError(
        "DEVICE_DISCONNECTED",
        401,
        `This device's THUP.AI authorization is no longer active (disconnected in Settings or replaced by another computer). Call thup_connect_account to authorize this computer again.`,
        { settingsUrl: SETTINGS_URL },
      );
    }
    return res;
  }

  private async requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchWithAutoAuth(
      `${this.apiOrigin}/v1/restoration${path}`,
      (token) => {
        const headers = new Headers(init.headers);
        headers.set("Authorization", `Bearer ${token}`);
        return { ...init, headers };
      },
    );
    const text = await res.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      body = {};
    }
    if (!res.ok) {
      const code =
        typeof body.error === "string" ? body.error : `HTTP_${res.status}`;
      if (
        code === "INSUFFICIENT_PURCHASED_CREDITS" ||
        code === "INSUFFICIENT_CREDITS" ||
        code === "API_KEY_PURCHASED_CREDITS_REQUIRED"
      ) {
        throw new ThupApiError(
          "OUT_OF_CREDITS",
          res.status,
          `Not enough purchased THUP.AI credits for this restoration. Top up non-expiring credit packs at ${PRICING_URL}.`,
          { pricingUrl: PRICING_URL },
        );
      }
      throw new ThupApiError(
        code,
        res.status,
        `THUP.AI API returned ${res.status} (${code}).`,
        body,
      );
    }
    return body as T;
  }

  async getAccountBalance() {
    const cap = await this.requestJson<{
      purchasedCredits?: { available?: number; reserved?: number };
    }>("/account/capabilities", { method: "GET" });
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
      notes:
        "MCP uses purchased credits only (no free 1K quota). Credits never expire and failed restorations are refunded automatically.",
    };
  }

  async quoteRestore(params: QuoteRestoreParams) {
    const filePath = resolve(params.imagePath);
    const bytes = new Uint8Array(await readFile(filePath));
    if (bytes.byteLength === 0 || bytes.byteLength > QUICK_RESTORE_MAX_UPLOAD_BYTES) {
      throw new ThupApiError(
        "IMAGE_TOO_LARGE",
        413,
        `Image must be between 1 byte and ${QUICK_RESTORE_MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
      );
    }
    const info = inspectImageBytes(bytes);

    // 1. Upload original bytes directly to THUP.AI R2 worker (zero Base64 in LLM context)
    const uploadRes = await this.fetchWithAutoAuth(
      `${this.apiOrigin}/v1/restoration/uploads`,
      (token) => ({
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": info.mime,
          "X-File-Name": encodeURIComponent(basename(filePath)),
        },
        body: bytes,
      }),
    );
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      id?: string;
      error?: string;
    };
    if (!uploadRes.ok || !uploadJson.id) {
      const errCode = uploadJson.error ?? `HTTP_${uploadRes.status}`;
      if (
        errCode === "INSUFFICIENT_PURCHASED_CREDITS" ||
        errCode === "INSUFFICIENT_CREDITS"
      ) {
        throw new ThupApiError(
          "OUT_OF_CREDITS",
          uploadRes.status,
          `Not enough purchased THUP.AI credits for this restoration. Top up non-expiring credit packs at ${PRICING_URL}.`,
          { pricingUrl: PRICING_URL },
        );
      }
      throw new ThupApiError(
        errCode,
        uploadRes.status,
        `Photo upload failed (${errCode}).`,
      );
    }

    // 2. Request read-only signed Quick Restore paid quote (no charge yet)
    const imageSize: ImageSize = params.imageSize ?? "4K";
    const operations: QuickOperation[] =
      params.operations && params.operations.length > 0
        ? [...new Set(params.operations)]
        : ["denoise", "damage_cleanup", "clarity", "color_correction"];
    const quick: Record<string, unknown> = {
      schemaVersion: 1,
      priority: "quality",
      references: [],
      defaultOperations: operations,
    };
    if (
      operations.includes("denoise") &&
      params.denoiseMode &&
      params.denoiseMode !== "auto"
    ) {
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

    const res = await this.requestJson<{
      quote: {
        quoteId: string;
        outputWidth: number;
        outputHeight: number;
        imageCredits: number;
        totalReservedCredits: number;
        expiresAt: string;
      };
      quoteToken: string;
    }>("/quotes", {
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
      nextStep:
        "Show the exact creditCost and outputDimensions to the user. Only call thup_start_restore with userConfirmedCost=true after the user explicitly confirms.",
    };
  }

  async startRestore(params: StartRestoreParams) {
    if (params.userConfirmedCost !== true) {
      throw new ThupApiError(
        "USER_CONFIRMATION_REQUIRED",
        400,
        "Refused to spend credits without explicit user confirmation. Ask the user to approve the quoted credit cost first, then call thup_start_restore with userConfirmedCost: true.",
      );
    }
    const runId = randomUUID();
    const run = await this.requestJson<{
      id: string;
      state: string;
      generationTaskId?: string | null;
    }>("/runs", {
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
      nextStep:
        "Wait at least 5 seconds between polls using thup_get_restore_result until state is 'completed' or 'failed'.",
    };
  }

  async getRestoreResult(params: GetRestoreResultParams) {
    const run = await this.requestJson<{
      id: string;
      state: string;
      generationTaskId?: string | null;
      outputSize?: string | null;
      outputFormat?: string | null;
      errorCode?: string | null;
    }>(`/runs/${encodeURIComponent(params.runId)}`, { method: "GET" });

    if (run.state !== "completed" || !run.generationTaskId) {
      return {
        runId: run.id,
        state: run.state,
        errorCode: run.errorCode ?? null,
        pollIntervalSeconds:
          run.state === "failed" || run.state === "cancelled" ? null : 5,
      };
    }

    if (!params.saveToPath) {
      return {
        runId: run.id,
        state: "completed",
        generationTaskId: run.generationTaskId,
        outputSize: run.outputSize ?? null,
        outputFormat: run.outputFormat ?? null,
        nextStep:
          "Pass saveToPath to thup_get_restore_result to download the restored image directly to disk.",
      };
    }

    const dlRes = await this.fetchWithAutoAuth(
      `${this.apiOrigin}/v1/restoration/tasks/${encodeURIComponent(run.generationTaskId)}/result`,
      (token) => ({
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    if (!dlRes.ok) {
      throw new ThupApiError(
        `DOWNLOAD_HTTP_${dlRes.status}`,
        dlRes.status,
        `Could not download restored image (HTTP ${dlRes.status}).`,
      );
    }
    const outBytes = new Uint8Array(await dlRes.arrayBuffer());
    const dest = resolve(params.saveToPath);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, outBytes);

    let dimensions: string | null = null;
    try {
      const info = inspectImageBytes(outBytes);
      dimensions = `${info.width}x${info.height}`;
    } catch {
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
