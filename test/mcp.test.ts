import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "bun:test";

import {
  formatClientConfig,
  inspectImageBytes,
  PRICING_URL,
  SETTINGS_URL,
  ThupMcpServer,
  unitsToCredits,
} from "../src/index.js";

/** Build a valid minimal 1280x960 PNG header buffer (IHDR chunk). */
function makeMinimalPng(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(33);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  buf[24] = 8;
  buf[25] = 2;
  return buf;
}

let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "thup-mcp-test-"));
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test("inspectImageBytes parses PNG dimensions & aspect ratio locally with zero deps", () => {
  const info = inspectImageBytes(makeMinimalPng(2048, 1536));
  expect(info.mime).toBe("image/png");
  expect(info.width).toBe(2048);
  expect(info.height).toBe(1536);
  expect(info.aspectRatio).toBe("4:3");
  expect(unitsToCredits(40)).toBe(4);
  expect(unitsToCredits(25)).toBe(2.5);
});

test("MCP initialize, tools/list, and free offline thup_inspect_photo work without THUP_API_KEY", async () => {
  const photoPath = join(tempDir, "archive-1950.png");
  await writeFile(photoPath, makeMinimalPng(1600, 1200));

  const server = new ThupMcpServer({ apiKey: "" });
  const initRes = await server.handleRequest({ id: 1, method: "initialize" });
  expect((initRes?.result as { serverInfo: { name: string } }).serverInfo.name).toBe(
    "@thup-ai/mcp",
  );

  const listRes = await server.handleRequest({ id: 2, method: "tools/list" });
  const tools = (listRes?.result as { tools: { name: string }[] }).tools;
  expect(tools.map((t) => t.name)).toEqual([
    "thup_inspect_photo",
    "thup_account_balance",
    "thup_quote_restore",
    "thup_start_restore",
    "thup_get_restore_result",
  ]);

  const inspectRes = await server.handleRequest({
    id: 3,
    method: "tools/call",
    params: { name: "thup_inspect_photo", arguments: { imagePath: photoPath } },
  });
  const text = (inspectRes?.result as { content: { text: string }[] }).content[0]!.text;
  const parsed = JSON.parse(text) as {
    width: number;
    height: number;
    recommendation: { imageSize: string; denoiseMode: string };
    clientGuidedInterview: {
      mode: string;
      serverLlmCost: number;
      maxRounds: number;
      nativePopupTools: { agy: string; claudeCode: string; dsh: string };
      rounds: { round: number }[];
    };
  };
  expect(parsed.width).toBe(1600);
  expect(parsed.height).toBe(1200);
  expect(parsed.recommendation.imageSize).toBe("4K");
  expect(parsed.recommendation.denoiseMode).toBe("auto");
  expect(parsed.clientGuidedInterview.mode).toBe("client_llm_adaptive_qa");
  expect(parsed.clientGuidedInterview.serverLlmCost).toBe(0);
  expect(parsed.clientGuidedInterview.maxRounds).toBe(3);
  expect(parsed.clientGuidedInterview.nativePopupTools.agy).toBe("ask_question");
  expect(parsed.clientGuidedInterview.nativePopupTools.claudeCode).toBe("AskUserQuestion");
  expect(parsed.clientGuidedInterview.rounds.map((r) => r.round)).toEqual([1, 2, 3]);

  // Hosted tool without key returns actionable SETTINGS_URL guidance
  const balRes = await server.handleRequest({
    id: 4,
    method: "tools/call",
    params: { name: "thup_account_balance", arguments: {} },
  });
  const balResult = balRes?.result as { isError?: boolean; content: { text: string }[] };
  expect(balResult.isError).toBe(true);
  expect(balResult.content[0]!.text).toContain(SETTINGS_URL);
});

test("Full paid Quick Restore flow: quote -> explicit confirmation guard -> start -> download to disk", async () => {
  const srcPath = join(tempDir, "grandpa.png");
  const outPath = join(tempDir, "out/grandpa-4k.png");
  const srcPng = makeMinimalPng(2048, 1959);
  const restoredPng = makeMinimalPng(4148, 3968);
  await writeFile(srcPath, srcPng);

  const calls: string[] = [];
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    calls.push(`${method} ${new URL(url).pathname}`);
    expect((new Headers(init?.headers)).get("Authorization")).toBe(
      "Bearer thup_sk_testkey_123456789012345678901234567890",
    );

    if (url.endsWith("/v1/restoration/uploads") && method === "POST") {
      return Response.json({ id: "11111111-1111-4111-8111-111111111111" }, { status: 201 });
    }
    if (url.endsWith("/v1/restoration/quotes") && method === "POST") {
      const body = JSON.parse(String(init?.body)) as { serviceKind: string; imageSize: string };
      expect(body.serviceKind).toBe("paid_manual");
      expect(body.imageSize).toBe("4K");
      return Response.json({
        quote: {
          quoteId: "22222222-2222-4222-8222-222222222222",
          outputWidth: 4148,
          outputHeight: 3968,
          imageCredits: 40,
          totalReservedCredits: 40,
          expiresAt: "2026-12-29T12:00:00.000Z",
        },
        quoteToken: "v2.payload.sig",
      });
    }
    if (url.endsWith("/v1/restoration/runs") && method === "POST") {
      const body = JSON.parse(String(init?.body)) as { serviceKind: string; acceptedQuoteId: string };
      expect(body.serviceKind).toBe("paid_manual");
      expect(body.acceptedQuoteId).toBe("22222222-2222-4222-8222-222222222222");
      return Response.json(
        {
          id: "33333333-3333-4333-8333-333333333333",
          state: "queued",
          generationTaskId: null,
        },
        { status: 202 },
      );
    }
    if (url.endsWith("/v1/restoration/runs/33333333-3333-4333-8333-333333333333")) {
      return Response.json({
        id: "33333333-3333-4333-8333-333333333333",
        state: "completed",
        generationTaskId: "44444444-4444-4444-8444-444444444444",
        outputSize: "4K",
        outputFormat: "png",
      });
    }
    if (url.endsWith("/v1/restoration/tasks/44444444-4444-4444-8444-444444444444/result")) {
      return new Response(restoredPng, {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  const server = new ThupMcpServer({
    apiKey: "thup_sk_testkey_123456789012345678901234567890",
    apiOrigin: "https://api.thup.ai",
    fetchImpl: fakeFetch,
  });

  // 1. Quote
  const qRes = await server.handleRequest({
    id: 10,
    method: "tools/call",
    params: {
      name: "thup_quote_restore",
      arguments: {
        imagePath: srcPath,
        imageSize: "4K",
        operations: ["denoise", "damage_cleanup", "colorize"],
        denoiseMode: "auto",
      },
    },
  });
  const quote = JSON.parse(
    (qRes?.result as { content: { text: string }[] }).content[0]!.text,
  ) as { creditCost: number; quoteToken: string; quoteId: string };
  expect(quote.creditCost).toBe(4);

  // 2. Refuse start without explicit userConfirmedCost: true
  const unconfirmed = await server.handleRequest({
    id: 11,
    method: "tools/call",
    params: {
      name: "thup_start_restore",
      arguments: {
        quoteToken: quote.quoteToken,
        acceptedQuoteId: quote.quoteId,
        userConfirmedCost: false,
      },
    },
  });
  expect((unconfirmed?.result as { isError?: boolean }).isError).toBe(true);
  expect(calls).not.toContain("POST /v1/restoration/runs");

  // 3. Start after explicit user confirmation
  const startRes = await server.handleRequest({
    id: 12,
    method: "tools/call",
    params: {
      name: "thup_start_restore",
      arguments: {
        quoteToken: quote.quoteToken,
        acceptedQuoteId: quote.quoteId,
        userConfirmedCost: true,
      },
    },
  });
  const started = JSON.parse(
    (startRes?.result as { content: { text: string }[] }).content[0]!.text,
  ) as { runId: string; pollIntervalSeconds: number };
  expect(started.runId).toBe("33333333-3333-4333-8333-333333333333");
  expect(started.pollIntervalSeconds).toBe(5);

  // 4. Fetch completed result and save directly to disk
  const dlRes = await server.handleRequest({
    id: 13,
    method: "tools/call",
    params: {
      name: "thup_get_restore_result",
      arguments: { runId: started.runId, saveToPath: outPath },
    },
  });
  const saved = JSON.parse(
    (dlRes?.result as { content: { text: string }[] }).content[0]!.text,
  ) as { state: string; savedPath: string; dimensions: string };
  expect(saved.state).toBe("completed");
  expect(saved.dimensions).toBe("4148x3968");
  const diskBytes = await readFile(saved.savedPath);
  expect(diskBytes.byteLength).toBe(restoredPng.byteLength);
});

test("OUT_OF_CREDITS surfaces pricing URL cleanly", async () => {
  const srcPath = join(tempDir, "low-bal.png");
  await writeFile(srcPath, makeMinimalPng(1200, 900));

  const fakeFetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/uploads")) {
      return Response.json({ id: "11111111-1111-4111-8111-111111111111" }, { status: 201 });
    }
    return Response.json({ error: "INSUFFICIENT_PURCHASED_CREDITS" }, { status: 409 });
  }) as typeof fetch;

  const server = new ThupMcpServer({
    apiKey: "thup_sk_testkey_123456789012345678901234567890",
    fetchImpl: fakeFetch,
  });
  const res = await server.handleRequest({
    id: 20,
    method: "tools/call",
    params: { name: "thup_quote_restore", arguments: { imagePath: srcPath } },
  });
  const out = res?.result as { isError?: boolean; content: { text: string }[] };
  expect(out.isError).toBe(true);
  expect(out.content[0]!.text).toContain("OUT_OF_CREDITS");
  expect(out.content[0]!.text).toContain(PRICING_URL);
});

test("formatClientConfig generates valid configs for AGY, DSH, Claude Code, Cursor, and Codex", () => {
  const agy = JSON.parse(formatClientConfig("agy")) as {
    mcpServers: Record<string, { command: string; args: string[] }>;
  };
  expect(agy.mcpServers["thup-ai"]?.command).toBe("npx");
  expect(agy.mcpServers["thup-ai"]?.args).toEqual(["-y", "@thup-ai/mcp"]);

  const cursor = JSON.parse(formatClientConfig("cursor")) as {
    mcpServers: Record<string, { type?: string }>;
  };
  expect(cursor.mcpServers["thup-ai"]?.type).toBe("stdio");

  const dsh = formatClientConfig("dsh");
  expect(dsh).toContain("@deepseek-ai/dsh-mcp-client");
  expect(dsh).toContain("serverName: thup-ai");
  expect(dsh).toContain("THUP_API_KEY: !!js 'process.env.THUP_API_KEY'");

  expect(formatClientConfig("claude")).toContain("claude mcp add");
  expect(formatClientConfig("codex")).toContain("codex mcp add");
});
