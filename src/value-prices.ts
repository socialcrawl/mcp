import { findEndpoint } from "./data/endpoints.js";
import type { Endpoint } from "./types.js";

/**
 * Two price levers the registry states in words rather than as join lanes,
 * read from that wording so they cannot drift from the API's pricer:
 *
 * - A value of an enum param that sets the page price (UDC-13, 30/11/2026:
 *   `twitter/tweet/replies?sort=likes` is 2 credits a page, other orders the
 *   lane's 1). The param's text has a sentence that opens with the value and
 *   says it "costs N credits".
 * - A fixed `include=` add-on no join lane prices (UDC-40 and UDC-57: the
 *   transcript lanes' `segments` and `description`; `instagram/profile/reels`
 *   `stats`). The pricing rule has a sentence naming `include=<token>` alone
 *   that either "adds N credits" (N on top) or says "N is held up front" (N in
 *   place of the call's own price).
 *
 * `bandExplained` counts both, so a band they complete is quoted exactly; a
 * band they do not complete still falls back to its ceiling.
 *
 * Two more meters, from the same wording (API-447, API-450, API-451):
 *
 * - A per-row meter on `limit` (`facebook/post/comments/full` "holds
 *   `ceil(limit / 4)` (at least 3)", the TikTok Shop affiliate lanes "holds
 *   limit x 107"): the call holds that from the limit sent, or from the
 *   limit's stated default, in place of the page price.
 * - A per-handle hold on a batch (`prism/profiles` `include: "insights"` "holds
 *   36 credits a handle"): the sum of each handle's own platform price, and the
 *   hold for the handles on a platform that carries insights.
 */

const sentences = (text: string | undefined): string[] => (text ?? "").split(/(?<=\.)\s+/).filter(Boolean);
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface ValuePrice {
  param: string;
  value: string;
  /** Credits a page costs with this value (in place of the lane's own price). */
  credits: number;
}

export function valuePagePrices(e: Endpoint): ValuePrice[] {
  const out: ValuePrice[] = [];
  for (const o of e.optionalParams) {
    if (!o.enumValues || o.enumValues.length === 0) continue;
    for (const s of sentences(o.description)) {
      const cost = /\bcosts (\d+) credits?\b/.exec(s);
      if (!cost) continue;
      const value = o.enumValues.find((v) => new RegExp(`^\`?${escape(v)}\`?\\s`).test(s));
      if (value !== undefined) out.push({ param: o.name, value, credits: Number(cost[1]) });
    }
  }
  return out;
}

export interface IncludeAddOn {
  token: string;
  /** Credits this token adds to the call's hold. */
  credits: number;
}

export function includeAddOns(e: Endpoint): IncludeAddOn[] {
  const rule = e.pricing.description;
  if (e.pricing.model !== "metered" || !rule) return [];
  const joined = new Set((e.hydration ?? []).map((l) => l.token.toLowerCase()));
  const out: IncludeAddOn[] = [];
  for (const s of sentences(rule)) {
    const tokens = [...new Set([...s.matchAll(/\binclude=([a-z_]+)/g)].map((m) => m[1]!))];
    if (tokens.length !== 1) continue;
    const token = tokens[0]!;
    if (joined.has(token) || out.some((a) => a.token === token)) continue;
    const adds = new RegExp(`^include=${escape(token)} adds (\\d+) credits?\\b`).exec(s);
    const held = /\b(\d+) is held up front\b/.exec(s);
    if (adds) out.push({ token, credits: Number(adds[1]) });
    else if (held && s.startsWith(`include=${token} `)) out.push({ token, credits: Math.max(0, Number(held[1]) - e.pricing.cost) });
  }
  return out;
}

export interface RowMeter {
  /** Credits held for this `limit` (the limit's own default when none is sent). */
  hold(limit: unknown): number;
  /** What the largest allowed `limit` holds; undefined when the limit has no maximum. */
  ceiling: number | undefined;
}

/**
 * A metered band whose rule says what a `limit` holds: "holds `ceil(limit / 4)`
 * (at least 3)" or "holds limit x 107". The default limit is the one in the
 * `limit` param's own text ("Default 300").
 */
export function rowMeter(e: Endpoint): RowMeter | undefined {
  const rule = e.pricing.description;
  const limit = e.optionalParams.find((o) => o.name === "limit");
  if (e.pricing.model !== "metered" || !rule || !limit) return undefined;
  const dflt = /\bDefault (\d[\d,]*)/.exec(limit.description ?? "");
  if (!dflt) return undefined;
  const fallback = Number(dflt[1]!.replace(/,/g, ""));
  const rows = /\bholds `?ceil\(limit \/ (\d+)\)`?(?: \(at least (\d+)\))?/.exec(rule);
  const each = /\bholds `?limit x (\d+)`?/.exec(rule);
  let price: ((n: number) => number) | undefined;
  if (rows) {
    const per = Number(rows[1]);
    const floor = rows[2] ? Number(rows[2]) : 0;
    price = (n) => Math.max(floor, Math.ceil(n / per));
  } else if (each) {
    const per = Number(each[1]);
    price = (n) => n * per;
  }
  if (!price) return undefined;
  const priced = price;
  const max = limit.maximum;
  const clamp = (n: number): number => (max !== undefined ? Math.min(n, max) : n);
  return {
    hold(raw) {
      const n = Number(raw);
      return priced(clamp(raw !== undefined && raw !== null && raw !== "" && Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback));
    },
    ceiling: max !== undefined ? priced(max) : undefined,
  };
}

const INSIGHTS_RULE = /include: "insights" \(([^)]*?) handles only\)[^]*?holds (\d+) credits a handle/;
const PROFILE_RESOURCES = ["profile", "channel"];

/**
 * The exact hold of a batch whose rule prices each handle on its own platform
 * (`prism/profiles`): each handle's profile price, and the insights hold on
 * the platforms that carry insights when `include` has it. Undefined when the
 * call joins posts or comments (their pages are the band's ceiling), or a
 * handle's platform has no profile price here.
 */
export function perHandleHold(e: Endpoint, params: Record<string, unknown>): number | undefined {
  const rule = e.pricing.description;
  const items = params.items;
  if (e.pricing.model !== "metered" || !rule || !Array.isArray(items) || items.length === 0) return undefined;
  const meter = INSIGHTS_RULE.exec(rule);
  if (!meter) return undefined;
  const carriers = new Set(meter[1]!.split(/,|\band\b/).map((t) => t.trim().toLowerCase()).filter(Boolean));
  const insightsHold = Number(meter[2]);
  for (const name of ["posts_limit", "comments_top_posts", "comments_per_post", "comments_select_by"]) {
    if (params[name] !== undefined && params[name] !== null && params[name] !== "") return undefined;
  }
  const asked = (typeof params.include === "string" ? params.include : "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (asked.some((t) => t !== "insights" && t !== "about")) return undefined;
  let total = 0;
  for (const item of items) {
    const platform = typeof (item as { platform?: unknown })?.platform === "string" ? (item as { platform: string }).platform.toLowerCase() : "";
    const profile = PROFILE_RESOURCES.map((r) => findEndpoint(platform, r, "GET")).find((x) => x !== undefined);
    if (!profile) return undefined;
    total += profile.pricing.cost + (asked.includes("insights") && carriers.has(platform) ? insightsHold : 0);
  }
  return total;
}

/** Credits the value-priced params and include add-ons of this call add to the page price. */
export function valueAndAddOnCredits(e: Endpoint, params: Record<string, unknown>): number {
  let extra = 0;
  for (const v of valuePagePrices(e)) {
    if (String(params[v.param] ?? "").trim().toLowerCase() === v.value.toLowerCase()) extra += Math.max(0, v.credits - e.pricing.cost);
  }
  const include = typeof params.include === "string" ? params.include : "";
  const asked = new Set(include.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean));
  for (const a of includeAddOns(e)) if (asked.has(a.token)) extra += a.credits;
  return extra;
}

/** The most the value-priced params and include add-ons can add (for the band check). */
export function valueAndAddOnCeiling(e: Endpoint): number {
  const byParam = new Map<string, number>();
  for (const v of valuePagePrices(e)) byParam.set(v.param, Math.max(byParam.get(v.param) ?? 0, v.credits - e.pricing.cost));
  return [...byParam.values()].reduce((s, n) => s + Math.max(0, n), 0) + includeAddOns(e).reduce((s, a) => s + a.credits, 0);
}
