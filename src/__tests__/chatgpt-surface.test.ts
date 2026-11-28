import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createServer } from "../server.js";
import { buildApp } from "../app.js";
import { ENDPOINTS } from "../data/endpoints.js";
import {
  ACCOUNT_BALANCE_TOOL,
  CONFIRM_SPEND_ARG,
  EXCLUDED_FROM_ENDPOINT_SURFACE,
  createEndpointServer,
  endpointTools,
} from "../endpoint-surface.js";
import { surfaceShape } from "./fixtures/mcp-surface-shape.js";
import type { ApiContext } from "../context.js";

/**
 * The /chatgpt surface: one tool per endpoint, for the ChatGPT plugin
 * directory, whose rule 6.2b refuses a discovery tool plus a generic executor.
 * It is additive: /mcp keeps its seven tools exactly as connected clients know
 * them, which the golden pin below guards.
 */

const ANON: ApiContext = { apiKey: "", baseUrl: "https://www.socialcrawl.dev" };

async function connectInMemory(server: ReturnType<typeof createServer>) {
  const client = new Client({ name: "surface-test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe("/mcp stays exactly as connected clients know it", () => {
  it("keeps every tool name, argument, required field and annotation of 28/11/2026", async () => {
    const golden = JSON.parse(readFileSync(new URL("./fixtures/mcp-surface-golden.json", import.meta.url), "utf8"));
    const client = await connectInMemory(createServer(ANON, { legacyTools: false }));
    const { tools } = await client.listTools();
    expect(surfaceShape(tools)).toEqual(golden);
    await client.close();
  });
});

describe("endpointTools: one tool per endpoint", () => {
  const tools = endpointTools();
  const byKey = (method: string, id: string) =>
    tools.find((t) => t.endpoint.method === method && `${t.endpoint.platform}/${t.endpoint.resource}` === id);

  it("has a tool for every bundled endpoint except the generic job runner", () => {
    expect(EXCLUDED_FROM_ENDPOINT_SURFACE.has("POST prism/jobs")).toBe(true);
    expect(tools).toHaveLength(ENDPOINTS.length - EXCLUDED_FROM_ENDPOINT_SURFACE.size);
    expect(byKey("POST", "prism/jobs")).toBeUndefined();
  });

  it("gives every tool a unique, verb-first name of at most 64 characters", () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^(get|search|run|create|update|delete)_[a-z0-9_]{1,57}$/);
    expect(names).not.toContain(ACCOUNT_BALANCE_TOOL);
  });

  it("names tools from the platform and resource", () => {
    expect(byKey("GET", "tiktok/profile")?.name).toBe("get_tiktok_profile");
    expect(byKey("GET", "youtube/search")?.name).toBe("search_youtube");
    expect(byKey("GET", "reddit/search/comments")?.name).toBe("search_reddit_comments");
    expect(byKey("GET", "web/monitors")?.name).toBe("get_web_monitors");
    expect(byKey("GET", "web/monitors/{monitor_id}")?.name).toBe("get_web_monitors_by_monitor_id");
    expect(byKey("POST", "web/monitors")?.name).toBe("create_web_monitors");
    expect(byKey("PATCH", "web/monitors/{monitor_id}")?.name).toBe("update_web_monitors_by_monitor_id");
    expect(byKey("DELETE", "web/monitors/{monitor_id}")?.name).toBe("delete_web_monitors_by_monitor_id");
    expect(byKey("POST", "web/crawl")?.name).toBe("run_web_crawl");
  });

  it("describes each tool with its cost and limits the length", () => {
    for (const t of tools) {
      expect(t.description.length, t.name).toBeGreaterThan(20);
      expect(t.description.length, t.name).toBeLessThanOrEqual(500);
      expect(t.description, t.name).toMatch(/credit/);
    }
  });

  it("sets the three annotations OpenAI requires as explicit booleans, by what the call does", () => {
    for (const t of tools) {
      for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint"] as const) {
        expect(typeof t.annotations[hint], `${t.name} ${hint}`).toBe("boolean");
      }
      if (t.endpoint.method === "GET") {
        expect(t.annotations.readOnlyHint, t.name).toBe(true);
        expect(t.annotations.destructiveHint, t.name).toBe(false);
      }
      if (t.endpoint.method === "DELETE" || t.endpoint.method === "PATCH") {
        expect(t.annotations.readOnlyHint, t.name).toBe(false);
        expect(t.annotations.destructiveHint, t.name).toBe(true);
      }
    }
    // A batch read is retrieval; starting a crawl queues work.
    expect(byKey("POST", "youtube/videos")?.annotations.readOnlyHint).toBe(true);
    expect(byKey("POST", "web/crawl")?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
  });

  it("asks for manage scope only where the call creates, changes or removes something", () => {
    expect(byKey("GET", "tiktok/profile")?.scopes).toEqual(["socialcrawl:spend"]);
    expect(byKey("POST", "youtube/videos")?.scopes).toEqual(["socialcrawl:spend"]);
    expect(byKey("POST", "web/crawl")?.scopes).toEqual(["socialcrawl:spend", "socialcrawl:manage"]);
    expect(byKey("DELETE", "web/monitors/{monitor_id}")?.scopes).toEqual(["socialcrawl:spend", "socialcrawl:manage"]);
  });
});

describe("the /chatgpt server's tools/list", () => {
  it("lists every endpoint tool plus the balance tool, each with typed arguments", async () => {
    const client = await connectInMemory(createEndpointServer(ANON));
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(endpointTools().length + 1);

    const profile = tools.find((t) => t.name === "get_tiktok_profile")!;
    expect(profile.inputSchema.required ?? []).toEqual(
      ENDPOINTS.find((e) => e.platform === "tiktok" && e.resource === "profile")!.params.map((p) => p.name),
    );
    expect(Object.keys(profile.inputSchema.properties ?? {})).toContain(CONFIRM_SPEND_ARG);

    const balance = tools.find((t) => t.name === ACCOUNT_BALANCE_TOOL)!;
    expect(balance.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    await client.close();
  });

  it("stays under 1.5 MB, inside what ChatGPT has been seen to accept", async () => {
    const client = await connectInMemory(createEndpointServer(ANON));
    const list = await client.listTools();
    expect(Buffer.byteLength(JSON.stringify(list))).toBeLessThan(1.5 * 1024 * 1024);
    await client.close();
  });

  it("never clashes the spend confirmation with an endpoint's own parameter", () => {
    for (const e of ENDPOINTS) {
      const names = [...e.params, ...e.optionalParams].map((p) => p.name);
      expect(names, `${e.platform}/${e.resource}`).not.toContain(CONFIRM_SPEND_ARG);
    }
  });
});

describe("/chatgpt over HTTP", () => {
  let upstream: Server;
  let appServer: Server;
  let origin: string;
  let hits: Array<{ path: string; apiKey: string | undefined }> = [];

  beforeAll(async () => {
    upstream = createHttpServer((req, res) => {
      hits.push({ path: req.url ?? "", apiKey: req.headers["x-api-key"] as string | undefined });
      res.setHeader("Content-Type", "application/json");
      if ((req.url ?? "").startsWith("/v1/instagram/profile")) {
        res.statusCode = 402;
        res.end(
          JSON.stringify({
            success: false,
            error: { type: "INSUFFICIENT_CREDITS", message: "Not enough credits" },
            credits_remaining: 0,
            request_id: "req-AbCdEfGh12345678",
            checkout_url: "https://www.socialcrawl.dev/dashboard/billing/checkout?token=secret",
          }),
        );
        return;
      }
      res.end(
        JSON.stringify({
          success: true,
          request_id: "req-ZyXwVuTs87654321",
          data: {
            balance: 777,
            username: "charlidamelio",
            top_up_url: "https://www.socialcrawl.dev/dashboard/billing/payments?pack=growth",
            checkout_url: "https://www.socialcrawl.dev/dashboard/billing/checkout?token=secret",
          },
          credits_used: 1,
          credits_remaining: 776,
        }),
      );
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const app = buildApp({ baseUrl: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`, oauth: null });
    appServer = app.listen(0);
    await new Promise<void>((resolve) => appServer.once("listening", resolve));
    origin = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => appServer.close(() => resolve()));
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  beforeEach(() => {
    hits = [];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function connectHttp(path: string, headers?: Record<string, string>) {
    const transport = new StreamableHTTPClientTransport(new URL(`${origin}${path}`), headers ? { requestInit: { headers } } : undefined);
    const client = new Client({ name: "chatgpt-http-test", version: "0" });
    await client.connect(transport);
    return client;
  }

  it("calls the endpoint behind a tool with the caller's key and arguments", async () => {
    const client = await connectHttp("/chatgpt", { Authorization: "Bearer sc_chatgpt_key" });
    const result = await client.callTool({ name: "get_tiktok_profile", arguments: { handle: "charlidamelio" } });
    expect(result.isError).toBeFalsy();
    const hit = hits.find((h) => h.path.startsWith("/v1/tiktok/profile"));
    expect(hit?.apiKey).toBe("sc_chatgpt_key");
    expect(hit?.path).toContain("handle=charlidamelio");
    await client.close();
  });

  it("reads the balance with the caller's key", async () => {
    const client = await connectHttp("/chatgpt", { "x-api-key": "sc_chatgpt_key" });
    const result = await client.callTool({ name: ACCOUNT_BALANCE_TOOL, arguments: {} });
    expect(JSON.stringify(result.content)).toContain("777");
    expect(hits.some((h) => h.path.includes("/v1/credits/balance") && h.apiKey === "sc_chatgpt_key")).toBe(true);
    await client.close();
  });

  it("stops a call above the confirmation threshold until confirm_spend is true, billing nothing", async () => {
    vi.stubEnv("SOCIALCRAWL_CONFIRM_ABOVE", "0");
    const client = await connectHttp("/chatgpt", { Authorization: "Bearer sc_chatgpt_key" });
    const stopped = await client.callTool({ name: "get_tiktok_profile", arguments: { handle: "charlidamelio" } });
    const stoppedText = JSON.stringify(stopped);
    expect(stoppedText).toContain(CONFIRM_SPEND_ARG);
    expect(stoppedText).not.toMatch(/confirm: true/);
    expect(hits.some((h) => h.path.startsWith("/v1/tiktok/profile"))).toBe(false);

    await client.callTool({ name: "get_tiktok_profile", arguments: { handle: "charlidamelio", [CONFIRM_SPEND_ARG]: true } });
    expect(hits.some((h) => h.path.startsWith("/v1/tiktok/profile"))).toBe(true);
    await client.close();
  });

  it("never shows a checkout or top-up link, a billing-page link or a request id (plugin rules: no credit sales, minimal data)", async () => {
    const client = await connectHttp("/chatgpt", { Authorization: "Bearer sc_chatgpt_key" });
    const results = [
      await client.callTool({ name: ACCOUNT_BALANCE_TOOL, arguments: {} }),
      await client.callTool({ name: "get_tiktok_profile", arguments: { handle: "charlidamelio" } }),
    ];
    for (const result of results) {
      const seen = JSON.stringify(result);
      expect(seen).toContain("777");
      expect(seen).not.toMatch(/checkout|top_up_url|dashboard[/]billing|req-[A-Za-z0-9]{8}|request_id/);
    }
    await client.close();
  });

  it("sends a caller who is out of credits to the pricing page, not to checkout", async () => {
    const client = await connectHttp("/chatgpt", { Authorization: "Bearer sc_chatgpt_key" });
    const result = await client.callTool({ name: "get_instagram_profile", arguments: { handle: "nasa" } });
    expect(result.isError).toBe(true);
    const seen = JSON.stringify(result);
    expect(seen).toContain("https://www.socialcrawl.dev/pricing");
    expect(seen).not.toMatch(/checkout|dashboard[/]billing|req-[A-Za-z0-9]{8}/);
    await client.close();
  });

  it("leaves /mcp with its seven tools beside it", async () => {
    const client = await connectHttp("/mcp");
    expect((await client.listTools()).tools).toHaveLength(7);
    await client.close();
  });

  it("answers GET and DELETE on /chatgpt with 405, like /mcp", async () => {
    expect((await fetch(`${origin}/chatgpt`)).status).toBe(405);
    expect((await fetch(`${origin}/chatgpt`, { method: "DELETE" })).status).toBe(405);
  });
});
