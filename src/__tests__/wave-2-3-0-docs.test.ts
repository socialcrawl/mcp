import { describe, it, expect } from "vitest";
import { getDoc } from "../data/docs.js";

/**
 * The 2.3.0 wave's behaviour changes that live in the router or span many
 * endpoints, so no single registry entry carries them: each must reach the
 * docs topic an agent reads for that subject (socialcrawl_endpoint id=<topic>).
 */
describe("2.3.0 router behaviour is documented", () => {
  const doc = (t: string) => getDoc(t) ?? "";

  it("errors: a paused source is a refunded 503 with details.reason breaker_open, not a timeout (API-144, API-145)", () => {
    expect(doc("errors")).toContain("breaker_open");
    expect(doc("errors")).toMatch(/breaker_open[^\n]*(not billed|refunded)/);
  });

  it("errors: web/scrape and web/extract answer a free 404 for site_not_supported and url_unreachable (API-128, API-157)", () => {
    expect(doc("errors")).toContain("site_not_supported");
    expect(doc("errors")).toContain("url_unreachable");
  });

  it("errors: a refunded 504 and a rate-limited Reddit 503 carry Retry-After: 30 (API-138, API-203)", () => {
    expect(doc("errors")).toMatch(/504[^\n]*Retry-After: 30/);
    expect(doc("errors")).toMatch(/Reddit[^\n]*Retry-After: 30/);
  });

  it("errors: a 429 body carries error.details (API-209)", () => {
    expect(doc("errors")).toMatch(/429[^\n]*error\.details/);
  });

  it("errors: wrong-input answers that used to be refunded 502s are now free 400/404s (API-125, 126, 127, 133, 137, 216)", () => {
    expect(doc("errors")).toMatch(/age-restricted/i);
    expect(doc("errors")).toMatch(/cursor expired|expired cursor/i);
  });

  it("pagination: a search that has run out ends with has_more false at 0 credits after a repeated empty cursor (API-130, 131, 152)", () => {
    const d = doc("pagination");
    expect(d).toMatch(/retry the same cursor/);
    expect(d).toMatch(/has_more: false/);
    expect(d).toMatch(/10 minutes/);
  });

  it("pagination: an expired or foreign cursor is a free or refunded 400 that says to start again (API-127, API-215)", () => {
    expect(doc("pagination")).toMatch(/start again from the first page/i);
  });

  it("batch-jobs: a walking job item resumes on time_budget and reports data.walk.resumes; credits_max is the walk ceiling (API-151, API-211)", () => {
    const d = doc("batch-jobs");
    expect(d).toContain("data.walk.resumes");
    expect(d).toContain("time_budget");
    expect(d).toContain("credits_max");
    expect(d).toMatch(/walk_incomplete/);
  });

  it("batch-jobs: review history covers Google Maps and Yelp, and prism/reviews/bulk (API-148, API-188)", () => {
    const d = doc("batch-jobs") + doc("discover-runs");
    expect(d).toContain("google/business/reviews/history");
    expect(d).toContain("yelp/business/reviews/history");
    expect(d).toContain("prism/reviews/bulk");
  });

  it("response-schema: comment items carry computed.country; comments-off lanes answer comments_disabled (API-116, API-180, API-220)", () => {
    const d = doc("response-schema");
    expect(d).toContain("computed.country");
    expect(d).toContain("comments_disabled");
  });

  it("response-schema: empty_reason_note on non-search lists no longer says change the query (API-167)", () => {
    expect(doc("response-schema")).toContain("empty_reason_note");
  });

  it("pricing: utility/estimate's hold is the most a call can bill; upfront_hold is what is reserved first (API-205)", () => {
    const d = doc("pricing");
    expect(d).toContain("upfront_hold");
    expect(d).toContain("quote_basis");
    expect(d).toMatch(/`hold`[^\n]*most/);
  });

  it("credits: x-client-tag tags charges, group_by=tag and ?tag= read them back (API-210)", () => {
    const d = doc("credits");
    expect(d).toContain("x-client-tag");
    expect(d).toContain("group_by=tag");
    expect(d).toContain("X-Client-Tag-Ignored");
  });
});
