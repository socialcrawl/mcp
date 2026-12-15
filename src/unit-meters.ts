import type { Endpoint } from "./types.js";

/**
 * Lanes whose hold is a unit price times the units a call names, stated in the
 * pricing rule (brand-report wave, API-472, API-474, API-475, 01/12/2026):
 *
 * - `google_trends/explore`: "5 credits per place that returns data", one
 *   place per distinct comma-separated `location` (none counts as one).
 * - `naver/search-trend`: "With `breakdown`, 5 credits per segment": `gender`
 *   and `device` split in two (one when the matching filter is set), `age` in
 *   the age bands (`ages` narrows them).
 * - `naver/shopping-insight/keyword`: "With `breakdown`, 5 credits per
 *   keyword": one request per keyword in `keyword`.
 * - `prism/find-accounts`: each platform's search at its lane price plus 1
 *   judged, and the profile lookups `profile_check` makes.
 * - `google/business/reviews`: small pages or started blocks of reviews.
 *
 * Each meter is read from the registry wording and switches itself off when
 * that wording is gone, so a changed rule falls back to the band's ceiling
 * (an over-quote) instead of a stale exact figure. The arithmetic mirrors the
 * API's own estimator (credits/dynamic-cost.ts in the backend).
 */

export interface UnitHold {
  credits: number;
  /** What the units were, for an itemised quote. */
  basis: string;
}

export interface UnitMeter {
  hold(params: Record<string, unknown>): UnitHold;
  /** The most any call holds, for the band check. */
  ceiling: number;
}

const str = (v: unknown): string => (v === undefined || v === null ? "" : String(v)).trim();
const csv = (v: unknown): string[] =>
  str(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const distinct = (xs: string[]): string[] => [...new Set(xs.map((x) => x.toLowerCase()))];
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function placesMeter(e: Endpoint): UnitMeter | undefined {
  const m = /^(\d+) credits per place that returns data\b/.exec(e.pricing.description ?? "");
  const max = e.pricing.maxCost;
  if (!m || max === undefined || !e.optionalParams.some((o) => o.name === "location")) return undefined;
  const per = Number(m[1]);
  const most = Math.floor(max / per);
  return {
    hold(params) {
      const n = Math.min(Math.max(1, distinct(csv(params.location)).length), most);
      return { credits: per * n, basis: `${plural(n, "place")} × ${per}cr` };
    },
    ceiling: per * most,
  };
}

function segmentsMeter(e: Endpoint): UnitMeter | undefined {
  const m = /\bWith `breakdown`, (\d+) credits per segment that returns data\b/.exec(e.pricing.description ?? "");
  const max = e.pricing.maxCost;
  const breakdown = e.optionalParams.find((o) => o.name === "breakdown");
  if (!m || max === undefined || !breakdown) return undefined;
  const per = Number(m[1]);
  // The age bands are the band's ceiling over the unit price (11 on search-trend: 55 / 5).
  const ageBands = Math.floor(max / per);
  const filterValues = (name: string): string[] => e.optionalParams.find((o) => o.name === name)?.enumValues ?? [];
  return {
    hold(params) {
      // Read as the API reads them: exact codes and values, case as sent.
      const split = str(params.breakdown);
      let n = 1;
      if (split === "age") {
        const asked = [...new Set(csv(params.ages))].filter((c) => /^[1-9]\d*$/.test(c) && Number(c) <= ageBands);
        n = asked.length > 0 ? asked.length : ageBands;
      } else if (split === "gender" || split === "device") {
        const all = filterValues(split);
        n = all.includes(str(params[split])) ? 1 : Math.max(1, all.length);
      } else {
        return { credits: e.pricing.cost, basis: "one request" };
      }
      return { credits: per * n, basis: `\`breakdown=${split}\`: ${plural(n, "segment")} × ${per}cr` };
    },
    ceiling: per * ageBands,
  };
}

function keywordSplitMeter(e: Endpoint): UnitMeter | undefined {
  const m = /\bWith `breakdown`, (\d+) credits per keyword that returns data\b/.exec(e.pricing.description ?? "");
  const max = e.pricing.maxCost;
  if (!m || max === undefined || !e.optionalParams.some((o) => o.name === "breakdown")) return undefined;
  const per = Number(m[1]);
  const most = Math.floor(max / per);
  return {
    hold(params) {
      if (str(params.breakdown) === "") return { credits: e.pricing.cost, basis: "one request" };
      const n = Math.min(Math.max(1, csv(params.keyword).length), most);
      return { credits: per * n, basis: `\`breakdown\`: ${plural(n, "keyword")} × ${per}cr` };
    },
    ceiling: per * most,
  };
}

// ── prism/find-accounts ────────────────────────────────────────────────

const FA_PLATFORMS = ["linkedin", "instagram", "tiktok", "twitter", "threads", "youtube", "facebook"] as const;
type FaPlatform = (typeof FA_PLATFORMS)[number];
type FaType = "person" | "company";
/** Each platform's search at its lane price, as the rule states it. */
const FA_SEARCH: Record<FaPlatform, number> = { linkedin: 10, instagram: 1, tiktok: 1, twitter: 1, threads: 1, youtube: 1, facebook: 1 };
const FA_JUDGE = 1;
/** One profile lookup's price; 0 = never looked up (X, YouTube, Facebook, a LinkedIn member). */
const FA_LOOKUP: Record<FaType, Record<FaPlatform, number>> = {
  person: { linkedin: 0, instagram: 1, tiktok: 1, twitter: 0, threads: 1, youtube: 0, facebook: 0 },
  company: { linkedin: 5, instagram: 1, tiktok: 1, twitter: 0, threads: 1, youtube: 0, facebook: 0 },
};
const FA_DEFAULTS: Record<FaType, FaPlatform[]> = {
  person: ["instagram", "tiktok", "twitter"],
  company: ["linkedin", "instagram", "tiktok", "twitter"],
};
const FA_CANDIDATES_MAX = 5;
const FA_PRE_RANK = 2;

/** The wording these tables were read from; any change switches the meter off. */
const FA_RULE = [
  "The searches at their own prices (1 credit each for Instagram, TikTok and X, 10 for LinkedIn) plus 1 credit per platform judged",
  "Threads, YouTube or Facebook, when named, is 1 credit for its search plus 1 for its judging (a Facebook page is never looked up by `profile_check`)",
  "(1 credit on Instagram, TikTok and Threads, 5 for a company page on LinkedIn)",
  "except a company's Instagram and TikTok, where the top two candidates are looked up before the ranking and the leading one after it when it ranked lower, so at most 3 lookups (3 credits) per platform",
  "With profile_check_scope=leader every platform makes one lookup, of the leading candidate",
];
const FA_DEFAULTS_TEXT = "Default: instagram, tiktok, twitter for a person; linkedin, instagram, tiktok, twitter for a company.";

function lookups(type: FaType, p: FaPlatform, candidates: number, leader: boolean): number {
  if (FA_LOOKUP[type][p] === 0) return 0;
  if (leader) return 1;
  if (type !== "company" || (p !== "instagram" && p !== "tiktok")) return 1;
  const pre = Math.min(FA_PRE_RANK, candidates);
  return pre + (candidates > pre ? 1 : 0);
}

function findAccountsMeter(e: Endpoint): UnitMeter | undefined {
  const rule = e.pricing.description ?? "";
  const platformsText = e.optionalParams.find((o) => o.name === "platforms")?.description ?? "";
  if (e.pricing.model !== "metered" || !FA_RULE.every((s) => rule.includes(s)) || !platformsText.includes(FA_DEFAULTS_TEXT)) return undefined;
  const quote = (type: FaType, platforms: FaPlatform[], check: boolean, candidates: number, leader: boolean): number =>
    platforms.reduce((sum, p) => sum + FA_SEARCH[p] + FA_JUDGE + (check ? FA_LOOKUP[type][p] * lookups(type, p, candidates, leader) : 0), 0);
  return {
    hold(params) {
      // An unknown type, platform or scope is a free 400: priced as the API's estimator prices it.
      const type: FaType = str(params.type).toLowerCase() === "company" ? "company" : "person";
      const asked = csv(params.platforms).map((p) => p.toLowerCase());
      const known = asked.every((p) => (FA_PLATFORMS as readonly string[]).includes(p));
      const platforms = asked.length > 0 && known ? FA_PLATFORMS.filter((p) => asked.includes(p)) : FA_DEFAULTS[type];
      const check = str(params.profile_check).toLowerCase() === "true";
      const c = Number(str(params.candidates));
      const candidates = Number.isInteger(c) && c >= 1 && c <= FA_CANDIDATES_MAX ? c : FA_CANDIDATES_MAX;
      const leader = str(params.profile_check_scope).toLowerCase() === "leader";
      return {
        credits: quote(type, platforms, check, candidates, leader),
        basis: `${type}: ${platforms.join(", ")} (each search + ${FA_JUDGE} judged${check ? ", with profile lookups" : ""})`,
      };
    },
    ceiling: quote("company", [...FA_PLATFORMS], true, FA_CANDIDATES_MAX, false),
  };
}

function googleReviewsMeter(e: Endpoint): UnitMeter | undefined {
  if (e.platform !== "google" || e.resource !== "business/reviews" || e.method !== "GET") return undefined;
  const rule = /^Set `depth` to 1 through (\d+) for (\d+) credits\. Otherwise, (\d+) credits per started (\d+) reviews returned\. The default depth of (\d+) holds (\d+) credits\./.exec(e.pricing.description ?? "");
  const depth = e.optionalParams.find((p) => p.name === "depth");
  if (!rule || depth?.minimum !== 1 || !depth.maximum) return undefined;
  const [, smallLimit, smallPrice, price, block, defaultDepth, defaultPrice] = rule.map(Number);
  if (!block || !price || smallPrice !== e.pricing.minCost || defaultPrice !== e.pricing.cost ||
      defaultDepth <= smallLimit || defaultPrice !== Math.ceil(defaultDepth / block) * price) return undefined;
  const maximum = depth.maximum;
  return {
    ceiling: Math.ceil(maximum / block) * price,
    hold(params) {
      const parsed = Number.parseInt(str(params.depth), 10);
      const n = Number.isFinite(parsed) ? Math.max(1, Math.min(maximum, parsed)) : defaultDepth;
      return {
        credits: n <= smallLimit ? smallPrice : Math.ceil(n / block) * price,
        basis: `up to ${plural(n, "review")}`,
      };
    },
  };
}

/** The unit meter this lane's rule states, or undefined. */
export function unitMeter(e: Endpoint): UnitMeter | undefined {
  if (e.pricing.model !== "metered") return undefined;
  return googleReviewsMeter(e) ?? placesMeter(e) ?? segmentsMeter(e) ?? keywordSplitMeter(e) ?? findAccountsMeter(e);
}
