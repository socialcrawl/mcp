import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildApp } from "../app.js";
import { endpointTools } from "../endpoint-surface.js";
import { CLAUDE_TOOLS, claudeToolScopes, claudeTools, redactPersonal } from "../claude-directory-surface.js";

/**
 * The Claude directory edition, served at /mcp/claude-directory. The directory
 * refused the seven-tool server on 13/12/2026: people lookup, a general
 * request tool, web fetching, monitors, and "read only" wording beside a tool
 * that writes. Each rule below is one of those findings.
 */

interface Hit { method: string; url: string; surface: string | undefined }
let hits: Hit[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: {} };
const servers: Server[] = [];
let client: Client;

beforeAll(async () => {
  const upstream = createHttpServer((req, res) => {
    hits.push({ method: req.method ?? "", url: req.url ?? "", surface: req.headers["x-socialcrawl-client"] as string | undefined });
    res.statusCode = reply.status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(reply.body));
  });
  servers.push(upstream);
  await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", r));
  const app = buildApp({ baseUrl: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`, oauth: null });
  const server = app.listen(0);
  servers.push(server);
  await new Promise<void>((r) => server.once("listening", r));
  client = new Client({ name: "claude-edition-test", version: "0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp/claude-directory`), {
      requestInit: { headers: { Authorization: "Bearer sc_claude_key" } },
    }),
  );
});
afterAll(async () => {
  await client.close();
  for (const s of servers.reverse()) await new Promise<void>((r) => s.close(() => r()));
});
beforeEach(() => {
  hits = [];
  reply = { status: 200, body: { success: true, data: { items: [] }, credits_used: 1, credits_remaining: 9 } };
});
const dataCalls = () => hits.filter((h) => !h.url.startsWith("/v1/utility/"));

describe("what the Claude directory edition offers", () => {
  it("lists exactly the hand-picked tools and the free balance", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...claudeTools().map((t) => t.name), "get_account_balance", "get_more_rows"].sort());
    expect(claudeTools()).toHaveLength(CLAUDE_TOOLS.length);
  });

  it("offers no people lookup, general tool, web fetch, monitor or LinkedIn", () => {
    for (const { id } of CLAUDE_TOOLS) {
      const [platform, ...rest] = id.split("/");
      const resource = rest.join("/");
      expect(["web", "linkedin", "prism", "tavily", "utility", "on_page", "perplexity"], id).not.toContain(platform);
      expect(resource, id).not.toMatch(/profile|\busers?\b|people|follow|similar|likers|audience|contact|about|author|member|monitor|jobs?\b|map|extract|crawl/);
    }
  });

  it("takes no argument that names a person, fetches any address, or stores something", () => {
    for (const t of claudeTools()) {
      for (const arg of Object.keys(t.inputSchema.shape)) {
        expect(arg, t.name).not.toMatch(/^(handle|username|user|user_id|author|authors|email|phone|name|channel_id|tags|include|seen|async|retention_days|download_media|method|path|body)$/);
      }
    }
  });

  it("only reads: every endpoint is a GET and every annotation says so", async () => {
    const { tools } = await client.listTools();
    for (const t of claudeTools()) expect(t.endpoint.method, t.name).toBe("GET");
    for (const t of tools) {
      expect(t.title, t.name).toBeTruthy();
      expect(t.annotations, t.name).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    }
  });

  it("describes each tool itself, with its cost, and names no tool or path it does not serve", async () => {
    const { tools } = await client.listTools();
    const served = new Set(tools.map((t) => t.name));
    const everyTool = new Set(endpointTools().map((t) => t.name));
    for (const t of tools) {
      const text = `${t.description} ${JSON.stringify(t.inputSchema)}`;
      expect(t.description, t.name).toMatch(/credit/i);
      expect(text, t.name).not.toMatch(/socialcrawl_[a-z]|\/v1\/|read[- ]only|—/i);
      for (const ref of text.match(/\b[a-z]+_[a-z0-9_]+\b/g) ?? []) {
        if (everyTool.has(ref)) expect(served.has(ref), `${t.name} names ${ref}`).toBe(true);
      }
    }
  });

  it("needs read and spend only, never manage", () => {
    for (const scopes of Object.values(claudeToolScopes())) expect(scopes).not.toContain("socialcrawl:manage");
  });
});

describe("calls", () => {
  it("calls its endpoint and is counted as mcp:claude-directory", async () => {
    const res = await client.callTool({ name: "search_reddit", arguments: { query: "standing desk" } });
    expect(res.isError).toBeFalsy();
    expect(dataCalls()).toHaveLength(1);
    expect(dataCalls()[0].url).toContain("/v1/reddit/search?");
    expect(dataCalls()[0].surface).toBe("mcp:claude-directory");
  });

  it("refuses the old general tools", async () => {
    for (const name of ["socialcrawl_request", "socialcrawl_manage", "get_instagram_profile"]) {
      const res = await client.callTool({ name, arguments: {} }).catch((e: Error) => ({ isError: true, e }));
      expect(res.isError, name).toBe(true);
    }
    expect(dataCalls()).toHaveLength(0);
  });

  it("refuses an argument that is not on the tool's list", async () => {
    const res = await client.callTool({ name: "search_reddit", arguments: { query: "desk", include: "author" } }).catch(() => ({ isError: true }));
    expect(res.isError).toBe(true);
    expect(dataCalls()).toHaveLength(0);
  });

  it("refuses a search narrowed to one person's posts, without billing", async () => {
    for (const [name, query] of [["search_twitter_tweets", "from:someone coffee"], ["search_reddit", "author:someone"], ["search_bluesky", "(from:someone.bsky.social)"]]) {
      const res = await client.callTool({ name, arguments: { query } });
      expect(res.isError, name).toBe(true);
      expect(JSON.stringify(res.content)).toMatch(/one account/i);
    }
    // A Reddit user's own page is served as the subreddit u_<name>.
    for (const [name, args] of [
      ["get_reddit_subreddit", { subreddit: "u_spez" }],
      ["get_reddit_subreddit", { subreddit: "r/U_spez" }],
      ["get_reddit_subreddit_search", { subreddit: "u_spez", query: "reddit" }],
      ["search_reddit", { query: "subreddit:u_spez" }],
      ["search_github_repos", { query: "user:torvalds" }],
    ] as Array<[string, Record<string, string>]>) {
      const res = await client.callTool({ name, arguments: args });
      expect(res.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
      expect(JSON.stringify(res.content)).toMatch(/one account/i);
    }
    expect(dataCalls()).toHaveLength(0);
    expect((await client.callTool({ name: "search_twitter_tweets", arguments: { query: "flights from: london" } })).isError).toBeFalsy();
    expect((await client.callTool({ name: "get_reddit_subreddit", arguments: { subreddit: "ukraine" } })).isError).toBeFalsy();
  });

  it("removes contact details from both halves of the result", async () => {
    reply.body = {
      success: true,
      credits_used: 1,
      credits_remaining: 9,
      data: {
        items: [
          {
            post: { id: "p1", content: { text: "Write to jane.doe@example.com for the recipe" }, ext: { author_public_email: "a@b.co", author_public_phone: "+44 7700 900123", author_location: "Leeds" } },
            author: { username: "cook", bio: "home cook", location: "Leeds", email: "c@d.io" },
          },
        ],
      },
    };
    const res = await client.callTool({ name: "search_instagram_reels", arguments: { query: "soup" } });
    const all = JSON.stringify(res);
    expect(all).not.toMatch(/jane\.doe|a@b\.co|c@d\.io|7700|Leeds|home cook/);
    expect(all).toContain("for the recipe");
    expect(all).toContain("cook");
  });

  it("reads the rest of a page that was cut to fit, free, with the same details removed", async () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ post: { id: `p${i}`, content: { text: "x".repeat(4000) } }, author: { username: `u${i}`, email: `u${i}@mail.com` } }));
    reply.body = { success: true, data: { items }, credits_used: 1, credits_remaining: 9, request_id: "req-cut" };
    const first = await client.callTool({ name: "search_tiktok", arguments: { query: "desk" } });
    const s = first.structuredContent as { rows: unknown[]; result_id: string };
    expect(s.rows.length).toBeLessThan(40);
    const text = (first.content as Array<{ text: string }>)[0].text;
    expect(text).toContain(`get_more_rows with result_id "${s.result_id}" and offset ${s.rows.length}`);
    const before = hits.length;
    const ids = (s.rows as Array<{ post: { id: string } }>).map((r) => r.post.id);
    for (let offset = s.rows.length; offset < 40; offset += 10) {
      const more = await client.callTool({ name: "get_more_rows", arguments: { result_id: s.result_id, offset, limit: 10 } });
      expect(JSON.stringify(more)).not.toContain("@mail.com");
      ids.push(...(more.structuredContent as { rows: Array<{ post: { id: string } }> }).rows.map((r) => r.post.id));
    }
    expect(ids).toEqual(items.map((i) => i.post.id));
    expect(hits.length).toBe(before);
    expect((await client.callTool({ name: "get_more_rows", arguments: { result_id: "nope" } })).isError).toBe(true);
  });

  it("never points at an endpoint this edition leaves out", async () => {
    reply = { status: 400, body: { success: false, error: { type: "VALIDATION_ERROR", message: "This is the profile of @nike, not a post. Call /v1/instagram/profile?handle=nike for the account. To list its videos, call youtube/channel/videos with `handle`. Nothing was charged." } } };
    const res = await client.callTool({ name: "get_instagram_post", arguments: { url: "https://www.instagram.com/nike/" } });
    const all = JSON.stringify(res);
    expect(res.isError).toBe(true);
    expect(all).toContain("not a post");
    expect(all).not.toMatch(/\/v1\/|youtube\/channel|instagram\/profile/);
  });

  it("keeps an error plain: the reason, no tool that is not here", async () => {
    reply = { status: 402, body: { success: false, error: { type: "INSUFFICIENT_CREDITS", message: "Not enough credits" } } };
    const res = await client.callTool({ name: "get_tiktok_post", arguments: { url: "https://www.tiktok.com/@a/video/1" } });
    expect(res.isError).toBe(true);
    expect(JSON.stringify(res)).not.toMatch(/socialcrawl_[a-z]/);
  });

  it("leaves every other listing on the seven tools", async () => {
    const url = (servers[1].address() as AddressInfo).port;
    const other = new Client({ name: "t", version: "0" });
    await other.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${url}/mcp/claude-code`), { requestInit: { headers: { "x-api-key": "sc_k" } } }));
    expect((await other.listTools()).tools).toHaveLength(7);
    await other.close();
  });
});

describe("redactPersonal", () => {
  it("keeps an author's public name and nothing else about them", () => {
    expect(
      redactPersonal({
        post: {
          url: "https://x.com/cook/status/1",
          author: { username: "cook", display_name: "Cook", verified: true, avatar_url: "https://a", url: "https://x.com/cook", followers: 9 },
          ext: { author_bio_link: "http://cook.ca", author_joined_at: "2025", author_followers: 9, author_instagram_handle: "cook", region: "GB", stackoverflow: { author_user_id: 1, score: 2 } },
        },
        comment: { ext: { preview_replies: [{ authorDisplayName: "B", authorChannelUrl: "https://y", text: "hi" }] } },
        review: { author: { name: "Ann", url: "https://p", reviews_count: 8 }, ext: { yelp: { author: { friends: 3, name: "Ann" } } }, responses: [{ author: "Shop Ltd" }] },
        computed: { country: { value: "US", source: "author_location" }, language: "en" },
        trend: { name: "desk", top_creators: [{ username: "x" }] },
      }),
    ).toEqual({
      post: {
        url: "https://x.com/cook/status/1",
        author: { username: "cook", display_name: "Cook", verified: true },
        ext: { region: "GB", stackoverflow: { score: 2 } },
      },
      comment: { ext: { preview_replies: [{ authorDisplayName: "B", text: "hi" }] } },
      review: { author: { name: "Ann" }, ext: { yelp: { author: { name: "Ann" } } }, responses: [{ author: "Shop Ltd" }] },
      computed: { language: "en" },
      trend: { name: "desk" },
    });
  });

  it("keeps a business's own record, which the API also calls an author", () => {
    const row = { author: { username: "www.ikea.com", display_name: "IKEA", posts_count: 3, external_url: "https://www.ikea.com/", email: "x@ikea.com" } };
    expect(redactPersonal(row, "", true)).toEqual({ author: { username: "www.ikea.com", display_name: "IKEA", posts_count: 3, external_url: "https://www.ikea.com/" } });
  });

  it("keeps a place's address and drops its phone, and leaves profile links alone", () => {
    expect(redactPersonal({ place: { address: "1 High St", phone: "020" }, developer: { address: "Home", website: "https://x.io" }, url: "https://www.tiktok.com/@a.b/video/1" })).toEqual({
      place: { address: "1 High St" },
      developer: { website: "https://x.io" },
      url: "https://www.tiktok.com/@a.b/video/1",
    });
  });
});
