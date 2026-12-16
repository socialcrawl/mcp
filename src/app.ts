import express from "express";
import { rateLimit } from "express-rate-limit";
import { createHash } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { extractApiKey } from "./auth.js";
import { createServer } from "./server.js";
import { createEndpointServer, endpointToolScopes } from "./endpoint-surface.js";
import { CLAUDE_SCOPES, claudeToolScopes, createClaudeDirectoryServer } from "./claude-directory-surface.js";
import { SERVER_NAME, SERVER_VERSION } from "./constants.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ApiContext } from "./context.js";
import { oauthConfigFromEnv, type OAuthResourceServerConfig } from "./oauth/config.js";
import { mountProtectedResourceMetadata, oauthGate, RESOLVED_API_KEY } from "./oauth/resource-server.js";
import { SCOPES_SUPPORTED } from "./oauth/scopes.js";
import { CHATGPT_SURFACE, CLAUDE_DIRECTORY_LISTING, isListing, listingSurface } from "./listings.js";

export interface AppConfig {
  /** SocialCrawl API origin the tools call, no trailing slash. */
  baseUrl: string;
  /** When set, enables the SDK's DNS-rebinding protection for these Host values. */
  allowedHosts?: string[];
  /** Per-IP limit for ANONYMOUS /mcp traffic (keyed traffic skips this tier). */
  rateLimit?: { windowMs: number; limit: number };
  /**
   * Per-IP ceiling for ALL /mcp traffic, keyed or not. Without it, any
   * garbage `x-api-key` would bypass rate limiting entirely (invalid keys
   * are not throttled upstream — they just 401).
   */
  globalRateLimit?: { windowMs: number; limit: number };
  /**
   * Express `trust proxy` value. SECURITY: default false — when the app is
   * NOT behind a proxy, trusting X-Forwarded-For lets any client spoof its
   * IP and dodge the per-IP limiters. Set to the number of proxy hops
   * (e.g. 1 for one load balancer) only where that is actually true.
   */
  trustProxy?: number | boolean;
  /**
   * OAuth 2.1 resource-server mode. Omitted → read from env (on when
   * SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET is set, see oauth/config.ts);
   * `null` → off. The key header keeps working when it is on.
   */
  oauth?: OAuthResourceServerConfig | null;
}

/**
 * /mcp is the seven-tool server; /chatgpt is the endpoint surface (one tool per
 * endpoint) for the ChatGPT plugin directory. Both share the limiters below.
 */
const MCP_PATHS = ["/mcp", "/chatgpt"];

/** Token shown in the OpenAI platform's "Domain verification" panel for the SocialCrawl plugin. */
const OPENAI_APPS_CHALLENGE_TOKEN = "Kt1HUZBedz6_KD-TQLluvPVN4hxxHkhW5toy8pq_hq0";

export function buildApp(config: AppConfig): express.Express {
  const oauth = config.oauth === undefined ? oauthConfigFromEnv(process.env) : (config.oauth ?? undefined);
  const app = express();
  app.set("trust proxy", config.trustProxy ?? false);
  app.use(express.json({ limit: "1mb" }));

  // CORS — required for browser-based MCP clients (incl. MCP Inspector).
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, x-api-key, mcp-protocol-version, mcp-session-id",
    );
    res.setHeader("Access-Control-Expose-Headers", "mcp-session-id, WWW-Authenticate");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // One JSON log line per request on stderr. Never log key material — only a
  // fingerprint. Mounted BEFORE the limiters so 429 rejections are logged too.
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      const key = extractApiKey(req.headers);
      const body = req.body as unknown;
      const rpc = Array.isArray(body)
        ? ((body[0] as { method?: string } | undefined)?.method ?? null)
        : ((body as { method?: string } | undefined)?.method ?? null);
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          method: req.method,
          path: req.path,
          rpc,
          status: res.statusCode,
          ms: Date.now() - startedAt,
          keyFp: key ? createHash("sha256").update(key).digest("hex").slice(0, 8) : null,
        }),
      );
    });
    next();
  });

  if (oauth) {
    mountProtectedResourceMetadata(app, oauth);
    // /chatgpt has its own metadata; the root fallback keeps naming /mcp.
    if (oauth.endpointSurface) {
      mountProtectedResourceMetadata(app, { resource: oauth.endpointSurface.resource, issuer: oauth.issuer }, { root: false });
    }
    // Each store listing names its own address as the resource (sheet A1).
    for (const [slug, { resource }] of oauth.listings ?? []) {
      const scopes = slug === CLAUDE_DIRECTORY_LISTING ? CLAUDE_SCOPES : undefined;
      mountProtectedResourceMetadata(app, { resource, issuer: oauth.issuer }, { root: false, scopes });
    }
  }

  // The xForwardedForHeader validation would 500 any request carrying an
  // X-Forwarded-For header while `trust proxy` is off. We ignore that header
  // deliberately in that case (req.ip = socket address), so silence it.
  const limiterValidate = { xForwardedForHeader: false };

  // Tier 1 — hard per-IP ceiling for ALL /mcp traffic. Generous enough that no
  // real client hits it; stops garbage-key floods from bypassing limiting.
  const globalLimits = config.globalRateLimit ?? { windowMs: 60_000, limit: 600 };
  app.use(
    MCP_PATHS,
    rateLimit({
      windowMs: globalLimits.windowMs,
      limit: globalLimits.limit,
      standardHeaders: true,
      legacyHeaders: false,
      validate: limiterValidate,
    }),
  );

  // Tier 2 — strict limiter for the anonymous discovery tools. Keyed traffic
  // skips it (valid keys are limited upstream by concurrency + credit billing;
  // invalid keys are caught by the global ceiling above).
  const limits = config.rateLimit ?? { windowMs: 60_000, limit: 60 };
  app.use(
    MCP_PATHS,
    rateLimit({
      windowMs: limits.windowMs,
      limit: limits.limit,
      standardHeaders: true,
      legacyHeaders: false,
      validate: limiterValidate,
      skip: (req) => extractApiKey(req.headers) !== "",
    }),
  );

  // ApiContext documents baseUrl as "no trailing slash" — enforce it here so a
  // misconfigured env value doesn't produce `//v1/...` upstream URLs.
  const baseUrl = config.baseUrl.replace(/\/+$/, "");

  // With OAuth on, the gate answers 401/403 or resolves the token's API key
  // into res.locals; without it, the key comes straight from the headers.
  const mcpGate: express.RequestHandler[] = oauth ? [oauthGate(oauth)] : [];
  // /chatgpt lists tools anonymously (the directory scans them) but runs none:
  // every tool there needs an account, so any tools/call without one gets the
  // 401 that starts sign-in.
  const chatgptScopes = endpointToolScopes();
  const chatgptGate: express.RequestHandler[] = oauth?.endpointSurface
    ? [
        oauthGate(
          { ...oauth, resource: oauth.endpointSurface.resource, verifier: oauth.endpointSurface.verifier },
          { anonymousTools: new Set(), scopesForTool: (name) => chatgptScopes[name] ?? SCOPES_SUPPORTED },
        ),
      ]
    : [];

  // A known listing has its own gate (its own resource and audience); an
  // unknown one is gated exactly like /mcp.
  // The Claude directory listing serves its own tools, all behind an account.
  const claudeScopes = claudeToolScopes();
  // A name it does not serve reaches the server, which has no such tool.
  const claudeGate = { anonymousTools: new Set<string>(), scopesForTool: (name: string) => claudeScopes[name] ?? CLAUDE_SCOPES, scopes: CLAUDE_SCOPES };
  const listingGates = new Map(
    [...(oauth?.listings ?? [])].map(([slug, l]) => [
      slug,
      oauthGate({ ...oauth!, resource: l.resource, verifier: l.verifier }, slug === CLAUDE_DIRECTORY_LISTING ? claudeGate : undefined),
    ]),
  );
  const listingGate: express.RequestHandler = (req, res, next) => {
    const slug = String(req.params.listing);
    const gate = (isListing(slug) ? listingGates.get(slug) : undefined) ?? mcpGate[0];
    if (gate) gate(req, res, next);
    else next();
  };

  const serve =
    (build: (ctx: ApiContext) => McpServer, surfaceOf?: (req: express.Request) => string | undefined): express.RequestHandler =>
    async (req, res) => {
      // Stateless: fresh server + transport per request, key bound via closure.
      const resolvedKey = res.locals[RESOLVED_API_KEY] as string | undefined;
      // The caller's own x-client-tag labels its charges (API-210); client.ts
      // drops one that breaks the API's rule. Never read from process env here.
      const tagHeader = req.headers["x-client-tag"];
      const clientTag = typeof tagHeader === "string" ? tagHeader : undefined;
      // The surface label comes from this app's own route, never from a header.
      const clientSurface = surfaceOf?.(req);
      const ctx = {
        apiKey: resolvedKey ?? extractApiKey(req.headers),
        baseUrl,
        ...(clientTag ? { clientTag } : {}),
        ...(clientSurface ? { clientSurface } : {}),
      };
      const server = build(ctx);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
        ...(config.allowedHosts
          ? { enableDnsRebindingProtection: true, allowedHosts: config.allowedHosts }
          : {}),
      });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      try {
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
      } catch (error) {
        console.error("MCP request error:", error);
        if (!res.headersSent) {
          res.status(500).json({
            jsonrpc: "2.0",
            error: { code: -32603, message: "Internal server error" },
            id: null,
          });
        }
      }
    };

  app.post("/mcp", ...mcpGate, serve(createServer));
  app.post("/chatgpt", ...chatgptGate, serve(createEndpointServer, () => CHATGPT_SURFACE));
  // Ahead of "/mcp/:listing": the one listing with its own tools.
  app.post(
    `/mcp/${CLAUDE_DIRECTORY_LISTING}`,
    (req, _res, next) => {
      req.params.listing = CLAUDE_DIRECTORY_LISTING;
      next();
    },
    listingGate,
    serve(createClaudeDirectoryServer, () => listingSurface(CLAUDE_DIRECTORY_LISTING)),
  );
  app.post(
    "/mcp/:listing",
    listingGate,
    serve(createServer, (req) => {
      const slug = String(req.params.listing);
      return isListing(slug) ? listingSurface(slug) : undefined;
    }),
  );

  for (const path of [...MCP_PATHS, "/mcp/:listing"]) {
    app.get(path, (_req, res) => {
      res.status(405).set("Allow", "POST").send();
    });
    app.delete(path, (_req, res) => {
      res.status(405).set("Allow", "POST").send();
    });
  }

  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok", name: SERVER_NAME, version: SERVER_VERSION });
  });

  // OpenAI Apps (ChatGPT plugin) domain verification, 27/11/2026. The portal
  // fetches this origin-root URL and expects the token as the whole body. The
  // token is public by design, so it lives here rather than in an env var.
  app.get("/.well-known/openai-apps-challenge", (_req, res) => {
    res.type("text/plain").send(OPENAI_APPS_CHALLENGE_TOKEN);
  });

  // Error handler: malformed JSON / oversized bodies otherwise fall through to
  // Express's default HTML error page — return JSON-RPC errors instead.
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const type = (err as { type?: string } | null)?.type;
      if (type === "entity.parse.failed") {
        res.status(400).json({
          jsonrpc: "2.0",
          error: { code: -32700, message: "Parse error: invalid JSON" },
          id: null,
        });
        return;
      }
      if (type === "entity.too.large") {
        res.status(413).json({
          jsonrpc: "2.0",
          error: { code: -32600, message: "Request body too large (limit 1mb)" },
          id: null,
        });
        return;
      }
      console.error("Unhandled request error:", err);
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    },
  );

  return app;
}
