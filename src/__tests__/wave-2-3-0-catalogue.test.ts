import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { PLATFORMS, findPlatform } from "../data/platforms.js";
import { formatCost } from "../pricing.js";
import { quoteHydration } from "../hydration.js";
import { localQuote } from "../cost-guard.js";

/**
 * The 2.3.0 wave (UPGRADE-LOG API-106 to API-230): what the regenerated
 * catalogue must carry. Each block names the contract rows it pins.
 */

const NEW_PLATFORMS = [
  "apple_maps", "soundcloud", "zillow", "redfin", "realtor", "apartments", "homes", "yandex", "steam",
  "stackoverflow", "yahoo", "baidu", "wikipedia", "npm", "pypi", "ikea", "kroger", "sprouts", "bestbuy", "idealo",
];

const NEW_ENDPOINTS: [string, string, string?][] = [
  // API-141, 147, 148, 188, 220
  ["facebook", "group/events"],
  ["google", "business/reviews"],
  ["google", "business/reviews/history", "POST"],
  ["yelp", "business/reviews/history", "POST"],
  ["prism", "reviews/bulk", "POST"],
  ["telegram", "post/comments"],
  // API-170, 191
  ["github", "search/repos"],
  ["google", "business/contributor-reviews"],
  ["google", "business/popular-times"],
  ["google", "business/photos"],
  ["google", "business/menu"],
  ["google", "images"],
  ["google", "patents"],
  ["google", "ai-overview"],
  ["google", "autocomplete"],
  // API-192 (a sample of the 20 new platforms)
  ["zillow", "property"],
  ["redfin", "search"],
  ["apple_maps", "search"],
  ["stackoverflow", "question/answers"],
  ["wikipedia", "article"],
  ["npm", "package"],
  ["pypi", "project"],
  ["steam", "app"],
  ["idealo", "product"],
  // API-193
  ["jobs", "greenhouse/search"],
  ["jobs", "lever/search"],
  ["jobs", "ashby/search"],
  ["jobs", "workday/search"],
  ["jobs", "google/search"],
  ["jobs", "levels/search"],
  // API-194
  ["bing", "images"],
  ["bing", "shopping/search"],
  ["bing", "shopping/product"],
  ["booking", "hotel/rooms"],
  ["amazon", "search/suggestions"],
  ["hackernews", "stories"],
  ["pinterest", "profile"],
  ["spotify", "playlist"],
  ["bluesky", "user/followers"],
  // API-195
  ["youtube", "channel/search"],
  ["youtube", "channel/podcasts"],
];

describe("2.3.0 catalogue: new platforms and endpoints (API-141 to API-220)", () => {
  it("carries the 20 platforms added on 21/11/2026, each with its own description", () => {
    for (const slug of NEW_PLATFORMS) {
      const p = findPlatform(slug);
      expect(p, slug).toBeDefined();
      expect(p!.description.length, slug).toBeGreaterThan(40);
    }
  });

  it("carries every new endpoint", () => {
    const missing = NEW_ENDPOINTS.filter(([p, r, m]) => !findEndpoint(p, r, m ?? "GET")).map(([p, r, m]) => `${m ?? "GET"} ${p}/${r}`);
    expect(missing).toEqual([]);
  });

  it("drops the withdrawn lanes: tripadvisor/cruises (API-190) and yelp/search/suggestions (API-202)", () => {
    expect(findEndpoint("tripadvisor", "cruises")).toBeUndefined();
    expect(findEndpoint("yelp", "search/suggestions")).toBeUndefined();
  });

  it("no platform blurb still advertises a withdrawn lane", () => {
    expect(findPlatform("yelp")!.description).not.toMatch(/search suggestions/i);
    expect(findPlatform("tripadvisor")!.description).not.toMatch(/cruise ships? — search/i);
  });

  it("platform blurbs name the new lanes on platforms that grew", () => {
    expect(findPlatform("google")!.description).toMatch(/review/i);
    expect(findPlatform("google")!.description).toMatch(/patents/i);
    expect(findPlatform("google")!.description).toMatch(/AI Overview/);
    expect(findPlatform("telegram")!.description).toMatch(/comments/i);
    expect(findPlatform("github")!.description).toMatch(/repository search|search repositories/i);
    expect(findPlatform("jobs")!.description).toMatch(/Greenhouse/);
    expect(findPlatform("jobs")!.description).toMatch(/Levels\.fyi/);
    expect(findPlatform("bing")!.description).toMatch(/Shopping/);
    expect(findPlatform("youtube")!.description).toMatch(/podcasts/i);
    expect(findPlatform("prism")!.description).toMatch(/reviews\/bulk|bulk review/i);
    expect(findPlatform("yelp")!.description).toMatch(/review history/i);
  });

  it("every platform's endpoint count matches its endpoints", () => {
    for (const p of PLATFORMS) {
      expect(ENDPOINTS.filter((e) => e.platform === p.slug).length, p.slug).toBe(p.endpointCount);
    }
  });
});

describe("2.3.0 pricing (API-106, 141, 161, 162, 187, 197, 203, 213)", () => {
  const ep = (p: string, r: string, m = "GET") => {
    const e = findEndpoint(p, r, m);
    if (!e) throw new Error(`missing ${m} ${p}/${r}`);
    return e;
  };

  it("API-106: exact_counts, account and availability joins hold +1, not +2", () => {
    expect(quoteHydration(ep("tiktok", "profile"), "account").held).toBe(2);
    expect(quoteHydration(ep("tiktok", "post"), "exact_counts").held).toBe(2);
    expect(quoteHydration(ep("youtube", "video"), "availability").held).toBe(2);
    expect(formatCost(ep("tiktok", "profile").pricing)).toMatch(/1-2/);
  });

  it("API-106: a TikTok video list holds page + 10 with exact_counts, was + 20", () => {
    expect(quoteHydration(ep("tiktok", "profile/videos"), "exact_counts").held).toBe(11);
  });

  it("API-141: facebook/group/events include=details is 1 a page plus 1 an event filled, at most 9", () => {
    const e = ep("facebook", "group/events");
    expect(quoteHydration(e, "details").held).toBe(9);
    expect(localQuote(e, {})).toBe(1);
  });

  it("API-161: tiktok/ads/top include=total can hold up to 400", () => {
    const e = ep("tiktok", "ads/top");
    expect(e.pricing.maxCost).toBe(400);
    expect(localQuote(e, { include: "total" })).toBe(400);
    // `include` here is one free-string token per call (retention or total), not an enum.
    expect(e.optionalParams.find((o) => o.name === "include")?.description).toMatch(/Send `total`/);
  });

  it("API-162: threads/search coverage=full is a declared param and the band reaches 3 × 50 posts", () => {
    const e = ep("threads", "search");
    expect(e.optionalParams.map((o) => o.name)).toContain("coverage");
    expect(e.pricing.maxCost!).toBeGreaterThanOrEqual(150);
    expect(localQuote(e, { coverage: "full", limit: 50 })).toBeGreaterThanOrEqual(150);
  });

  it("API-187: yelp/business/reviews is 1 credit a page (was 5) with limit, sort and not_recommended", () => {
    const e = ep("yelp", "business/reviews");
    expect(e.pricing.cost).toBe(1);
    expect(localQuote(e, {})).toBe(1);
    const names = e.optionalParams.map((o) => o.name);
    for (const n of ["limit", "sort", "not_recommended", "rating", "language", "query"]) expect(names).toContain(n);
  });

  it("API-197/203: facebook/profile include=details costs nothing extra; instagram/search/hashtag include=engagement holds 1-61", () => {
    expect(quoteHydration(ep("facebook", "profile"), "details").held).toBe(1);
    expect(quoteHydration(ep("instagram", "search/hashtag"), "engagement").held).toBe(31);
    expect(ep("instagram", "search/hashtag").pricing.maxCost).toBe(61);
  });

  it("API-213: youtube/channel/community-posts include=channel adds one shared channel lookup", () => {
    expect(quoteHydration(ep("youtube", "channel/community-posts"), "channel").held).toBe(2);
  });

  it("API-147/148/188: review-history starts and bulk reviews carry their own price rules", () => {
    expect(ep("google", "business/reviews").pricing.description).toMatch(/started 100 reviews/);
    expect(ep("google", "business/reviews/history", "POST").pricing.maxCost).toBe(500);
    expect(ep("prism", "reviews/bulk", "POST").pricing.description).toMatch(/started 4 pages/);
  });
});
