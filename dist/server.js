import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PRICING_URL, QUICK_OPERATIONS, SETTINGS_URL, ThupApiError, ThupQuickRestoreClient, } from "./client.js";
import { inspectImageBytes, QUICK_RESTORE_MAX_UPLOAD_BYTES, } from "./image-header.js";
export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const SERVER_NAME = "@thup-ai/mcp";
export const SERVER_VERSION = "1.0.0";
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
                title: "Output Resolution & Format",
                condition: "Skip if the user already specified 2K/4K and format.",
                questions: [
                    {
                        id: "imageSize",
                        multiSelect: false,
                        prompt: "Choose target output resolution:",
                        options: [
                            {
                                value: "4K",
                                label: recSize === "4K"
                                    ? "4K Archival (Recommended, 4 credits)"
                                    : "4K Archival (4 credits)",
                            },
                            {
                                value: "2K",
                                label: recSize === "2K"
                                    ? "2K Standard (Recommended, 2 credits)"
                                    : "2K Standard (2 credits)",
                            },
                            {
                                value: "1K",
                                label: "1K Compact (2 credits)",
                            },
                        ],
                    },
                    {
                        id: "outputFormat",
                        multiSelect: false,
                        prompt: "Choose output file format:",
                        options: [
                            { value: "jpeg", label: "JPEG (Recommended, compact)" },
                            { value: "png", label: "PNG (Lossless)" },
                        ],
                    },
                ],
            },
        ],
        finalConfirmationGate: "After answers are collected, call thup_quote_restore, display the exact creditCost and outputDimensions in a confirmation prompt (Confirm & Restore vs Cancel), and ONLY call thup_start_restore with userConfirmedCost=true after explicit user confirmation.",
    };
}
/** Generate ready-to-paste client configuration snippets for supported AI coding agents. */
export function formatClientConfig(target) {
    const normalized = (target ?? "").trim().toLowerCase();
    switch (normalized) {
        case "dsh":
        case "deepseek":
        case "deepseek-harness":
            return [
                "# Add to ~/.dsh/profiles/<profile>/cordis.patch.yml",
                "# Export THUP_API_KEY=thup_sk_YOUR_API_KEY in your shell before starting dsh.",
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
                "        env:",
                "          THUP_API_KEY: !!js 'process.env.THUP_API_KEY'",
            ].join("\n");
        case "claude":
        case "claude-code":
            return "claude mcp add --scope user thup-ai -e THUP_API_KEY=thup_sk_YOUR_API_KEY -- npx -y @thup-ai/mcp";
        case "codex":
            return "codex mcp add thup-ai --env THUP_API_KEY=thup_sk_YOUR_API_KEY -- npx -y @thup-ai/mcp";
        case "cursor":
            return JSON.stringify({
                mcpServers: {
                    "thup-ai": {
                        type: "stdio",
                        command: "npx",
                        args: ["-y", "@thup-ai/mcp"],
                        env: {
                            THUP_API_KEY: "thup_sk_YOUR_API_KEY",
                        },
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
                        env: {
                            THUP_API_KEY: "thup_sk_YOUR_API_KEY",
                        },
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
        name: "thup_account_balance",
        description: "Check available purchased THUP.AI credits and 2K/4K Quick Restore pricing. Requires THUP_API_KEY.",
        inputSchema: {
            type: "object",
            properties: {},
            additionalProperties: false,
        },
    },
    {
        name: "thup_quote_restore",
        description: "Upload a local photo directly to THUP.AI and generate a read-only signed Quick Restore quote (NO credits are charged). Always show the returned creditCost to the user before calling thup_start_restore.",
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
        description: "Check status of a THUP.AI Quick Restore run (wait >= 5 seconds between polls). When state is 'completed' and saveToPath is provided, downloads the restored 2K/4K image directly to local disk.",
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
            },
            required: ["runId"],
            additionalProperties: false,
        },
    },
];
export class ThupMcpServer {
    client;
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
                    capabilities: { tools: {} },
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
                        apiKeySettings: SETTINGS_URL,
                        pricing: PRICING_URL,
                    },
                };
            }
            case "thup_account_balance":
                return this.client.getAccountBalance();
            case "thup_quote_restore":
                return this.client.quoteRestore({
                    imagePath: String(args.imagePath ?? ""),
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
            case "thup_start_restore":
                return this.client.startRestore({
                    quoteToken: String(args.quoteToken ?? ""),
                    acceptedQuoteId: String(args.acceptedQuoteId ?? ""),
                    userConfirmedCost: args.userConfirmedCost === true,
                });
            case "thup_get_restore_result":
                return this.client.getRestoreResult({
                    runId: String(args.runId ?? ""),
                    saveToPath: typeof args.saveToPath === "string" && args.saveToPath.trim()
                        ? args.saveToPath.trim()
                        : undefined,
                });
            default:
                throw new Error(`Unknown tool: ${name}`);
        }
    }
}
