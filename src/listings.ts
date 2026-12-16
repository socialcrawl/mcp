/**
 * One address per store listing (file 21 sheet A1, 28/11/2026).
 *
 * `POST /mcp/<listing>` serves the same seven tools as `/mcp`, except
 * `claude-directory` (see CLAUDE_DIRECTORY_LISTING). Calls made for
 * a known listing carry `X-SocialCrawl-Client: mcp:<listing>`, which the API
 * records as the call's surface when the user agent is this server's, so the
 * accounts each store, plugin or button brings can be counted. An unknown
 * listing is served exactly like `/mcp` and sent unlabelled, never refused.
 *
 * `chatgpt` is not here: the ChatGPT edition is its own surface at /chatgpt
 * (one tool per endpoint), labelled `CHATGPT_SURFACE`.
 *
 * This list is data in one file: add a store's slug here before its listing
 * goes live, because a store's address is final once submitted.
 */
export const MCP_LISTINGS = [
  "claude-directory",
  "claude-plugin",
  "claude-code",
  "codex",
  "cursor-marketplace",
  "cursor-button",
  "vscode",
  "grok-bot",
  "grok-build",
  "gemini-cli",
  "kiro",
  "cline",
  "goose",
  "lmstudio",
  "muse",
  "antigravity",
  "google-connected",
  "copilot",
  "docker",
  "zed",
  "registry",
  "connect-page",
  "docs",
  "site",
] as const;

export type McpListing = (typeof MCP_LISTINGS)[number];

const KNOWN: ReadonlySet<string> = new Set(MCP_LISTINGS);

export function isListing(value: string): value is McpListing {
  return KNOWN.has(value);
}

/** The surface label a listing's calls carry. */
export const listingSurface = (listing: McpListing) => `mcp:${listing}`;

/**
 * The one listing with its own tools: the Claude directory refused the seven
 * on 13/12/2026, so it serves `claude-directory-surface.ts` (15/12/2026).
 */
export const CLAUDE_DIRECTORY_LISTING: McpListing = "claude-directory";

/** The surface label of the /chatgpt edition. */
export const CHATGPT_SURFACE = "mcp:chatgpt";

/** Each listing's resource URL: the /mcp resource with the slug appended. */
export function listingResources(mcpResource: URL): Map<McpListing, URL> {
  const base = mcpResource.href.replace(/\/+$/, "");
  return new Map(MCP_LISTINGS.map((slug) => [slug, new URL(`${base}/${slug}`)]));
}
