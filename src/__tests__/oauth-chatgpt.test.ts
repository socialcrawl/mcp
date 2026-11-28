import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { generateKeyPair, SignJWT, exportJWK, type JWK, type CryptoKey } from "jose";
import { buildApp } from "../app.js";
import { createJwtVerifier } from "../oauth/jwt-verifier.js";
import { createLookupResolver } from "../oauth/api-key-resolver.js";
import { oauthConfigFromEnv } from "../oauth/config.js";
import { SCOPES_SUPPORTED } from "../oauth/scopes.js";
import { ACCOUNT_BALANCE_TOOL } from "../endpoint-surface.js";

/**
 * Sign-in on the /chatgpt endpoint surface. It is its own OAuth resource with
 * its own audience, so a token minted for /mcp is refused there and the
 * reverse, and its metadata names /chatgpt. /mcp's metadata is unchanged.
 */

const RESOURCE = "https://mcp.socialcrawl.test/mcp";
const CHATGPT_RESOURCE = "https://mcp.socialcrawl.test/chatgpt";
const CHATGPT_PRM_URL = "https://mcp.socialcrawl.test/.well-known/oauth-protected-resource/chatgpt";
const KEYS_BY_REF: Record<string, string> = { ref_alice: "sc_alice_key" };

let issuer: string;
let privateKey: CryptoKey;
const servers: Server[] = [];
let upstreamHits: Array<{ path: string; apiKey: string | undefined }> = [];
let origin: string;

function listen(server: Server): Promise<string> {
  servers.push(server);
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );
}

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
    createHttpServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const key = KEYS_BY_REF[(JSON.parse(body) as { sc_api_key_ref: string }).sc_api_key_ref];
        res.setHeader("Content-Type", "application/json");
        res.statusCode = key ? 200 : 404;
        res.end(JSON.stringify(key ? { api_key: key } : { error: "not_found" }));
      });
    }),
  )}/lookup`;
  const upstreamUrl = await listen(
    createHttpServer((req, res) => {
      upstreamHits.push({ path: req.url ?? "", apiKey: req.headers["x-api-key"] as string | undefined });
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: true, data: { balance: 777 }, credits_used: 1, credits_remaining: 776 }));
    }),
  );
  const jwks = new URL(`${issuer}/jwks.json`);
  const app = buildApp({
    baseUrl: upstreamUrl,
    oauth: {
      resource: new URL(RESOURCE),
      issuer,
      verifier: createJwtVerifier({ issuer, audience: RESOURCE, jwks }),
      resolveApiKey: createLookupResolver({ url: lookupUrl, secret: "s", cacheTtlMs: 0 }),
      endpointSurface: {
        resource: new URL(CHATGPT_RESOURCE),
        verifier: createJwtVerifier({ issuer, audience: CHATGPT_RESOURCE, jwks }),
      },
    },
  });
  const appServer = app.listen(0);
  servers.push(appServer);
  await new Promise<void>((resolve) => appServer.once("listening", resolve));
  origin = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const s of servers.reverse()) await new Promise<void>((resolve) => s.close(() => resolve()));
});

beforeEach(() => {
  upstreamHits = [];
});

async function mint(scopes: string[], aud: string): Promise<string> {
  return new SignJWT({ client_id: "https://chatgpt.com/", sc_api_key_ref: "ref_alice", scope: scopes.join(" ") })
    .setProtectedHeader({ alg: "RS256", kid: "k1", typ: "at+jwt" })
    .setIssuer(issuer)
    .setAudience(aud)
    .setSubject("user_alice")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
const rpc = (method: string, params: Record<string, unknown> = {}) => JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
const post = (path: string, body: string, headers: Record<string, string> = {}) =>
  fetch(`${origin}${path}`, { method: "POST", headers: { ...JSON_HEADERS, ...headers }, body });
const callProfile = rpc("tools/call", { name: "get_tiktok_profile", arguments: { handle: "charlidamelio" } });

describe("/chatgpt protected resource metadata", () => {
  it("names /chatgpt as the resource at its own well-known URI", async () => {
    const res = await fetch(`${origin}/.well-known/oauth-protected-resource/chatgpt`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.resource).toBe(CHATGPT_RESOURCE);
    expect(body.authorization_servers).toEqual([issuer]);
    expect(body.scopes_supported).toEqual(SCOPES_SUPPORTED);
  });

  it("leaves /mcp's metadata and the root fallback naming /mcp", async () => {
    for (const path of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"]) {
      const body = (await (await fetch(`${origin}${path}`)).json()) as Record<string, unknown>;
      expect(body.resource, path).toBe(RESOURCE);
    }
  });
});

describe("/chatgpt sign-in", () => {
  it("lists tools to an anonymous caller, so the directory can scan them", async () => {
    const res = await post("/chatgpt", rpc("tools/list"));
    expect(res.status).toBe(200);
  });

  it("answers any anonymous tool call with 401 naming /chatgpt's metadata, before the tool runs", async () => {
    const res = await post("/chatgpt", callProfile);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(`resource_metadata="${CHATGPT_PRM_URL}"`);
    const balance = await post("/chatgpt", rpc("tools/call", { name: ACCOUNT_BALANCE_TOOL, arguments: {} }));
    expect(balance.status).toBe(401);
    expect(upstreamHits).toHaveLength(0);
  });

  it("runs a call with a token minted for /chatgpt, on the account's own key", async () => {
    const token = await mint(["socialcrawl:read", "socialcrawl:spend"], CHATGPT_RESOURCE);
    const res = await post("/chatgpt", callProfile, { Authorization: `Bearer ${token}` });
    expect(res.status).toBe(200);
    expect(upstreamHits.some((h) => h.path.startsWith("/v1/tiktok/profile") && h.apiKey === "sc_alice_key")).toBe(true);
  });

  it("SECURITY: refuses a /mcp token on /chatgpt and a /chatgpt token on /mcp", async () => {
    const mcpToken = await mint(SCOPES_SUPPORTED, RESOURCE);
    expect((await post("/chatgpt", callProfile, { Authorization: `Bearer ${mcpToken}` })).status).toBe(401);
    const chatgptToken = await mint(SCOPES_SUPPORTED, CHATGPT_RESOURCE);
    const onMcp = await post("/mcp", rpc("tools/call", { name: "socialcrawl_account", arguments: {} }), {
      Authorization: `Bearer ${chatgptToken}`,
    });
    expect(onMcp.status).toBe(401);
    expect(upstreamHits).toHaveLength(0);
  });

  it("asks a read-only token to step up for a paid call, and lets it read the balance", async () => {
    const token = await mint(["socialcrawl:read"], CHATGPT_RESOURCE);
    const paid = await post("/chatgpt", callProfile, { Authorization: `Bearer ${token}` });
    expect(paid.status).toBe(403);
    expect(paid.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    const balance = await post("/chatgpt", rpc("tools/call", { name: ACCOUNT_BALANCE_TOOL, arguments: {} }), {
      Authorization: `Bearer ${token}`,
    });
    expect(balance.status).toBe(200);
  });

  it("asks for manage scope before a call that creates something", async () => {
    const token = await mint(["socialcrawl:read", "socialcrawl:spend"], CHATGPT_RESOURCE);
    const res = await post("/chatgpt", rpc("tools/call", { name: "run_web_crawl", arguments: { url: "https://example.com" } }), {
      Authorization: `Bearer ${token}`,
    });
    expect(res.status).toBe(403);
    expect(upstreamHits).toHaveLength(0);
  });
});

describe("oauthConfigFromEnv", () => {
  it("adds the /chatgpt resource beside /mcp, overridable for a local server", () => {
    const config = oauthConfigFromEnv({ SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET: "s" });
    expect(config?.resource.href).toBe("https://mcp.socialcrawl.dev/mcp");
    expect(config?.endpointSurface?.resource.href).toBe("https://mcp.socialcrawl.dev/chatgpt");
    const local = oauthConfigFromEnv({
      SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET: "s",
      SOCIALCRAWL_OAUTH_CHATGPT_RESOURCE: "http://localhost:3000/chatgpt",
    });
    expect(local?.endpointSurface?.resource.href).toBe("http://localhost:3000/chatgpt");
  });
});
