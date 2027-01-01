export declare const DEFAULT_WEB_ORIGIN = "https://thup.ai";
export declare const DEFAULT_AUTH_TIMEOUT_MS = 180000;
export interface StoredDeviceCredentials {
    version: 1;
    apiOrigin: string;
    accessToken: string;
    deviceName: string;
    keyId: string;
    prefix: string;
    createdAt: string;
    savedAt: string;
}
export interface BrowserAuthOptions {
    apiOrigin: string;
    webOrigin?: string;
    credentialsPath?: string;
    deviceName?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    /** Override browser opener (useful in tests or custom hosts). Return false if browser cannot be opened. */
    openBrowser?: (url: string) => boolean | Promise<boolean>;
    /** Optional hook notified as soon as the local callback listener is ready with the authorize URL. */
    onAuthorizeUrl?: (info: {
        authorizeUrl: string;
        verifyCode: string;
        deviceName: string;
        callbackPort: number;
    }) => void;
}
export declare class ThupAuthError extends Error {
    code: string;
    status: number;
    extra?: Record<string, unknown> | undefined;
    constructor(code: string, status: number, message: string, extra?: Record<string, unknown> | undefined);
}
export declare function createPkceChallenge(codeVerifier: string): string;
export declare function generateVerifyCode(): string;
export declare function buildDefaultDeviceName(): string;
export declare function resolveCredentialsPath(customPath?: string): string;
export declare function readStoredCredentials(apiOrigin: string, customPath?: string): Promise<StoredDeviceCredentials | null>;
export declare function writeStoredCredentials(creds: StoredDeviceCredentials, customPath?: string): Promise<string>;
export declare function clearStoredCredentials(customPath?: string): Promise<boolean>;
export declare function isHeadlessEnvironment(): boolean;
/**
 * Safely open an external authorization URL in the user's default browser
 * using `shell: false` (zero shell metacharacter injection surface).
 */
export declare function openUrlInDefaultBrowser(url: string): Promise<boolean>;
/**
 * Run the single-device PKCE S256 browser authorization flow:
 * 1. Binds an ephemeral HTTP callback listener strictly on `127.0.0.1` (random port).
 * 2. Opens `https://thup.ai/mcp-authorize?port=...&state=...&code_challenge=...&verify=...&device=...`.
 * 3. Receives the 60s single-use code, exchanges it directly with `api.thup.ai` using `codeVerifier`,
 *    persists the single-device token with `0600` permissions, and shuts down the listener immediately.
 */
export declare function authorizeDeviceInBrowser(options: BrowserAuthOptions): Promise<StoredDeviceCredentials>;
