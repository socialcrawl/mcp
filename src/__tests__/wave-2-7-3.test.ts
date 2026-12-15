import { describe, it, expect } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { GUIDE } from "../data/guide.js";
import { WEB_ACTION_RESOURCES } from "../tools/web.js";
import type { Endpoint } from "../types.js";

/**
 * 2.7.3: UPGRADE-LOG API-536 to API-565, deployed 05/12/2026 to 06/12/2026
 * (backend 8a9bba8fb and da0a333d2, production 72effcbce, registry
 * d52a695abd96, 837 endpoints). Five new web endpoints with their
 * socialcrawl_web actions, a second web index behind web/search and
 * web/scrape, Google result dates, Bluesky author follower counts, X follower
 * walks that go on, the YouTube channel email that no longer waits, Instagram
 * new follows and the date-window rule in the guide.
 */

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const paramNames = (e: Endpoint) => [...e.params, ...e.optionalParams].map((p) => p.name);

describe("2.7.3: catalogue", () => {
  it("uses the bundled registry after the Google Maps page price change", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("da35d3220070");
    expect(REGISTRY_STATS.totalEndpoints).toBe(837);
    expect(ENDPOINTS).toHaveLength(837);
  });
});

describe("API-563: web search by meaning, similar pages, research and lists", () => {
  it("serves the five endpoints with their required inputs", () => {
    expect(ep("web", "search/semantic").params.map((p) => p.name)).toEqual(["query"]);
    expect(ep("web", "search/news").params.map((p) => p.name)).toEqual(["query"]);
    expect(ep("web", "similar").params.map((p) => p.name)).toEqual(["url"]);
    expect(ep("web", "research", "POST").params.map((p) => p.name)).toEqual(["query"]);
    expect(ep("web", "lists", "POST").params.map((p) => p.name).sort()).toEqual(["criteria", "fields"]);
  });

  it("maps each one to a socialcrawl_web action", () => {
    const actions = new Map(WEB_ACTION_RESOURCES.map((a) => [`${a.method} ${a.resource}`, a.action]));
    expect(actions.get("GET search/semantic")).toBe("search_semantic");
    expect(actions.get("GET search/news")).toBe("search_news");
    expect(actions.get("GET similar")).toBe("similar");
    expect(actions.get("POST research")).toBe("research");
    expect(actions.get("POST lists")).toBe("lists");
  });
});

describe("API-564 and API-565: web index and Google dates", () => {
  it("web/search and web/scrape describe the second web index", () => {
    expect(ep("web", "search").description).toMatch(/a further web index can answer it/);
    expect(ep("web", "scrape").description).toMatch(/a web index reads markdown/);
  });

  it("google/search results carry the printed date", () => {
    expect(ep("google", "search").description).toMatch(/Google prints a date before its snippet/);
  });
});

describe("API-538, API-552, API-556, API-558: lanes", () => {
  it("bluesky/search fills author_followers", () => {
    expect(ep("bluesky", "search").description).toMatch(/post\.ext\.author_followers/);
  });

  it("twitter/user/followers walks go on through a second source", () => {
    expect(ep("twitter", "user/followers").description).toMatch(/answers the same page with its cursor/);
  });

  it("youtube/channel/about does not wait for an email still being revealed", () => {
    expect(ep("youtube", "channel/about").description).toMatch(/The call does not wait for it/);
  });

  it("instagram/following takes mark_new", () => {
    expect(paramNames(ep("instagram", "following"))).toContain("mark_new");
  });
});

describe("API-561: the guide's date-window rule", () => {
  it("says a page the window emptied while the list goes on is free", () => {
    expect(GUIDE).toMatch(/emptied while the list goes on/);
    expect(GUIDE).not.toMatch(/a page your `since` or `until` emptied costs what a page costs/);
  });
});
