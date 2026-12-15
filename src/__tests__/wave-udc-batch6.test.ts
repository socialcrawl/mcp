import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { bandExplained, localQuote } from "../cost-guard.js";
import { priceDrivingParams } from "../pricing.js";
import { endpointTools } from "../endpoint-surface.js";
import { estimateStructured } from "../tools/estimate.js";
import { timeoutSecondsFor } from "../timeouts.js";
import type { Endpoint } from "../types.js";

/**
 * The upstream-data-completeness wave, batch 6 (deployed faf748395 and
 * 1c269cd0d on 30/11/2026 and 01/12/2026; registry e87691e7d469; UPGRADE-LOG
 * API-445 to API-453). Six new endpoints: facebook/post/comments/full (whole
 * thread, metered by the rows returned) and five TikTok Shop reads (one flat,
 * four metered per creator). Every price below is the backend's, quoted
 * locally so an offline estimate agrees.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const names = (l: { name: string }[]) => l.map((p) => p.name);
const opt = (e: Endpoint, name: string) => e.optionalParams.find((o) => o.name === name);
const fields = (p: string, r: string) => (outputsFor(ep(p, r))?.fields ?? []).map((f) => f.path);

describe("batch 6: catalogue", () => {
  it("uses the bundled registry after the Google Maps page price change", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("da35d3220070");
    expect(REGISTRY_STATS.totalEndpoints).toBe(837);
    expect(ENDPOINTS).toHaveLength(837);
  });

  it("serves a tool for each of the six new endpoints", () => {
    const keys = new Set(endpointTools().map((t) => `${t.endpoint.method} ${t.endpoint.platform}/${t.endpoint.resource}`));
    for (const k of [
      "GET facebook/post/comments/full",
      "GET tiktokshop/user/sales",
      "GET tiktokshop/affiliates/search",
      "GET tiktokshop/product/affiliates",
      "GET tiktokshop/shop/affiliates",
      "GET tiktokshop/affiliates/similar",
    ]) {
      expect(keys.has(k), k).toBe(true);
    }
  });
});

describe("API-447/448: facebook/post/comments/full", () => {
  const e = () => ep("facebook", "post/comments/full");
  const url = "https://www.facebook.com/469812281819318/posts/1835089875291545";

  it("takes url, limit 1 to 5,000, include=author_ids, since and until", () => {
    expect(names(e().params)).toEqual(["url"]);
    expect(names(e().optionalParams)).toEqual(expect.arrayContaining(["limit", "include", "since", "until"]));
    expect(opt(e(), "limit")).toMatchObject({ minimum: 1, maximum: 5000 });
    expect(opt(e(), "limit")?.description).toMatch(/at most 300 on a call that waits for its answer, up to 5,000 with `async=true`/);
    expect(opt(e(), "include")?.enumValues).toEqual(["author_ids"]);
  });

  it("is metered: 1 credit per 4 rows, at least 3, band 3 to 1,350", () => {
    expect(e().pricing).toMatchObject({ model: "metered", cost: 1, minCost: 3, maxCost: 1350 });
    expect(e().pricing.description).toMatch(/1 credit per 4 rows returned/);
    expect(e().description).toMatch(/thread_cut/);
    expect(e().description).toMatch(/truncated/);
  });

  it("holds ceil(limit / 4), at least 3, and 75 at the default 300 rows", () => {
    expect(localQuote(e(), { url })).toBe(75);
    expect(localQuote(e(), { url, limit: 1 })).toBe(3);
    expect(localQuote(e(), { url, limit: 10 })).toBe(3);
    expect(localQuote(e(), { url, limit: 12 })).toBe(3);
    expect(localQuote(e(), { url, limit: 13 })).toBe(4);
    expect(localQuote(e(), { url, limit: 140 })).toBe(35);
    expect(localQuote(e(), { url, limit: 300 })).toBe(75);
    expect(localQuote(e(), { url, limit: 5000, async: true })).toBe(1250);
  });

  it("adds the 100 an include=author_ids lookup holds", () => {
    expect(localQuote(e(), { url, include: "author_ids" })).toBe(175);
    expect(localQuote(e(), { url, limit: 100, include: "author_ids" })).toBe(125);
    expect(localQuote(e(), { url, limit: 5000, async: true, include: "author_ids" })).toBe(1350);
  });

  it("explains its whole band, so local arithmetic is exact", () => {
    expect(bandExplained(e())).toBe(true);
    expect(priceDrivingParams(e())).toEqual(expect.arrayContaining(["limit", "include"]));
  });

  it("waits for its own 250 s route, so a long thread is not abandoned while the server still bills it", () => {
    expect(e().route_budget_ms).toBe(250_000);
    expect(timeoutSecondsFor(e())).toBe(255);
  });

  it("reads the thread's comment and author leaves", () => {
    const f = fields("facebook", "post/comments/full");
    expect(f).toEqual(expect.arrayContaining(["comment.text", "comment.ext.author_id"]));
  });

  it("answers an offline estimate with the per-row hold, never the 1-credit page", async () => {
    const out = await estimateStructured({ apiKey: "", baseUrl: "https://www.socialcrawl.dev" }, {
      id: "facebook/post/comments/full",
      params: { url, limit: 100 },
    });
    expect((out.structured.quote as Record<string, unknown>).hold).toBe(25);
  });
});

describe("API-449: tiktokshop/user/sales", () => {
  const e = () => ep("tiktokshop", "user/sales");

  it("takes handle, markets and period_days 7, 30 or 90", () => {
    expect(names(e().params)).toEqual(["handle"]);
    expect(names(e().optionalParams)).toEqual(["markets", "period_days"]);
    expect(opt(e(), "period_days")?.enumValues).toEqual(["7", "30", "90"]);
  });

  it("is 36 credits flat whatever the markets, and a creator with no figures is a free 404", () => {
    expect(e().pricing).toMatchObject({ model: "flat", cost: 36, tier: "premium" });
    expect(localQuote(e(), { handle: "lopeztips" })).toBe(36);
    expect(localQuote(e(), { handle: "lopeztips", markets: "US,GB,SG" })).toBe(36);
    expect(opt(e(), "markets")?.description).toMatch(/price does not change with the number of markets/);
    expect(e().description).toMatch(/404/);
    expect(bandExplained(e())).toBe(true);
  });

  it("carries the shop sales and products objects", () => {
    expect(e().description).toMatch(/author\.ext\.shop_sales/);
    expect(e().description).toMatch(/author\.ext\.shop_products/);
    expect(e().description).toMatch(/at most 100 products/);
  });
});

describe("API-450: TikTok Shop affiliate creators", () => {
  const lanes: Array<[string, Record<string, unknown>, string]> = [
    ["affiliates/search", {}, "limit"],
    ["product/affiliates", { product_id: "1729448464509734958" }, "product_id"],
    ["shop/affiliates", { shop_id: "7495620301677955118" }, "shop_id"],
    ["affiliates/similar", { query: "Magnesium supplement for better sleep" }, "query"],
  ];

  it.each(lanes)("%s: limit 1 to 25, 107 credits a creator, band 0 to 2,675", (r, _p, _k) => {
    const e = ep("tiktokshop", r);
    expect(opt(e, "limit")).toMatchObject({ minimum: 1, maximum: 25 });
    expect(opt(e, "limit")?.description).toMatch(/Default 10/);
    expect(e.pricing).toMatchObject({ model: "metered", minCost: 0, maxCost: 2675 });
    expect(e.pricing.description).toMatch(/107 credits per creator returned/);
    expect(e.pricing.description).toMatch(/an answer with no creators costs nothing/);
  });

  it.each(lanes)("%s: holds limit x 107, and 1,070 at the default limit of 10", (r, p) => {
    const e = ep("tiktokshop", r);
    expect(localQuote(e, p)).toBe(1070);
    expect(localQuote(e, { ...p, limit: 1 })).toBe(107);
    expect(localQuote(e, { ...p, limit: 3 })).toBe(321);
    expect(localQuote(e, { ...p, limit: 25 })).toBe(2675);
    expect(bandExplained(e)).toBe(true);
  });

  it("product/affiliates takes url or product_id, shop/affiliates url or shop_id, similar a query", () => {
    expect(names(ep("tiktokshop", "product/affiliates").optionalParams)).toEqual(expect.arrayContaining(["url", "product_id"]));
    expect(names(ep("tiktokshop", "shop/affiliates").optionalParams)).toEqual(expect.arrayContaining(["url", "shop_id"]));
    expect(names(ep("tiktokshop", "affiliates/similar").params)).toEqual(["query"]);
    expect(names(ep("tiktokshop", "affiliates/search").params)).toEqual([]);
  });

  it("carries the filters, the sort and the exclusions on every lane", () => {
    for (const [r] of lanes) {
      const o = names(ep("tiktokshop", r).optionalParams);
      expect(o, r).toEqual(
        expect.arrayContaining(["markets", "period_days", "sort_by", "category_ids", "min_gmv_usd", "min_followers", "active_within_days", "exclude_promoters_of_products", "exclude_promoters_of_shops"]),
      );
    }
    expect(opt(ep("tiktokshop", "affiliates/search"), "sort_by")?.enumValues).toEqual(["gmv", "growth", "followers"]);
  });

  it("an offline estimate quotes limit x 107", async () => {
    const out = await estimateStructured({ apiKey: "", baseUrl: "https://www.socialcrawl.dev" }, {
      id: "tiktokshop/affiliates/similar",
      params: { query: "Magnesium supplement for better sleep", limit: 5 },
    });
    expect((out.structured.quote as Record<string, unknown>).hold).toBe(535);
  });
});

describe("API-451: prism/profiles include=insights", () => {
  const e = () => ep("prism", "profiles", "POST");
  const one = [{ platform: "tiktok", handle: "scout2015" }];

  it("states the price and the hold in the rule: 1 credit, 35 more with a contact, 36 held a handle", () => {
    expect(e().pricing.description).toMatch(/include: "insights"/);
    expect(e().pricing.description).toMatch(/1 credit when its insights are added, and 35 more for a creator whose contacts come back/);
    expect(e().pricing.description).toMatch(/holds 36 credits a handle/);
  });

  it("holds 36 more a handle beside the row's own price", () => {
    expect(localQuote(e(), { items: one })).toBe(1);
    expect(localQuote(e(), { items: one, include: "insights" })).toBe(37);
    expect(
      localQuote(e(), {
        items: [
          { platform: "tiktok", handle: "a" },
          { platform: "instagram", handle: "b" },
          { platform: "youtube", handle: "c" },
        ],
        include: "insights",
      }),
    ).toBe(111);
  });

  it("prices each handle on its own platform, as the API's estimator does", () => {
    const mixed = [
      { platform: "tiktok", handle: "a" },
      { platform: "twitter", handle: "b" },
    ];
    expect(localQuote(e(), { items: mixed })).toBe(2);
  });

  it("keeps a LinkedIn row at its own 5 credits", () => {
    expect(localQuote(e(), { items: [{ platform: "linkedin", handle: "a" }] })).toBe(5);
  });

  it("falls back to the band's ceiling when posts or comments join the call", () => {
    expect(localQuote(e(), { items: one, include: "insights,posts" })).toBeGreaterThan(37);
  });

  it("puts the insights leaves in the output contract", () => {
    const f = (outputsFor(ep("prism", "profiles", "POST"))?.fields ?? []).map((x) => x.path);
    for (const leaf of ["family_friendly", "private", "median_views", "follower_growth_90d_pct", "primary_language", "languages_spoken", "contacts", "contacts.value"]) {
      expect(f, leaf).toContain(`results.data.author.ext.insights.${leaf}`);
    }
    expect(f).toEqual(expect.arrayContaining(["results.insights_status", "results.insights_retry_after_seconds"]));
  });

  it("names insights_status and the insights leaves in the description", () => {
    expect(e().description).toMatch(/author\.ext\.insights/);
    expect(e().description).toMatch(/insights_status/);
    expect(e().description).toMatch(/any other platform is a free 400/);
  });
});

describe("API-454: author_ids on the Facebook comment lanes", () => {
  it("puts the include on comments and replies and raises their band to 55", () => {
    for (const r of ["post/comments", "post/comment/replies"]) {
      const e = ep("facebook", r);
      expect(opt(e, "include")?.description, r).toMatch(/author_ids/);
      expect(e.pricing.maxCost, r).toBe(55);
    }
  });

  it("google_trends/regions is a 5-credit ladder endpoint", () => {
    expect(ep("google_trends", "regions").pricing).toMatchObject({ model: "ladder", cost: 5 });
  });
});

describe("API-452: youtube/channel/about button-email fields", () => {
  it("carries public_email_in_description and public_email_fresh, nullable booleans", () => {
    const f = outputsFor(ep("youtube", "channel/about"))?.fields ?? [];
    for (const path of ["author.ext.public_email_in_description", "author.ext.public_email_fresh"]) {
      const field = f.find((x) => x.path === path);
      expect(field, path).toBeDefined();
      expect(field?.type).toBe("boolean");
      expect(field?.nullable).toBe(true);
    }
    expect(f.map((x) => x.path)).toEqual(expect.arrayContaining(["author.ext.public_email_via"]));
  });
});

describe("API-445/446/453: behaviour rows, no contract change", () => {
  it("tiktok/trending keeps its 5-credit local feed and tiktok/post/transcript its 10", () => {
    expect(localQuote(ep("tiktok", "trending"), { country: "ZA", feed: "local" })).toBe(5);
    expect(localQuote(ep("tiktok", "post/transcript"), { url: "https://www.tiktok.com/@a/video/1" })).toBe(10);
  });

  it("transcribes a video up to 10 minutes in the language spoken", () => {
    expect(opt(ep("tiktok", "post/transcript"), "language")?.description).toMatch(/up to 10 minutes/);
  });

  it("prism/discover still takes its comments stage", () => {
    expect(ep("prism", "discover")).toBeDefined();
  });
});
