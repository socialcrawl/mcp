import { describe, expect, it, vi } from "vitest";
import { endpointStructured } from "../tools/endpoint.js";
import { HANDWRITTEN } from "../data/docs-handwritten.js";
import { findEndpoint } from "../data/endpoints.js";

describe("published contract updates API-583 to API-596", () => {
  it("keeps a failed Facebook verification retryable", () => {
    expect(HANDWRITTEN.errors).toContain("verification_unavailable");
    expect(HANDWRITTEN.errors).toContain("Retry-After: 900");
  });

  it("distinguishes confirmed absence of reviews from a missing listing", () => {
    const google = findEndpoint("google", "business/reviews")!;
    expect(google.description).toMatch(/no reviews.{0,65}empty list.{0,35}no charge/);
    expect(google.description).toMatch(/place id.{0,50}404/);
    expect(google.description).toMatch(/a free 503.{1,40}Retry-After/);
    expect(findEndpoint("prism", "reviews/bulk", "POST")!.description).toContain("zero_unverified");
  });

  it("exposes fields from the response, including split hours and nullable dates", () => {
    for (const field of ["place.ext.hours", "place.ext.people_also_search[].rating", "author_photos_count", "author_contribution_count", "last_review_at"])
      expect(HANDWRITTEN.overview).toContain(field);
    for (const field of ["place.verified", "temporarily_closed", "closed_forever", "knowledge_graph_id", "photo_count"])
      expect(findEndpoint("google", "business/info")!.description).toContain(field);
    expect(findEndpoint("yelp", "business/info")!.description).toContain("weekly_hours");
    expect(findEndpoint("yelp", "business/reviews")!.description).toContain("published_at_local");
  });
});

describe("the contract returned to an agent", () => {
  const ctx = { apiKey: "", baseUrl: "https://www.socialcrawl.dev" };

  it.each(["google", "yelp"])("explains free retries and date coverage for %s", async (platform) => {
    const result = await endpointStructured(ctx, { id: `${platform}/business/reviews` });
    for (const body of [result.text, JSON.stringify(result.structured.contract)]) {
      expect(body).toMatch(/a free 503.{1,40}Retry-After/);
      expect(body).toMatch(/empty.{1,70}404/);
      expect(body).toContain("data.review_dates");
      if (platform === "google") {
        expect(body).toContain("first_review_at");
        expect(body).toContain("ratings without text");
      } else {
        expect(body).toContain("sort=newest");
        expect(body).toContain("sort=oldest");
        expect(body).toContain("first page");
      }
    }
  });

  it("keeps the recovery guidance when the live guide replaces the summary", async () => {
    const body = { success: true, data: { contract: { purpose: { summary: "Live reviews" } } } };
    vi.stubGlobal("fetch", async () => Response.json(body));
    try {
      const result = await endpointStructured({ ...ctx, apiKey: "offline-fixture" }, { id: "google/business/reviews" });
      expect(result.structured.source).toBe("live");
      expect(result.text).toContain("Live reviews");
      expect(result.text).toContain("Retry-After");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps review-specific advice off the place detail contract", async () => {
    const result = await endpointStructured(ctx, { id: "google/business/info" });
    expect(result.structured.contract).not.toHaveProperty("review_guidance");
    expect(result.text).not.toContain("data.review_dates");
  });
});
