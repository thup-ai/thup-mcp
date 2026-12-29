import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PRICING_URL, QUICK_OPERATIONS, SETTINGS_URL, ThupApiError, ThupQuickRestoreClient, } from "./client.js";
import { inspectImageBytes, QUICK_RESTORE_MAX_UPLOAD_BYTES, } from "./image-header.js";
export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const SERVER_NAME = "@thup-ai/mcp";
export const SERVER_VERSION = "1.0.0";
export const TOOL_DEFINITIONS = [
    {
        name: "thup_inspect_photo",
        description: "FREE local tool (zero account, zero network). Inspects a local JPEG/PNG/WebP photo's dimensions, file size, aspect ratio, and recommends THUP.AI Quick Restore settings (2K vs 4K and THUP PureFrame Auto).",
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
