import { spawn } from "node:child_process";
import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import {
  chmod,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, hostname, platform } from "node:os";
import { dirname, join } from "node:path";

export const DEFAULT_WEB_ORIGIN = "https://thup.ai";
export const DEFAULT_AUTH_TIMEOUT_MS = 180_000;

const TOKEN_RE = /^thup_sk_[A-Za-z0-9_-]{32,96}$/;
const AUTH_CODE_RE = /^thup_ac_[A-Za-z0-9_-]{32,96}$/;
const VERIFY_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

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

export class ThupAuthError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

function toBase64Url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function constantTimeEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export function createPkceChallenge(codeVerifier: string): string {
  const digest = createHash("sha256").update(codeVerifier, "utf8").digest();
  return toBase64Url(digest);
}

export function generateVerifyCode(): string {
  const bytes = randomBytes(4);
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += VERIFY_ALPHABET[bytes[i]! % VERIFY_ALPHABET.length]!;
  }
  return `THUP-${out}`;
}

export function buildDefaultDeviceName(): string {
  const rawHost = hostname()
    .replace(/\.local$/i, "")
    .replace(/[\u0000-\u001F\u007F<>`"'\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const osLabel =
    platform() === "darwin"
      ? "macOS"
      : platform() === "win32"
        ? "Windows"
        : platform() === "linux"
          ? "Linux"
          : platform();
  const combined = rawHost ? `${rawHost} (${osLabel})` : `Computer (${osLabel})`;
  return combined.slice(0, 64);
}

export function resolveCredentialsPath(customPath?: string): string {
  const explicit =
    customPath?.trim() || process.env.THUP_CREDENTIALS_PATH?.trim();
  if (explicit) return explicit;
  return join(homedir(), ".thup", "credentials.json");
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

export async function readStoredCredentials(
  apiOrigin: string,
  customPath?: string,
): Promise<StoredDeviceCredentials | null> {
  const filePath = resolveCredentialsPath(customPath);
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoredDeviceCredentials>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.accessToken !== "string" ||
      !TOKEN_RE.test(parsed.accessToken) ||
      typeof parsed.apiOrigin !== "string" ||
      normalizeOrigin(parsed.apiOrigin) !== normalizeOrigin(apiOrigin)
    ) {
      return null;
    }
    return {
      version: 1,
      apiOrigin: normalizeOrigin(parsed.apiOrigin),
      accessToken: parsed.accessToken,
      deviceName:
        typeof parsed.deviceName === "string" && parsed.deviceName.trim()
          ? parsed.deviceName.trim()
          : buildDefaultDeviceName(),
      keyId: typeof parsed.keyId === "string" ? parsed.keyId : "",
      prefix: typeof parsed.prefix === "string" ? parsed.prefix : "",
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    };
  } catch {
    return null;
  }
}

export async function writeStoredCredentials(
  creds: StoredDeviceCredentials,
  customPath?: string,
): Promise<string> {
  const filePath = resolveCredentialsPath(customPath);
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (platform() !== "win32") {
    await chmod(dir, 0o700).catch(() => undefined);
  }
  const tmpPath = `${filePath}.tmp-${process.pid}-${randomBytes(6).toString("hex")}`;
  const payload = JSON.stringify(creds, null, 2) + "\n";
  await writeFile(tmpPath, payload, { encoding: "utf8", mode: 0o600 });
  if (platform() !== "win32") {
    await chmod(tmpPath, 0o600).catch(() => undefined);
  }
  await rename(tmpPath, filePath);
  if (platform() !== "win32") {
    await chmod(filePath, 0o600).catch(() => undefined);
  }
  return filePath;
}

export async function clearStoredCredentials(
  customPath?: string,
): Promise<boolean> {
  const filePath = resolveCredentialsPath(customPath);
  try {
    await unlink(filePath);
    return true;
  } catch {
    return false;
  }
}

function isSafeAuthorizeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isHeadlessEnvironment(): boolean {
  if (process.env.THUP_NO_BROWSER === "1") return true;
  if (process.env.CI === "true" && !process.env.DISPLAY && platform() === "linux") {
    return true;
  }
  if (
    platform() === "linux" &&
    !process.env.DISPLAY &&
    !process.env.WAYLAND_DISPLAY
  ) {
    return true;
  }
  return false;
}

/**
 * Safely open an external authorization URL in the user's default browser
 * using `shell: false` (zero shell metacharacter injection surface).
 */
export async function openUrlInDefaultBrowser(url: string): Promise<boolean> {
  if (!isSafeAuthorizeUrl(url) || isHeadlessEnvironment()) {
    return false;
  }
  return new Promise<boolean>((resolveOpen) => {
    try {
      const os = platform();
      const child =
        os === "darwin"
          ? spawn("open", [url], {
              stdio: "ignore",
              detached: true,
              shell: false,
            })
          : os === "win32"
            ? spawn("rundll32", ["url.dll,FileProtocolHandler", url], {
                stdio: "ignore",
                detached: true,
                shell: false,
              })
            : spawn("xdg-open", [url], {
                stdio: "ignore",
                detached: true,
                shell: false,
              });
      let settled = false;
      child.once("error", () => {
        if (!settled) {
          settled = true;
          resolveOpen(false);
        }
      });
      child.once("spawn", () => {
        child.unref();
        if (!settled) {
          settled = true;
          resolveOpen(true);
        }
      });
    } catch {
      resolveOpen(false);
    }
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderCallbackPage(
  res: ServerResponse,
  statusCode: number,
  title: string,
  body: string,
): void {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — THUP.AI</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #faf0e6; color: #191919; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 24px; }
  @media (prefers-color-scheme: dark) { body { background: #161616; color: #f4efe8; } .card { background: #1f1f1f; border-color: rgba(255,255,255,0.14); } p { color: #c7c0b8; } }
  .card { max-width: 440px; width: 100%; background: #fff9f2; border: 1px solid rgba(25,25,25,0.14); border-top: 2px solid #87bab2; border-radius: 6px; padding: 28px 24px; box-sizing: border-box; }
  .brand { font-weight: 900; font-style: italic; font-size: 18px; letter-spacing: -0.03em; margin-bottom: 14px; }
  h1 { margin: 0 0 10px; font-size: 20px; line-height: 1.3; }
  p { margin: 0; font-size: 14px; line-height: 1.6; color: #45413c; }
</style>
</head>
<body>
  <main class="card">
    <div class="brand">THUP.AI</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(body)}</p>
  </main>
</body>
</html>`;
  res.writeHead(statusCode, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.end(html);
}

const inFlightByOrigin = new Map<string, Promise<StoredDeviceCredentials>>();

/**
 * Run the single-device PKCE S256 browser authorization flow:
 * 1. Binds an ephemeral HTTP callback listener strictly on `127.0.0.1` (random port).
 * 2. Opens `https://thup.ai/mcp-authorize?port=...&state=...&code_challenge=...&verify=...&device=...`.
 * 3. Receives the 60s single-use code, exchanges it directly with `api.thup.ai` using `codeVerifier`,
 *    persists the single-device token with `0600` permissions, and shuts down the listener immediately.
 */
export function authorizeDeviceInBrowser(
  options: BrowserAuthOptions,
): Promise<StoredDeviceCredentials> {
  const apiOrigin = normalizeOrigin(options.apiOrigin);
  const key = `${apiOrigin}::${resolveCredentialsPath(options.credentialsPath)}`;
  const existing = inFlightByOrigin.get(key);
  if (existing) return existing;

  const task = runBrowserAuthorization({ ...options, apiOrigin }).finally(() => {
    inFlightByOrigin.delete(key);
  });
  inFlightByOrigin.set(key, task);
  return task;
}

async function runBrowserAuthorization(
  options: BrowserAuthOptions & { apiOrigin: string },
): Promise<StoredDeviceCredentials> {
  const webOrigin = normalizeOrigin(
    options.webOrigin ?? process.env.THUP_WEB_ORIGIN ?? DEFAULT_WEB_ORIGIN,
  );
  const fetchImpl = options.fetchImpl ?? fetch;
  const openBrowser = options.openBrowser ?? openUrlInDefaultBrowser;
  const timeoutMs = Math.max(5_000, options.timeoutMs ?? DEFAULT_AUTH_TIMEOUT_MS);

  const codeVerifier = toBase64Url(randomBytes(32));
  const codeChallenge = createPkceChallenge(codeVerifier);
  const state = toBase64Url(randomBytes(24));
  const verifyCode = generateVerifyCode();
  const deviceName = (options.deviceName?.trim() || buildDefaultDeviceName()).slice(
    0,
    64,
  );

  let server: Server | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let settled = false;
  let callbackPort = 0;
  let authorizeUrl = "";

  const cleanup = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (server) {
      const s = server;
      server = null;
      try {
        s.close();
      } catch {
        // Ignore close errors.
      }
    }
  };

  return new Promise<StoredDeviceCredentials>((resolveAuth, rejectAuth) => {
    const finishOk = (creds: StoredDeviceCredentials) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolveAuth(creds);
    };
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      rejectAuth(err);
    };

    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      void (async () => {
        try {
          if (req.method !== "GET" || !req.url) {
            renderCallbackPage(res, 405, "Method not allowed", "Invalid callback request.");
            return;
          }
          const reqUrl = new URL(req.url, `http://127.0.0.1:${callbackPort}`);
          if (reqUrl.pathname !== "/callback") {
            renderCallbackPage(res, 404, "Not found", "Invalid callback path.");
            return;
          }

          const returnedState = (reqUrl.searchParams.get("state") ?? "").trim();
          if (!returnedState || !constantTimeEquals(returnedState, state)) {
            renderCallbackPage(
              res,
              400,
              "Invalid authorization state",
              "The callback state did not match. Please restart authorization from your AI tool.",
            );
            return;
          }

          const errParam = (reqUrl.searchParams.get("error") ?? "").trim();
          if (errParam) {
            renderCallbackPage(
              res,
              200,
              "Authorization cancelled",
              "No device was connected. You can close this tab and return to your AI tool.",
            );
            finishErr(
              new ThupAuthError(
                "AUTH_CANCELLED",
                401,
                "Device authorization was cancelled in the browser.",
              ),
            );
            return;
          }

          const code = (reqUrl.searchParams.get("code") ?? "").trim();
          if (!AUTH_CODE_RE.test(code)) {
            renderCallbackPage(
              res,
              400,
              "Invalid authorization code",
              "The one-time code was missing or malformed. Please retry from your AI tool.",
            );
            return;
          }

          // Exchange the 60s single-use code + PKCE verifier directly with api.thup.ai
          const exRes = await fetchImpl(
            `${options.apiOrigin}/v1/restoration/account/mcp-auth/exchange`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                code,
                codeVerifier,
                state,
                callbackPort,
              }),
            },
          );
          const exJson = (await exRes.json().catch(() => ({}))) as {
            accessToken?: string;
            device?: {
              keyId?: string;
              prefix?: string;
              deviceName?: string;
              createdAt?: string;
            };
            error?: string;
          };

          if (
            !exRes.ok ||
            typeof exJson.accessToken !== "string" ||
            !TOKEN_RE.test(exJson.accessToken)
          ) {
            const errCode = exJson.error ?? `HTTP_${exRes.status}`;
            renderCallbackPage(
              res,
              400,
              "Could not finish authorization",
              `THUP.AI rejected the one-time authorization code (${errCode}). Please retry from your AI tool.`,
            );
            finishErr(
              new ThupAuthError(
                errCode,
                exRes.status || 401,
                `THUP.AI authorization exchange failed (${errCode}).`,
              ),
            );
            return;
          }

          const creds: StoredDeviceCredentials = {
            version: 1,
            apiOrigin: options.apiOrigin,
            accessToken: exJson.accessToken,
            deviceName: exJson.device?.deviceName?.trim() || deviceName,
            keyId: exJson.device?.keyId ?? "",
            prefix: exJson.device?.prefix ?? "",
            createdAt: exJson.device?.createdAt ?? new Date().toISOString(),
            savedAt: new Date().toISOString(),
          };
          await writeStoredCredentials(creds, options.credentialsPath);

          renderCallbackPage(
            res,
            200,
            "Device authorized",
            "This computer is now connected to THUP.AI. You can close this tab and return to your AI tool.",
          );
          finishOk(creds);
        } catch (err) {
          renderCallbackPage(
            res,
            500,
            "Authorization error",
            "An unexpected local error occurred while completing authorization. Please retry.",
          );
          finishErr(
            err instanceof Error
              ? err
              : new ThupAuthError("AUTH_FAILED", 500, String(err)),
          );
        }
      })();
    });

    server.once("error", (err) => {
      finishErr(
        new ThupAuthError(
          "AUTH_CALLBACK_BIND_FAILED",
          500,
          `Could not start local authorization callback server on 127.0.0.1: ${err.message}`,
        ),
      );
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server?.address() as AddressInfo | null;
      if (!addr || !Number.isInteger(addr.port) || addr.port < 1024) {
        finishErr(
          new ThupAuthError(
            "AUTH_CALLBACK_BIND_FAILED",
            500,
            "Could not allocate an ephemeral loopback port on 127.0.0.1.",
          ),
        );
        return;
      }
      callbackPort = addr.port;
      server?.unref();

      const params = new URLSearchParams({
        port: String(callbackPort),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        verify: verifyCode,
        device: deviceName,
      });
      authorizeUrl = `${webOrigin}/mcp-authorize?${params.toString()}`;

      options.onAuthorizeUrl?.({
        authorizeUrl,
        verifyCode,
        deviceName,
        callbackPort,
      });

      timer = setTimeout(() => {
        finishErr(
          new ThupAuthError(
            "AUTH_TIMEOUT",
            408,
            `Timed out waiting for browser authorization. Open this link to authorize "${deviceName}" (verification code: ${verifyCode}): ${authorizeUrl}`,
            { authorizeUrl, verifyCode, deviceName },
          ),
        );
      }, timeoutMs);
      timer.unref?.();

      void Promise.resolve(openBrowser(authorizeUrl)).then((opened) => {
        if (!opened && !settled) {
          finishErr(
            new ThupAuthError(
              "AUTH_BROWSER_UNAVAILABLE",
              401,
              `Could not open a browser automatically on this machine. Run "npx -y @thup-ai/mcp login" on a desktop session, or open the authorization page in your browser while waiting (verification code: ${verifyCode}).`,
              { authorizeUrl, verifyCode, deviceName },
            ),
          );
        }
      });
    });
  });
}
