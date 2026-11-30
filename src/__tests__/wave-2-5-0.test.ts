import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { PLATFORMS, findPlatform } from "../data/platforms.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { quoteHydration } from "../hydration.js";
import { quoteJudgments } from "../judgments.js";
import { localQuote } from "../cost-guard.js";
import { formatCost } from "../pricing.js";
import { timeoutSecondsFor, wantsStream } from "../timeouts.js";
import { asyncJobEligible } from "../tools/request.js";
import type { Endpoint } from "../types.js";
import { getDoc } from "../data/docs.js";
import { structureEnvelope } from "../result.js";

/**
 * The 2.5.0 sync (UPGRADE-LOG API-231 to API-314, registry 7aae61a8f35b,
 * deployed dff9cf4d9 on 29/11/2026). Each block names the contract rows it pins.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const optional = (e: Endpoint) => e.optionalParams.map((o) => o.name);
const opt = (e: Endpoint, name: string) => e.optionalParams.find((o) => o.name === name);

describe("2.5.0 catalogue: counts and fingerprint", () => {
  // The fingerprint and the endpoint count moved with the UDC wave (806 then 820,
  // 3a2e32234cbe): pinned in wave-udc-2-5-0.test.ts.
  it("keeps 95 platforms", () => {
    expect(REGISTRY_FINGERPRINT).toMatch(/^[0-9a-f]{64}$/);
    expect(REGISTRY_STATS.totalPlatforms).toBe(95);
    expect(REGISTRY_STATS.totalEndpoints).toBe(ENDPOINTS.length);
    expect(PLATFORMS).toHaveLength(95);
  });
});

describe("2.5.0 new endpoints (API-271, API-284, API-289)", () => {
  it("API-271/307: twitter/tweet/quotes takes url, cursor, sort latest|top, since, until; 0-1 credits a page", () => {
    const e = ep("twitter", "tweet/quotes");
    expect(e.params.map((p) => p.name)).toEqual(["url"]);
    expect(optional(e)).toEqual(expect.arrayContaining(["cursor", "since", "until", "sort"]));
    expect(opt(e, "sort")?.enumValues).toEqual(["latest", "top"]);
    expect(e.pricing.model).toBe("metered");
    expect(e.pricing.minCost).toBe(0);
    expect(e.pricing.maxCost).toBe(1);
    expect(e.pricing.description).toMatch(/do not quote this post is free/);
  });

  it("API-289: linkedin/post/reposters is 5 credits a page and walks", () => {
    const e = ep("linkedin", "post/reposters");
    expect(e.pricing.cost).toBe(5);
    expect(e.creditTier).toBe("advanced");
    expect(optional(e)).toEqual(expect.arrayContaining(["cursor", "max_pages", "max_items", "max_credits"]));
  });

  it("API-284: github/repo/star-history is 1 credit by repository url", () => {
    const e = ep("github", "repo/star-history");
    expect(e.pricing.cost).toBe(1);
    expect(e.params.map((p) => p.name)).toEqual(["url"]);
  });

  it("platform blurbs name the new lanes", () => {
    expect(findPlatform("twitter")!.description).toMatch(/quote/i);
    expect(findPlatform("linkedin")!.description).toMatch(/resharers|reposters/i);
    expect(findPlatform("github")!.description).toMatch(/star history/i);
  });

  it("every platform's endpoint count matches its endpoints", () => {
    for (const p of PLATFORMS) {
      expect(ENDPOINTS.filter((e) => e.platform === p.slug).length, p.slug).toBe(p.endpointCount);
    }
  });
});

describe("2.5.0 new and changed params", () => {
  it("API-310: `sound` on tiktok/search, search/top, search/hashtag and song/videos", () => {
    for (const r of ["search", "search/top", "search/hashtag", "song/videos"]) {
      expect(optional(ep("tiktok", r)), r).toContain("sound");
    }
  });

  it("API-310: tiktok/song/videos joins the walk-lane row filters", () => {
    const names = optional(ep("tiktok", "song/videos"));
    for (const n of ["country", "exclude_country", "max_age_days", "min_views", "sort_rows"]) expect(names).toContain(n);
    expect(opt(ep("tiktok", "song/videos"), "sort_rows")?.enumValues).toEqual(["views", "newest"]);
  });

  it("API-308: tiktok/trending takes `country` for the local feed", () => {
    const e = ep("tiktok", "trending");
    expect(optional(e)).toContain("country");
    expect(opt(e, "country")?.description).toMatch(/feed=local/);
  });

  it("API-281: `pages` on the six profile/full lanes; API-280: on prism/format-lift", () => {
    for (const p of ["tiktok", "instagram", "youtube", "twitter", "facebook", "linkedin"]) {
      expect(optional(ep(p, "profile/full")), p).toContain("pages");
    }
    expect(optional(ep("prism", "format-lift"))).toContain("pages");
  });

  it("API-258: `label` on reddit/profile/comments and threads/post/comments", () => {
    for (const [p, r] of [["reddit", "profile/comments"], ["threads", "post/comments"]] as const) {
      const e = ep(p, r);
      expect(optional(e), `${p}/${r}`).toContain("label");
      expect(e.judgments?.labels?.metered, `${p}/${r}`).toEqual(expect.arrayContaining(["spam", "toxic", "low_quality"]));
    }
  });

  it("API-314: include=country on bluesky/search and facebook/search/posts; threads lanes take a token list", () => {
    expect(opt(ep("bluesky", "search"), "include")?.enumValues).toContain("country");
    expect(opt(ep("facebook", "search/posts"), "include")?.enumValues).toContain("country");
    expect(ep("threads", "search").hydration?.map((l) => l.token)).toEqual(expect.arrayContaining(["engagement", "country"]));
  });

  it("API-286: hackernews/search no longer requires `query` (tags alone list an author)", () => {
    const e = ep("hackernews", "search");
    expect(e.params.map((p) => p.name)).not.toContain("query");
    expect(optional(e)).toEqual(expect.arrayContaining(["query", "tags"]));
  });

  it("API-239/240/241/242/276/278: new prism params", () => {
    expect(optional(ep("prism", "ai-visibility"))).toEqual(expect.arrayContaining(["aliases", "exclude_names"]));
    expect(optional(ep("prism", "earned-media"))).toContain("brand_domains");
    expect(optional(ep("prism", "launch-echo"))).toContain("brand_description");
    expect(opt(ep("prism", "creator-vet"), "author_identity")?.enumValues).toEqual(["full", "omit", "hash"]);
    expect(opt(ep("prism", "audience-overlap"), "author_identity")?.enumValues).toEqual(["full", "omit", "hash"]);
    expect(opt(ep("prism", "find-accounts"), "profile_check_scope")?.enumValues).toEqual(["top", "leader"]);
    expect(optional(ep("prism", "share-of-voice"))).toEqual(expect.arrayContaining(["web_keywords", "web_exclude"]));
  });

  it("API-238: prism/answers takes `stream` and is SSE by default (`sse-default`)", () => {
    const e = ep("prism", "answers");
    expect(optional(e)).toContain("stream");
    expect(e.streaming).toBe("sse-default");
  });

  it("other registry params: twitter/search/tweets author_stats, youtube/search/advanced creator_country, tiktok/adlibrary/search relevance", () => {
    expect(opt(ep("twitter", "search/tweets"), "author_stats")?.enumValues).toEqual(["required"]);
    expect(optional(ep("youtube", "search/advanced"))).toContain("creator_country");
    expect(optional(ep("tiktok", "adlibrary/search"))).toEqual(expect.arrayContaining(["relevance", "relevant_to"]));
  });
});

describe("2.5.0 pricing: bands (API-255, 258, 280, 281, 314)", () => {
  it("profile/full is metered: 5-9, LinkedIn 5-25 (each further page at the posts endpoint's page price)", () => {
    for (const p of ["tiktok", "instagram", "youtube", "twitter", "facebook"]) {
      const e = ep(p, "profile/full");
      expect([e.pricing.model, e.pricing.minCost, e.pricing.maxCost], p).toEqual(["metered", 5, 9]);
    }
    const li = ep("linkedin", "profile/full");
    expect([li.pricing.model, li.pricing.minCost, li.pricing.maxCost]).toEqual(["metered", 5, 25]);
  });

  it("prism/format-lift is 4-8", () => {
    const e = ep("prism", "format-lift");
    expect([e.pricing.model, e.pricing.minCost, e.pricing.maxCost]).toEqual(["metered", 4, 8]);
  });

  it("include=country widens the bands: threads/search 1-218, facebook/search/posts 1-17", () => {
    expect(ep("threads", "search").pricing.maxCost).toBe(218);
    expect(ep("facebook", "search/posts").pricing.maxCost).toBe(17);
    expect(ep("threads", "user/posts").pricing.maxCost).toBe(167);
  });

  it("labels widen the comment lanes: reddit/profile/comments 2-204, threads/post/comments to 14", () => {
    expect(ep("reddit", "profile/comments").pricing.maxCost).toBe(204);
    expect(ep("threads", "post/comments").pricing.maxCost).toBe(14);
  });

  it("formatCost prints the new bands", () => {
    expect(formatCost(ep("linkedin", "profile/full").pricing)).toMatch(/5-25/);
    expect(formatCost(ep("prism", "format-lift").pricing)).toMatch(/4-8/);
  });
});

describe("2.5.0 pricing: local quotes match the API's hold", () => {
  it("API-281: profile/full holds its flat price plus each further page asked with `pages`", () => {
    expect(localQuote(ep("tiktok", "profile/full"), {})).toBe(5);
    expect(localQuote(ep("tiktok", "profile/full"), { pages: 1 })).toBe(5);
    expect(localQuote(ep("tiktok", "profile/full"), { pages: 3 })).toBe(7);
    expect(localQuote(ep("tiktok", "profile/full"), { pages: 5 })).toBe(9);
    expect(localQuote(ep("linkedin", "profile/full"), { pages: 2 })).toBe(10);
    expect(localQuote(ep("linkedin", "profile/full"), { pages: 5 })).toBe(25);
  });

  it("API-280: prism/format-lift holds 4 plus 1 a further page", () => {
    expect(localQuote(ep("prism", "format-lift"), {})).toBe(4);
    expect(localQuote(ep("prism", "format-lift"), { pages: 5 })).toBe(8);
  });

  it("`pages` past the lane's maximum is quoted at the maximum, never above the band", () => {
    expect(localQuote(ep("linkedin", "profile/full"), { pages: 9 })).toBe(25);
  });

  it("API-314: include=country holds 2 per author on Threads (20 authors) and 1 per author on Facebook (8)", () => {
    expect(quoteHydration(ep("threads", "search"), "country").held).toBe(41);
    expect(quoteHydration(ep("facebook", "search/posts"), "country").held).toBe(9);
    expect(localQuote(ep("facebook", "search/posts"), { query: "x", include: "country" })).toBe(9);
  });

  it("API-258: a paid label on reddit/profile/comments holds 4 extra; the free defaults hold nothing", () => {
    const e = ep("reddit", "profile/comments");
    expect(quoteJudgments(e, { label: "spam" }).held).toBe(4);
    expect(quoteJudgments(e, { label: "sentiment" }).held).toBe(0);
  });

  it("API-271: one page of twitter/tweet/quotes holds 1", () => {
    expect(localQuote(ep("twitter", "tweet/quotes"), { url: "https://x.com/a/status/1" })).toBe(1);
  });
});

describe("2.5.0 delivery: sse-default (API-238) and own-route budgets", () => {
  it("an sse-default endpoint is called for JSON unless the caller asks for the stream", () => {
    const e = ep("prism", "answers");
    expect(wantsStream(e, {})).toBe(false);
    expect(wantsStream(e, { stream: "true" })).toBe(true);
    expect(wantsStream(e, { stream: true })).toBe(true);
    expect(wantsStream(e, { stream: "false" })).toBe(false);
  });

  it("an sse-default endpoint never runs as an async job (backend async-get.ts)", () => {
    expect(asyncJobEligible(ep("prism", "answers"))).toBe(false);
  });

  it("a route with its own budget gets a client timeout past that budget, not the 60-120 s default", () => {
    const base = { recommended_timeout_s: 43, budget_ms: null, streaming: undefined, execution: "sync" as const };
    expect(timeoutSecondsFor({ ...base, route_budget_ms: 100_000 })).toBe(105);
    expect(timeoutSecondsFor({ ...base, route_budget_ms: 270_000 })).toBe(275);
    // Without a route budget the old rule stands.
    expect(timeoutSecondsFor(base)).toBe(60);
  });
});

describe("2.5.0 router behaviour reaches the docs topics", () => {
  it("errors: the 503 Retry-After: 5 answers, the 54 s envelope, no_captions vs video_gone (API-261, 300, 304, 306)", () => {
    const doc = getDoc("errors")!;
    expect(doc).toContain("Retry-After: 5");
    expect(doc).toMatch(/54 s/);
    expect(doc).toContain("no_captions");
    expect(doc).toContain("video_gone");
  });

  it("errors: nothing matching is a free 200 with empty_reason, not a 404 (API-232, 233, 273, 274, 282)", () => {
    expect(getDoc("errors")!).toMatch(/empty_reason/);
  });

  it("pagination: the walk's dates, gaps, source_depth, the 50-page default and lanes that do not walk (API-237, 262, 263)", () => {
    const doc = getDoc("pagination")!;
    for (const s of ["source_depth", "oldest_published_at", "newest_published_at", "gaps", "rows_dropped_by_relevance", "page_error"]) {
      expect(doc, s).toContain(s);
    }
    expect(doc).toMatch(/max_credits.*without.*max_pages.*50 pages/s);
    expect(doc).toMatch(/does not walk/);
  });

  it("credits: a walk's ledger rows share walk_request_id; composites refund a partial answer; premium_credits (API-235, 238, 313)", () => {
    const doc = getDoc("credits")!;
    expect(doc).toContain("walk_request_id");
    expect(doc).toMatch(/half their legs/);
    expect(doc).toContain("premium_credits");
  });

  it("judgments: a spent judging budget says when to retry (API-257)", () => {
    expect(getDoc("judgments")!).toContain("retry_after_seconds");
  });

  it("idempotency: prism/answers is called for JSON, so its key replays (API-238)", () => {
    expect(getDoc("idempotency")!).toMatch(/prism\/answers/);
  });
});

describe("2.5.0 dry runs that the live call would refuse (API-231)", () => {
  it("a dry run answering valid:false carries its refusal's next step in warnings", () => {
    const out = structureEnvelope({
      success: true,
      credits_used: 0,
      data: {
        valid: false,
        refusal: {
          type: "INVALID_REQUEST",
          status: 400,
          message: "max_credits is below the estimate",
          details: { suggested_max_credits: 217 },
          next_step: "Without dry_run this request is refused, free (400 max_credits_below_estimate). Ask the user to approve max_credits=217.",
        },
        estimate: { max: 217 },
      },
    });
    expect((out.warnings as string[]).join("\n")).toMatch(/refused.*max_credits=217/);
  });

  it("a dry run that passes adds no warning", () => {
    const out = structureEnvelope({ success: true, data: { valid: true, estimate: { max: 20 } } });
    expect(out.warnings).toBeUndefined();
  });
});

describe("2.5.0 the itemised estimate shows the `pages` part (API-281)", () => {
  it("socialcrawl_estimate lists the further pages and totals them", async () => {
    const { estimateStructured } = await import("../tools/estimate.js");
    const out = await estimateStructured({ apiKey: "", baseUrl: "https://www.socialcrawl.dev" }, {
      id: "linkedin/profile/full",
      params: { url: "https://www.linkedin.com/company/x", pages: 3 },
    });
    expect(out.text).toMatch(/`pages=3` \(2 further pages × 5cr, refunded if not read\) \| 10cr/);
    expect(out.text).toMatch(/Per page:\*\* up to \*\*15cr/);
    expect((out.structured as { quote: { hold: number } }).quote.hold).toBe(15);
  });
});
