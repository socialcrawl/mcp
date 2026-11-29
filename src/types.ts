export interface ParamDef {
  name: string;
  required: boolean;
  description: string;
  example: string;
}

export type OptionalParamType = "string" | "boolean" | "integer" | "enum";

export interface OptionalParam {
  name: string;
  type: OptionalParamType;
  enumValues?: string[];
  /** Inclusive lower bound for an integer param. */
  minimum?: number;
  /** Inclusive upper bound for an integer param. */
  maximum?: number;
  /**
   * Presence coupling — this param is a silent no-op upstream unless the named
   * sibling is also supplied, so the API rejects it pre-billing with a 400
   * (e.g. GitHub honours `order` only alongside `sort`).
   */
  requires?: string;
  /**
   * Value coupling — when this param is present the named companion must equal
   * `value`. An absent companion is auto-injected with it (a documented
   * default); a conflicting one is a pre-billing 400 (e.g. Reddit `timeframe`
   * only applies with `sort=top`).
   */
  couplesWith?: { param: string; value: string };
  description?: string;
  example?: string;
  /**
   * On non-GET endpoints, distinguishes a query-string param from a JSON-body
   * param (e.g. the YouTube batch `hl` param must ride the query, not the
   * body). Absent on GET endpoints, where every param is a query param.
   */
  in?: "query" | "body";
}

/**
 * Per-entry constraint on a comma-separated LIST param. Applies to required
 * params too, which `OptionalParam` cannot describe. `max` caps the number of
 * entries; `enumValues` restricts each individual entry.
 */
export interface CsvConstraint {
  max?: number;
  enumValues?: string[];
}

export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

export type CreditTier = "standard" | "advanced" | "premium";

/**
 * How an endpoint is billed.
 * - `ladder`  — the flat 1/5/10 tier rate, charged per request.
 * - `flat`    — a per-endpoint override off the ladder (e.g. `search/everywhere`
 *   at 20cr, the 0cr management + discovery endpoints).
 * - `metered` — query-dependent. An upfront ceiling is deducted and refunded
 *   down to the work actually done; `minCost`/`maxCost` bound the real charge
 *   and `description` states the exact rule.
 */
export type PricingModel = "ladder" | "flat" | "metered";

export interface Pricing {
  /** Static (query-independent) cost — the base for a metered endpoint. */
  cost: number;
  tier: CreditTier;
  /** What this endpoint's tier would cost on the plain 1/5/10 ladder. */
  ladderCost: number;
  model: PricingModel;
  /** Metered floor — the least this endpoint can ever charge. */
  minCost?: number;
  /** Metered ceiling — the most this endpoint can ever charge. */
  maxCost?: number;
  /** Items per billed page, when the meter bills per page at a fixed size. */
  pageSize?: number;
  /** Exact customer-facing wording for a dynamic price, from the registry. */
  description?: string;
}

/**
 * How an endpoint paginates. `style` names the cursor family; `nativeParam` is
 * the upstream's own param name (the universal `cursor` alias maps onto it, and
 * both are accepted).
 */
export interface PaginationInfo {
  style: "cursor" | "offset" | "page";
  nativeParam: string;
  /** Native page-size param the universal `limit` maps to, when supported. */
  limitParam?: string;
  /** Upper bound applied to `limit` before it is forwarded, when known. */
  limitMax?: number;
}

export interface CacheInfo {
  category: "profile" | "post" | "comments" | "search" | "analytics" | "immutable";
  /** Resolved TTL in seconds. `0` means this endpoint is never cached. */
  ttlSeconds: number;
}

export interface UpstreamInfo {
  /** Dispatch strategy (`scrapecreators` is the default proxy). */
  kind: string;
  /** Ordered fallback sources tried when the primary fails or returns empty. */
  fallbackKinds?: string[];
}

/**
 * One opt-in row-join lane declared on an endpoint (the backend's "hydration
 * engine", `packages/social-api/src/hydrate-list.ts`).
 *
 * A list endpoint whose rows are thin by construction — a Pinterest search row
 * carries no save count, a LinkedIn reactor row no follower count — declares a
 * sibling endpoint on the same platform that already answers that for ONE row,
 * plus a token the caller puts in `include` to join every row to it inside the
 * same call. The caller who does not ask pays exactly what they always paid.
 *
 * Billing is hold-then-keep, not a flat surcharge: the ceiling is held up
 * front, `creditsPerItem` is KEPT for each row a fresh sibling lookup actually
 * filled, and every other slot is refunded. Rows served from the sibling's own
 * cache are free, rows the sibling could not fill are free, and a page that
 * joined in full is cached whole so an immediate repeat is 0 credits.
 *
 * An endpoint offering several tokens (YouTube's `engagement,channel`) carries
 * one lane per token, and a request pays the sum of the lanes it asked for.
 */
export interface HydrationLane {
  /** CSV query param carrying the opt-in tokens — `include` everywhere today. */
  param: string;
  /** The token that switches this lane on, e.g. `engagement`. */
  token: string;
  /** Sibling endpoint that fills one row, as `platform/resource`. */
  sibling: string;
  /** Sibling's HTTP method when it is not GET (YouTube's batch siblings). */
  siblingMethod?: string;
  /** Canonical leaves this lane writes on each row, as the caller reads them. */
  fills: string[];
  /** Credits KEPT per row a fresh sibling lookup filled. */
  creditsPerItem: number;
  /** Most rows this lane will ever join on one page — the ceiling multiplier. */
  maxItems: number;
  /**
   * Rows joined when the token is present and the caller sent no row cap. The
   * caller buys the whole page by sending `rowLimitParam` explicitly.
   */
  defaultRowLimit?: number;
  /** Integer param that caps rows joined, and with them the credits held. */
  rowLimitParam?: string;
  /**
   * A batch sibling answers `size` keys in one lookup and never keeps more than
   * `creditCap` for it, so the hold is the cheaper of per-row and per-chunk.
   */
  batch?: { size: number; creditCap: number };
  /** Whether a sibling cache hit fills a row for free (true almost always). */
  cacheSibling: boolean;
  /** `_warnings` tokens: nothing filled / some rows not filled. */
  warnings: { unavailable: string; partial: string };
  /**
   * Leaves this lane may OVERWRITE rather than only fill, on a row that flags
   * its own value approximate (LinkedIn's rounded follower buckets).
   */
  replaceApproximate?: string[];
  /**
   * Set only on an automatic join (`Endpoint.automaticJoins`): the lane runs on
   * every call, free, unless the caller sends `unlessParam=unlessValue`.
   */
  defaultOn?: { unlessParam: string; unlessValue: string };
}

/**
 * The SocialCrawl judgments an endpoint offers on its rows (labels and/or
 * relevance), from the backend's `labels/` engine. On by default and free:
 * every row of a judged list carries `computed.labels` (and
 * `computed.relevance` on a search) at no extra credit. Only the presets in
 * `labels.metered`, `label=intent` with `offer=`, and a caller-written
 * relevance topic (`relevant_to=`) add credits: a hold of one credit per
 * started `rowsPerCredit` rows of the page's judged-row cap, refunded down to
 * the rows actually judged fresh. `<offParam>=off` returns the page unjudged.
 */
export interface Judgments {
  /** `judgments` — `off` turns the free default judgments off. */
  offParam: string;
  labels?: {
    /** CSV param that asks for presets — `label` everywhere today. */
    param: string;
    /** Every preset this lane offers, in published order. */
    presets: string[];
    /** Presets on by default and free when asked for explicitly too. */
    free: string[];
    /** Presets that add credits (1 per started `rowsPerCredit` fresh rows). */
    metered: string[];
    rowsPerCredit: number;
    /** Where the judged rows live: `items[].post`, `items[].comment`, `items[].review`. */
    rowPath: string;
  };
  relevance?: {
    /** `relevance` — `score` or `filter`. */
    param: string;
    values: string[];
    /** The request param judged against by default (free) — usually `query`. */
    topicParam: string;
    /** The caller-written topic param that makes relevance metered. */
    meteredTopicParam: string;
    rowsPerCredit: number;
  };
}

/** A param worth knowing about on this endpoint, with what it buys you. */
export interface FeaturedParam {
  name: string;
  benefit: string;
  example: string;
}

/** A related endpoint (composite, batch, cross-platform twin) and why. */
export interface RelatedEndpoint {
  /** `platform/resource`. */
  id: string;
  why: string;
}

export interface Platform {
  slug: string;
  name: string;
  endpointCount: number;
  description: string;
  /** false for research / commerce / dev-ecosystem sources. */
  social: boolean;
  /** Manifest grouping: major, additional, commerce, linkPages, adLibraries, utility. */
  category?: string;
}

export interface Endpoint {
  platform: string;
  resource: string;
  /**
   * HTTP method the backend serves this endpoint with. Most endpoints are GET
   * (query params); batch endpoints (e.g. youtube/videos, prism/profiles) and
   * the stateful `web` platform use POST/PATCH/DELETE with a JSON body and/or
   * `{path}` params. The resource string embeds any path params as `{name}`.
   */
  method: HttpMethod;
  /** Required params (query, path, or JSON-body depending on `method`). */
  params: ParamDef[];
  /** Optional params forwarded to upstream when provided. */
  optionalParams: OptionalParam[];
  /**
   * Groups of mutually-substitutable params. Each inner array is a set
   * where at least ONE member must be provided at request time.
   * Members always live in `optionalParams`, never in `params`.
   */
  oneOfGroups: string[][];
  /** Per-entry constraints on comma-separated list params, keyed by param name. */
  csvConstraints?: Record<string, CsvConstraint>;
  creditTier: CreditTier;
  /** Static per-request cost. For a metered endpoint this is only the base. */
  creditCost: number;
  /** Full billing model — tier, flat override, or metered band. */
  pricing: Pricing;
  archetype: string;
  summary: string;
  description: string;
  /** `sync` (default), `sse` (streamed), or `async` (submit + poll). */
  execution?: "sync" | "sse" | "async";
  /**
   * When this endpoint streams instead of returning a JSON envelope:
   * `accept-header`, `always`, `sse-default` (streams unless the request asks
   * for JSON with `stream=false` or `Accept: application/json`), or
   * `"<param>=<value>"` for a query trigger.
   */
  streaming?: string;
  /**
   * The endpoint's own route budget in milliseconds, when it runs on a
   * dedicated function longer than the shared 60 s one (registry
   * `routeBudgetMs`). The client waits past it (`timeouts.ts`).
   */
  route_budget_ms?: number | null;
  /**
   * Client timeout the API recommends, in seconds (registry dump v4). Null or
   * absent until measured latency exists; the MCP then falls back to `budget_ms`
   * and the execution-mode defaults (`timeouts.ts`).
   */
  recommended_timeout_s?: number | null;
  /** Server-side latency budget in milliseconds, when the registry carries one. */
  budget_ms?: number | null;
  pagination?: PaginationInfo;
  /** Walks every page server-side (composites that harvest to completion). */
  paginatable?: boolean;
  /** A list endpoint that genuinely does not paginate — why. */
  singlePage?: string;
  /**
   * `limit` is collect-until-N (walk pages until N unique items) rather than a
   * page size — why.
   */
  collectUntilN?: string;
  /** Upstream 404 means "zero items": coerced to 200 `{items:[]}` + refund. */
  emptyOn404?: boolean;
  cache: CacheInfo;
  upstream: UpstreamInfo;
  /** `prism` marks a server-side composite that fans out across many legs. */
  family?: string;
  /** Human action name for UI surfaces (e.g. "Cancel Job"). */
  actionLabel?: string;
  /** Chip-row group label (e.g. "Crawl Jobs", "Monitors"). */
  group?: string;
  tags?: string[];
  /** Extra contract facts a caller must know (limits, evidence states, …). */
  contractDetails?: string[];
  /** Descriptions for notable response fields. */
  responseFields?: Record<string, string>;
  /**
   * Where the rows actually live inside the envelope, so an agent can reach
   * them without guessing: `root` is the path under the response (`data.items[]`
   * for a list, `data.author` for a singular object) and `itemKey` names the
   * per-row wrapper inside a list item. Absent for passthrough archetypes
   * (Analytics, Transcript, Audience, WebPage), whose payload has no fixed shape.
   */
  responseShape?: { root: string; itemKey?: string };
  /**
   * Opt-in row joins this endpoint offers, one entry per `include` token.
   * Absent on an endpoint that declares none — which is most of them.
   */
  hydration?: HydrationLane[];
  /**
   * Joins the API runs on every call without being asked (YouTube's exact
   * publish dates), each switched off by its `defaultOn` param. Free today
   * (`creditsPerItem: 0`); listed so a caller knows where a leaf comes from
   * and which param turns the extra latency off.
   */
  automaticJoins?: HydrationLane[];
  /** Label / relevance judgments this endpoint offers on its rows. */
  judgments?: Judgments;
  /** Up to three params worth knowing about, with a one-line benefit each. */
  featuredParams?: FeaturedParam[];
  /** Related-by-job endpoints, each with the reason it is related. */
  related?: RelatedEndpoint[];
  /** What the endpoint is for, in the registry's words (dump v4). The ranker reads it. */
  purpose?: EndpointPurpose;
  /** Job taxonomy (dump v4): `purpose` (data_retrieval, account_control, ...) and `job_family`. */
  taxonomy?: EndpointTaxonomy;
  /** Measured latency over recent calls, in milliseconds (dump v4), when sampled. */
  latency_ms?: LatencyStats;
}

/**
 * Registry `purpose` block: one line each, generated from the same source as the skill.
 * Every field is nullable: an endpoint can reach the dump before its copy is written,
 * and consumers fall back to `Endpoint.summary` (or skip the line).
 */
export interface EndpointPurpose {
  summary: string | null;
  returns: string | null;
  use_when: string | null;
  not_for: string | null;
}

/** Job taxonomy; null while an endpoint is not classified yet. */
export interface EndpointTaxonomy {
  purpose: string | null;
  job_family: string | null;
  takes_item_id_from_another_endpoint?: boolean;
}

export interface LatencyStats {
  p50: number;
  p95: number;
  p99: number;
  /** Calls sampled. */
  n: number;
  provisional?: boolean;
  low_sample?: boolean;
}

/** One response field an endpoint returns (dump v4 `outputs.fields[]`). Absent facts are null. */
export interface OutputField {
  /** Path relative to the row (`comment.text`) or the page (`data.total`). */
  path: string;
  type: string;
  nullable: boolean;
  meaning: string | null;
  /** Observed fill rate, 0 to 1, when measured. */
  fill: number | null;
  /** True when seen filled in a live capture. */
  live: boolean | null;
  /** The param that switches this field on (`label=toxic`), when it is opt-in. */
  opt_in?: string;
  /** `fallback`: only filled when the call falls back to a secondary source. */
  source_hint?: string;
}

/**
 * The contract's paging facts (registry dump `paging`). Every null means
 * unknown, never "none". `page_size` already follows the registry precedence
 * (pricing page size > a code constant > agreeing captures > a baseline).
 */
export interface EndpointPaging {
  style: string;
  page_size: number | null;
  /** `declared`, `param_default` or `observed`. */
  page_size_source: string | null;
  /** Agreeing live captures behind an observed size. */
  observed_n: number | null;
  page_size_max: number | null;
  max_pages: number | null;
  max_pages_when: string | null;
  /** e.g. `ceil(N/50) x 5-10` or `N rows x 5`. */
  per_n_items: string | null;
  /** `flat`, `per_page`, `per_row` or `unknown`. */
  price_basis: string | null;
  /** Credits per page; `max` null when only the floor is proven. */
  credits_per_page: { min: number; max: number | null } | null;
  credits_per_row: number | null;
}

/** What one endpoint returns (dump v4 `outputs`). */
export interface EndpointOutputs {
  archetype: string;
  /** Where the rows live, e.g. `data.items[].comment`. */
  rows_at: string | null;
  fields: OutputField[];
  /** Fields the archetype declares but this endpoint never fills. */
  never_filled: string[];
  /** Page-level keys beside the rows (`data.total`, `data.labels`, ...). */
  page_level: string[];
  /** `field_map` (declared), `inferred_sample` (from a captured response) or `unknown`. */
  source: string;
  /** Where an inferred field list came from (`{ file }`). */
  inferred_from?: Record<string, string>;
}

export interface SocialCrawlSuccessResponse {
  success: true;
  platform: string;
  endpoint: string;
  data: unknown;
  credits_used: number;
  credits_remaining: number;
  request_id: string;
  cached: boolean;
}

export interface SocialCrawlErrorResponse {
  success: false;
  error: {
    type: string;
    message: string;
    status: number;
    doc_url?: string;
  };
  credits_remaining?: number;
  request_id?: string;
}

export type SocialCrawlResponse = SocialCrawlSuccessResponse | SocialCrawlErrorResponse;
