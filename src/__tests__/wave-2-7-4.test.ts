import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { HANDWRITTEN } from "../data/docs-handwritten.js";
import { creditCeiling } from "../tools/cohorts.js";
import type { Endpoint } from "../types.js";

/**
 * 2.7.4: UPGRADE-LOG API-566 to API-571, deployed 07/12/2026 to 08/12/2026
 * (backend 91ffc26d2, fbbcd395f, 884751746, production 433e961c2; registry
 * c23d2cee87d0, 837 endpoints, unchanged). X search fills the author's
 * follower count on rows a backup source sent without one when
 * author_stats=required is set, and a page that still has a null count says
 * on how many rows in data._warnings (API-566). The LinkedIn location filters
 * take a country or city by name, up to 10 comma-separated (API-568).
 *
 * Extended on 11/12/2026 to API-581, built from production 2a583ac43 (registry
 * c23d2cee87d0): Instagram following names confirmed unfollows (API-573),
 * Amazon reviews take depth, sort and rating (API-576 to API-578), and Threads
 * account posts page back to the first post with cursor (API-581). The cohort
 * ceiling now scales Bluesky and Threads members with the page budget.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};

describe("2.7.4: catalogue", () => {
  it("uses the bundled registry after the Google Maps page price change", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("da35d3220070");
    expect(REGISTRY_STATS.totalEndpoints).toBe(837);
    expect(ENDPOINTS).toHaveLength(837);
  });
});

describe("API-566: X search follower counts", () => {
  const search = ep("twitter", "search/tweets");

  it("the endpoint says a null follower count is counted in _warnings and is not zero", () => {
    expect(search.description).toMatch(/the same line says on how many rows of the page/);
    expect(search.description).toMatch(/Read a null count as unknown, not as zero/);
  });

  it("author_stats says it looks up authors that arrived without a follower count", () => {
    const param = search.optionalParams.find((p) => p.name === "author_stats");
    expect(param?.description).toMatch(/looks up each author whose row arrived without a follower count/);
    expect(param?.description).toMatch(/on how many rows post\.ext\.author_followers is null/);
  });
});

describe("API-568: LinkedIn location filters take a place by name", () => {
  const lanes: Array<[string, string]> = [
    ["search/people", "geocode_location"],
    ["search/jobs", "geocode"],
    ["search/companies", "geocode"],
    ["company/employees-count", "geocode"],
  ];

  it.each(lanes)("linkedin/%s %s takes a country name or ISO code, a city, or the id, up to 10", (resource, name) => {
    const param = ep("linkedin", resource).optionalParams.find((p) => p.name === name);
    expect(param?.description).toMatch(/a country name or ISO code \(`Brazil`, `BR`\)/);
    expect(param?.description).toMatch(/a city or region as LinkedIn names it \(`São Paulo, Brazil`\)/);
    expect(param?.description).toMatch(/or a geocode id from \/v1\/linkedin\/search\/location/);
    expect(param?.description).toMatch(/Comma-separated for several, up to 10/);
    expect(param?.description).toMatch(/`_warnings` names the place used/);
  });

  it("the people search shows a place name as its example and in its description", () => {
    const people = ep("linkedin", "search/people");
    expect(people.optionalParams.find((p) => p.name === "geocode_location")?.example).toBe("Brazil");
    expect(people.description).toMatch(/`geocode_location=Brazil`/);
  });

  it("no lane still says the filter takes location ids only", () => {
    for (const [resource, name] of lanes) {
      const param = ep("linkedin", resource).optionalParams.find((p) => p.name === name);
      expect(param?.description, resource).not.toMatch(/^Comma-separated location ids from/);
      expect(param?.description, resource).not.toMatch(/^Filter by location, using a geocode id/);
    }
  });
});

describe("API-574, API-575: our own outage 503s and the key release (DR-RT-10)", () => {
  it("the errors topic lists IDEMPOTENCY_IN_PROGRESS as retryable and names both outage reasons", () => {
    expect(HANDWRITTEN.errors).toMatch(/`IDEMPOTENCY_IN_PROGRESS` \| 409 \| \*\*yes\*\*/);
    expect(HANDWRITTEN.errors).toMatch(/`balance_unreadable`/);
    expect(HANDWRITTEN.errors).toMatch(/`idempotency_store_unavailable`/);
  });

  it("the idempotency topic says a failed call's key is freed within seconds after an outage", () => {
    expect(HANDWRITTEN.idempotency).toMatch(/`in_progress` \| 409/);
    expect(HANDWRITTEN.idempotency).toMatch(/freed within a few seconds of the database answering again/);
  });
});

describe("API-576 to API-578: Amazon reviews past the first 10 (DR-AMZ-16)", () => {
  const reviews = ep("amazon", "reviews");
  it("takes depth, sort and rating", () => {
    const names = reviews.optionalParams.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(["depth", "sort", "rating"]));
    expect(reviews.description).toMatch(/Send `depth` \(up to 100\) to read more in one call/);
    expect(reviews.description).toMatch(/There is no page 2: depth replaces paging/);
  });
});

describe("API-581: Threads account posts page back with cursor (DR-TH-06)", () => {
  const posts = ep("threads", "user/posts");
  it("pages by cursor at 1 credit a page", () => {
    expect(posts.pagination).toMatchObject({ style: "cursor", nativeParam: "cursor" });
    expect(posts.pricing.description).toMatch(/Each older page through `cursor` is 15 posts for 1 credit/);
    const cursor = posts.optionalParams.find((p) => p.name === "cursor");
    expect(cursor?.description).toMatch(/for the next 15 older posts/);
    expect(cursor?.description).toMatch(/Not with a `limit` above 15/);
  });
  it("walks several pages in one call", () => {
    const names = posts.optionalParams.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(["max_items", "max_pages", "since"]));
  });
  it("prices a Threads cohort member at 1 x max_pages, as the backend reserves it", () => {
    expect(creditCeiling({ threads: 10 }, 4).total).toBe(40);
    expect(HANDWRITTEN.cohorts).toContain("Twitter/X, TikTok, Kwai, Truth Social, Bluesky, Threads | 1 per page");
  });
});
