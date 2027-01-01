#!/usr/bin/env node
import { createInterface } from "node:readline";
import { ThupQuickRestoreClient } from "./client.js";
import { formatClientConfig, SERVER_NAME, SERVER_VERSION, ThupMcpServer, } from "./server.js";
const arg = process.argv[2];
const subArg = process.argv[3];
if (arg === "--version" || arg === "-v") {
    console.log(`${SERVER_NAME} ${SERVER_VERSION}`);
    process.exit(0);
}
if (arg === "--help" || arg === "-h") {
    console.log(`${SERVER_NAME} ${SERVER_VERSION} — THUP.AI Quick Restore MCP Server

Usage:
  npx -y @thup-ai/mcp                 Start stdio MCP server (AGY, Claude Code, Cursor, Codex, DSH)
  npx -y @thup-ai/mcp login           Open thup.ai in your browser to authorize this single device
  npx -y @thup-ai/mcp status          Show local single-device authorization status
  npx -y @thup-ai/mcp logout          Remove saved local authorization on this computer
  npx -y @thup-ai/mcp config [client] Print ready-to-paste zero-key config for:
                                      agy | claude | cursor | codex | dsh

Examples:
  npx -y @thup-ai/mcp config agy      Antigravity (~/.gemini/config/mcp_config.json)
  npx -y @thup-ai/mcp config dsh      DeepSeek Harness (~/.dsh/profiles/<profile>/cordis.patch.yml)
  npx -y @thup-ai/mcp config cursor   Cursor (.cursor/mcp.json)
  npx -y @thup-ai/mcp config claude   Claude Code CLI command
  npx -y @thup-ai/mcp config codex    Codex CLI command

Notes:
  - Free Host-Native Mode (thup_inspect_photo + thup_create_compare_preview) works offline with no login.
  - First cloud 2K/4K restore automatically opens thup.ai in your browser to authorize 1 device.
  - Disconnect anytime in https://thup.ai/en/dashboard/settings#settings-api-key
`);
    process.exit(0);
}
if (arg === "config") {
    console.log(formatClientConfig(subArg));
    process.exit(0);
}
if (arg === "login") {
    const client = new ThupQuickRestoreClient({
        onAuthorizeUrl: ({ authorizeUrl, verifyCode, deviceName }) => {
            console.log(`Opening THUP.AI in your browser to authorize "${deviceName}"...`);
            console.log(`Verification code: ${verifyCode}`);
            console.log(`If your browser did not open, visit:\n${authorizeUrl}\n`);
        },
    });
    client
        .connectDevice({ forceReauthorize: subArg === "--force" })
        .then((res) => {
        console.log(res.status === "already_connected"
            ? `Already authorized on this computer (${res.deviceName}). Pass --force to re-authorize.`
            : `Authorized "${res.deviceName}". All MCP clients on this computer now share this connection.`);
        process.exit(0);
    })
        .catch((err) => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    });
}
else if (arg === "logout") {
    const client = new ThupQuickRestoreClient();
    client
        .disconnectDevice()
        .then((res) => {
        console.log(res.note);
        process.exit(0);
    })
        .catch((err) => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    });
}
else if (arg === "status") {
    const client = new ThupQuickRestoreClient();
    client
        .getConnectionStatus()
        .then((res) => {
        console.log(JSON.stringify(res, null, 2));
        process.exit(0);
    })
        .catch((err) => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
    });
}
else {
    const server = new ThupMcpServer();
    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    rl.on("line", (line) => {
        const trimmed = line.trim();
        if (!trimmed)
            return;
        void (async () => {
            try {
                const req = JSON.parse(trimmed);
                const res = await server.handleRequest(req);
                if (res) {
                    process.stdout.write(JSON.stringify(res) + "\n");
                }
            }
            catch {
                process.stdout.write(JSON.stringify({
                    jsonrpc: "2.0",
                    id: null,
                    error: { code: -32700, message: "Parse error" },
                }) + "\n");
            }
        })();
    });
}
