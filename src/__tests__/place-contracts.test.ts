import { describe, expect, it } from "vitest";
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
