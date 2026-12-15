import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { localQuote } from "../cost-guard.js";
import { endpointTools } from "../endpoint-surface.js";
import { ERRORS_GUIDE } from "../data/guide.js";
import type { Endpoint } from "../types.js";

/**
 * 2.7.2: UPGRADE-LOG API-521 to API-535, deployed 04/12/2026 to 05/12/2026
 * (production 382de600e, registry 7378120cea0f, 832 endpoints). New
 * bluesky/post/comments; Bluesky author_opted_out; Facebook page posts
 * include=author and the 503 reason; signed web crawl and monitor webhooks;
 * the Instagram following page size.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const fields = (p: string, r: string, m = "GET") => (outputsFor(ep(p, r, m))?.fields ?? []).map((f) => f.path);

describe("2.7.2: catalogue", () => {
  it("uses the bundled registry after the Google Maps page price change", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("da35d3220070");
    expect(REGISTRY_STATS.totalEndpoints).toBe(837);
    expect(ENDPOINTS).toHaveLength(837);
  });
});

describe("API-531/532: Bluesky replies in one call", () => {
  it("serves bluesky/post/comments as a tool, url only, 1 credit", () => {
    const keys = new Set(endpointTools().map((t) => `${t.endpoint.method} ${t.endpoint.platform}/${t.endpoint.resource}`));
    expect(keys.has("GET bluesky/post/comments")).toBe(true);
    const e = ep("bluesky", "post/comments");
    expect(e.params.map((p) => p.name)).toEqual(["url"]);
    expect(e.pricing).toMatchObject({ model: "ladder", cost: 1 });
    expect(e.description).toMatch(/10 levels deep/);
  });

  it("rows carry the parent, the depth and the author opt-out flag", () => {
    expect(fields("bluesky", "post/comments")).toEqual(
      expect.arrayContaining(["comment.parent_id", "comment.ext.depth", "comment.ext.author_opted_out"]),
    );
  });

  it("bluesky/post points to post/comments for its replies", () => {
    expect(ep("bluesky", "post").description).toMatch(/\/v1\/bluesky\/post\/comments/);
  });
});

describe("API-527/528: Facebook page posts", () => {
  const e = () => ep("facebook", "profile/posts");

  it("include=author holds one more credit; with engagement the band tops at 5", () => {
    expect(e().pricing).toMatchObject({ model: "metered", minCost: 1, maxCost: 5 });
    expect(localQuote(e(), { pageId: "100044217050279" })).toBe(1);
    expect(localQuote(e(), { pageId: "100044217050279", include: "author" })).toBe(2);
    expect(localQuote(e(), { pageId: "100044217050279", include: "engagement,author" })).toBe(5);
  });

  it("the errors guide names the posts 503 reasons", () => {
    expect(ERRORS_GUIDE).toMatch(/posts_not_read/);
    expect(ERRORS_GUIDE).toMatch(/posts_unconfirmed/);
  });
});

describe("API-533: signed web webhooks", () => {
  it("web/crawl webhook_url describes SocialCrawl's own crawl events", () => {
    const d = ep("web", "crawl", "POST").optionalParams.find((o) => o.name === "webhook_url")?.description ?? "";
    expect(d).toMatch(/crawl\.started/);
    expect(d).toMatch(/crawl\.page/);
  });
});

describe("API-534: Instagram following page size", () => {
  // Reworded when API-567 (08/12/2026) made each walk one row per account.
  it("says about 200 accounts a page, or 50 to 75 in the shorter view", () => {
    expect(ep("instagram", "following").pricing.description).toMatch(/a page of about 200 accounts/);
    expect(ep("instagram", "following").pricing.description).toMatch(/50 to 75 when Instagram's shorter view is the only answer/);
  });
});
