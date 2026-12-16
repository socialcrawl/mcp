import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { generateKeyPair, SignJWT, exportJWK, type JWK, type CryptoKey } from "jose";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildApp } from "../app.js";
import { createJwtVerifier } from "../oauth/jwt-verifier.js";
import { createLookupResolver } from "../oauth/api-key-resolver.js";
import { oauthConfigFromEnv } from "../oauth/config.js";
import { MCP_LISTINGS, listingResources } from "../listings.js";

/**
 * File 21 sheet A1: one address per store listing, /mcp/<listing>, serving
 * the same seven tools as /mcp (claude-directory has its own, see
 * claude-directory-surface.test.ts), so the accounts each store brings can be
 * counted. Calls made for a listing carry `X-SocialCrawl-Client:
 * mcp:<listing>`; /chatgpt carries `mcp:chatgpt`. An unknown listing is served
 * exactly like /mcp and never refused.
 */

interface Hit {
  path: string;
  apiKey: string | undefined;
  surface: string | undefined;
}

let hits: Hit[] = [];
const servers: Server[] = [];

function listen(server: Server): Promise<string> {
  servers.push(server);
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );
}

function upstreamServer(): Server {
  return createHttpServer((req, res) => {
    hits.push({
      path: req.url ?? "",
      apiKey: req.headers["x-api-key"] as string | undefined,
      surface: req.headers["x-socialcrawl-client"] as string | undefined,
    });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ success: true, data: { balance: 777 }, credits_used: 0, credits_remaining: 777 }));
  });
}

afterAll(async () => {
  for (const s of servers.reverse()) await new Promise<void>((resolve) => s.close(() => resolve()));
});

beforeEach(() => {
  hits = [];
});

describe("the listing list", () => {
  it("holds the store slugs of sheet A1, each a plain slug, without chatgpt (its own surface)", () => {
    expect(MCP_LISTINGS).toHaveLength(24);
    expect(new Set(MCP_LISTINGS).size).toBe(MCP_LISTINGS.length);
    for (const slug of MCP_LISTINGS) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const slug of ["claude-directory", "cursor-marketplace", "registry", "connect-page", "docs", "site"]) {
      expect(MCP_LISTINGS).toContain(slug);
    }
    expect(MCP_LISTINGS).not.toContain("chatgpt");
  });

  it("gives each listing a resource URL under the /mcp resource", () => {
    const resources = listingResources(new URL("https://mcp.socialcrawl.dev/mcp"));
    expect(resources.get("claude-directory")?.href).toBe("https://mcp.socialcrawl.dev/mcp/claude-directory");
    expect(resources.size).toBe(MCP_LISTINGS.length);
  });
});

describe("listing routes with the key header", () => {
  let origin: string;

  beforeAll(async () => {
    const upstreamUrl = await listen(upstreamServer());
    const app = buildApp({ baseUrl: upstreamUrl, oauth: null });
    const appServer = app.listen(0);
    servers.push(appServer);
    await new Promise<void>((resolve) => appServer.once("listening", resolve));
    origin = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
  });

  async function connect(path: string): Promise<Client> {
    const transport = new StreamableHTTPClientTransport(new URL(`${origin}${path}`), {
      requestInit: { headers: { Authorization: "Bearer sc_listing_key" } },
    });
    const client = new Client({ name: "listing-test", version: "0" });
    await client.connect(transport);
    return client;
  }

  it("serves the seven /mcp tools on a listing and labels its calls mcp:<listing>", async () => {
    const client = await connect("/mcp/cursor-marketplace");
    expect((await client.listTools()).tools).toHaveLength(7);
    await client.callTool({ name: "socialcrawl_account", arguments: {} });
    expect(hits.some((h) => h.apiKey === "sc_listing_key" && h.surface === "mcp:cursor-marketplace")).toBe(true);
    await client.close();
  });

  it("serves an unknown listing exactly like /mcp, unlabelled", async () => {
    const client = await connect("/mcp/not-a-listing");
    expect((await client.listTools()).tools).toHaveLength(7);
    await client.callTool({ name: "socialcrawl_account", arguments: {} });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.surface === undefined)).toBe(true);
    await client.close();
  });

  it("leaves plain /mcp unlabelled", async () => {
    const client = await connect("/mcp");
    await client.callTool({ name: "socialcrawl_account", arguments: {} });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.surface === undefined)).toBe(true);
    await client.close();
  });

  it("labels /chatgpt calls mcp:chatgpt", async () => {
    const client = await connect("/chatgpt");
    await client.callTool({ name: "get_account_balance", arguments: {} });
    expect(hits.some((h) => h.surface === "mcp:chatgpt")).toBe(true);
    await client.close();
  });

  it("answers GET and DELETE on a listing with 405, like /mcp", async () => {
    expect((await fetch(`${origin}/mcp/site`)).status).toBe(405);
    expect((await fetch(`${origin}/mcp/site`, { method: "DELETE" })).status).toBe(405);
  });
});

describe("listing routes with sign-in", () => {
  const RESOURCE = "https://mcp.socialcrawl.test/mcp";
  const LISTING = "https://mcp.socialcrawl.test/mcp/claude-directory";
  let issuer: string;
  let privateKey: CryptoKey;
  let origin: string;

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
    issuer = await listen(
      createHttpServer((_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ keys: [jwk] }));
      }),
    );
    const lookupUrl = `${await listen(
      createHttpServer((_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ api_key: "sc_alice_key" }));
      }),
    )}/lookup`;
    const upstreamUrl = await listen(upstreamServer());
    const jwks = new URL(`${issuer}/jwks.json`);
    const listings = new Map(
      [...listingResources(new URL(RESOURCE))].map(([slug, resource]) => [
        slug,
        { resource, verifier: createJwtVerifier({ issuer, audience: resource.href, jwks }) },
      ]),
    );
    const app = buildApp({
      baseUrl: upstreamUrl,
      oauth: {
        resource: new URL(RESOURCE),
        issuer,
        verifier: createJwtVerifier({ issuer, audience: RESOURCE, jwks }),
        resolveApiKey: createLookupResolver({ url: lookupUrl, secret: "s", cacheTtlMs: 0 }),
        listings,
      },
    });
    const appServer = app.listen(0);
    servers.push(appServer);
    await new Promise<void>((resolve) => appServer.once("listening", resolve));
    origin = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
  });

  const mint = (aud: string) =>
    new SignJWT({ client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata", sc_api_key_ref: "ref", scope: "socialcrawl:read socialcrawl:spend" })
      .setProtectedHeader({ alg: "RS256", kid: "k1", typ: "at+jwt" })
      .setIssuer(issuer)
      .setAudience(aud)
      .setSubject("user_alice")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  const paidCall = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "socialcrawl_account", arguments: {} } });
  // The Claude directory edition has its own tool names.
  const claudeCall = paidCall.replace("socialcrawl_account", "get_account_balance");
  const post = (path: string, headers: Record<string, string> = {}) =>
    fetch(`${origin}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: path === "/mcp/claude-directory" ? claudeCall : paidCall,
    });

  it("serves each listing's own metadata, naming its own URL as the resource", async () => {
    const res = await fetch(`${origin}/.well-known/oauth-protected-resource/mcp/claude-directory`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { resource: string }).resource).toBe(LISTING);
    const root = (await (await fetch(`${origin}/.well-known/oauth-protected-resource`)).json()) as { resource: string };
    expect(root.resource).toBe(RESOURCE);
  });

  it("challenges an anonymous paid call on a listing with that listing's metadata", async () => {
    const res = await post("/mcp/claude-directory");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(
      'resource_metadata="https://mcp.socialcrawl.test/.well-known/oauth-protected-resource/mcp/claude-directory"',
    );
  });

  it("runs a call with a token for the listing, labelled mcp:<listing>", async () => {
    const res = await post("/mcp/claude-directory", { Authorization: `Bearer ${await mint(LISTING)}` });
    expect(res.status).toBe(200);
    expect(hits.some((h) => h.apiKey === "sc_alice_key" && h.surface === "mcp:claude-directory")).toBe(true);
  });

  it("needs sign-in for every tool of the Claude edition, and refuses the general tools even signed in", async () => {
    const call = (name: string, headers: Record<string, string> = {}) =>
      fetch(`${origin}/mcp/claude-directory`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
        body: paidCall.replace("socialcrawl_account", name),
      });
    expect((await call("socialcrawl_find")).status).toBe(401);
    expect((await call("search_reddit")).status).toBe(401);
    const general = await call("socialcrawl_request", { Authorization: `Bearer ${await mint(LISTING)}` });
    expect(await general.text()).toMatch(/not found/i);
    expect(hits).toHaveLength(0);
  });

  it("never asks for the manage permission on the Claude edition, and still does elsewhere", async () => {
    const meta = async (path: string) =>
      ((await (await fetch(`${origin}/.well-known/oauth-protected-resource${path}`)).json()) as { scopes_supported: string[] }).scopes_supported;
    expect(await meta("/mcp/claude-directory")).toEqual(["socialcrawl:read", "socialcrawl:spend"]);
    expect(await meta("/mcp/claude-code")).toContain("socialcrawl:manage");
    expect(await meta("/mcp")).toContain("socialcrawl:manage");
    expect((await post("/mcp/claude-directory")).headers.get("www-authenticate")).not.toContain("manage");
    expect((await post("/mcp/claude-code")).headers.get("www-authenticate")).toContain("socialcrawl:manage");
  });

  it("SECURITY: refuses a /mcp token on a listing and a listing token on /mcp", async () => {
    expect((await post("/mcp/claude-directory", { Authorization: `Bearer ${await mint(RESOURCE)}` })).status).toBe(401);
    expect((await post("/mcp", { Authorization: `Bearer ${await mint(LISTING)}` })).status).toBe(401);
    expect(hits).toHaveLength(0);
  });

  it("gates an unknown listing exactly like /mcp", async () => {
    const res = await post("/mcp/not-a-listing");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(
      'resource_metadata="https://mcp.socialcrawl.test/.well-known/oauth-protected-resource/mcp"',
    );
    const ok = await post("/mcp/not-a-listing", { Authorization: `Bearer ${await mint(RESOURCE)}` });
    expect(ok.status).toBe(200);
  });

  it("builds a resource for every listing from env", () => {
    const config = oauthConfigFromEnv({ SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET: "s" });
    expect(config?.listings?.get("registry")?.resource.href).toBe("https://mcp.socialcrawl.dev/mcp/registry");
    expect(config?.listings?.size).toBe(MCP_LISTINGS.length);
  });
});
