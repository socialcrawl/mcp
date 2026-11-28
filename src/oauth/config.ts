import type { OAuthTokenVerifier } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import { createRemoteJWKSet } from "jose";
import { createJwtVerifier, DEFAULT_ALGORITHMS } from "./jwt-verifier.js";
import { listingResources, type McpListing } from "../listings.js";
import { createLookupResolver, type ApiKeyResolver } from "./api-key-resolver.js";

/** Everything the HTTP app needs to act as an OAuth 2.1 resource server. */
export interface OAuthResourceServerConfig {
  /** Canonical URL of this MCP endpoint (RFC 8707 resource; the token audience). */
  resource: URL;
  /** Authorization server issuer, advertised in the protected resource metadata. */
  issuer: string;
  verifier: OAuthTokenVerifier;
  resolveApiKey: ApiKeyResolver;
  /**
   * The /chatgpt endpoint surface: its own resource and audience, so a token
   * minted for /mcp is refused there and the reverse. Optional: without it,
   * /chatgpt takes only the key header.
   */
  endpointSurface?: { resource: URL; verifier: OAuthTokenVerifier };
  /**
   * Each store listing address (`/mcp/<listing>`, sheet A1): its own resource
   * and audience, so a token's audience matches the address the client used.
   * Optional: without it, a listing is gated exactly like /mcp.
   */
  listings?: Map<McpListing, { resource: URL; verifier: OAuthTokenVerifier }>;
}

type Env = Record<string, string | undefined>;

const ALLOWED_ALGORITHMS = new Set([
  "RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512",
]);

/**
 * Production values for everything that is public. Only the key-lookup
 * secret is private, so it is the one value the owner sets, and setting it is
 * what turns OAuth on. There is no separate on/off switch (owner rule: env
 * holds secrets, never behaviour switches). Each default can be overridden
 * for a local authorization server.
 */
export const OAUTH_DEFAULTS = {
  SOCIALCRAWL_OAUTH_RESOURCE: "https://mcp.socialcrawl.dev/mcp",
  SOCIALCRAWL_OAUTH_CHATGPT_RESOURCE: "https://mcp.socialcrawl.dev/chatgpt",
  SOCIALCRAWL_OAUTH_ISSUER: "https://www.socialcrawl.dev",
  SOCIALCRAWL_OAUTH_JWKS_URL: "https://www.socialcrawl.dev/api/auth/jwks",
  SOCIALCRAWL_OAUTH_KEY_LOOKUP_URL: "https://www.socialcrawl.dev/api/mcp/key-lookup",
} as const;

/**
 * Build the OAuth config from env. `undefined` when
 * SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET is unset: without it no token can be
 * turned into an API key, so advertising sign-in would strand every client.
 * Everything set is checked up front: a half-configured resource server must
 * fail at boot, not per request.
 */
export function oauthConfigFromEnv(input: Env): OAuthResourceServerConfig | undefined {
  const hasSecret = Boolean(input.SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET?.trim());
  if (!hasSecret) {
    // The retired switch, set without the secret, is a misconfiguration.
    if (input.SOCIALCRAWL_OAUTH?.trim() === "1") requireValue(input, "SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET");
    return undefined;
  }
  const env: Env = { ...input };
  for (const [name, value] of Object.entries(OAUTH_DEFAULTS)) {
    if (!env[name]?.trim()) env[name] = value;
  }

  const resource = requireUrl(env, "SOCIALCRAWL_OAUTH_RESOURCE");
  if (resource.hash !== "" || env.SOCIALCRAWL_OAUTH_RESOURCE!.includes("#")) {
    throw new Error("SOCIALCRAWL_OAUTH_RESOURCE must not contain a fragment");
  }
  const chatgptResource = requireUrl(env, "SOCIALCRAWL_OAUTH_CHATGPT_RESOURCE");
  if (chatgptResource.hash !== "" || env.SOCIALCRAWL_OAUTH_CHATGPT_RESOURCE!.includes("#")) {
    throw new Error("SOCIALCRAWL_OAUTH_CHATGPT_RESOURCE must not contain a fragment");
  }
  const issuer = requireUrl(env, "SOCIALCRAWL_OAUTH_ISSUER");
  const jwksUrl = requireUrl(env, "SOCIALCRAWL_OAUTH_JWKS_URL");
  const lookupUrl = requireUrl(env, "SOCIALCRAWL_OAUTH_KEY_LOOKUP_URL");
  const lookupSecret = requireValue(env, "SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET");
  const algorithms = env.SOCIALCRAWL_OAUTH_ALGORITHMS?.trim()
    ? env.SOCIALCRAWL_OAUTH_ALGORITHMS.split(",").map((a) => a.trim()).filter(Boolean)
    : DEFAULT_ALGORITHMS;
  // Asymmetric only: an HMAC or "none" entry would let a forged token through.
  const unsupported = algorithms.filter((a) => !ALLOWED_ALGORITHMS.has(a));
  if (unsupported.length > 0) {
    throw new Error(
      `SOCIALCRAWL_OAUTH_ALGORITHMS has unsupported values (${unsupported.join(", ")}); allowed: ${[...ALLOWED_ALGORITHMS].join(", ")}`,
    );
  }

  // Use the issuer string exactly as configured: `iss` is compared verbatim.
  const issuerId = env.SOCIALCRAWL_OAUTH_ISSUER!.trim();
  return {
    resource,
    issuer: issuerId,
    verifier: createJwtVerifier({ issuer: issuerId, audience: resource.href, jwks: jwksUrl, algorithms }),
    resolveApiKey: createLookupResolver({ url: lookupUrl.href, secret: lookupSecret }),
    endpointSurface: {
      resource: chatgptResource,
      verifier: createJwtVerifier({ issuer: issuerId, audience: chatgptResource.href, jwks: jwksUrl, algorithms }),
    },
    // One JWKS fetcher shared by every listing, so 24 addresses cost one cache.
    listings: listingVerifiers(resource, issuerId, createRemoteJWKSet(jwksUrl), algorithms),
  };
}

function requireValue(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`OAuth requires ${name}`);
  return value;
}

/** https only, except loopback hosts for local development. */
function requireUrl(env: Env, name: string): URL {
  const raw = requireValue(env, name);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error(`${name} must use https (http is allowed only for localhost)`);
  }
  return url;
}

function listingVerifiers(
  resource: URL,
  issuer: string,
  jwks: ReturnType<typeof createRemoteJWKSet>,
  algorithms: string[],
): Map<McpListing, { resource: URL; verifier: OAuthTokenVerifier }> {
  return new Map(
    [...listingResources(resource)].map(([slug, url]) => [
      slug,
      { resource: url, verifier: createJwtVerifier({ issuer, audience: url.href, jwks, algorithms }) },
    ]),
  );
}
