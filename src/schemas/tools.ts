import { z } from "zod";
import { getAllPlatformSlugs } from "../data/platforms.js";

const platformSlugs = getAllPlatformSlugs();

export const ListPlatformsInputSchema = z.object({}).strict();

export const ListEndpointsInputSchema = z.object({
  platform: z
    .enum(platformSlugs as [string, ...string[]])
    .optional()
    .describe(
      "Platform slug (e.g., 'tiktok', 'instagram', 'youtube'). Omit it and pass `search` to look for an endpoint across all platforms.",
    ),
  search: z
    .string()
    .optional()
    .describe(
      "Free-text search over endpoint names, summaries, descriptions, archetypes, and tags (e.g. 'transcript', 'reviews', 'followers'). Works with or without `platform` — without one it searches all platforms.",
    ),
  method: z
    .enum(["GET", "POST", "PATCH", "DELETE"])
    .optional()
    .describe("Only show endpoints served with this HTTP method."),
  maxCost: z
    .number()
    .min(0)
    .optional()
    .describe(
      "Only show endpoints that cost at most this many credits per call (metered endpoints are judged by their ceiling).",
    ),
  hydrating: z
    .boolean()
    .optional()
    .describe(
      "Only show endpoints that can fill their own rows in the same call via an `include=` row join (e.g. a search page that can carry engagement counts). Use it to find the one call that answers a question instead of a page plus one lookup per row.",
    ),
  detail: z
    .enum(["compact", "full"])
    .optional()
    .describe(
      "'full' (default for a single platform) prints every parameter with its type, range, enum values, and couplings. 'compact' prints the summary table only — use it when searching broadly.",
    ),
  page: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "Page number (default 1). Output longer than one response is paged, not truncated — the footer says how many pages there are and repeats your filters.",
    ),
}).strict();

/** A query-param value as an agent naturally writes it; sent as a string. */
const ParamScalarSchema = z.union([z.string(), z.number(), z.boolean()]);
const ParamValueSchema = z.union([ParamScalarSchema, z.array(ParamScalarSchema)]);

const MaxCreditsSchema = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe("Spend cap: refused free when the quoted hold exceeds it (collect: the walk's budget).");

const ConfirmSchema = z
  .boolean()
  .optional()
  .describe("true only once the user approved spending above the threshold (default 100 credits).");

export const RequestInputSchema = z.object({
  platform: z.string().min(1).describe("Platform slug, e.g. 'tiktok'. An unknown slug gets a did-you-mean."),
  resource: z
    .string()
    .min(1, "Resource path is required")
    .describe("Resource path, e.g. 'post/comments'; path params as 'jobs/{job_id}' + params.job_id, or the concrete path."),
  method: z
    .enum(["GET", "POST", "PATCH", "DELETE"])
    .optional()
    .describe("Only for a resource served by several methods (prism/jobs). Inferred: a body selects POST."),
  params: z
    .record(ParamValueSchema)
    .optional()
    .describe("Query params, e.g. { handle: 'x', limit: 10 }. Arrays join with commas (label). Sent as strings."),
  body: z
    .record(z.unknown())
    .optional()
    .describe("JSON body for POST batch endpoints, e.g. { ids: [...] }."),
  idempotencyKey: z
    .string()
    .min(16, "Idempotency-Key should be at least 16 characters (UUIDv4 recommended)")
    .optional()
    .describe("Makes a retry safe: a replay returns the original response for 0 credits (24h)."),
  fields: z.string().optional().describe("Row paths as socialcrawl_endpoint lists them, e.g. 'post.id,post.engagement.*' (or an array). Cuts tokens."),
  max_items: z.number().int().min(1).optional().describe("Show at most this many rows; the full page stays behind the result link."),
  format: z.enum(["json", "csv", "summary"]).optional().describe("json (default), csv (canonical columns) or summary."),
  max_credits: MaxCreditsSchema,
  confirm: ConfirmSchema,
}).strict();

export const CollectInputSchema = z.object({
  id: z.string().min(3).optional().describe("platform/resource of a paged endpoint, e.g. 'tiktok/post/comments'."),
  params: z.record(ParamValueSchema).optional().describe("Params for every page, as in socialcrawl_request. No cursor."),
  items: z.number().int().min(1).max(10000).optional().describe("Stop once this many unique rows are collected."),
  max_credits: MaxCreditsSchema,
  format: z.enum(["jsonl", "json", "csv"]).optional().describe("jsonl (default), json or csv."),
  fields: z.string().optional().describe("Row paths as socialcrawl_endpoint lists them, e.g. 'comment.text,comment.engagement.likes'."),
  confirm: ConfirmSchema,
  result_id: z.string().optional().describe("Read a stored result instead of walking. Free."),
  offset: z.number().int().optional().describe("result_id: first row."),
  limit: z.number().int().optional().describe("result_id: rows (200)."),
}).strict();

const MethodSchema = z.enum(["GET", "POST", "PATCH", "DELETE"]);

export const FindInputSchema = z.object({
  task: z
    .string()
    .max(500)
    .optional()
    .describe("The job in plain words; URLs and @handles in it are resolved and filled. Omit to list platforms."),
  platform: z.string().optional().describe("Only this platform's endpoints (slug, e.g. 'tiktok'); alone, lists them."),
  limit: z.number().int().min(1).max(10).optional().describe("Endpoints to return (default 3)."),
}).strict();

export const EndpointInputSchema = z.object({
  id: z
    .string()
    .min(1)
    .describe("'platform/resource' for its contract; a platform slug for its endpoint table; or a guide topic (errors, pricing, pagination, judgments, hydration, overview)."),
  method: MethodSchema.optional().describe("Only for an id served by several methods."),
  page: z.number().int().min(1).optional().describe("Page of a long guide (default 1)."),
}).strict();

const PlanCallSchema = z.object({
  id: z.string().min(3),
  method: MethodSchema.optional(),
  params: z.record(z.unknown()).optional(),
  body: z.record(z.unknown()).optional(),
  repeat: z.number().int().min(1).optional(),
});

export const EstimateInputSchema = z.object({
  id: z
    .string()
    .optional()
    .describe("'platform/resource'; a platform slug for its price table; none for the overview."),
  method: MethodSchema.optional(),
  params: z.record(ParamValueSchema).optional().describe("The exact params you will send."),
  body: z.record(z.unknown()).optional().describe("POST body, for batch endpoints."),
  calls: z.number().int().min(1).max(1_000_000).optional().describe("Number of such calls (an array is read as plan)."),
  items: z.number().int().min(1).optional().describe("Rows wanted (prices a walk)."),
  plan: z.array(PlanCallSchema).max(50).optional().describe("Several calls to total, instead of id."),
}).strict();

export const AccountInputSchema = z.object({
  view: z
    .enum(["balance", "transactions", "usage", "status", "freshness", "notifications"])
    .optional(),
  unread: z.boolean().optional(),
  kind: z.string().optional(),
  limit: z.number().int().min(1).max(100).optional().describe("Page size."),
  cursor: z.string().optional().describe("next_cursor of the last page."),
  request_id: z.string().optional().describe("One request's receipts."),
  from: z.string().optional(),
  to: z.string().optional(),
  group_by: z
    .string()
    .regex(/^(api_key|day|endpoint|tag)(,(api_key|day|endpoint|tag))*$/, "group_by is a comma list of api_key, day, endpoint, tag")
    .optional(),
  api_key_id: z.string().optional(),
  tag: z.string().optional().describe("transactions: receipts with this x-client-tag."),
}).strict();

export const ManageInputSchema = z.object({
  area: z.enum(["monitors", "cohorts", "web", "jobs", "discover", "review_history", "events", "search_runs", "creator_runs"]),
  action: z
    .string()
    .min(1)
    .describe(
      "monitors: create|list|get|runs|timeseries|export|pause|resume|update|delete. cohorts: create|add_members|estimate_cost|query|query_*|get|delete. web: scrape|search|map|extract|crawl|batch_scrape|agent|crawl_preview|job_*|monitor_*|session_*. jobs: submit|list|get. run_* = list|get|export|legs|cancel|resume|more. discover: run_*|schedule_*|input_*|follow. search_runs: run_*|run_include|watch_*|follow. creator_runs: run_*|run_save|follow. review_history: get|bulk_get|bulk_cancel. events: feed|ack|endpoint_*.",
    ),
  id: z.string().optional().describe("Resource id (events: consumer name)."),
  input: z
    .record(z.unknown())
    .optional()
    .describe("The action's fields (a job body may add max_credits, confirm). rows_new alert rules: socialcrawl_endpoint id=monitors."),
  idempotencyKey: z.string().min(16).optional().describe("Makes a write retry-safe."),
  dry_run: z.boolean().optional(),
}).strict();

export const CheckBalanceInputSchema = z.object({
  view: z
    .enum(["balance", "transactions"])
    .optional()
    .describe(
      "'balance' (default) returns the current credit balance and recent-deduction summary. 'transactions' returns the itemised credit ledger — every deduction and refund keyed by request_id, which is how you confirm what a metered endpoint actually charged after its upfront hold was refunded.",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("transactions: page size (1-100, default 50)."),
  cursor: z
    .string()
    .optional()
    .describe("transactions: opaque keyset cursor from a previous response's next_cursor."),
  requestId: z
    .string()
    .optional()
    .describe("transactions: fetch the receipt(s) for one request id (e.g. 'req-a1b2c3d4e5f6')."),
}).strict();

export const MonitorsInputSchema = z.object({
  action: z
    .enum(["create", "list", "get", "runs", "timeseries", "export", "pause", "resume", "update", "delete"])
    .describe(
      "Monitor operation: 'create' a scheduled monitor, 'list' your monitors, 'get' one, 'runs' for its run history, 'timeseries' for its metric series, 'export' its stored numbers as CSV or NDJSON, 'pause'/'resume' it, 'update' its monthly cap or email digest, or 'delete' it.",
    ),
  id: z
    .string()
    .regex(
      /^[A-Za-z0-9_-]{1,64}$/,
      "Monitor id must be 1-64 characters of letters, digits, '_' or '-'",
    )
    .optional()
    .describe("Monitor id. Required for get/runs/timeseries/export/pause/resume/delete."),
  recipe: z
    .string()
    .optional()
    .describe(
      "create: the recipe to run each cadence — any registered GET endpoint or Prism composite as 'platform/resource' (e.g., 'prism/brand-mentions', 'tiktok/profile'). Params may use relative tokens now-<N>d / now-<N>h, resolved at each run.",
    ),
  params: z
    .record(z.unknown())
    .optional()
    .describe("create: parameters passed to the recipe on every run (e.g., { keyword: 'acme' })."),
  cadence: z
    .string()
    .optional()
    .describe("create: 'hourly', 'daily', 'weekly', or a 5-field cron expression (e.g., '0 9 * * 1'). A cron is read in UTC unless `timezone` is set."),
  timezone: z
    .string()
    .min(1)
    .max(64)
    .optional()
    .describe(
      "create: IANA time zone a cron `cadence` is read in, daylight saving included (e.g., 'America/New_York' with '0 6-18/2 * * 1-5' runs every 2 hours from 6am to 6pm New York time on weekdays). Cron only. An unknown zone is a free 400 INVALID_TIMEZONE.",
    ),
  webhook_url: z
    .string()
    .optional()
    .describe("create: HTTPS URL that receives each run's signed (HMAC-SHA256) result."),
  name: z.string().optional().describe("create: optional human-readable label."),
  alert_rules: z
    .array(
      z.object({
        metric: z.string(),
        op: z.enum([
          "gt",
          "lt",
          "gte",
          "lte",
          "abs_change_gt",
          "pct_change_gt",
          "pct_change_lt",
        ]),
        value: z.number(),
        window: z.enum(["1d", "1w"]).optional(),
      }),
    )
    .optional()
    .describe(
      "create: optional alert rules on the recipe's computed metrics — e.g., [{ metric: 'negative_share', op: 'pct_change_gt', value: 25 }]; rows_new (new rows since the last run, tracking monitors) takes gt/gte: { metric: 'rows_new', op: 'gt', value: 0 }.",
    ),
  suppress_webhook_unless_alert: z
    .boolean()
    .optional()
    .describe("create: only fire the webhook when an alert rule trips (default false)."),
  output_schema: z
    .record(z.unknown())
    .optional()
    .describe("create: optional JSON schema to shape the delivered payload."),
  webhook_secret: z
    .string()
    .optional()
    .describe("create: optional signing secret (8-200 chars); otherwise one is generated and returned once."),
  track: z
    .object({
      metrics: z.array(z.string()).min(1).max(20),
      row_key: z.string().optional(),
      max_rows: z.number().int().min(1).max(200).optional(),
    })
    .strict()
    .optional()
    .describe(
      "create: a tracking monitor: the numbers to keep per row, e.g. { metrics: ['items[].post.engagement.views'] }. Needed for the rows_new alert; webhook_url becomes optional.",
    ),
  webhook_format: z
    .enum(["full", "rows", "chat"])
    .optional()
    .describe(
      "create: 'full' (default), 'rows' (one flat line per row and metric; needs track) or 'chat' (posts each new row as one line of text into a Slack, Microsoft Teams, Google Chat or Discord incoming-webhook URL; needs track with an items[] metric and row_key, and webhook_rows 'new'; a chat URL with full or rows is a free 400). Needs webhook_url.",
    ),
  webhook_rows: z
    .enum(["all", "new"])
    .optional()
    .describe("create: 'all' (default) or 'new' (only rows new since the previous run; needs track with an items[] metric and webhook_url)."),
  status: z
    .string()
    .optional()
    .describe(
      "Filter. For list: 'active' | 'paused' | 'all'. For runs: 'ok' | 'partial' | 'failed' | 'skipped'.",
    ),
  cursor: z.string().optional().describe("list/runs: pagination cursor."),
  limit: z.number().int().min(1).max(100).optional().describe("list/runs: page size (1-100, default 20)."),
  from: z.string().optional().describe("runs/timeseries/export: ISO start of the time window."),
  to: z.string().optional().describe("runs/timeseries/export: ISO end of the time window."),
  include: z
    .string()
    .regex(/^\s*(result|numbers)\s*(,\s*(result|numbers)\s*)?$/, "include is 'result', 'numbers' or 'result,numbers'")
    .optional()
    .describe("runs: 'result' (each run's stored result), 'numbers' (a track run's numbers and deltas) or 'result,numbers'."),
  metric: z
    .string()
    .optional()
    .describe("timeseries: comma-separated metric keys to project (defaults to all stable computed keys)."),
  row: z.string().optional().describe("timeseries (track monitors): comma-separated row ids to keep in the per-row series."),
  format: z.enum(["csv", "ndjson"]).optional().describe("export: 'csv' (default) or 'ndjson'."),
  shape: z
    .enum(["long", "rows"])
    .optional()
    .describe("export: 'long' (default: one line per run, row and metric) or 'rows' (one line per run and row, a column per metric, run_at_utc as DD/MM/YYYY HH:mm)."),
  max_credits_per_month: z
    .number()
    .int()
    .min(1)
    .max(10_000_000)
    .nullable()
    .optional()
    .describe("create/update/pause/resume: the most the monitor may bill in a calendar month (UTC); the run that would pass it is skipped unbilled and the monitor pauses with paused_because monthly_cap until the 1st. null (update) removes it. Refused below one run's price and on recipes whose sources bill themselves."),
  email_digest: z
    .enum(["off", "daily"])
    .optional()
    .describe("create/update/pause/resume: 'daily' emails a digest of the runs and keeps the monitor running when its webhook fails; 'off' (default)."),
}).strict();

export const WebInputSchema = z.object({
  action: z
    .enum([
      "scrape",
      "search",
      "search_semantic",
      "search_news",
      "similar",
      "research",
      "lists",
      "map",
      "extract",
      "crawl",
      "batch_scrape",
      "agent",
      "job_list",
      "job_get",
      "job_cancel",
      "job_errors",
      "crawl_preview",
      "monitor_create",
      "monitor_list",
      "monitor_get",
      "monitor_update",
      "monitor_delete",
      "monitor_checks",
      "session_create",
      "session_list",
      "session_get",
      "session_execute",
      "session_close",
    ])
    .describe(
      "Web operation. Sync (returns data now): scrape, search, search_semantic, search_news, similar, map, extract. Async jobs: crawl, batch_scrape, agent, research, lists → then job_get/job_list/job_cancel to poll, and job_errors for a job's per-page failure feed. crawl_preview dry-runs a crawl's parameters for free before you pay for it. Change detection: monitor_create/list/get/update/delete/checks. Interactive browser: session_create/list/get/execute/close.",
    ),
  id: z
    .string()
    .regex(
      /^[A-Za-z0-9_-]{1,128}$/,
      "Web resource id must be 1-128 chars of letters, digits, '_' or '-'",
    )
    .optional()
    .describe(
      "Job / monitor / session id. Required for *_get, *_cancel, *_delete, *_update, *_checks, *_execute, and job_errors actions. Returned by the matching *_create / *_list action.",
    ),
  input: z
    .record(z.unknown())
    .optional()
    .describe(
      "Operation parameters. For sync/GET actions these are query params (e.g. { url: 'https://example.com', formats: 'markdown,screenshot' } for scrape; { query: 'ai agents', limit: 10 } for search). For POST/PATCH actions this is the JSON body (e.g. { url, prompt, model } for agent; { url, cadence_minutes, webhook_url } for monitor_create; { code, language } for session_execute). Use socialcrawl_list_endpoints for platform 'web', or the 'web' get_docs topic, for the full per-action parameter list.",
    ),
  idempotencyKey: z
    .string()
    .min(16, "Idempotency-Key should be at least 16 characters (UUIDv4 recommended)")
    .optional()
    .describe(
      "Optional Idempotency-Key for the async job submitters (crawl, batch_scrape). Replays return the original job and deduct 0 credits.",
    ),
}).strict();

export const GetDocsInputSchema = z.object({
  page: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "Page number for long topics (default 1). Topics longer than one response are paged rather than truncated — the footer tells you how many pages there are. 'full' and the largest platform topics span several pages.",
    ),
  topic: z
    .string()
    .optional()
    .default("overview")
    .describe(
      "Documentation topic: 'overview', 'full', 'authentication', 'credits', 'pricing' (per-endpoint costs), 'pricing-rules' (every metered endpoint's exact charging rule), 'errors', 'idempotency', 'pagination', 'caching', 'hydration' (opt-in `include=` row joins), 'judgments' (free default labels/relevance and the metered presets), 'batch-jobs' (batches and background jobs), 'response-schema', 'limits', 'monitors', 'cohorts', 'discover-runs' (discover runs, schedules, review history), 'events' (event feed, webhook endpoints), 'discovery', or a platform slug (e.g., 'tiktok', or 'web' for the scraping/browser surface).",
    ),
}).strict();

export const PricingInputSchema = z.object({
  action: z
    .enum(["overview", "endpoint", "platform", "list", "hydration", "judgments"])
    .optional()
    .describe(
      "'overview' (default): the tier ladder, every free endpoint, every flat override, every metered band with its rule, judgments, cache TTLs, and the refund matrix. 'endpoint': one endpoint's exact price, metered rule, price-driving params, row joins, judgments, cost levers and worst case (needs platform + resource) — add `params` (the exact query you will send) and `calls` for an itemised hold and a whole-job budget. 'platform': the cost table for one platform (needs platform). 'list': rank/filter endpoints by price across platforms. 'hydration': every `include=` row join, what each fills, its per-row rate and what a fully-joined page holds. 'judgments': every endpoint with free default labels/relevance, which presets are metered, and the hold each opt-in takes (optionally scoped with `platform`).",
    ),
  platform: z
    .enum(platformSlugs as [string, ...string[]])
    .optional()
    .describe("Platform slug. Required for 'endpoint' and 'platform' actions; filters the 'list' action."),
  resource: z
    .string()
    .optional()
    .describe("Resource path for the 'endpoint' action (e.g., 'profile', 'comments', 'jobs/{job_id}')."),
  method: z
    .enum(["GET", "POST", "PATCH", "DELETE"])
    .optional()
    .describe(
      "HTTP method. Disambiguates the `web` platform, where one resource is served by several methods; also filters the 'list' action.",
    ),
  search: z
    .string()
    .optional()
    .describe("list: free-text filter over platform, resource, summary, and archetype."),
  model: z
    .enum(["ladder", "flat", "metered", "free"])
    .optional()
    .describe(
      "list: filter by billing model — 'ladder' (tier rate per request), 'flat' (per-endpoint override), 'metered' (query-dependent, ceiling deducted then refunded down), or 'free' (0 credits).",
    ),
  include: z
    .string()
    .optional()
    .describe(
      "endpoint: the `include=` row-join tokens you intend to send (comma-separated, e.g. 'engagement' or 'engagement,channel'). Turns the quoted band into the exact hold for that call, itemised per join. Costs nothing to ask.",
    ),
  rows: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "endpoint: the row cap you intend to send alongside `include` (the endpoint's own `limit`). A row join holds per row, so capping the rows caps the credits — quote it before you spend it.",
    ),
  params: z
    .record(z.string())
    .optional()
    .describe(
      "endpoint: the exact query params you intend to send (e.g. { include: 'engagement', label: 'mention', brand: 'Acme', max_pages: '3' }). Returns an itemised hold — the page, each join, each metered judgment — multiplied by `max_pages`. Costs nothing to ask.",
    ),
  calls: z
    .number()
    .int()
    .min(1)
    .max(1_000_000)
    .optional()
    .describe("endpoint: how many such calls you plan (e.g. 200 profiles), for a whole-job budget."),
  maxCost: z
    .number()
    .min(0)
    .optional()
    .describe("list: only endpoints that can cost at most this many credits (metered judged by their ceiling)."),
  minCost: z
    .number()
    .min(0)
    .optional()
    .describe("list: only endpoints that cost at least this many credits (metered judged by their floor)."),
  sort: z
    .enum(["cost_asc", "cost_desc", "platform", "name"])
    .optional()
    .describe("list: sort order (default 'cost_desc' — most expensive first)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(200)
    .optional()
    .describe("list: maximum rows to return (1-200, default 40)."),
}).strict();

export const DiscoverInputSchema = z.object({
  action: z
    .enum(["quickstart", "catalog", "endpoint", "capabilities", "plan", "llms", "freshness", "status"])
    .optional()
    .describe(
      "'quickstart' (default): auth, base URL, envelope, billing, the error taxonomy, limits, and a first call — GET /v1/utility/quickstart. 'capabilities': every cross-cutting parameter once (label presets per row family, relevance, judgments, include, since/stop_at_id, seen, max_pages, row filters, trim, fit, download_media) with what it does, what it costs and every endpoint that supports it — GET /v1/utility/capabilities (filter with `param`). 'plan': turn a job in plain words (`query`, e.g. 'track mentions of Acme on TikTok and Reddit') into the exact priced calls to make, in order — GET /v1/utility/plan (needs an API key; free). 'catalog': the machine-readable list of every endpoint with live metered-aware prices — GET /v1/utility/endpoints. 'endpoint': one endpoint's complete usage guide, params, pricing rule, cache, paging, example response, curl, and related endpoints — GET /v1/utility/endpoint. 'llms': the agent context corpus for the whole API or one platform — GET /v1/utility/llms. 'freshness': compare the live registry against this server's bundled catalogue to see whether this MCP version is current. 'status': every platform's live circuit-breaker state — GET /v1/status, the public meta route to read before retrying a persistent 502 or 503.",
    ),
  platform: z
    .string()
    .optional()
    .describe(
      "Scope to one platform slug (e.g. 'tiktok'). Applies to quickstart, catalog, and llms.",
    ),
  search: z
    .string()
    .optional()
    .describe("catalog: case-insensitive substring filter over endpoint paths and summaries."),
  method: z
    .enum(["GET", "POST", "PATCH", "DELETE"])
    .optional()
    .describe(
      "catalog: filter by HTTP method. endpoint: disambiguate a resource registered under more than one method (the stateful `web` family).",
    ),
  id: z
    .string()
    .optional()
    .describe(
      "endpoint (required): the endpoint id as 'platform/resource' (e.g. 'tiktok/profile'), a path ('/v1/tiktok/profile'), or a full URL.",
    ),
  param: z
    .string()
    .optional()
    .describe("capabilities: return one capability only, by parameter name (e.g. 'label', 'relevance', 'seen')."),
  query: z
    .string()
    .max(500)
    .optional()
    .describe("plan (required): the job in plain words, e.g. 'a creator's profile, posts and comments'."),
  format: z
    .enum(["markdown", "json"])
    .optional()
    .describe("llms: 'markdown' (default) returns the corpus text; 'json' returns a structured context object."),
  live: z
    .boolean()
    .optional()
    .describe(
      "Set false to answer from this server's bundled catalogue instead of calling the live API. Default is live whenever an API key is configured; without a key everything except 'llms' falls back to bundled data automatically.",
    ),
  page: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Page number (default 1). Long output is paged, not truncated."),
}).strict();

/**
 * Cohorts: the stateful audience-filtered mention search. Every bound here
 * mirrors `packages/social-api/src/platforms/cohorts/contract.ts`, so a call
 * that would be rejected by the API is rejected locally first, for free.
 */
export const CohortsInputSchema = z.object({
  action: z
    .enum([
      "create",
      "get",
      "delete",
      "add_members",
      "query",
      "query_status",
      "query_results",
      "query_cancel",
      "estimate_cost",
    ])
    .describe(
      "Cohort operation. Lifecycle order: 'create' a cohort → 'add_members' (up to 1,000 per call, 10,000 per cohort) → 'estimate_cost' locally to size max_credits → 'query' (async, 202) → 'query_status' until it succeeds → 'query_results' (page with cursor). Also 'get' a cohort, 'query_cancel' a running query, and 'delete' a cohort with everything under it. Everything except 'query' costs 0 credits.",
    ),
  cohort_id: z
    .string()
    .optional()
    .describe("Cohort id from 'create'. Required for get/delete/add_members/query."),
  query_id: z
    .string()
    .optional()
    .describe("Query id from 'query'. Required for query_status/query_results/query_cancel."),
  idempotencyKey: z
    .string()
    .uuid()
    .optional()
    .describe(
      "UUIDv4 for the write actions (create/add_members/query), which the API requires. Omit it and one is generated and echoed back — but supply your own (or reuse the echoed one) to make a retry replay the original call instead of creating a second cohort or reserving a second query.",
    ),
  name: z.string().max(120).optional().describe("create: human-readable label, up to 120 characters."),
  retention_days: z
    .number()
    .int()
    .min(7)
    .max(90)
    .optional()
    .describe(
      "create: 7-90, default 30. When it elapses the cohort and everything under it is purged. Uploading members or submitting a query renews the clock.",
    ),
  members: z
    .array(
      z.object({
        external_id: z
          .string()
          .optional()
          .describe("Your own opaque key, echoed back on every match and coverage row so you can join to your records. Optional in the API, but without it a match cannot be tied back to anything."),
        platform: z
          .enum([
            "instagram",
            "tiktok",
            "youtube",
            "twitter",
            "threads",
            "bluesky",
            "truth-social",
            "kwai",
            "twitch",
            "linkedin",
          ])
          .describe("The identity's platform. Only these ten are supported."),
        handle: z
          .string()
          .describe("The public account handle — or the full profile URL for LinkedIn."),
      }),
    )
    .max(1000)
    .optional()
    .describe(
      "add_members (or estimate_cost): up to 1,000 identities per call, 10,000 per cohort. Rows are FLAT — a member with identities on several platforms is several rows sharing one external_id, not a nested array. Re-sending an external_id updates its identity rather than adding a row, so a nightly full re-push is safe. LinkedIn takes the full profile URL, not a bare handle.",
    ),
  platform_counts: z
    .record(z.number().int().min(0))
    .optional()
    .describe(
      "estimate_cost: the panel's platform mix as { instagram: 4000, youtube: 1000, ... } when you want a ceiling without passing the identities themselves.",
    ),
  keywords: z
    .array(z.string())
    .max(20)
    .optional()
    .describe(
      "query (required): up to 20 terms. Matching is literal and whole-word after Unicode NFKC case-folding — no stemming, fuzzy matching, or brand-alias inference. Pass 'Acme' and 'AcmeCo' separately if you want both.",
    ),
  date_from: z
    .string()
    .optional()
    .describe(
      "query (required): a full RFC3339 timestamp (e.g. '2026-08-01T00:00:00.000Z'), not a bare calendar date. It bounds how far back each crawl reaches.",
    ),
  date_to: z.string().optional().describe("query: optional RFC3339 upper bound on the window."),
  max_pages_per_identity: z
    .number()
    .int()
    .min(1)
    .max(20)
    .optional()
    .describe(
      "query (required, no default) and estimate_cost: page budget per member, 1-20. Twitter, Bluesky, Threads and Twitch serve one fixed page per identity and ignore anything above 1.",
    ),
  max_items_per_identity: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .optional()
    .describe("query (required, no default): item budget per member, 1-1,000."),
  max_credits: z
    .number()
    .int()
    .min(1)
    .max(1_000_000)
    .optional()
    .describe(
      "query (required, no default): your own safety limit. Submission fails with a 400 before any credit is held if the computed ceiling exceeds it — run action 'estimate_cost' first to size it.",
    ),
  platforms: z
    .array(
      z.enum([
        "instagram",
        "tiktok",
        "youtube",
        "twitter",
        "threads",
        "bluesky",
        "truth-social",
        "kwai",
        "twitch",
        "linkedin",
      ]),
    )
    .optional()
    .describe("query: restrict the run to a subset of the platforms present in the cohort. Omit to query them all."),
  match: z
    .enum(["keywords", "topics", "both"])
    .optional()
    .describe(
      "query (opt-in topic matching, newly added and subject to availability): 'keywords' (default, literal matching only), 'topics' (keyword hits that are about a topic) or 'both' (keyword hits plus items about a topic that never say the keyword). 'topics'/'both' need `topics`. Not billed: the ceiling is the keyword query's.",
    ),
  topics: z
    .array(
      z
        .object({
          id: z
            .string()
            .min(1)
            .max(64)
            .regex(/^[A-Za-z0-9_-]+$/, "a topic id is 1-64 letters, digits, '_' or '-'")
            .describe("Your own id, unique in the query; echoed back in matched_topics."),
          description: z.string().min(1).max(300).describe("One plain sentence of what to look for, 1-300 characters."),
        })
        .strict(),
    )
    .min(1)
    .max(10)
    .optional()
    .describe("query: 1-10 topics of { id, description }, with match 'topics' or 'both'."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe("query_results: page size, 1-500 (default 100). It governs the coverage list too."),
  cursor: z
    .string()
    .optional()
    .describe("query_results: pass `next_cursor` back verbatim. Keep going until it is null."),
}).strict();
