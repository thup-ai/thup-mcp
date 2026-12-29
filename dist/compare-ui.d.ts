export declare const COMPARE_APP_URI = "ui://thup-ai/compare-preview.html";
export declare const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";
export interface StandaloneCompareHtmlOptions {
    title: string;
    beforeSrc: string;
    afterSrc: string;
    beforeDimensions?: string | null;
    afterDimensions?: string | null;
    imageSize?: string | null;
    denoiseMode?: string | null;
}
/**
 * Option A: Zero-dependency standalone local interactive comparison HTML page.
 * References the original & restored files directly via relative paths (zero Base64 bloat).
 */
export declare function buildStandaloneCompareHtml(opts: StandaloneCompareHtmlOptions): string;
/**
 * Option C: Self-contained SEP-1865 MCP App UI resource (`ui://thup-ai/compare-preview.html`).
 * Renders an inline Before/After drag slider inside MCP Apps hosts (Antigravity/AGY, Claude Desktop, VS Code)
 * by fetching session-authorized local images through the app-only tool `thup_app_load_compare_images`
 * (zero LLM image token overhead).
 */
export declare function buildMcpAppCompareHtml(): string;
