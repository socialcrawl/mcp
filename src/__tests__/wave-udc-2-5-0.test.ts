import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { findPlatform } from "../data/platforms.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { localQuote } from "../cost-guard.js";
import { timeoutSecondsFor } from "../timeouts.js";
import { searchEndpoints } from "../search/catalog.js";
import { findBanned } from "../resources/supplier-tokens.js";
import type { Endpoint } from "../types.js";

/**
 * The upstream-data-completeness wave (audit file 24, "Shipped in the first
 * wave", deployed 10b7b0703 + 49ce3219a on 29/11/2026; registry 3a2e32234cbe).
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const opt = (e: Endpoint, name: string) => e.optionalParams.find((o) => o.name === name);
const fields = (p: string, r: string) => (outputsFor(ep(p, r))?.fields ?? []).map((f) => f.path);

describe("UDC wave: catalogue", () => {
  it("uses the bundled registry after the Google Maps page price change", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("da35d3220070");
    expect(REGISTRY_STATS.totalEndpoints).toBe(837);
    expect(ENDPOINTS).toHaveLength(837);
  });
});

describe("UDC-01: twitter/article", () => {
  it("takes url or id (one of), costs 1 credit, and answers a Post at data.post", () => {
    const e = ep("twitter", "article");
    expect(e.params).toEqual([]);
    expect(e.optionalParams.map((o) => o.name)).toEqual(expect.arrayContaining(["url", "id"]));
    expect(e.oneOfGroups).toEqual([["url", "id"]]);
    expect(e.pricing.cost).toBe(1);
    expect(e.creditTier).toBe("standard");
    expect(opt(e, "url")?.description).toMatch(/x\.com\/i\/article/);
  });

  it("publishes the article leaves", () => {
    expect(fields("twitter", "article")).toEqual(
      expect.arrayContaining([
        "post.ext.article_id",
        "post.ext.article_title",
        "post.ext.article_text",
        "post.ext.article_markdown",
        "post.ext.article_blocks",
        "post.ext.article_media_urls",
        "post.ext.article_cover_url",
        "post.ext.article_word_count",
        "post.ext.article_published_at",
        "post.ext.article_updated_at",
      ]),
    );
  });

  it("is quoted at 1 credit locally", () => {
    expect(localQuote(ep("twitter", "article"), { url: "https://x.com/i/article/1" })).toBe(1);
  });

  it("is what find returns for an X Article's full text", () => {
    const ids = searchEndpoints("full text of an X article", { limit: 3 }).map((h) => h.id);
    expect(ids).toContain("twitter/article");
  });

  it("the twitter blurb names the article lane", () => {
    expect(findPlatform("twitter")!.description).toMatch(/article/i);
  });
});

describe("UDC-01: twitter/tweet returns the article body", () => {
  it("takes `article` true|false (free, default on)", () => {
    const a = opt(ep("twitter", "tweet"), "article");
    expect(a?.enumValues).toEqual(["true", "false"]);
    expect(a?.description).toMatch(/no extra cost/);
  });

  it("publishes the article leaves on twitter/tweet, and costs the same", () => {
    expect(fields("twitter", "tweet")).toEqual(
      expect.arrayContaining(["post.ext.article_text", "post.ext.article_markdown", "post.ext.article_title"]),
    );
    const e = ep("twitter", "tweet");
    expect(localQuote(e, { url: "https://x.com/a/status/1" })).toBe(
      localQuote(e, { url: "https://x.com/a/status/1", article: "false" }),
    );
  });
});

describe("UDC wave: new leaves on X, Reddit, TikTok, YouTube and LinkedIn", () => {
  it("X post lanes: author_bio and author_joined_at; the first source's listed count and professional type", () => {
    for (const r of ["tweet", "search/tweets", "user/tweets"]) {
      expect(fields("twitter", r), r).toEqual(expect.arrayContaining(["post.ext.author_bio", "post.ext.author_joined_at"]));
    }
    expect(fields("twitter", "search/tweets")).toEqual(
      expect.arrayContaining(["post.ext.author_listed_count", "post.ext.author_professional_type"]),
    );
  });

  it("API-319 scope: listed count and professional type are on user/tweets, search/tweets and user/media only, not tweet or replies", () => {
    for (const r of ["user/tweets", "search/tweets", "user/media"]) {
      expect(fields("twitter", r), r).toEqual(expect.arrayContaining(["post.ext.author_listed_count", "post.ext.author_professional_type", "post.ext.author_bio"]));
    }
    for (const r of ["tweet", "tweet/replies", "community/tweets"]) {
      expect(fields("twitter", r), r).not.toContain("post.ext.author_listed_count");
    }
  });

  it("X profiles: verification_type, affiliates_count, affiliate_label, media_count", () => {
    expect(fields("twitter", "profile")).toEqual(
      expect.arrayContaining([
        "author.ext.verification_type",
        "author.ext.affiliates_count",
        "author.ext.affiliate_label",
        "author.ext.media_count",
      ]),
    );
  });

  it("X profiles: the four account fields are nullable (a backup answers them null), never stated as always present", () => {
    const out = outputsFor(ep("twitter", "profile"))?.fields ?? [];
    for (const path of ["verification_type", "affiliates_count", "affiliate_label", "media_count"].map((k) => `author.ext.${k}`)) {
      expect(out.find((f) => f.path === path)?.nullable, path).toBe(true);
    }
  });

  it("Reddit post lanes: edited_at and share_count", () => {
    for (const r of ["subreddit", "post"]) {
      expect(fields("reddit", r), r).toEqual(expect.arrayContaining(["post.ext.edited_at", "post.ext.share_count"]));
    }
  });

  it("API-323 scope (corrected 29/11): locked, archived, award_count and crosspost_count are nullable wherever published, since on subreddit, post and profile/posts only a backup reports them", () => {
    const leaves = ["locked", "archived", "award_count", "crosspost_count"].flatMap((k) => [`post.ext.${k}`, `comment.ext.${k}`]);
    for (const e of ENDPOINTS.filter((x) => x.platform === "reddit")) {
      for (const f of outputsFor(e)?.fields ?? []) {
        if (leaves.includes(f.path)) expect(f.nullable, `${e.resource} ${f.path}`).toBe(true);
      }
    }
  });

  it("TikTok: created_by_ai and content_language; ran_as_ad on search", () => {
    expect(fields("tiktok", "post")).toEqual(expect.arrayContaining(["post.ext.created_by_ai", "post.ext.content_language"]));
    expect(fields("tiktok", "search")).toEqual(expect.arrayContaining(["post.ext.ran_as_ad"]));
  });

  it("YouTube channel/about: public_email_via and public_email_verified", () => {
    expect(fields("youtube", "channel/about")).toEqual(
      expect.arrayContaining(["author.ext.public_email_via", "author.ext.public_email_verified"]),
    );
  });

  it("LinkedIn ad: impressions", () => {
    expect(fields("linkedin", "ad")).toEqual(expect.arrayContaining(["post.ext.ad.impressions"]));
  });
});

describe("UDC wave: own-route budgets reach the client timeout", () => {
  it("carries route_budget_ms from the dump on the 21 routes that declare one", () => {
    const withBudget = ENDPOINTS.filter((e) => typeof e.route_budget_ms === "number");
    // 21 since API-576 (09/12/2026): amazon/reviews declares 100 s for a depth=100 read.
    expect(withBudget).toHaveLength(21);
    expect(ep("amazon", "reviews").route_budget_ms).toBe(100_000);
    expect(ep("youtube", "channel/about").route_budget_ms).toBe(270_000);
    expect(ep("threads", "search").route_budget_ms).toBe(100_000);
  });

  it("youtube/channel/about waits 275 s and threads/search 105 s", () => {
    expect(timeoutSecondsFor(ep("youtube", "channel/about"))).toBe(275);
    expect(timeoutSecondsFor(ep("threads", "search"))).toBe(105);
  });
});

describe("UDC wave: the Hacker News text names no provider", () => {
  it("no hackernews endpoint or blurb contains a supplier token", () => {
    for (const e of ENDPOINTS.filter((x) => x.platform === "hackernews")) {
      expect(findBanned(JSON.stringify(e)), e.resource).toBeUndefined();
    }
    expect(findBanned(findPlatform("hackernews")!.description)).toBeUndefined();
  });
});
