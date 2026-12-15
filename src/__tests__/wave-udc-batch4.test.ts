import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { localQuote } from "../cost-guard.js";
import type { Endpoint } from "../types.js";

/**
 * The upstream-data-completeness wave, batch 4 (deployed e86e92d2d on
 * 30/11/2026; registry 7ae238a672d1; UPGRADE-LOG API-428 to API-439). No new
 * endpoints; folded into 2.5.0, which has not reached npm.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const opt = (e: Endpoint, name: string) => e.optionalParams.find((o) => o.name === name);
const field = (p: string, r: string, path: string) => outputsFor(ep(p, r))?.fields.find((f) => f.path === path);

describe("batch 4: catalogue", () => {
  it("uses the bundled registry after the Google Maps page price change", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("da35d3220070");
    expect(REGISTRY_STATS.totalEndpoints).toBe(837);
    expect(ENDPOINTS).toHaveLength(837);
  });
});

describe("batch 4: new params (a `query` call is priced as the registry has it today; the owner is deciding it)", () => {
  it("tiktok/location/posts takes a place name (query) or location_id, one of them (API-430)", () => {
    const e = ep("tiktok", "location/posts");
    expect(e.params).toEqual([]);
    expect(e.oneOfGroups).toEqual([["location_id", "query"]]);
    expect(opt(e, "query")?.description).toMatch(/search\/locations|tiktok_search_locations|place/);
    expect(localQuote(e, { query: "Eiffel Tower" })).toBe(localQuote(e, { location_id: "1" }));
    expect(localQuote(e, { query: "Eiffel Tower" })).toBe(1);
  });

  it("instagram/stories include=branded, at the same 5 credits (API-429)", () => {
    const e = ep("instagram", "stories");
    expect(opt(e, "include")?.enumValues).toEqual(["branded"]);
    expect(localQuote(e, { handle: "nasa", include: "branded" })).toBe(5);
    expect(localQuote(e, { handle: "nasa" })).toBe(5);
  });

  it("linkedin/search/posts author_company_ids and author_industry, no price change (API-434)", () => {
    const e = ep("linkedin", "search/posts");
    expect(opt(e, "author_company_ids")?.description).toMatch(/Up to 10/);
    expect(opt(e, "author_industry")?.description).toMatch(/SOFTWARE_DEVELOPMENT/);
    expect(localQuote(e, { query: "ai", author_company_ids: "1035" })).toBe(localQuote(e, { query: "ai" }));
  });
});

describe("batch 4: a recent measurement decides whether a field is live (API-437)", () => {
  it.each([
    ["twitter", "profile", "author.ext.bio_link"],
    ["linkedin", "profile", "author.ext.is_open_to_work"],
    ["threads", "post", "post.ext.quote_count"],
    ["reddit", "profile", "author.ext.social_links"],
  ])("%s/%s %s reads live", (p, r, path) => {
    expect(field(p, r, path)?.live).toBe(true);
  });

  it("linkedin/post/reposts post.ext.is_repost_quote is no longer live (null on every row, API-431)", () => {
    expect(field("linkedin", "post/reposts", "post.ext.is_repost_quote")?.live).toBe(false);
  });
});
