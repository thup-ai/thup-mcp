import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, relative, resolve } from "node:path";
import { PRICING_URL, QUICK_OPERATIONS, SETTINGS_URL, ThupApiError, ThupQuickRestoreClient, } from "./client.js";
import { buildMcpAppCompareHtml, buildStandaloneCompareHtml, COMPARE_APP_URI, MCP_APP_MIME_TYPE, } from "./compare-ui.js";
import { inspectImageBytes, QUICK_RESTORE_MAX_UPLOAD_BYTES, } from "./image-header.js";
export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const SERVER_NAME = "@thup-ai/mcp";
export const SERVER_VERSION = "1.1.0";
/**
 * Scheme B (zero server LLM cost): local 1-3 round adaptive Q&A blueprint.
 * The host agent's own multimodal LLM inspects the photo and presents native clickable
 * question popups (ask_question in Antigravity/AGY, AskUserQuestion in Claude Code,
 * Cursor/DSH choice prompts, or numbered options in plain CLI) before quoting.
 */
export function buildClientGuidedInterview(longEdge) {
    const recSize = longEdge >= 1200 ? "4K" : "2K";
    const recDenoise = longEdge >= 900 ? "auto" : "off";
    return {
        mode: "client_llm_adaptive_qa",
        serverLlmCost: 0,
        maxRounds: 3,
        nativePopupTools: {
            agy: "ask_question",
            claudeCode: "AskUserQuestion",
            cursor: "interactive choice prompt",
            dsh: "interactive choice prompt",
            fallbackCli: "concise numbered choices",
        },
        instructions: "Inspect the local image visually using your own host LLM (zero THUP.AI server LLM calls). " +
            "Run 1 to 3 concise multiple-choice rounds via your host's native clickable question UI. " +
            "Converge early: skip rounds already specified by the user or irrelevant to the image (for example, omit colorization on a color photo).",
        rounds: [
            {
                round: 1,
                title: "Damage & Color Intent",
                questions: [
                    {
                        id: "operations",
                        multiSelect: true,
                        prompt: "Which restoration steps should be applied?",
                        options: [
                            {
                                value: "damage_cleanup",
                                label: "Repair scratches, dust, tears & stains (Recommended)",
                            },
                            {
                                value: "clarity",
                                label: "Restore sharpness & facial detail (Recommended)",
                            },
                            {
                                value: "color_correction",
                                label: "Fix yellowing, fading & color cast (Recommended)",
                            },
                            {
                                value: "descreen",
                                label: "Remove halftone print dots or embossed silk paper texture",
                            },
                            {
                                value: "dehaze",
                                label: "Clear heavy haze, glare veil, or low-contrast fog",
                            },
                            {
                                value: "lighting_glare",
                                label: "Fix flash reflections & uneven lighting",
                            },
                        ],
                    },
                    {
                        id: "colorIntent",
                        multiSelect: false,
                        condition: "Ask when the photo is B&W, faded sepia, or monochrome.",
                        prompt: "How should color be handled?",
                        options: [
                            {
                                value: "colorize:natural",
                                label: "Colorize — Natural Period (Recommended for B&W)",
                            },
                            {
                                value: "colorize:warm_vintage",
                                label: "Colorize — Warm Vintage",
                            },
                            {
                                value: "colorize:soft_pastel",
                                label: "Colorize — Soft Pastel",
                            },
                            {
                                value: "monochrome:clean_bw",
                                label: "Keep Monochrome — Clean Archival B&W",
                            },
                            {
                                value: "monochrome:warm_sepia",
                                label: "Keep Monochrome — Warm Sepia",
                            },
                        ],
                    },
                ],
            },
            {
                round: 2,
                title: "Grain & Texture (THUP PureFrame)",
                condition: "Ask when the scan has visible silver-halide film grain or noise; otherwise default to denoiseMode='auto'.",
                questions: [
                    {
                        id: "denoiseMode",
                        multiSelect: false,
                        prompt: "How should film grain and 4K texture be handled?",
                        options: [
                            {
                                value: "auto",
                                label: recDenoise === "auto"
                                    ? "THUP PureFrame Auto (Recommended) — cleans grainy scans, leaves clean photos untouched"
                                    : "THUP PureFrame Auto — automatic grain detection",
                            },
                            {
                                value: "light",
                                label: "Light — gentle cleanup, keeps fine film grain",
                            },
                            {
                                value: "strong",
                                label: "Strong — deeper smoothing for heavy grain/noise",
                            },
                            {
                                value: "off",
                                label: recDenoise === "off"
                                    ? "Off (Recommended for small <900px photos) — keep original grain"
                                    : "Off — keep original film grain untouched",
                            },
                        ],
                    },
                ],
            },
            {
                round: 3,
                title: "Engine, Resolution & Format",
                condition: "Skip if the user already specified free host mode vs THUP.AI 2K/4K.",
                questions: [
                    {
                        id: "executionEngine",
                        multiSelect: false,
                        prompt: "Choose how to run this restoration:",
                        options: [
                            {
                                value: "host_free",
                                label: "Free — Use my host's built-in image tool ($0, uses your own AGY / GPT quota; ~1K-2K, no THUP.AI account needed)",
                            },
                            {
                                value: "thup_4k",
                                label: recSize === "4K"
                                    ? "THUP.AI 4K Pipeline (Recommended for 4K/grain/print, 4 credits — anti-worm + zero framing drift)"
                                    : "THUP.AI 4K Pipeline (4 credits — true 4K, anti-worm + zero framing drift)",
                            },
                            {
                                value: "thup_2k",
                                label: recSize === "2K"
                                    ? "THUP.AI 2K Pipeline (Recommended for 2K, 2 credits)"
                                    : "THUP.AI 2K Pipeline (2 credits)",
                            },
                        ],
                    },
                    {
                        id: "outputFormat",
                        multiSelect: false,
                        prompt: "Choose output file format (for THUP.AI 2K/4K):",
                        options: [
                            { value: "jpeg", label: "JPEG (Recommended, compact)" },
                            { value: "png", label: "PNG (Lossless)" },
                        ],
                    },
                ],
            },
        ],
        freeHostModeGuidance: "If the user picks 'host_free' (or prefers not to sign in to THUP.AI), summarize their chosen Q&A answers into a concise plain-English restoration brief, invoke your host's built-in image editor/generator (e.g., Antigravity image-generator or GPT built-in image editing) using the user's own host quota ($0 THUP.AI cost), save the output image, and call thup_create_compare_preview(originalPath, restoredPath) so the user still gets the interactive Before/After slider.",
        finalConfirmationGate: "If using THUP.AI 2K/4K cloud mode, call thup_quote_restore first, display the exact creditCost and outputDimensions in a confirmation prompt (Confirm & Restore vs Cancel), and ONLY call thup_start_restore with userConfirmedCost=true after explicit user confirmation.",
    };
}
/** Generate ready-to-paste zero-key client configuration snippets for supported AI coding agents. */
export function formatClientConfig(target) {
    const normalized = (target ?? "").trim().toLowerCase();
    switch (normalized) {
        case "dsh":
        case "deepseek":
        case "deepseek-harness":
            return [
                "# Add to ~/.dsh/profiles/<profile>/cordis.patch.yml",
                "# No API key needed — first cloud 2K/4K restore opens thup.ai to authorize this single device.",
                "- insert:",
                "    - id: mcp-thup-ai",
                "      name: '@deepseek-ai/dsh-mcp-client'",
                "      config:",
                "        serverName: thup-ai",
                "        transport: stdio",
                "        command: npx",
                "        args:",
                "          - '-y'",
                "          - '@thup-ai/mcp'",
            ].join("\n");
        case "claude":
        case "claude-code":
            return "claude mcp add --scope user thup-ai -- npx -y @thup-ai/mcp";
        case "codex":
            return "codex mcp add thup-ai -- npx -y @thup-ai/mcp";
        case "cursor":
            return JSON.stringify({
                mcpServers: {
                    "thup-ai": {
                        type: "stdio",
                        command: "npx",
                        args: ["-y", "@thup-ai/mcp"],
                    },
                },
            }, null, 2);
        case "agy":
        case "antigravity":
        default:
            return JSON.stringify({
                mcpServers: {
                    "thup-ai": {
                        command: "npx",
                        args: ["-y", "@thup-ai/mcp"],
                    },
                },
            }, null, 2);
    }
}
export const TOOL_DEFINITIONS = [
    {
        name: "thup_inspect_photo",
        description: "FREE local tool (zero account, zero network, zero server LLM cost). Inspects a local JPEG/PNG/WebP photo's dimensions, file size, aspect ratio, recommends 2K/4K + THUP PureFrame Auto, and returns a 1-3 round adaptive multiple-choice question blueprint for your host agent LLM.",
        inputSchema: {
            type: "object",
            properties: {
                imagePath: {
                    type: "string",
                    description: "Absolute or relative path to a local JPEG, PNG, or WebP photo.",
                },
            },
            required: ["imagePath"],
            additionalProperties: false,
        },
    },
    {
        name: "thup_create_compare_preview",
        description: "FREE local tool (zero account, zero API key, zero network). Given any local originalPath and restoredPath (such as output from Antigravity built-in image generation, GPT built-in image editing, or any local tool), generates a standalone offline Before/After drag-slider HTML page (<name>-compare.html) and renders an inline MCP App Before/After slider in supporting hosts.",
        inputSchema: {
            type: "object",
            properties: {
                originalPath: {
                    type: "string",
                    description: "Local path to the original source photograph (JPEG/PNG/WebP).",
                },
                restoredPath: {
                    type: "string",
                    description: "Local path to the restored photograph (JPEG/PNG/WebP).",
                },
                compareHtmlPath: {
                    type: "string",
                    description: "Optional path for the generated standalone HTML slider (defaults to <restoredStem>-compare.html).",
                },
                label: {
                    type: "string",
                    description: "Optional short label shown in the comparison header (e.g., 'Host Built-in Free Restore').",
                },
            },
            required: ["originalPath", "restoredPath"],
            additionalProperties: false,
        },
        _meta: {
            ui: { resourceUri: COMPARE_APP_URI },
            "ui/resourceUri": COMPARE_APP_URI,
        },
    },
    {
        name: "thup_connect_account",
        description: "Authorize this single computer with your THUP.AI account via your browser (zero API key config; strictly 1 active device per account; authorizing a new computer immediately disconnects the previous one). Cloud 2K/4K tools also trigger this automatically on first use.",
        inputSchema: {
            type: "object",
            properties: {
                forceReauthorize: {
                    type: "boolean",
                    description: "Set true to open thup.ai and re-authorize this computer even if a local authorization already exists.",
                },
            },
            additionalProperties: false,
        },
    },
    {
        name: "thup_disconnect_account",
        description: "Remove saved local THUP.AI authorization from this computer (you can also disconnect remotely anytime in THUP.AI Settings).",
        inputSchema: {
            type: "object",
            properties: {},
            additionalProperties: false,
        },
    },
    {
        name: "thup_account_balance",
        description: "Check available purchased THUP.AI credits and 2K/4K Quick Restore pricing. Automatically opens thup.ai in your browser to authorize this single device on first use.",
        inputSchema: {
            type: "object",
            properties: {},
            additionalProperties: false,
        },
    },
    {
        name: "thup_quote_restore",
        description: "Upload a local photo directly to THUP.AI and generate a read-only signed Quick Restore quote (NO credits are charged). Automatically opens thup.ai in your browser to authorize this single device if not yet connected. Always show the returned creditCost to the user before calling thup_start_restore.",
        inputSchema: {
            type: "object",
            properties: {
                imagePath: {
                    type: "string",
                    description: "Local path to the photo to restore (JPEG/PNG/WebP, max 10 MB).",
                },
                imageSize: {
                    type: "string",
                    enum: ["1K", "2K", "4K"],
                    description: "Output resolution tier. Default: 4K (4 credits; 1K/2K = 2 credits).",
                },
                operations: {
                    type: "array",
                    items: { type: "string", enum: [...QUICK_OPERATIONS] },
                    description: "Quick Restore capabilities to enable. Default: ['denoise', 'damage_cleanup', 'clarity', 'color_correction']. Add 'colorize' to colorize B&W photos, 'descreen' for halftone/silk-paper prints, 'dehaze' for faded haze.",
                },
                denoiseMode: {
                    type: "string",
                    enum: ["auto", "light", "strong"],
                    description: "THUP PureFrame grain suppression tier (active when 'denoise' is in operations). Default 'auto' leaves clean photos untouched and removes 4K worm artifacts on grainy film.",
                },
                colorizeStyle: {
                    type: "string",
                    enum: ["natural", "warm_vintage", "soft_pastel"],
                    description: "Optional period palette when 'colorize' is included.",
                },
                monochromeTone: {
                    type: "string",
                    enum: ["clean_bw", "warm_sepia"],
                    description: "Optional tone when keeping the photograph monochrome.",
                },
                outputFormat: {
                    type: "string",
                    enum: ["jpeg", "png"],
                    description: "Output file format. Default: jpeg.",
                },
                supplement: {
                    type: "string",
                    description: "Optional concise English restoration note (max 2000 chars, e.g. 'Keep the original sepia mood and storefront sign lettering intact').",
                },
            },
            required: ["imagePath"],
            additionalProperties: false,
        },
    },
    {
        name: "thup_start_restore",
        description: "Submit a quoted paid Quick Restore job on THUP.AI (deducts purchased credits; failed jobs refund automatically). NEVER call without explicit user approval of the quoted cost.",
        inputSchema: {
            type: "object",
            properties: {
                quoteToken: {
                    type: "string",
                    description: "Signed quoteToken returned by thup_quote_restore.",
                },
                acceptedQuoteId: {
                    type: "string",
                    description: "quoteId returned by thup_quote_restore.",
                },
                userConfirmedCost: {
                    type: "boolean",
                    description: "Must be true ONLY after the user has explicitly confirmed the credit cost.",
                },
            },
            required: ["quoteToken", "acceptedQuoteId", "userConfirmedCost"],
            additionalProperties: false,
        },
    },
    {
        name: "thup_get_restore_result",
        description: "Check status of a THUP.AI Quick Restore run (wait >= 5 seconds between polls). When state is 'completed' and saveToPath is provided, downloads the restored 2K/4K image directly to local disk, generates a standalone offline Before/After comparison HTML slider beside it, and opens an inline interactive comparison slider in MCP Apps hosts (e.g., Antigravity / AGY).",
        inputSchema: {
            type: "object",
            properties: {
                runId: {
                    type: "string",
                    description: "runId returned by thup_start_restore.",
                },
                saveToPath: {
                    type: "string",
                    description: "Optional local file path where the completed restored photo should be saved.",
                },
                originalPath: {
                    type: "string",
                    description: "Optional path to the original source photo (auto-linked if quoted in this session) used for the local Before/After comparison slider.",
                },
                generateCompareHtml: {
                    type: "boolean",
                    description: "Generate a standalone zero-dependency <name>-compare.html Before/After slider alongside saveToPath (default: true when originalPath is known).",
                },
            },
            required: ["runId"],
            additionalProperties: false,
        },
        _meta: {
            ui: { resourceUri: COMPARE_APP_URI },
            "ui/resourceUri": COMPARE_APP_URI,
        },
    },
    {
        name: "thup_app_load_compare_images",
        description: "App-only helper called exclusively by the THUP.AI MCP App Before/After slider UI to read session-authorized local original and restored photos without placing image bytes into LLM context.",
        inputSchema: {
            type: "object",
            properties: {
                originalPath: { type: "string" },
                restoredPath: { type: "string" },
            },
            required: ["originalPath", "restoredPath"],
            additionalProperties: false,
        },
        _meta: {
            ui: { visibility: ["app"] },
        },
    },
];
const MAX_APP_COMPARE_BYTES = 20 * 1024 * 1024;
function toRelativePosixUrl(fromDir, targetFile) {
    const rel = relative(fromDir, targetFile).split("\\").join("/");
    const prefixed = rel.startsWith(".") ? rel : `./${rel}`;
    return prefixed
        .split("/")
        .map((seg) => (seg === "." || seg === ".." ? seg : encodeURIComponent(seg)))
        .join("/");
}
function defaultCompareHtmlPath(savedPath) {
    const ext = extname(savedPath);
    const stem = ext ? savedPath.slice(0, -ext.length) : savedPath;
    return `${stem}-compare.html`;
}
export class ThupMcpServer {
    client;
    authorizedFiles = new Set();
    quoteMeta = new Map();
    runMeta = new Map();
    constructor(config) {
        this.client = new ThupQuickRestoreClient(config);
    }
    async handleRequest(req) {
        const id = req.id ?? null;
        // Notifications require no response
        if (req.id === undefined && req.method.startsWith("notifications/")) {
            return null;
        }
        if (req.method === "initialize") {
            return {
                jsonrpc: "2.0",
                id,
                result: {
                    protocolVersion: MCP_PROTOCOL_VERSION,
                    capabilities: { tools: {}, resources: {} },
                    serverInfo: {
                        name: SERVER_NAME,
                        version: SERVER_VERSION,
                    },
                },
            };
        }
        if (req.method === "ping") {
            return { jsonrpc: "2.0", id, result: {} };
        }
        if (req.method === "tools/list") {
            return {
                jsonrpc: "2.0",
                id,
                result: { tools: TOOL_DEFINITIONS },
            };
        }
        if (req.method === "resources/list") {
            return {
                jsonrpc: "2.0",
                id,
                result: {
                    resources: [
                        {
                            uri: COMPARE_APP_URI,
                            name: "THUP.AI Before / After Interactive Slider",
                            description: "Interactive full-aspect-ratio drag slider & zoom comparison for THUP.AI Quick Restore outputs.",
                            mimeType: MCP_APP_MIME_TYPE,
                            _meta: {
                                ui: { prefersBorder: true },
                            },
                        },
                    ],
                },
            };
        }
        if (req.method === "resources/read") {
            const uri = String(req.params?.uri ?? "");
            if (uri === COMPARE_APP_URI) {
                return {
                    jsonrpc: "2.0",
                    id,
                    result: {
                        contents: [
                            {
                                uri: COMPARE_APP_URI,
                                mimeType: MCP_APP_MIME_TYPE,
                                text: buildMcpAppCompareHtml(),
                                _meta: {
                                    ui: { prefersBorder: true },
                                },
                            },
                        ],
                    },
                };
            }
            return {
                jsonrpc: "2.0",
                id,
                error: { code: -32602, message: `Unknown resource URI: ${uri}` },
            };
        }
        if (req.method === "tools/call") {
            const name = String(req.params?.name ?? "");
            const args = (req.params?.arguments ?? {});
            try {
                const data = await this.dispatchTool(name, args);
                return {
                    jsonrpc: "2.0",
                    id,
                    result: {
                        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
                        structuredContent: data,
                    },
                };
            }
            catch (err) {
                const payload = err instanceof ThupApiError
                    ? {
                        error: err.code,
                        status: err.status,
                        message: err.message,
                        ...(err.extra ?? {}),
                    }
                    : {
                        error: "TOOL_ERROR",
                        message: err instanceof Error ? err.message : String(err),
                    };
                return {
                    jsonrpc: "2.0",
                    id,
                    result: {
                        isError: true,
                        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
                    },
                };
            }
        }
        return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Method not found: ${req.method}` },
        };
    }
    async dispatchTool(name, args) {
        switch (name) {
            case "thup_inspect_photo": {
                const imagePath = String(args.imagePath ?? "").trim();
                if (!imagePath)
                    throw new Error("imagePath is required.");
                const absPath = resolve(imagePath);
                const bytes = new Uint8Array(await readFile(absPath));
                const info = inspectImageBytes(bytes);
                this.authorizedFiles.add(absPath);
                const withinLimit = bytes.byteLength <= QUICK_RESTORE_MAX_UPLOAD_BYTES;
                const longEdge = Math.max(info.width, info.height);
                return {
                    path: absPath,
                    ...info,
                    withinQuickUploadLimit: withinLimit,
                    maxUploadBytes: QUICK_RESTORE_MAX_UPLOAD_BYTES,
                    recommendation: {
                        imageSize: longEdge >= 1200 ? "4K" : "2K",
                        denoiseMode: longEdge >= 900 ? "auto" : "off",
                        note: longEdge >= 900
                            ? "Eligible for THUP PureFrame Auto (4.2 MP zero-downscale): clean photos stay untouched while grainy film is cleaned automatically."
                            : "Small photo (<900 px long edge): THUP PureFrame Auto stays bypassed to protect small facial features.",
                    },
                    clientGuidedInterview: buildClientGuidedInterview(longEdge),
                    hostedRestoreDocs: {
                        authorizedDeviceSettings: SETTINGS_URL,
                        pricing: PRICING_URL,
                    },
                };
            }
            case "thup_create_compare_preview": {
                const origRaw = String(args.originalPath ?? "").trim();
                const restRaw = String(args.restoredPath ?? "").trim();
                if (!origRaw || !restRaw) {
                    throw new Error("Both originalPath and restoredPath are required.");
                }
                const origAbs = resolve(origRaw);
                const restAbs = resolve(restRaw);
                const [origBytes, restBytes] = await Promise.all([
                    readFile(origAbs),
                    readFile(restAbs),
                ]);
                const origInfo = inspectImageBytes(new Uint8Array(origBytes));
                const restInfo = inspectImageBytes(new Uint8Array(restBytes));
                this.authorizedFiles.add(origAbs);
                this.authorizedFiles.add(restAbs);
                const customHtml = typeof args.compareHtmlPath === "string" && args.compareHtmlPath.trim()
                    ? resolve(args.compareHtmlPath.trim())
                    : defaultCompareHtmlPath(restAbs);
                const label = typeof args.label === "string" && args.label.trim()
                    ? args.label.trim()
                    : basename(restAbs);
                const htmlDir = dirname(customHtml);
                const html = buildStandaloneCompareHtml({
                    title: label,
                    beforeSrc: toRelativePosixUrl(htmlDir, origAbs),
                    afterSrc: toRelativePosixUrl(htmlDir, restAbs),
                    beforeDimensions: `${origInfo.width}x${origInfo.height}`,
                    afterDimensions: `${restInfo.width}x${restInfo.height}`,
                    imageSize: null,
                    denoiseMode: null,
                });
                await writeFile(customHtml, html, "utf8");
                return {
                    state: "completed",
                    mode: "local_compare_preview",
                    originalPath: origAbs,
                    savedPath: restAbs,
                    originalDimensions: `${origInfo.width}x${origInfo.height}`,
                    dimensions: `${restInfo.width}x${restInfo.height}`,
                    compareHtmlPath: customHtml,
                };
            }
            case "thup_connect_account":
                return this.client.connectDevice({
                    forceReauthorize: args.forceReauthorize === true,
                });
            case "thup_disconnect_account":
                return this.client.disconnectDevice();
            case "thup_account_balance":
                return this.client.getAccountBalance();
            case "thup_quote_restore": {
                const absPath = resolve(String(args.imagePath ?? ""));
                const quoted = await this.client.quoteRestore({
                    imagePath: absPath,
                    imageSize: args.imageSize,
                    operations: Array.isArray(args.operations)
                        ? args.operations
                        : undefined,
                    denoiseMode: args.denoiseMode,
                    colorizeStyle: args.colorizeStyle,
                    monochromeTone: args.monochromeTone,
                    outputFormat: args.outputFormat,
                    supplement: typeof args.supplement === "string" ? args.supplement : undefined,
                });
                this.authorizedFiles.add(absPath);
                this.quoteMeta.set(quoted.quoteId, {
                    originalPath: absPath,
                    originalDimensions: quoted.inputDimensions,
                    imageSize: quoted.imageSize,
                    operations: quoted.operations,
                    denoiseMode: quoted.denoiseMode,
                });
                return quoted;
            }
            case "thup_start_restore": {
                const acceptedQuoteId = String(args.acceptedQuoteId ?? "");
                const started = await this.client.startRestore({
                    quoteToken: String(args.quoteToken ?? ""),
                    acceptedQuoteId,
                    userConfirmedCost: args.userConfirmedCost === true,
                });
                const meta = this.quoteMeta.get(acceptedQuoteId);
                if (meta) {
                    this.runMeta.set(started.runId, meta);
                }
                return started;
            }
            case "thup_get_restore_result": {
                const runId = String(args.runId ?? "");
                const saveToPath = typeof args.saveToPath === "string" && args.saveToPath.trim()
                    ? args.saveToPath.trim()
                    : undefined;
                const result = await this.client.getRestoreResult({ runId, saveToPath });
                const meta = this.runMeta.get(runId);
                const explicitOriginal = typeof args.originalPath === "string" && args.originalPath.trim()
                    ? resolve(args.originalPath.trim())
                    : undefined;
                const originalPath = explicitOriginal ?? meta?.originalPath ?? null;
                if (explicitOriginal) {
                    this.authorizedFiles.add(explicitOriginal);
                }
                if (result.state === "completed" && "savedPath" in result && result.savedPath) {
                    this.authorizedFiles.add(result.savedPath);
                    const shouldGenHtml = args.generateCompareHtml !== false;
                    let compareHtmlPath = null;
                    if (shouldGenHtml && originalPath) {
                        compareHtmlPath = defaultCompareHtmlPath(result.savedPath);
                        const htmlDir = dirname(compareHtmlPath);
                        const html = buildStandaloneCompareHtml({
                            title: basename(result.savedPath),
                            beforeSrc: toRelativePosixUrl(htmlDir, originalPath),
                            afterSrc: toRelativePosixUrl(htmlDir, result.savedPath),
                            beforeDimensions: meta?.originalDimensions ?? null,
                            afterDimensions: result.dimensions ?? null,
                            imageSize: meta?.imageSize ?? null,
                            denoiseMode: meta?.denoiseMode ?? null,
                        });
                        await writeFile(compareHtmlPath, html, "utf8");
                    }
                    return {
                        ...result,
                        originalPath,
                        originalDimensions: meta?.originalDimensions ?? null,
                        compareHtmlPath,
                    };
                }
                return {
                    ...result,
                    originalPath,
                };
            }
            case "thup_app_load_compare_images": {
                const origAbs = resolve(String(args.originalPath ?? "").trim());
                const restAbs = resolve(String(args.restoredPath ?? "").trim());
                if (!this.authorizedFiles.has(origAbs) ||
                    !this.authorizedFiles.has(restAbs)) {
                    throw new ThupApiError("PATH_NOT_AUTHORIZED", 403, "Compare preview can only read original and restored files handled during this MCP session.");
                }
                const [origBytes, restBytes] = await Promise.all([
                    readFile(origAbs),
                    readFile(restAbs),
                ]);
                if (origBytes.byteLength > MAX_APP_COMPARE_BYTES ||
                    restBytes.byteLength > MAX_APP_COMPARE_BYTES) {
                    throw new ThupApiError("PREVIEW_IMAGE_TOO_LARGE", 413, "Image exceeds inline MCP App preview limit (20 MB). Open the standalone compare HTML file instead.");
                }
                const origInfo = inspectImageBytes(new Uint8Array(origBytes));
                const restInfo = inspectImageBytes(new Uint8Array(restBytes));
                return {
                    label: `${basename(origAbs)} -> ${basename(restAbs)}`,
                    originalDimensions: `${origInfo.width}x${origInfo.height}`,
                    restoredDimensions: `${restInfo.width}x${restInfo.height}`,
                    originalDataUrl: `data:${origInfo.mime};base64,${origBytes.toString("base64")}`,
                    restoredDataUrl: `data:${restInfo.mime};base64,${restBytes.toString("base64")}`,
                };
            }
            default:
                throw new Error(`Unknown tool: ${name}`);
        }
    }
}
