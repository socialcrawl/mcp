import { apiRequest } from "./client.js";
import { DISCOVERY_TIMEOUT_MS, noteRoute, routeMissing } from "./discovery-routes.js";
import type { ApiContext } from "./context.js";
import { priceDrivingParams } from "./pricing.js";
import { joinsCeiling, laneMaxCredits, quoteHydration } from "./hydration.js";
import { judgmentHoldMax, quoteJudgments } from "./judgments.js";
import { confirmThreshold } from "./session-spend.js";
import { perHandleHold, rowMeter, valueAndAddOnCeiling, valueAndAddOnCredits } from "./value-prices.js";
import { unitMeter } from "./unit-meters.js";
import type { Endpoint } from "./types.js";

/**
 * Cost guard (MCP-08): quote a call before it runs, refuse it when the quote
 * exceeds the caller's `max_credits`, and ask the user before anything above
 * `SOCIALCRAWL_CONFIRM_ABOVE` bills. Every step here is free: the quote is
 * local arithmetic or `GET /v1/utility/estimate` (0 credits), and a refusal or
 * a confirmation request never reaches a billing route.
 */

export type Confirmation = "accepted" | "declined" | "unsupported";

export interface Quote {
  /** Credits the call holds up front (its ceiling). */
  hold: number;
  source: "estimate" | "local";
  /** The API's estimator says the router would refuse this exact call (free 400). */
  rejection?: string;
}

/** The request exactly as it will be sent, for the API's estimator. */
export interface ExactCall {
  params?: Record<string, unknown>;
  body?: Record<string, unknown>;
}

export interface GuardInput {
  /** Hold for one call (one page); compared with `max_credits`. */
  hold: number;
  /** What the whole operation may spend; compared with the confirmation threshold. */
  exposure: number;
  maxCredits?: number;
  confirm?: boolean;
  /** Sentence subject, e.g. "This call" / "This walk". */
  subject: string;
}

export interface GuardStop {
  text: string;
  structured: Record<string, unknown>;
}

const present = (v: unknown): boolean => v !== undefined && v !== null && v !== "";

/**
 * The `pages` lever (API-280, API-281): `{platform}/profile/full` and
 * `prism/format-lift` read up to `max` pages in one call, the first at the flat
 * price and each further page at `step` credits (the posts endpoint's own page
 * price), refunding pages not read. The step is the band's spread over the
 * further pages; undefined when the band does not split into whole credits.
 */
export function pagesLever(e: Endpoint): { max: number; step: number } | undefined {
  const param = e.optionalParams.find((o) => o.name === "pages");
  if (!param || e.pricing.model !== "metered" || e.pricing.maxCost === undefined) return undefined;
  const fromText = /\b1-(\d+)\b/.exec(param.description ?? "");
  const max = param.maximum ?? (fromText ? Number(fromText[1]) : undefined);
  if (!max || max < 2) return undefined;
  const spread = e.pricing.maxCost - e.pricing.cost - joinsCeiling(e);
  const step = spread / (max - 1);
  return Number.isInteger(step) && step > 0 ? { max, step } : undefined;
}

/** Credits the further pages asked with `pages` add to the first page's price. */
function pagesCredits(e: Endpoint, params: Record<string, unknown>): number {
  const lever = pagesLever(e);
  const pages = Number(params.pages);
  if (!lever || !Number.isFinite(pages) || pages <= 1) return 0;
  return (Math.min(Math.floor(pages), lever.max) - 1) * lever.step;
}

/**
 * Whether a metered band is fully explained by the page, its `include=` joins,
 * its metered judgments, its `pages` lever, and the value prices and include
 * add-ons its text states (`value-prices.ts`) — then local arithmetic is exact.
 * Any other meter (per-row `limit`, page walks the rule describes) is not.
 */
export function bandExplained(e: Endpoint): boolean {
  if (e.pricing.model !== "metered" || e.pricing.maxCost === undefined) return true;
  const labels = e.judgments?.labels;
  const lever = pagesLever(e);
  const explained =
    (unitMeter(e)?.ceiling ?? rowMeter(e)?.ceiling ?? e.pricing.cost) +
    (lever ? (lever.max - 1) * lever.step : 0) +
    joinsCeiling(e) +
    valueAndAddOnCeiling(e) +
    (labels && (labels.metered.length > 0 || labels.free.includes("intent")) ? judgmentHoldMax(e) : 0) +
    (e.judgments?.relevance ? judgmentHoldMax(e) : 0);
  return e.pricing.maxCost <= explained;
}

/** Credits of the band's ceiling that belong to joins this call does not send. */
export function unaskedJoinCredits(e: Endpoint, include: string | undefined): number {
  const asked = new Set((include ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean));
  return (e.hydration ?? []).filter((l) => !asked.has(l.token.toLowerCase())).reduce((sum, l) => sum + laneMaxCredits(l), 0);
}

/**
 * What this call can hold, from the registry data shipped with the server: the
 * page, any `include=` joins and metered judgments the params switch on, and
 * the band's ceiling when a param the pricing rule names is present (a
 * plain call stays at the page price). `max_pages` multiplies the lot.
 */
/**
 * What the call itself holds before joins, judgments, further pages and add-ons,
 * when its rule meters it on something the params name: a batch priced per
 * handle (prism/profiles), a per-row meter on `limit` (comments/full: ceil(limit
 * / 4), at least 3; the affiliate lanes: limit x 107), or a unit price times
 * the units named (Trends places, Naver segments, find-accounts platforms).
 * `whole` means nothing else adds to it. Undefined: the page price.
 */
export function meteredBase(endpoint: Endpoint, params: Record<string, unknown>): { credits: number; basis: string; whole?: boolean } | undefined {
  const byHandle = perHandleHold(endpoint, params);
  if (byHandle !== undefined) return { credits: byHandle, basis: "each handle at its platform's price", whole: true };
  const units = unitMeter(endpoint);
  if (units) return units.hold(params);
  const rows = rowMeter(endpoint);
  if (rows) {
    const credits = rows.hold(params.limit);
    return { credits, basis: `metered on \`limit\` (${params.limit === undefined || params.limit === "" ? "its default" : String(params.limit)})` };
  }
  return undefined;
}

export function localQuote(endpoint: Endpoint, params: Record<string, unknown>): number {
  const p = endpoint.pricing;
  const metered = meteredBase(endpoint, params);
  if (metered?.whole) return metered.credits;
  const base = metered ? metered.credits : p.cost;
  let hold = base;
  const include = typeof params.include === "string" ? params.include : undefined;
  if ((endpoint.hydration?.length ?? 0) > 0) {
    const limit = Number(params.limit);
    hold = quoteHydration(endpoint, include, Number.isFinite(limit) ? limit : undefined).held - p.cost + base;
  }
  if (endpoint.judgments) hold += quoteJudgments(endpoint, params).held;
  hold += pagesCredits(endpoint, params);
  // A value that sets the page price (sort=likes) and a fixed include add-on
  // (include=segments, description, stats), as the rule states them.
  hold += valueAndAddOnCredits(endpoint, params);
  // A band that is nothing but the page, its joins and its judgments is
  // quoted exactly above; only a band that meters on something else is
  // budgeted at its ceiling — less the joins this call does not turn on.
  if (p.model === "metered" && p.maxCost !== undefined && !bandExplained(endpoint)) {
    if (priceDrivingParams(endpoint).some((name) => present(params[name]))) {
      hold = Math.max(hold, p.maxCost - unaskedJoinCredits(endpoint, include));
    }
  }
  const pages = Number(params.max_pages);
  if (Number.isFinite(pages) && pages > 1 && endpoint.optionalParams.some((o) => o.name === "max_pages")) {
    hold *= Math.floor(pages);
  }
  return hold;
}

/**
 * `GET /v1/utility/estimate` for one call (API-02): `id`, the params as a JSON
 * `params=` (it wins over flat keys and never collides with the route's own
 * `id`/`method`), `method` off GET, the body as JSON, `items` for a walk. The
 * payload's `data` (`valid`, `hold`, `expected_min/max`, `formula`, `levers`,
 * `rejection`, `warnings`), or undefined when the route is not deployed (404),
 * fails, or answers something else. Costs 0 credits.
 */
export async function fetchEstimateData(
  ctx: ApiContext,
  call: { id: string; method?: string; params?: Record<string, unknown>; body?: Record<string, unknown>; items?: number },
): Promise<Record<string, unknown> | undefined> {
  const query: Record<string, string> = { id: call.id };
  if (call.method && call.method !== "GET") query.method = call.method;
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(call.params ?? {})) if (present(v)) params[k] = v;
  if (Object.keys(params).length > 0) query.params = JSON.stringify(params);
  if (call.body && Object.keys(call.body).length > 0) query.body = JSON.stringify(call.body);
  if (call.items !== undefined) query.items = String(call.items);
  return estimateGet(ctx, query);
}

/** `GET /v1/utility/estimate?plan=<base64url JSON>` for several calls. Same fallbacks as one call. */
export async function fetchPlanEstimate(
  ctx: ApiContext,
  calls: Array<Record<string, unknown>>,
): Promise<Record<string, unknown> | undefined> {
  const plan = Buffer.from(JSON.stringify({ calls }), "utf8").toString("base64url");
  return estimateGet(ctx, { plan });
}

/** The estimate route, skipped once it answered 404 in this process, given up after DISCOVERY_TIMEOUT_MS. */
async function estimateGet(ctx: ApiContext, query: Record<string, string>): Promise<Record<string, unknown> | undefined> {
  const path = "/v1/utility/estimate";
  if (routeMissing(ctx.baseUrl, path)) return undefined;
  const response = await apiRequest(ctx, { method: "GET", path, query, raw: true, timeoutMs: DISCOVERY_TIMEOUT_MS });
  noteRoute(ctx.baseUrl, path, response);
  return estimatePayload(response);
}

function estimatePayload(response: string): Record<string, unknown> | undefined {
  if (/^Error(?::| \(\d+\):)/.test(response)) return undefined;
  try {
    const parsed = JSON.parse(response) as Record<string, unknown>;
    if (parsed.success === false) return undefined;
    const body = typeof parsed.data === "object" && parsed.data !== null ? parsed.data : parsed;
    return body as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/**
 * The API's own quote for the exact call: its hold, or the rejection the router
 * would answer with; undefined when the route is not deployed or fails.
 */
async function fetchEstimate(
  ctx: ApiContext,
  endpoint: Endpoint,
  params: Record<string, unknown>,
  exact?: ExactCall,
): Promise<{ hold: number } | { rejection: string } | undefined> {
  const isGet = endpoint.method === "GET";
  const body = await fetchEstimateData(ctx, {
    id: `${endpoint.platform}/${endpoint.resource}`,
    method: endpoint.method,
    params: exact ? exact.params : isGet ? params : undefined,
    body: exact ? exact.body : isGet ? undefined : params,
  });
  if (!body) return undefined;
  if (body.valid === false) {
    const r = body.rejection as { message?: unknown } | undefined;
    return typeof r?.message === "string" ? { rejection: r.message } : undefined;
  }
  return typeof body.hold === "number" && Number.isFinite(body.hold) && body.hold >= 0 ? { hold: body.hold } : undefined;
}

/**
 * Quote one call. The estimate route costs a round trip, so it is asked only
 * when the local quote could trip a guard (above `max_credits` or the
 * confirmation threshold): a cheap call goes straight through.
 */
export async function quoteCall(
  ctx: ApiContext,
  endpoint: Endpoint,
  params: Record<string, unknown>,
  maxCredits?: number,
  exact?: ExactCall,
): Promise<Quote> {
  const local = localQuote(endpoint, params);
  const bar = Math.min(confirmThreshold(), maxCredits ?? Number.POSITIVE_INFINITY);
  if (local <= bar || !ctx.apiKey) return { hold: local, source: "local" };
  const est = await fetchEstimate(ctx, endpoint, params, exact);
  if (est === undefined) return { hold: local, source: "local" };
  if ("rejection" in est) return { hold: 0, source: "estimate", rejection: est.rejection };
  return { hold: est.hold, source: "estimate" };
}

function confirmationStop(reason: string, exposure: number): GuardStop {
  return {
    text: `Confirmation required: ${reason} Nothing was billed. Ask the user, then repeat the call with confirm: true.`,
    structured: {
      ok: false,
      code: "CONFIRMATION_REQUIRED",
      retryable: false,
      reason,
      fix: "Ask the user whether to spend these credits; repeat the same call with confirm: true to proceed. Nothing was billed.",
      credits: { quoted_max: exposure },
    },
  };
}

/** Undefined means go ahead; otherwise the non-billed result to return instead. */
export async function checkGuard(ctx: ApiContext, g: GuardInput): Promise<GuardStop | undefined> {
  if (g.maxCredits !== undefined && g.hold > g.maxCredits) {
    return {
      text: `Error: Quoted hold of ${g.hold} credits exceeds max_credits (${g.maxCredits}). No credits were charged. Raise max_credits, or narrow the call (lower limit, drop include/label).`,
      structured: {
        ok: false,
        code: "OVER_MAX_CREDITS",
        retryable: false,
        reason: `Quoted hold of ${g.hold} credits exceeds max_credits (${g.maxCredits}).`,
        fix: "Raise max_credits or narrow the call; nothing was charged.",
        credits: { quoted_max: g.hold },
      },
    };
  }
  const threshold = confirmThreshold();
  if (g.exposure <= threshold || g.confirm === true) return undefined;

  const reason = `${g.subject} is quoted at up to ${g.exposure} credits, above the ${threshold}-credit confirmation threshold (SOCIALCRAWL_CONFIRM_ABOVE).`;
  const answer = ctx.confirm ? await ctx.confirm(`${reason} Spend up to ${g.exposure} credits?`) : "unsupported";
  if (answer === "accepted") return undefined;
  if (answer === "declined") return confirmationStop(`${reason} The user declined, so the call was not confirmed.`, g.exposure);
  return confirmationStop(reason, g.exposure);
}
