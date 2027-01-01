import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { platform, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "bun:test";

import {
  COMPARE_APP_URI,
  createPkceChallenge,
  formatClientConfig,
  inspectImageBytes,
  MCP_APP_MIME_TYPE,
  PRICING_URL,
  readStoredCredentials,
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
let credsPath: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "thup-mcp-test-"));
  credsPath = join(tempDir, "creds", "credentials.json");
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

test("MCP initialize, tools/list, and free offline thup_inspect_photo work with zero credentials", async () => {
  const photoPath = join(tempDir, "archive-1950.png");
  await writeFile(photoPath, makeMinimalPng(1600, 1200));

  const server = new ThupMcpServer({
    apiKey: "",
    credentialsPath: credsPath,
    autoAuthorize: false,
  });
  const initRes = await server.handleRequest({ id: 1, method: "initialize" });
  const initResult = initRes?.result as {
    serverInfo: { name: string; version: string };
    capabilities: { tools: object; resources: object };
  };
  expect(initResult.serverInfo.name).toBe("@thup-ai/mcp");
  expect(initResult.serverInfo.version).toBe("1.1.0");
  expect(initResult.capabilities.resources).toBeDefined();

  const listRes = await server.handleRequest({ id: 2, method: "tools/list" });
  const tools = (listRes?.result as { tools: { name: string }[] }).tools;
  expect(tools.map((t) => t.name)).toEqual([
    "thup_inspect_photo",
    "thup_create_compare_preview",
    "thup_connect_account",
    "thup_disconnect_account",
    "thup_account_balance",
    "thup_quote_restore",
    "thup_start_restore",
    "thup_get_restore_result",
    "thup_app_load_compare_images",
  ]);

  const resList = await server.handleRequest({ id: 21, method: "resources/list" });
  const resources = (resList?.result as { resources: { uri: string; mimeType: string }[] })
    .resources;
  expect(resources[0]?.uri).toBe(COMPARE_APP_URI);
  expect(resources[0]?.mimeType).toBe(MCP_APP_MIME_TYPE);

  const resRead = await server.handleRequest({
    id: 22,
    method: "resources/read",
    params: { uri: COMPARE_APP_URI },
  });
  const appContent = (
    resRead?.result as { contents: { uri: string; mimeType: string; text: string }[] }
  ).contents[0]!;
  expect(appContent.mimeType).toBe(MCP_APP_MIME_TYPE);
  expect(appContent.text).toContain("ui/initialize");
  expect(appContent.text).toContain("thup_app_load_compare_images");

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

  // Hosted tool with autoAuthorize=false returns actionable AUTH_REQUIRED guidance
  const balRes = await server.handleRequest({
    id: 4,
    method: "tools/call",
    params: { name: "thup_account_balance", arguments: {} },
  });
  const balResult = balRes?.result as { isError?: boolean; content: { text: string }[] };
  expect(balResult.isError).toBe(true);
  expect(balResult.content[0]!.text).toContain("AUTH_REQUIRED");
  expect(balResult.content[0]!.text).toContain(SETTINGS_URL);
});

test("Single-device browser PKCE auto-authorization: opens thup.ai/mcp-authorize, rejects bad state, exchanges codeVerifier, saves 0600 credentials, auto-recovers after 401 disconnect", async () => {
  const issuedCode = `thup_ac_${"C".repeat(43)}`;
  const token1 = `thup_sk_${"A".repeat(43)}`;
  const token2 = `thup_sk_${"B".repeat(43)}`;
  let activeToken = token1;
  let browserOpenCount = 0;
  let lastExpectedChallenge = "";
  let lastExpectedPort = 0;
  let lastExpectedState = "";

  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";

    if (url.endsWith("/v1/restoration/account/mcp-auth/exchange") && method === "POST") {
      // Must never send browser Origin header
      expect(new Headers(init?.headers).get("Origin")).toBeNull();
      const body = JSON.parse(String(init?.body)) as {
        code: string;
        codeVerifier: string;
        state: string;
        callbackPort: number;
      };
      expect(body.code).toBe(issuedCode);
      expect(body.state).toBe(lastExpectedState);
      expect(body.callbackPort).toBe(lastExpectedPort);
      expect(createPkceChallenge(body.codeVerifier)).toBe(lastExpectedChallenge);
      return Response.json({
        accessToken: activeToken,
        device: {
          keyId: "key-1",
          prefix: `${activeToken.slice(0, 14)}...${activeToken.slice(-4)}`,
          deviceName: "Test MacBook",
          createdAt: "2027-01-01T00:00:00.000Z",
        },
      });
    }

    if (url.endsWith("/v1/restoration/account/capabilities") && method === "GET") {
      const auth = new Headers(init?.headers).get("Authorization");
      if (auth !== `Bearer ${activeToken}`) {
        return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
      }
      return Response.json({
        purchasedCredits: { available: 120, reserved: 0 },
      });
    }

    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  const simulatedOpenBrowser = async (authorizeUrl: string) => {
    browserOpenCount += 1;
    const parsed = new URL(authorizeUrl);
    expect(parsed.origin).toBe("https://thup.ai");
    expect(parsed.pathname).toBe("/mcp-authorize");
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256");
    expect(parsed.searchParams.get("verify")).toMatch(/^THUP-[2-9A-Z]{4}$/);

    const port = Number(parsed.searchParams.get("port"));
    const state = parsed.searchParams.get("state")!;
    lastExpectedPort = port;
    lastExpectedState = state;
    lastExpectedChallenge = parsed.searchParams.get("code_challenge")!;

    // Simulate user approving asynchronously after first rejecting a forged state CSRF probe
    setTimeout(() => {
      void (async () => {
        const forgedRes = await fetch(
          `http://127.0.0.1:${port}/callback?code=${encodeURIComponent(issuedCode)}&state=forged_state_1234567890`,
        );
        expect(forgedRes.status).toBe(400);

        const okRes = await fetch(
          `http://127.0.0.1:${port}/callback?code=${encodeURIComponent(issuedCode)}&state=${encodeURIComponent(state)}`,
        );
        expect(okRes.status).toBe(200);
        expect(okRes.headers.get("X-Frame-Options")).toBe("DENY");
        expect(okRes.headers.get("Cache-Control")).toBe("no-store");
        expect(await okRes.text()).toContain("Device authorized");
      })();
    }, 20);
    return true;
  };

  const server = new ThupMcpServer({
    apiKey: "",
    apiOrigin: "https://api.thup.ai",
    webOrigin: "https://thup.ai",
    credentialsPath: credsPath,
    autoAuthorize: true,
    openBrowser: simulatedOpenBrowser,
    fetchImpl: fakeFetch,
  });

  // 1. First cloud call triggers browser single-device authorization automatically and completes seamlessly
  const bal1 = await server.handleRequest({
    id: 100,
    method: "tools/call",
    params: { name: "thup_account_balance", arguments: {} },
  });
  const bal1Data = (bal1?.result as { structuredContent: { availableCredits: number } })
    .structuredContent;
  expect(bal1Data.availableCredits).toBe(12);
  expect(browserOpenCount).toBe(1);

  // Saved credentials are stored with 0600 permissions on Unix
  const stored1 = await readStoredCredentials("https://api.thup.ai", credsPath);
  expect(stored1?.accessToken).toBe(token1);
  expect(stored1?.deviceName).toBe("Test MacBook");
  if (platform() !== "win32") {
    const info = await stat(credsPath);
    expect(info.mode & 0o777).toBe(0o600);
  }

  // 2. Subsequent call reuses saved credentials without opening the browser again
  const bal2 = await server.handleRequest({
    id: 101,
    method: "tools/call",
    params: { name: "thup_account_balance", arguments: {} },
  });
  expect(
    (bal2?.result as { structuredContent: { availableCredits: number } })
      .structuredContent.availableCredits,
  ).toBe(12);
  expect(browserOpenCount).toBe(1);

  // 3. Simulate user disconnecting this device in Settings (token1 -> 401):
  // MCP wipes stale local credentials and automatically re-authorizes with token2!
  activeToken = token2;
  const bal3 = await server.handleRequest({
    id: 102,
    method: "tools/call",
    params: { name: "thup_account_balance", arguments: {} },
  });
  expect(
    (bal3?.result as { structuredContent: { availableCredits: number } })
      .structuredContent.availableCredits,
  ).toBe(12);
  expect(browserOpenCount).toBe(2);
  const stored2 = await readStoredCredentials("https://api.thup.ai", credsPath);
  expect(stored2?.accessToken).toBe(token2);

  // 4. thup_disconnect_account clears local credentials cleanly
  const disc = await server.handleRequest({
    id: 103,
    method: "tools/call",
    params: { name: "thup_disconnect_account", arguments: {} },
  });
  expect(
    (disc?.result as { structuredContent: { disconnectedLocally: boolean } })
      .structuredContent.disconnectedLocally,
  ).toBe(true);
  expect(await readStoredCredentials("https://api.thup.ai", credsPath)).toBeNull();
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
          expiresAt: "2027-01-01T12:00:00.000Z",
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
    credentialsPath: credsPath,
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

  // 4. Fetch completed result, save directly to disk, generate standalone compare HTML & serve MCP App preview
  const dlRes = await server.handleRequest({
    id: 13,
    method: "tools/call",
    params: {
      name: "thup_get_restore_result",
      arguments: { runId: started.runId, saveToPath: outPath },
    },
  });
  const dlResult = dlRes?.result as {
    content: { text: string }[];
    structuredContent: {
      state: string;
      savedPath: string;
      compareHtmlPath: string;
      originalPath: string;
      dimensions: string;
    };
  };
  const saved = JSON.parse(dlResult.content[0]!.text) as typeof dlResult.structuredContent;
  expect(saved.state).toBe("completed");
  expect(saved.dimensions).toBe("4148x3968");
  expect(saved.compareHtmlPath).toBe(join(tempDir, "out/grandpa-4k-compare.html"));
  expect(dlResult.structuredContent.compareHtmlPath).toBe(saved.compareHtmlPath);

  const diskBytes = await readFile(saved.savedPath);
  expect(diskBytes.byteLength).toBe(restoredPng.byteLength);

  const compareHtml = await readFile(saved.compareHtmlPath, "utf8");
  expect(compareHtml).toContain("../grandpa.png");
  expect(compareHtml).toContain("./grandpa-4k.png");
  expect(compareHtml).toContain("Split Slider");

  // 5. App-only helper returns data URLs strictly for session-authorized files
  const appImgRes = await server.handleRequest({
    id: 14,
    method: "tools/call",
    params: {
      name: "thup_app_load_compare_images",
      arguments: { originalPath: srcPath, restoredPath: saved.savedPath },
    },
  });
  const appImgs = (
    appImgRes?.result as {
      structuredContent: { originalDataUrl: string; restoredDataUrl: string };
    }
  ).structuredContent;
  expect(appImgs.originalDataUrl.startsWith("data:image/png;base64,")).toBe(true);
  expect(appImgs.restoredDataUrl.startsWith("data:image/png;base64,")).toBe(true);

  // 6. Unauthorized arbitrary path is strictly rejected
  const blockedRes = await server.handleRequest({
    id: 15,
    method: "tools/call",
    params: {
      name: "thup_app_load_compare_images",
      arguments: { originalPath: "/etc/hosts", restoredPath: saved.savedPath },
    },
  });
  const blocked = blockedRes?.result as { isError?: boolean; content: { text: string }[] };
  expect(blocked.isError).toBe(true);
  expect(blocked.content[0]!.text).toContain("PATH_NOT_AUTHORIZED");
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
    credentialsPath: credsPath,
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

test("formatClientConfig generates zero-key configs for AGY, DSH, Claude Code, Cursor, and Codex", () => {
  const agy = JSON.parse(formatClientConfig("agy")) as {
    mcpServers: Record<string, { command: string; args: string[]; env?: unknown }>;
  };
  expect(agy.mcpServers["thup-ai"]?.command).toBe("npx");
  expect(agy.mcpServers["thup-ai"]?.args).toEqual(["-y", "@thup-ai/mcp"]);
  expect(agy.mcpServers["thup-ai"]?.env).toBeUndefined();

  const cursor = JSON.parse(formatClientConfig("cursor")) as {
    mcpServers: Record<string, { type?: string; env?: unknown }>;
  };
  expect(cursor.mcpServers["thup-ai"]?.type).toBe("stdio");
  expect(cursor.mcpServers["thup-ai"]?.env).toBeUndefined();

  const dsh = formatClientConfig("dsh");
  expect(dsh).toContain("@deepseek-ai/dsh-mcp-client");
  expect(dsh).toContain("serverName: thup-ai");
  expect(dsh).not.toContain("THUP_API_KEY");

  expect(formatClientConfig("claude")).toBe(
    "claude mcp add --scope user thup-ai -- npx -y @thup-ai/mcp",
  );
  expect(formatClientConfig("codex")).toBe(
    "codex mcp add thup-ai -- npx -y @thup-ai/mcp",
  );
});

test("Free Host-Native Mode: thup_create_compare_preview works offline with zero credentials and feeds MCP App slider", async () => {
  const origPath = join(tempDir, "host-orig.png");
  const freeOutPath = join(tempDir, "host-free-restored.png");
  await writeFile(origPath, makeMinimalPng(1024, 768));
  await writeFile(freeOutPath, makeMinimalPng(1536, 1152));

  const server = new ThupMcpServer({
    apiKey: "",
    credentialsPath: credsPath,
    autoAuthorize: false,
  });
  const res = await server.handleRequest({
    id: 30,
    method: "tools/call",
    params: {
      name: "thup_create_compare_preview",
      arguments: {
        originalPath: origPath,
        restoredPath: freeOutPath,
        label: "Antigravity Built-in Free Restore",
      },
    },
  });
  const result = res?.result as {
    isError?: boolean;
    structuredContent: {
      state: string;
      compareHtmlPath: string;
      originalDimensions: string;
      dimensions: string;
    };
  };
  expect(result.isError).toBeUndefined();
  expect(result.structuredContent.state).toBe("completed");
  expect(result.structuredContent.originalDimensions).toBe("1024x768");
  expect(result.structuredContent.dimensions).toBe("1536x1152");

  const html = await readFile(result.structuredContent.compareHtmlPath, "utf8");
  expect(html).toContain("Antigravity Built-in Free Restore");
  expect(html).toContain("./host-orig.png");
  expect(html).toContain("./host-free-restored.png");

  // Authorized for app-only MCP App inline viewer
  const appImg = await server.handleRequest({
    id: 31,
    method: "tools/call",
    params: {
      name: "thup_app_load_compare_images",
      arguments: { originalPath: origPath, restoredPath: freeOutPath },
    },
  });
  const loaded = (
    appImg?.result as { structuredContent: { originalDataUrl: string; restoredDataUrl: string } }
  ).structuredContent;
  expect(loaded.originalDataUrl.startsWith("data:image/png;base64,")).toBe(true);
  expect(loaded.restoredDataUrl.startsWith("data:image/png;base64,")).toBe(true);
});
