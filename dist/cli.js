#!/usr/bin/env node
import { createInterface } from "node:readline";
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
  npx -y @thup-ai/mcp config [client] Print ready-to-paste config for:
                                      agy | claude | cursor | codex | dsh

Examples:
  npx -y @thup-ai/mcp config agy      Antigravity (~/.gemini/config/mcp_config.json)
  npx -y @thup-ai/mcp config dsh      DeepSeek Harness (~/.dsh/profiles/<profile>/cordis.patch.yml)
  npx -y @thup-ai/mcp config cursor   Cursor (.cursor/mcp.json)
  npx -y @thup-ai/mcp config claude   Claude Code CLI command
  npx -y @thup-ai/mcp config codex    Codex CLI command

Environment:
  THUP_API_KEY       Personal API key (thup_sk_...) from https://thup.ai/en/dashboard/settings
                     Optional for local free tool (thup_inspect_photo).
  THUP_API_ORIGIN    Optional API base override (default: https://api.thup.ai)
`);
    process.exit(0);
}
if (arg === "config") {
    console.log(formatClientConfig(subArg));
    process.exit(0);
}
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
