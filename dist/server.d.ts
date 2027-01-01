import { type ThupClientConfig } from "./client.js";
export declare const MCP_PROTOCOL_VERSION = "2024-11-05";
export declare const SERVER_NAME = "@thup-ai/mcp";
export declare const SERVER_VERSION = "1.1.0";
export type SupportedHostClient = "agy" | "claude" | "cursor" | "codex" | "dsh";
/**
 * Scheme B (zero server LLM cost): local 1-3 round adaptive Q&A blueprint.
 * The host agent's own multimodal LLM inspects the photo and presents native clickable
 * question popups (ask_question in Antigravity/AGY, AskUserQuestion in Claude Code,
 * Cursor/DSH choice prompts, or numbered options in plain CLI) before quoting.
 */
export declare function buildClientGuidedInterview(longEdge: number): {
    mode: string;
    serverLlmCost: number;
    maxRounds: number;
    nativePopupTools: {
        agy: string;
        claudeCode: string;
        cursor: string;
        dsh: string;
        fallbackCli: string;
    };
    instructions: string;
    rounds: ({
        round: number;
        title: string;
        questions: ({
            id: string;
            multiSelect: boolean;
            prompt: string;
            options: {
                value: string;
                label: string;
            }[];
            condition?: undefined;
        } | {
            id: string;
            multiSelect: boolean;
            condition: string;
            prompt: string;
            options: {
                value: string;
                label: string;
            }[];
        })[];
        condition?: undefined;
    } | {
        round: number;
        title: string;
        condition: string;
        questions: {
            id: string;
            multiSelect: boolean;
            prompt: string;
            options: {
                value: string;
                label: string;
            }[];
        }[];
    })[];
    freeHostModeGuidance: string;
    finalConfirmationGate: string;
};
/** Generate ready-to-paste zero-key client configuration snippets for supported AI coding agents. */
export declare function formatClientConfig(target?: string): string;
export interface JsonRpcRequest {
    jsonrpc?: string;
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
}
export interface JsonRpcResponse {
    jsonrpc: "2.0";
    id: string | number | null;
    result?: unknown;
    error?: {
        code: number;
        message: string;
        data?: unknown;
    };
}
export declare const TOOL_DEFINITIONS: readonly [{
    readonly name: "thup_inspect_photo";
    readonly description: "FREE local tool (zero account, zero network, zero server LLM cost). Inspects a local JPEG/PNG/WebP photo's dimensions, file size, aspect ratio, recommends 2K/4K + THUP PureFrame Auto, and returns a 1-3 round adaptive multiple-choice question blueprint for your host agent LLM.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly imagePath: {
                readonly type: "string";
                readonly description: "Absolute or relative path to a local JPEG, PNG, or WebP photo.";
            };
        };
        readonly required: readonly ["imagePath"];
        readonly additionalProperties: false;
    };
}, {
    readonly name: "thup_create_compare_preview";
    readonly description: "FREE local tool (zero account, zero API key, zero network). Given any local originalPath and restoredPath (such as output from Antigravity built-in image generation, GPT built-in image editing, or any local tool), generates a standalone offline Before/After drag-slider HTML page (<name>-compare.html) and renders an inline MCP App Before/After slider in supporting hosts.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly originalPath: {
                readonly type: "string";
                readonly description: "Local path to the original source photograph (JPEG/PNG/WebP).";
            };
            readonly restoredPath: {
                readonly type: "string";
                readonly description: "Local path to the restored photograph (JPEG/PNG/WebP).";
            };
            readonly compareHtmlPath: {
                readonly type: "string";
                readonly description: "Optional path for the generated standalone HTML slider (defaults to <restoredStem>-compare.html).";
            };
            readonly label: {
                readonly type: "string";
                readonly description: "Optional short label shown in the comparison header (e.g., 'Host Built-in Free Restore').";
            };
        };
        readonly required: readonly ["originalPath", "restoredPath"];
        readonly additionalProperties: false;
    };
    readonly _meta: {
        readonly ui: {
            readonly resourceUri: "ui://thup-ai/compare-preview.html";
        };
        readonly "ui/resourceUri": "ui://thup-ai/compare-preview.html";
    };
}, {
    readonly name: "thup_connect_account";
    readonly description: "Authorize this single computer with your THUP.AI account via your browser (zero API key config; strictly 1 active device per account; authorizing a new computer immediately disconnects the previous one). Cloud 2K/4K tools also trigger this automatically on first use.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly forceReauthorize: {
                readonly type: "boolean";
                readonly description: "Set true to open thup.ai and re-authorize this computer even if a local authorization already exists.";
            };
        };
        readonly additionalProperties: false;
    };
}, {
    readonly name: "thup_disconnect_account";
    readonly description: "Remove saved local THUP.AI authorization from this computer (you can also disconnect remotely anytime in THUP.AI Settings).";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {};
        readonly additionalProperties: false;
    };
}, {
    readonly name: "thup_account_balance";
    readonly description: "Check available purchased THUP.AI credits and 2K/4K Quick Restore pricing. Automatically opens thup.ai in your browser to authorize this single device on first use.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {};
        readonly additionalProperties: false;
    };
}, {
    readonly name: "thup_quote_restore";
    readonly description: "Upload a local photo directly to THUP.AI and generate a read-only signed Quick Restore quote (NO credits are charged). Automatically opens thup.ai in your browser to authorize this single device if not yet connected. Always show the returned creditCost to the user before calling thup_start_restore.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly imagePath: {
                readonly type: "string";
                readonly description: "Local path to the photo to restore (JPEG/PNG/WebP, max 10 MB).";
            };
            readonly imageSize: {
                readonly type: "string";
                readonly enum: readonly ["1K", "2K", "4K"];
                readonly description: "Output resolution tier. Default: 4K (4 credits; 1K/2K = 2 credits).";
            };
            readonly operations: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                    readonly enum: readonly ["denoise", "damage_cleanup", "clarity", "color_correction", "colorize", "lighting_glare", "descreen", "dehaze"];
                };
                readonly description: "Quick Restore capabilities to enable. Default: ['denoise', 'damage_cleanup', 'clarity', 'color_correction']. Add 'colorize' to colorize B&W photos, 'descreen' for halftone/silk-paper prints, 'dehaze' for faded haze.";
            };
            readonly denoiseMode: {
                readonly type: "string";
                readonly enum: readonly ["auto", "light", "strong"];
                readonly description: "THUP PureFrame grain suppression tier (active when 'denoise' is in operations). Default 'auto' leaves clean photos untouched and removes 4K worm artifacts on grainy film.";
            };
            readonly colorizeStyle: {
                readonly type: "string";
                readonly enum: readonly ["natural", "warm_vintage", "soft_pastel"];
                readonly description: "Optional period palette when 'colorize' is included.";
            };
            readonly monochromeTone: {
                readonly type: "string";
                readonly enum: readonly ["clean_bw", "warm_sepia"];
                readonly description: "Optional tone when keeping the photograph monochrome.";
            };
            readonly outputFormat: {
                readonly type: "string";
                readonly enum: readonly ["jpeg", "png"];
                readonly description: "Output file format. Default: jpeg.";
            };
            readonly supplement: {
                readonly type: "string";
                readonly description: "Optional concise English restoration note (max 2000 chars, e.g. 'Keep the original sepia mood and storefront sign lettering intact').";
            };
        };
        readonly required: readonly ["imagePath"];
        readonly additionalProperties: false;
    };
}, {
    readonly name: "thup_start_restore";
    readonly description: "Submit a quoted paid Quick Restore job on THUP.AI (deducts purchased credits; failed jobs refund automatically). NEVER call without explicit user approval of the quoted cost.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly quoteToken: {
                readonly type: "string";
                readonly description: "Signed quoteToken returned by thup_quote_restore.";
            };
            readonly acceptedQuoteId: {
                readonly type: "string";
                readonly description: "quoteId returned by thup_quote_restore.";
            };
            readonly userConfirmedCost: {
                readonly type: "boolean";
                readonly description: "Must be true ONLY after the user has explicitly confirmed the credit cost.";
            };
        };
        readonly required: readonly ["quoteToken", "acceptedQuoteId", "userConfirmedCost"];
        readonly additionalProperties: false;
    };
}, {
    readonly name: "thup_get_restore_result";
    readonly description: "Check status of a THUP.AI Quick Restore run (wait >= 5 seconds between polls). When state is 'completed' and saveToPath is provided, downloads the restored 2K/4K image directly to local disk, generates a standalone offline Before/After comparison HTML slider beside it, and opens an inline interactive comparison slider in MCP Apps hosts (e.g., Antigravity / AGY).";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly runId: {
                readonly type: "string";
                readonly description: "runId returned by thup_start_restore.";
            };
            readonly saveToPath: {
                readonly type: "string";
                readonly description: "Optional local file path where the completed restored photo should be saved.";
            };
            readonly originalPath: {
                readonly type: "string";
                readonly description: "Optional path to the original source photo (auto-linked if quoted in this session) used for the local Before/After comparison slider.";
            };
            readonly generateCompareHtml: {
                readonly type: "boolean";
                readonly description: "Generate a standalone zero-dependency <name>-compare.html Before/After slider alongside saveToPath (default: true when originalPath is known).";
            };
        };
        readonly required: readonly ["runId"];
        readonly additionalProperties: false;
    };
    readonly _meta: {
        readonly ui: {
            readonly resourceUri: "ui://thup-ai/compare-preview.html";
        };
        readonly "ui/resourceUri": "ui://thup-ai/compare-preview.html";
    };
}, {
    readonly name: "thup_app_load_compare_images";
    readonly description: "App-only helper called exclusively by the THUP.AI MCP App Before/After slider UI to read session-authorized local original and restored photos without placing image bytes into LLM context.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly originalPath: {
                readonly type: "string";
            };
            readonly restoredPath: {
                readonly type: "string";
            };
        };
        readonly required: readonly ["originalPath", "restoredPath"];
        readonly additionalProperties: false;
    };
    readonly _meta: {
        readonly ui: {
            readonly visibility: readonly ["app"];
        };
    };
}];
export declare class ThupMcpServer {
    private readonly client;
    private readonly authorizedFiles;
    private readonly quoteMeta;
    private readonly runMeta;
    constructor(config?: ThupClientConfig);
    handleRequest(req: JsonRpcRequest): Promise<JsonRpcResponse | null>;
    private dispatchTool;
}
