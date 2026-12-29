export declare const DEFAULT_API_ORIGIN = "https://api.thup.ai";
export declare const PRICING_URL = "https://thup.ai/en/pricing";
export declare const SETTINGS_URL = "https://thup.ai/en/dashboard/settings";
export declare const QUICK_OPERATIONS: readonly ["denoise", "damage_cleanup", "clarity", "color_correction", "colorize", "lighting_glare", "descreen", "dehaze"];
export type QuickOperation = (typeof QUICK_OPERATIONS)[number];
export type DenoiseMode = "auto" | "light" | "strong";
export type ImageSize = "1K" | "2K" | "4K";
export type OutputFormat = "jpeg" | "png";
export type ColorizeStyle = "natural" | "warm_vintage" | "soft_pastel";
export type MonochromeTone = "clean_bw" | "warm_sepia";
export interface ThupClientConfig {
    apiKey?: string;
    apiOrigin?: string;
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
export declare class ThupApiError extends Error {
    code: string;
    status: number;
    extra?: Record<string, unknown> | undefined;
    constructor(code: string, status: number, message: string, extra?: Record<string, unknown> | undefined);
}
/** Convert THUP internal 0.1-credit units into user-facing decimal credits. */
export declare function unitsToCredits(units: number): number;
export declare class ThupQuickRestoreClient {
    private readonly apiOrigin;
    private readonly apiKey;
    private readonly fetchImpl;
    constructor(config?: ThupClientConfig);
    private requireKey;
    private requestJson;
    getAccountBalance(): Promise<{
        availableCredits: number;
        reservedCredits: number;
        pricing: {
            "1K_or_2K_credits": number;
            "4K_credits": number;
        };
        pricingUrl: string;
        notes: string;
    }>;
    quoteRestore(params: QuoteRestoreParams): Promise<{
        status: string;
        confirmationRequired: boolean;
        sourceId: string;
        inputDimensions: string;
        outputDimensions: string;
        imageSize: ImageSize;
        operations: ("denoise" | "damage_cleanup" | "clarity" | "color_correction" | "colorize" | "lighting_glare" | "descreen" | "dehaze")[];
        denoiseMode: string;
        creditCost: number;
        quoteId: string;
        quoteToken: string;
        expiresAt: string;
        nextStep: string;
    }>;
    startRestore(params: StartRestoreParams): Promise<{
        runId: string;
        state: string;
        generationTaskId: string | null;
        pollIntervalSeconds: number;
        nextStep: string;
    }>;
    getRestoreResult(params: GetRestoreResultParams): Promise<{
        runId: string;
        state: string;
        errorCode: string | null;
        pollIntervalSeconds: number | null;
        generationTaskId?: undefined;
        outputSize?: undefined;
        outputFormat?: undefined;
        nextStep?: undefined;
        savedPath?: undefined;
        bytes?: undefined;
        dimensions?: undefined;
        contentType?: undefined;
    } | {
        runId: string;
        state: string;
        generationTaskId: string;
        outputSize: string | null;
        outputFormat: string | null;
        nextStep: string;
        errorCode?: undefined;
        pollIntervalSeconds?: undefined;
        savedPath?: undefined;
        bytes?: undefined;
        dimensions?: undefined;
        contentType?: undefined;
    } | {
        runId: string;
        state: string;
        savedPath: string;
        bytes: number;
        dimensions: string | null;
        contentType: string;
        errorCode?: undefined;
        pollIntervalSeconds?: undefined;
        generationTaskId?: undefined;
        outputSize?: undefined;
        outputFormat?: undefined;
        nextStep?: undefined;
    }>;
}
