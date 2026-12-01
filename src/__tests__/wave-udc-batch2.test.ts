import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { bandExplained, localQuote } from "../cost-guard.js";
import { quoteHydration } from "../hydration.js";
import type { Endpoint } from "../types.js";

/**
 * The upstream-data-completeness wave, batch 2 (deployed ceb7610e2 on
 * 29/11/2026; registry 01d183555365). Folded into 2.5.0 because 2.5.0 had not
 * reached npm yet.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const opt = (e: Endpoint, name: string) => e.optionalParams.find((o) => o.name === name);
const fields = (p: string, r: string, m = "GET") => (outputsFor(ep(p, r, m))?.fields ?? []).map((f) => f.path);

describe("batch 2: catalogue", () => {
  it("is built from the deployed registry b7e3f9d86959 (batches 3 to 6 and the brand-report wave on top of 01d183555365): 827 endpoints", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("b7e3f9d86959");
    expect(REGISTRY_STATS.totalEndpoints).toBe(827);
    expect(ENDPOINTS).toHaveLength(827);
  });
});

describe("batch 2: LinkedIn company lanes take a page link", () => {
  const lanes = ["company/people", "company/affiliated-pages", "company/jobs", "company/job-count", "company/insights", "company/posts"];

  it("takes company_id or url (one of), neither required on its own", () => {
    for (const r of lanes) {
      const e = ep("linkedin", r);
      expect(e.params.map((p) => p.name), r).not.toContain("company_id");
      expect(e.optionalParams.map((o) => o.name), r).toEqual(expect.arrayContaining(["company_id", "url"]));
      expect(e.oneOfGroups, r).toEqual([["company_id", "url"]]);
    }
  });

  it("describes company_id as an id, a page link or a slug", () => {
    expect(opt(ep("linkedin", "company/people"), "company_id")?.description).toMatch(/page link/);
  });
});

describe("batch 2: instagram/search/reels include=counts", () => {
  const reels = () => ep("instagram", "search/reels");

  it("accepts counts among the include tokens", () => {
    expect(reels().csvConstraints?.include?.enumValues).toEqual(expect.arrayContaining(["counts", "engagement", "creator", "country"]));
    expect(opt(reels(), "include")?.description).toMatch(/remix_count/);
  });

  it("holds 1 plus 1 a reel (31) for counts alone", () => {
    expect(quoteHydration(reels(), "counts").held).toBe(31);
  });

  it("holds both counts and engagement (61), as the API does: the same sibling is not a wider card", () => {
    const q = quoteHydration(reels(), "counts,engagement");
    expect(q.held).toBe(61);
    expect(q.covered).toEqual([]);
  });

  it("still prices creator,country as creator alone", () => {
    expect(quoteHydration(reels(), "creator,country").held).toBe(61);
  });

  it("explains its 129-credit band locally, so a quote is exact", () => {
    expect(reels().pricing.maxCost).toBe(129);
    expect(bandExplained(reels())).toBe(true);
    expect(localQuote(reels(), { query: "pasta", include: "counts,engagement,creator" })).toBe(121);
    expect(localQuote(reels(), { query: "pasta" })).toBe(1);
  });

  it("publishes the remix and repost counts", () => {
    expect(fields("instagram", "search/reels")).toEqual(expect.arrayContaining(["post.ext.remix_count", "post.ext.repost_count"]));
  });
});

describe("batch 2: X link cards on all six post lanes", () => {
  it("post.ext.card on tweet, user/tweets, search/tweets, user/media and community/tweets; comment.ext.card on replies", () => {
    for (const r of ["tweet", "user/tweets", "search/tweets", "user/media", "community/tweets"]) {
      expect(fields("twitter", r), r).toContain("post.ext.card");
    }
    expect(fields("twitter", "tweet/replies")).toContain("comment.ext.card");
  });
});

describe("batch 2: YouTube", () => {
  it("live_broadcast on search/advanced, is_short on video, default_language and country_name on channel", () => {
    expect(fields("youtube", "search/advanced")).toContain("post.ext.live_broadcast");
    expect(fields("youtube", "video")).toContain("post.ext.is_short");
    expect(fields("youtube", "channel")).toEqual(expect.arrayContaining(["author.ext.default_language", "author.ext.country_name"]));
  });

  it("flags the channel owner's own comments and replies", () => {
    expect(fields("youtube", "video/comments")).toContain("comment.ext.is_channel_owner");
    expect(fields("youtube", "video/comment/replies")).toContain("comment.ext.is_channel_owner");
  });

  it("transcript takes include=languages (free); subtitles take language", () => {
    const t = ep("youtube", "video/transcript");
    expect(t.csvConstraints?.include?.enumValues).toEqual(["languages"]);
    expect(opt(t, "include")?.description).toMatch(/free/);
    expect(localQuote(t, { url: "https://youtu.be/x", include: "languages" })).toBe(localQuote(t, { url: "https://youtu.be/x" }));
    expect(opt(ep("youtube", "video/subtitles"), "language")).toBeDefined();
  });
});

describe("batch 2: Reddit, TikTok, Instagram and Prism", () => {
  it("Reddit post lanes carry the community's size and icon", () => {
    for (const r of ["search", "post", "subreddit/search", "profile/posts", "search/media"]) {
      expect(fields("reddit", r), r).toEqual(expect.arrayContaining(["post.ext.subreddit_subscribers", "post.ext.subreddit_icon_url"]));
    }
  });

  it("TikTok post lanes carry the caption tracks", () => {
    for (const r of ["post", "profile/videos", "search", "search/hashtag", "search/top", "song/videos", "collection/videos", "location/posts"]) {
      expect(fields("tiktok", r), r).toContain("post.ext.captions");
    }
  });

  it("Instagram comments flag pins; account lists carry the private flag", () => {
    expect(fields("instagram", "post/comments")).toContain("comment.flags.pinned");
    for (const r of ["followers", "following", "search/profiles", "post/likers", "comment/likers"]) {
      expect(fields("instagram", r), r).toContain("author.private");
    }
  });

  it("prism/discover filters on the platforms' own AI and NSFW labels, GET and POST", () => {
    for (const m of ["GET", "POST"]) {
      const e = ep("prism", "discover", m);
      expect(e.optionalParams.map((o) => o.name), m).toEqual(expect.arrayContaining(["ai_labelled", "nsfw"]));
    }
  });
});
