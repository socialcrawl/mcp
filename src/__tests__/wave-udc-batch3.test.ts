import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { bandExplained, localQuote } from "../cost-guard.js";
import { resolveEndpoint } from "../endpoint-resolve.js";
import { REVIEWED_ENDPOINT_ALIASES } from "../param-aliases.js";
import { priceDrivingParams } from "../pricing.js";
import { includeAddOns, valuePagePrices } from "../value-prices.js";
import type { Endpoint } from "../types.js";

/**
 * The upstream-data-completeness wave, batch 3 (deployed d46858346 +
 * c9af7c8a8 on 30/11/2026; registry b494c2fa77a4; UPGRADE-LOG API-363 to
 * API-427). Folded into 2.5.0 because 2.5.0 had not reached npm yet. Every
 * price below is the backend's (`credits/dynamic-cost.ts`,
 * `transcript-segments.ts`), quoted locally so an offline estimate agrees.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const names = (l: { name: string }[]) => l.map((p) => p.name);
const opt = (e: Endpoint, name: string) => e.optionalParams.find((o) => o.name === name);
const fields = (p: string, r: string) => (outputsFor(ep(p, r))?.fields ?? []).map((f) => f.path);

describe("batch 3: catalogue", () => {
  it("is built from the deployed registry d43ece429e2f (batches 4 to 6 and the brand-report wave on top of b494c2fa77a4): 831 endpoints", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("d43ece429e2f");
    expect(REGISTRY_STATS.totalEndpoints).toBe(831);
    expect(ENDPOINTS).toHaveLength(831);
  });
});

describe("batch 3: the 14 new endpoints", () => {
  it("X: trends, an account's replies, a whole thread", () => {
    const trends = ep("twitter", "trends");
    expect(trends.params).toEqual([]);
    expect(names(trends.optionalParams)).toEqual(expect.arrayContaining(["country", "woeid", "limit"]));
    expect(localQuote(trends, { country: "US" })).toBe(1);

    const replies = ep("twitter", "user/replies");
    expect(names(replies.params)).toEqual(["handle"]);
    expect(names(replies.optionalParams)).toEqual(expect.arrayContaining(["cursor", "since", "until", "max_pages"]));
    expect(fields("twitter", "user/replies")).toEqual(expect.arrayContaining(["post.ext.in_reply_to_id", "post.ext.in_reply_to_username"]));
    expect(localQuote(replies, { handle: "nasa" })).toBe(1);

    const thread = ep("twitter", "tweet/thread");
    expect(thread.oneOfGroups).toEqual([["url", "id"]]);
    expect(localQuote(thread, { id: "1" })).toBe(1);
  });

  it("X lists and communities take url or id and page through cursor", () => {
    for (const r of ["list/members", "list/followers", "list/tweets", "community/members", "community/moderators"]) {
      const e = ep("twitter", r);
      expect(e.params, r).toEqual([]);
      expect(e.oneOfGroups, r).toEqual([["url", "id"]]);
      expect(names(e.optionalParams), r).toEqual(expect.arrayContaining(["url", "id", "cursor", "max_pages", "max_items", "max_credits"]));
    }
  });

  it("Instagram: an account's reposts (handle or user_id) and hashtag search", () => {
    const reposts = ep("instagram", "profile/reposts");
    expect(reposts.oneOfGroups).toEqual([["handle", "user_id"]]);
    expect(names(reposts.optionalParams)).toEqual(expect.arrayContaining(["cursor", "since", "until"]));
    expect(localQuote(reposts, { handle: "nasa" })).toBe(1);
    expect(names(ep("instagram", "search/hashtags").params)).toEqual(["query"]);
  });

  it("TikTok places, Facebook Marketplace category browse, Reddit domain posts and account search", () => {
    expect(names(ep("tiktok", "search/locations").params)).toEqual(["query"]);
    const cat = ep("facebook", "marketplace/category");
    expect(names(cat.params)).toEqual(["category"]);
    expect(cat.oneOfGroups).toEqual([["location", "lat"]]);
    expect(names(cat.optionalParams)).toEqual(expect.arrayContaining(["radius_km", "min_price", "max_price", "cursor"]));
    const domain = ep("reddit", "domain/posts");
    expect(names(domain.params)).toEqual(["domain"]);
    expect(names(domain.optionalParams)).toEqual(expect.arrayContaining(["sort", "timeframe", "after"]));
    expect(names(ep("reddit", "users/search").params)).toEqual(["query"]);
    for (const [p, r] of [["tiktok", "search/locations"], ["facebook", "marketplace/category"], ["reddit", "domain/posts"], ["reddit", "users/search"], ["instagram", "search/hashtags"]] as const) {
      expect(ep(p, r).pricing.cost, r).toBe(1);
    }
  });
});

describe("batch 3: X lists metered by rows (UDC-12)", () => {
  it("an account page holds 4 and a post page 3, settled to the rows served; an empty page is free", () => {
    for (const r of ["list/members", "list/followers", "community/members", "community/moderators"]) {
      const e = ep("twitter", r);
      expect(e.pricing.model, r).toBe("metered");
      expect([e.pricing.minCost, e.pricing.maxCost], r).toEqual([0, 4]);
      expect(localQuote(e, { id: "1" }), r).toBe(4);
      expect(bandExplained(e), r).toBe(true);
    }
    const tweets = ep("twitter", "list/tweets");
    expect([tweets.pricing.minCost, tweets.pricing.maxCost]).toEqual([0, 3]);
    expect(localQuote(tweets, { id: "1" })).toBe(3);
  });

  it("a walk holds each page at the page's hold", () => {
    expect(localQuote(ep("twitter", "list/members"), { id: "1", max_pages: 3 })).toBe(12);
  });
});

describe("batch 3: twitter/tweet/replies sort=likes (UDC-13)", () => {
  const replies = () => ep("twitter", "tweet/replies");

  it("takes likes among the orders", () => {
    expect(opt(replies(), "sort")?.enumValues).toEqual(["relevance", "latest", "likes"]);
  });

  it("is 2 a page ranked by likes, 1 otherwise; label=spam adds its 4 on top (hold 6)", () => {
    const url = "https://x.com/a/status/1";
    expect(localQuote(replies(), { url })).toBe(1);
    expect(localQuote(replies(), { url, sort: "latest" })).toBe(1);
    expect(localQuote(replies(), { url, sort: "likes" })).toBe(2);
    expect(localQuote(replies(), { url, label: "spam" })).toBe(5);
    expect(localQuote(replies(), { url, sort: "likes", label: "spam" })).toBe(6);
  });

  it("explains its 6-credit band locally", () => {
    expect(replies().pricing.maxCost).toBe(6);
    expect(bandExplained(replies())).toBe(true);
  });
});

describe("batch 3: transcripts metered by length (UDC-40, UDC-57)", () => {
  it("instagram/media/transcript: 10 plain, segments holds 42, description adds 17, both 59", () => {
    const e = ep("instagram", "media/transcript");
    expect(e.csvConstraints?.include?.enumValues).toEqual(["segments", "description"]);
    const url = "https://www.instagram.com/reel/x/";
    expect(localQuote(e, { url })).toBe(10);
    expect(localQuote(e, { url, include: "segments" })).toBe(42);
    expect(localQuote(e, { url, include: "description" })).toBe(27);
    expect(localQuote(e, { url, include: "segments,description" })).toBe(59);
    expect(e.pricing.maxCost).toBe(59);
    expect(bandExplained(e)).toBe(true);
  });

  it("facebook/post/transcript: 10 plain, segments holds 64", () => {
    const e = ep("facebook", "post/transcript");
    const url = "https://www.facebook.com/watch?v=1";
    expect(localQuote(e, { url })).toBe(10);
    expect(localQuote(e, { url, include: "segments" })).toBe(64);
    expect(e.pricing.maxCost).toBe(64);
    expect(bandExplained(e)).toBe(true);
  });
});

describe("batch 3: new include= joins and their prices", () => {
  it("reddit/profile include=activity (UDC-27) and subreddit/details include=community (UDC-28): 1 to 2", () => {
    const profile = ep("reddit", "profile");
    expect(localQuote(profile, { handle: "spez" })).toBe(1);
    expect(localQuote(profile, { handle: "spez", include: "activity" })).toBe(2);
    const sub = ep("reddit", "subreddit/details");
    expect(localQuote(sub, { subreddit: "nasa", include: "community" })).toBe(2);
    expect(fields("reddit", "subreddit/details")).toEqual(expect.arrayContaining(["author.ext.topics", "author.ext.is_quarantined"]));
  });

  it("youtube/video include=details (UDC-79) beside availability: at most 3", () => {
    const v = ep("youtube", "video");
    expect(v.csvConstraints?.include?.enumValues).toEqual(["availability", "details"]);
    const url = "https://youtu.be/x";
    expect(localQuote(v, { url, include: "details" })).toBe(2);
    expect(localQuote(v, { url, include: "availability,details" })).toBe(3);
    expect(fields("youtube", "video")).toEqual(expect.arrayContaining(["post.ext.chapters", "post.ext.music_credits", "post.ext.outbound_links"]));
  });

  it("twitter/profile include=details (API-377) and twitter/user/followers include=verified (API-374): +1", () => {
    const p = ep("twitter", "profile");
    // `contacts` is a held surface (API-074) the build strips (held-surfaces.test.ts).
    expect(p.csvConstraints?.include?.enumValues).toEqual(["details"]);
    expect(localQuote(p, { handle: "nasa" })).toBe(1);
    expect(localQuote(p, { handle: "nasa", include: "details" })).toBe(2);
    expect(fields("twitter", "profile")).toEqual(expect.arrayContaining(["author.ext.verified_since", "author.ext.highlights_count"]));
    expect(localQuote(ep("twitter", "user/followers"), { handle: "nasa", include: "verified" })).toBe(2);
  });

  it("reddit/subreddit and reddit/search include=media (API-376): 1 a post, up to 25", () => {
    expect(localQuote(ep("reddit", "subreddit"), { subreddit: "nasa", include: "media" })).toBe(26);
    expect(ep("reddit", "subreddit").pricing.maxCost).toBe(30);
    expect(ep("reddit", "search").pricing.maxCost).toBe(73);
  });

  it("instagram/profile/posts include=counts (API-395): 1 a post, held at 12; all three tokens and a metered label reach 41", () => {
    const e = ep("instagram", "profile/posts");
    expect(e.csvConstraints?.include?.enumValues).toEqual(["audio", "tags", "counts"]);
    expect(localQuote(e, { handle: "nasa", include: "counts" })).toBe(13);
    expect(localQuote(e, { handle: "nasa", include: "audio,tags,counts" })).toBe(37);
    expect(e.pricing.maxCost).toBe(41);
    expect(bandExplained(e)).toBe(true);
  });

  it("facebook/marketplace/item include=vehicle (API-378): at most 2; facebook/profile include=details stays free", () => {
    expect(localQuote(ep("facebook", "marketplace/item"), { url: "https://www.facebook.com/marketplace/item/1", include: "vehicle" })).toBe(2);
    expect(localQuote(ep("facebook", "profile"), { url: "https://www.facebook.com/nasa", include: "details" })).toBe(1);
  });
});

describe("batch 3: new params", () => {
  it("youtube/channel/about email_source=button and unique_emails=true (API-425, API-426)", () => {
    const e = ep("youtube", "channel/about");
    expect(opt(e, "email_source")?.enumValues).toEqual(["button"]);
    expect(opt(e, "unique_emails")?.enumValues).toEqual(["true"]);
  });

  it("facebook/marketplace/search category_id, threads/post include=related (free), tiktok/profile user_id takes a sec_uid", () => {
    expect(opt(ep("facebook", "marketplace/search"), "category_id")).toBeDefined();
    const t = ep("threads", "post");
    expect(opt(t, "include")?.enumValues).toEqual(["related"]);
    expect(localQuote(t, { url: "https://www.threads.com/@a/post/x", include: "related" })).toBe(localQuote(t, { url: "https://www.threads.com/@a/post/x" }));
    expect(opt(ep("tiktok", "profile"), "user_id")?.description).toMatch(/sec_uid/);
  });

  it("new account and post leaves: instagram/profile broadcast channels and account type", () => {
    expect(fields("instagram", "profile")).toEqual(expect.arrayContaining(["author.ext.broadcast_channels", "author.ext.account_type"]));
  });
});

describe("batch 3: reviewed paths the API now serves (API-369)", () => {
  it.each([
    ["instagram", "posts", "instagram/profile/posts"],
    ["instagram", "hashtag/posts", "instagram/search/hashtag"],
    ["facebook", "search", "facebook/search/posts"],
    ["linkedin", "search", "linkedin/search/posts"],
    ["twitter", "search", "twitter/search/tweets"],
    ["x", "search", "twitter/search/tweets"],
    ["trustpilot", "business/reviews", "trustpilot/reviews"],
    ["tiktok", "video", "tiktok/post"],
  ])("%s/%s is served as %s", (platform, resource, target) => {
    const hit = resolveEndpoint(platform, resource, undefined);
    expect(hit && `${hit.endpoint.platform}/${hit.endpoint.resource}`).toBe(target);
    expect(hit?.aliasOf).toBe(`${platform}/${resource}`);
    expect(hit?.reviewed).toBe(true);
  });

  it("no reviewed key is an endpoint of its own, and every target is in the catalogue", () => {
    for (const [key, target] of Object.entries(REVIEWED_ENDPOINT_ALIASES)) {
      const [p, ...r] = key.split("/");
      expect(findEndpoint(p!, r.join("/")), key).toBeUndefined();
      const [tp, ...tr] = target.split("/");
      expect(findEndpoint(tp!, tr.join("/")), target).toBeDefined();
    }
  });

  it("a feed alias is still not marked reviewed", () => {
    expect(resolveEndpoint("tiktok", "profile/posts", undefined)?.reviewed).toBeUndefined();
  });
});

describe("batch 3: value prices and include add-ons read from the registry text", () => {
  it("finds sort=likes at 2 on tweet/replies and nowhere else", () => {
    const hits = ENDPOINTS.flatMap((e) => valuePagePrices(e).map((v) => `${e.platform}/${e.resource} ${v.param}=${v.value} ${v.credits}`));
    expect(hits).toEqual(["twitter/tweet/replies sort=likes 2"]);
    expect(priceDrivingParams(ep("twitter", "tweet/replies"))).toContain("sort");
  });

  it("finds the transcript add-ons and reels include=stats, and makes instagram/profile/reels exact (1 + 12 + 1 + 4 = 18)", () => {
    expect(includeAddOns(ep("instagram", "media/transcript"))).toEqual([{ token: "segments", credits: 32 }, { token: "description", credits: 17 }]);
    expect(includeAddOns(ep("facebook", "post/transcript"))).toEqual([{ token: "segments", credits: 54 }]);
    const reels = ep("instagram", "profile/reels");
    expect(includeAddOns(reels)).toEqual([{ token: "stats", credits: 1 }]);
    expect(bandExplained(reels)).toBe(true);
    expect(localQuote(reels, { handle: "nasa", include: "stats" })).toBe(2);
    expect(localQuote(reels, { handle: "nasa", include: "audio,stats" })).toBe(14);
  });
});
