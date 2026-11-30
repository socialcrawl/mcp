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
  SAVE_TOOLS,
  TOOL_TITLES,
  createEndpointServer,
  endpointTools,
} from "../endpoint-surface.js";
import { TOOL_TEXT } from "../chatgpt-text.js";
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

  it("has a tool for every bundled endpoint except the generic job runner, plus the save tools", () => {
    expect(EXCLUDED_FROM_ENDPOINT_SURFACE.has("POST prism/jobs")).toBe(true);
    expect(tools).toHaveLength(ENDPOINTS.length - EXCLUDED_FROM_ENDPOINT_SURFACE.size + SAVE_TOOLS.length);
    const covered = new Set(tools.map((t) => `${t.endpoint.method} ${t.endpoint.platform}/${t.endpoint.resource}`));
    for (const e of ENDPOINTS) {
      const key = `${e.method} ${e.platform}/${e.resource}`;
      expect(covered.has(key), key).toBe(!EXCLUDED_FROM_ENDPOINT_SURFACE.has(key));
    }
    expect(byKey("POST", "prism/jobs")).toBeUndefined();
  });

  it("gives every tool a unique, verb-first name of at most 64 characters", () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^(get|search|run|create|update|delete|save)_[a-z0-9_]{1,57}$/);
    expect(names).not.toContain(ACCOUNT_BALANCE_TOOL);
  });

  it("titles every tool in at most 60 characters, never cut off with an ellipsis", () => {
    for (const t of tools) {
      expect(t.title.length, t.name).toBeLessThanOrEqual(60);
      expect(t.title, t.name).not.toMatch(/…$/);
      expect(t.title.length, t.name).toBeGreaterThan(8);
    }
    expect(byKey("GET", "prism/creators")?.title).toBe("Find or rank creators in a niche");
    expect(byKey("GET", "tiktok/profile")?.title).toBe(ENDPOINTS.find((e) => e.platform === "tiktok" && e.resource === "profile")!.summary);
  });

  it("gives every long summary a written title, and no title to a tool that is gone", () => {
    const names = new Set(tools.map((t) => t.name));
    for (const name of Object.keys(TOOL_TITLES)) expect(names.has(name), name).toBe(true);
    for (const t of tools) {
      if ((t.endpoint.summary ?? "").replace(/\.$/, "").length > 60 && !SAVE_TOOLS.some((s) => s.name === t.name)) {
        expect(TOOL_TITLES[t.name], t.name).toBeDefined();
      }
    }
  });

  it("states an open-ended cost as a floor and the cap to set, never a placeholder ceiling", () => {
    for (const t of tools) expect(t.description, t.name).not.toMatch(/to \d{5,} credits/);
    const discover = byKey("GET", "prism/discover")!;
    expect(discover.description).toContain("Costs from 0 credits per call, depending on how much it returns.");
    expect(discover.description).toContain("Set max_credits to cap it.");
    expect(byKey("POST", "prism/profiles")!.description).toContain("Costs from 1 credit per call, depending on how much it returns.");
    expect(byKey("POST", "prism/profiles")!.description).not.toContain("max_credits");
  });

  it("never marks a tool read-only when an argument it takes saves media or starts a background run", () => {
    for (const t of tools.filter((x) => x.annotations.readOnlyHint)) {
      const args = Object.keys(t.inputSchema.shape);
      for (const writer of ["download_media", "async"]) expect(args, t.name).not.toContain(writer);
      expect(t.description, t.name).not.toMatch(/background run|durable/i);
    }
    expect(byKey("GET", "prism/discover")!.description).toContain("run_prism_discover");
    expect(byKey("GET", "prism/creators")!.description).toContain("run_prism_creators");
    expect(tools.find((t) => t.name === "get_tiktok_post")!.description).toContain("save_tiktok_post_media");
    for (const name of ["get_tiktok_post", "get_instagram_post", "get_prism_discover", "get_prism_creators", "save_tiktok_post_media", "save_instagram_post_media"]) {
      expect(tools.find((t) => t.name === name)!.description, name).not.toContain("…");
    }
  });

  it("keeps what a read leaves out on a tool that says it writes", () => {
    expect(SAVE_TOOLS.map((s) => s.name).sort()).toEqual(["save_instagram_post_media", "save_tiktok_post_media"]);
    for (const name of ["save_tiktok_post_media", "save_instagram_post_media"]) {
      const t = tools.find((x) => x.name === name)!;
      expect(t.annotations, name).toEqual({ readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true });
      expect(t.scopes, name).toEqual(["socialcrawl:spend", "socialcrawl:manage"]);
      expect(Object.keys(t.inputSchema.shape), name).not.toContain("download_media");
      expect(t.description, name).toMatch(/credit/);
    }
    for (const id of ["prism/discover", "prism/creators"]) {
      const run = byKey("POST", id)!;
      expect(run.annotations.readOnlyHint, id).toBe(false);
    }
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
      if (t.endpoint.method === "GET" && !t.name.startsWith("save_")) {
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

/**
 * OpenAI's second tool scan (30/11/2026) judged the words, not the code: a
 * read whose argument text says "continues in the background", an endpoint
 * named by its path, a comparison with another product, a title that says
 * "every" over a capped call. Each rule here holds for every tool, so a new
 * endpoint cannot bring one back.
 */
describe("the /chatgpt text passes OpenAI's tool scan rules", () => {
  const tools = endpointTools();
  const byName = new Map(tools.map((t) => [t.name, t]));
  const tool = (name: string) => byName.get(name)!;
  const paramText = (t: (typeof tools)[number]) =>
    Object.entries(t.inputSchema.shape).map(([k, s]) => {
      const z = s as { description?: string; _def?: { innerType?: { description?: string } } };
      return [k, z.description ?? z._def?.innerType?.description ?? ""] as const;
    });
  const toolByKey = new Map(tools.filter((t) => !t.name.startsWith("save_")).map((t) => [`${t.endpoint.method} ${t.endpoint.platform}/${t.endpoint.resource}`, t.name]));
  const PATH = /(?<![\w.:/@#-])(?:(GET|POST|PATCH|DELETE)\s+)?(?:\/v1\/)?([a-z][a-z0-9_-]*(?:\/(?:[a-z0-9][a-z0-9_-]*|\{[a-z_]+\}))+)/g;
  const resolvesToEndpoint = (text: string, platform: string) =>
    [...text.matchAll(PATH)].filter(([, m, p]) =>
      [`${platform}/${p}`, p].some((id) => (m ? [m] : ["GET", "POST"]).some((verb) => toolByKey.has(`${verb} ${id}`))),
    ).map(([s]) => s);

  it("leaves out of a read every argument that stores something for later", () => {
    for (const t of tools.filter((x) => x.annotations.readOnlyHint)) {
      const args = Object.keys(t.inputSchema.shape);
      for (const writer of ["seen", "retention_days", "new_run"]) expect(args, t.name).not.toContain(writer);
    }
  });

  it("never says a read carries on in the background, starts a run or sets up a monitor", () => {
    const SIDE = /continues? in the background|carries on in the background|more continue|starts? a new run|stays? readable|\b202\b|respond-async|put a Monitor|webhook_rows|\(background\)/i;
    for (const t of tools.filter((x) => x.annotations.readOnlyHint)) {
      expect(t.description, t.name).not.toMatch(SIDE);
      for (const [k, d] of paramText(t)) expect(d, `${t.name}.${k}`).not.toMatch(SIDE);
    }
    expect(Object.keys(tool("get_prism_discover").inputSchema.shape)).toEqual(expect.arrayContaining(["keywords", "depth", "continue", "cursor"]));
  });

  it("names other tools by their tool name, never by an API path", () => {
    for (const t of tools) {
      expect(t.description, t.name).not.toContain("/v1/");
      expect(resolvesToEndpoint(t.description, t.endpoint.platform), t.name).toEqual([]);
      for (const [k, d] of paramText(t)) {
        expect(d, `${t.name}.${k}`).not.toContain("/v1/");
        expect(resolvesToEndpoint(d, t.endpoint.platform), `${t.name}.${k}`).toEqual([]);
      }
    }
    expect(tool("get_tiktok_post_comments").description).toContain("get_tiktok_video_comment_replies");
    expect(tool("get_reddit_profile_comments").description).toContain("search_reddit_comments");
  });

  it("only names tools that exist", () => {
    const NAME = /\b(?:get|search|run|create|update|delete|save)_[a-z0-9_]+[a-z0-9]\b(?!=)/g;
    for (const t of tools) for (const n of t.description.match(NAME) ?? []) expect(byName.has(n), `${t.name} names ${n}`).toBe(true);
  });

  it("never compares SocialCrawl with another product or way of working, and writes no symbols for words", () => {
    const BANNED = /→|\s\+\s|than any|equivalent of|\b(?:instead of|without|rather than)\b[^.;]*\b(?:yourself|by hand)\b|the cheapest|universal|\bVoC\b|the other lanes/i;
    for (const t of tools) expect(t.description, t.name).not.toMatch(BANNED);
    expect(tool("get_naver_search_trend").description).not.toContain("Google Trends");
  });

  it("titles a tool for what one call returns, without every, any or complete", () => {
    const BANNED = /\b(every|everything|complete|any|universal|ultimate|intel|dossier)\b|\+|→/i;
    for (const t of tools) expect(t.title, t.name).not.toMatch(BANNED);
    expect(tool("get_yelp_business_info").title).not.toMatch(/alias/i);
  });

  it("states one price and one behaviour per tool", () => {
    expect(tool("search_instagram_hashtag").description).not.toMatch(/flat 5 credits|1 credit a page/);
    expect(tool("get_youtube_channel_about").description).toMatch(/only when an address/);
    expect(tool("get_youtube_channel_about").description).not.toMatch(/Costs 25 credits per call/);
    expect(tool("get_search_everywhere").description).toMatch(/20 credits per search/);
    expect(tool("get_prism_comments").description).not.toMatch(/to completion/);
  });

  it("keeps a written text only for tools and arguments that exist", () => {
    for (const [name, text] of Object.entries(TOOL_TEXT)) {
      expect(byName.has(name), name).toBe(true);
      for (const k of Object.keys(text.params ?? {})) {
        const e = tool(name).endpoint;
        expect([...e.params, ...e.optionalParams].some((p) => p.name === k), `${name}.${k}`).toBe(true);
      }
    }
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

  it("runs a read-only prism search in one call: async=false always goes out", async () => {
    const client = await connectHttp("/chatgpt", { Authorization: "Bearer sc_chatgpt_key" });
    for (const name of ["get_prism_discover", "get_prism_creators"]) {
      await client.callTool({ name, arguments: { keywords: "cold brew", [CONFIRM_SPEND_ARG]: true } });
    }
    const prism = hits.filter((h) => /^\/v1\/prism\/(discover|creators)\?/.test(h.path));
    expect(prism).toHaveLength(2);
    for (const h of prism) expect(h.path).toContain("async=false");
    await client.close();
  });

  it("refuses download_media on get_tiktok_post and saves media only through save_tiktok_post_media", async () => {
    const client = await connectHttp("/chatgpt", { Authorization: "Bearer sc_chatgpt_key" });
    const url = "https://www.tiktok.com/@a/video/7300000000000000000";
    const refused = await client.callTool({ name: "get_tiktok_post", arguments: { url, download_media: true } });
    expect(refused.isError).toBe(true);
    expect(hits.some((h) => h.path.startsWith("/v1/tiktok/post"))).toBe(false);

    await client.callTool({ name: "get_tiktok_post", arguments: { url } });
    expect(hits.at(-1)?.path).not.toContain("download_media");

    await client.callTool({ name: "save_tiktok_post_media", arguments: { url } });
    expect(hits.at(-1)?.path).toMatch(/^\/v1\/tiktok\/post\?.*download_media=true/);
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
