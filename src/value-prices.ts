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
