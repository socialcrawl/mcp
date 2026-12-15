import { describe, expect, it } from "vitest";
import { localQuote } from "../cost-guard.js";
import { findEndpoint } from "../data/endpoints.js";
import { outputsFor } from "../data/outputs.js";
import { INSTRUCTIONS } from "../instructions.js";
import { pricing } from "../tools/pricing.js";

describe("place reviews", () => {
  const reviews = findEndpoint("google", "business/reviews")!;
  it.each([
    [{ depth: "1" }, 3],
    [{ depth: "20", label: "sentiment" }, 3],
    [{ depth: "20", label: "reports" }, 7],
    [{ depth: "21" }, 5],
    [{}, 5],
    [{ depth: "101" }, 10],
    [{ depth: "1000", label: "injection" }, 54],
  ] as const)("quotes the Google page before a request for %j", (params, hold) => {
    expect(localQuote(reviews, params)).toBe(hold);
    const quote = pricing({ action: "endpoint", platform: "google", resource: "business/reviews", method: "GET", params });
    expect(quote).toContain(`**Per page:** up to **${hold}cr**`);
  });

  it("reserves the small-page discount for synchronous Google reviews", () => {
    expect(reviews.pricing.minCost).toBe(3);
    expect(findEndpoint("google", "business/reviews/history", "POST")!.pricing.minCost).toBe(5);
    expect(localQuote(findEndpoint("yelp", "business/reviews")!, { limit: 20 })).toBe(1);
  });

  it("retains the conservative ceiling when the pricing rule changes", () => {
    const changed = { ...reviews, pricing: { ...reviews.pricing, description: "New depth rule." } };
    expect(localQuote(changed, { depth: 20 })).toBe(reviews.pricing.maxCost);
  });

  it("describes optional place fields and exposes the date bounds at page level", () => {
    expect(findEndpoint("google", "business/info")!.description).toContain("knowledge_graph_id");
    expect(outputsFor(findEndpoint("yelp", "business/info")!)?.fields.map((f) => f.path)).toContain("place.ext.weekly_hours");
    for (const platform of ["google", "yelp"]) {
      const page = findEndpoint(platform, "business/reviews")!;
      expect(outputsFor(page)?.page_level).toContain("data.review_dates");
      expect(page.description).toContain("data.review_dates");
    }
    expect(INSTRUCTIONS).toContain("data.review_dates");
    expect(INSTRUCTIONS.length).toBeLessThan(2000);
  });
});
