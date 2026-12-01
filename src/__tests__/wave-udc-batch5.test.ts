import { describe, it, expect } from "vitest";
import { findEndpoint } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { localQuote } from "../cost-guard.js";
import type { Endpoint } from "../types.js";

/**
 * Upgrade-log API-442 to API-444 (deployed 6c72625a0 and 00d9f442e on
 * 30/11/2026). The registry fingerprint stays 7ae238a672d1; only wording moved:
 * what a null `sponsor_tags` means, the lanes that carry
 * `post.ext.sponsored_disclosed`, and prism/lookup reading a GitHub link inside
 * a repo as that repository. No price changes. Folded into 2.5.0.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const param = (e: Endpoint, name: string) => [...e.params, ...e.optionalParams].find((o) => o.name === name);

describe("API-442..444: catalogue", () => {
  it("API-442 to API-444 were wording only; the fingerprint is now b7e3f9d86959 (batch 6 and the brand-report wave moved it)", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("b7e3f9d86959");
  });
});

describe("API-444: sponsor_tags says what null means", () => {
  it.each([
    ["instagram", "profile/posts"],
    ["instagram", "profile/reels"],
    ["instagram", "highlight/detail"],
    ["instagram", "search/reels"],
    ["instagram", "search/hashtag"],
    ["instagram", "stories"],
  ])("%s/%s: [] is no paid partner, null is a partnership whose partners are not named", (p, r) => {
    const d = ep(p, r).description;
    expect(d).toMatch(/`\[\]` means no paid partner; null means a paid partnership whose partners the record does not name/);
    expect(d).not.toMatch(/`\[\]` when none|`\[\]` when it is not a paid partnership/);
  });

  it("post.ext.sponsored_disclosed lists the Instagram lanes that now carry it", () => {
    const meaning = outputsFor(ep("tiktok", "post"))?.fields.find((f) => f.path === "post.ext.sponsored_disclosed")?.meaning ?? "";
    for (const lane of ["/v1/instagram/search/hashtag", "/v1/instagram/highlight/detail", "/v1/instagram/tagged", "/v1/instagram/stories"]) {
      expect(meaning).toContain(lane);
    }
    expect(meaning).toMatch(/`\/v1\/instagram\/stories` \(with `include=branded`\)/);
  });

  it("instagram/stories include=branded stays at 5 credits", () => {
    expect(localQuote(ep("instagram", "stories"), { handle: "nasa", include: "branded" })).toBe(5);
  });
});

describe("API-443: prism/lookup reads a GitHub link inside a repo as the repo", () => {
  it("states it in the url param, with the note in _warnings", () => {
    const d = param(ep("prism", "lookup"), "url")?.description ?? "";
    expect(d).toMatch(/GitHub link to anything inside a repo \(pull, issue, blob, tree, wiki, releases\) is read as that repository/);
    expect(d).toMatch(/_warnings/);
  });
});
