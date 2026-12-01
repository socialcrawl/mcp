import { describe, it, expect, vi, afterEach } from "vitest";
import { findEndpoint, ENDPOINTS } from "../data/endpoints.js";
import { REGISTRY_FINGERPRINT, REGISTRY_STATS } from "../data/registry-meta.js";
import { outputsFor } from "../data/outputs.js";
import { bandExplained, localQuote } from "../cost-guard.js";
import { unitMeter } from "../unit-meters.js";
import { estimateStructured } from "../tools/estimate.js";
import { pricing } from "../tools/pricing.js";
import { manage, MANAGE_ACTIONS, DRY_RUN_ACTIONS } from "../tools/manage.js";
import type { ManageParams } from "../tools/manage.js";
import { resolveFollowUrl } from "../tools/async-common.js";
import { DISCOVER_RUNS_DOC } from "../data/docs-async.js";
import { findBanned } from "./fixtures/supplier-tokens.js";
import type { ApiContext } from "../context.js";
import type { Endpoint } from "../types.js";

/**
 * The brand-report wave (UPGRADE-LOG API-455 to API-475, deployed 000d86beb
 * on 01/12/2026; registry b7e3f9d86959 dumped from 971b197c3). Discover runs
 * gain a light status read, CSV exports, a comments pass and stored-page
 * attaching; four lanes gain a meter the local quote must follow (Google
 * Trends places, Naver breakdowns, find-accounts platforms).
 */

const BASE = "https://www.socialcrawl.dev";
const ctx: ApiContext = { apiKey: "sc_test_key", baseUrl: BASE };
const offline: ApiContext = { apiKey: "", baseUrl: BASE };
const RUN_ID = "run_abcdefghijklmnopqrstuv";

const ep = (p: string, r: string, m = "GET"): Endpoint => {
  const e = findEndpoint(p, r, m);
  if (!e) throw new Error(`missing ${m} ${p}/${r}`);
  return e;
};
const opt = (e: Endpoint, name: string) => e.optionalParams.find((o) => o.name === name);
const fieldsOf = (e: Endpoint) => outputsFor(e)?.fields ?? [];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface Captured {
  url: string;
  method: string;
  body?: string;
  calls: number;
}

function stubFetch(status: number, payload: unknown, raw?: string): () => Captured {
  const cap: Captured = { url: "", method: "", calls: 0 };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    cap.calls += 1;
    cap.url = url;
    cap.method = (init.method ?? "GET").toString();
    cap.body = init.body as string | undefined;
    return new Response(raw ?? JSON.stringify(payload), { status });
  });
  return () => cap;
}

function forbidFetch(): ReturnType<typeof vi.fn> {
  const spy = vi.fn();
  vi.stubGlobal("fetch", spy);
  return spy;
}

const ok = (data: unknown) => ({ success: true, data, credits_used: 0, request_id: "req-1" });
const call = (area: ManageParams["area"], action: string, id?: string, input?: Record<string, unknown>, more: Partial<ManageParams> = {}) =>
  manage(ctx, { area, action, ...(id ? { id } : {}), ...(input ? { input } : {}), ...more });

describe("brand-report wave: catalogue", () => {
  it("is built from registry b7e3f9d86959 (971b197c3): 827 endpoints, three ladder lanes now metered", () => {
    expect(REGISTRY_FINGERPRINT.slice(0, 12)).toBe("b7e3f9d86959");
    expect(ENDPOINTS).toHaveLength(827);
    expect(REGISTRY_STATS).toMatchObject({ totalEndpoints: 827, advancedLadder: 181, customCount: 292 });
  });
});

// ── API-455 to API-463: discover runs ────────────────────────────────────

describe("API-455: the light status read", () => {
  it("offers run_status on discover and creator runs", () => {
    expect(MANAGE_ACTIONS.discover).toEqual(expect.arrayContaining(["run_status", "run_results_csv", "run_comments_csv", "run_comments"]));
    expect(MANAGE_ACTIONS.creator_runs).toEqual(expect.arrayContaining(["run_status"]));
  });

  it("GETs runs/{run_id}/status with only wait_s, free", async () => {
    const cap = stubFetch(200, ok({ run: { run_id: RUN_ID, status: "running", progress: { stages: [] } }, next: { poll_url: `${BASE}/v1/prism/discover/runs/${RUN_ID}/status` } }));
    const out = await call("discover", "run_status", RUN_ID, { wait_s: 25 });
    expect(cap().method).toBe("GET");
    expect(cap().url).toBe(`${BASE}/v1/prism/discover/runs/${RUN_ID}/status?wait_s=25`);
    expect(out.text).toContain("0 credits");
    expect(out.text).toContain("progress.stages");
  });

  it("refuses a row filter on run_status locally, free", async () => {
    const spy = forbidFetch();
    const out = await call("discover", "run_status", RUN_ID, { platform: "tiktok" });
    expect(out.text).toMatch(/^Error: Invalid parameter value\(s\): run_status takes only `wait_s`/);
    expect(spy).not.toHaveBeenCalled();
  });

  it("reads a creator run's status on its own door", async () => {
    const cap = stubFetch(200, ok({ run: { run_id: RUN_ID, status: "completed" } }));
    await call("creator_runs", "run_status", RUN_ID);
    expect(cap().url).toBe(`${BASE}/v1/prism/creators/runs/${RUN_ID}/status`);
  });

  it("follow takes the status, results.csv and comments.csv reads, and still refuses the comments POST", () => {
    for (const door of ["prism/discover", "prism/creators"]) {
      for (const tail of ["/status?wait_s=25", "/results.csv", "/comments.csv?platform=tiktok"]) {
        const url = `${BASE}/v1/${door}/runs/${RUN_ID}${tail}`;
        expect(resolveFollowUrl(ctx, url), url).toEqual({ path: `/v1/${door}/runs/${RUN_ID}${tail}`, longRead: true });
      }
    }
    const post = resolveFollowUrl(ctx, `${BASE}/v1/prism/discover/runs/${RUN_ID}/comments`);
    expect(post).toHaveProperty("error");
    expect((post as { error: string }).error).toContain("run_comments");
  });
});

describe("API-456: notify_url on the discover POST", () => {
  it("is a POST prism/discover param", () => {
    expect(opt(ep("prism", "discover", "POST"), "notify_url")?.description).toMatch(/signed POST each time the run settles/);
    expect(opt(ep("prism", "discover", "GET"), "notify_url")).toBeUndefined();
  });
});

describe("API-458: read shape and summary on run reads", () => {
  it("run_get forwards format, fields, summary and summary_extra", async () => {
    const cap = stubFetch(200, ok({ run: {}, items: [] }));
    await call("discover", "run_get", RUN_ID, { format: "compact", fields: "id,text", summary: "kept", summary_extra: "by_week,top_terms" });
    const u = new URL(cap().url);
    expect(Object.fromEntries(u.searchParams)).toEqual({ format: "compact", fields: "id,text", summary: "kept", summary_extra: "by_week,top_terms" });
  });

  it("run_export forwards format and fields, and refuses summary locally (the export has none)", async () => {
    const cap = stubFetch(200, null, '{"kind":"trailer","complete":true,"status":"completed"}\n');
    await call("discover", "run_export", RUN_ID, { format: "text", fields: "id" });
    expect(cap().url).toBe(`${BASE}/v1/prism/discover/runs/${RUN_ID}/results.jsonl?format=text&fields=id`);
    const spy = forbidFetch();
    const out = await call("discover", "run_export", RUN_ID, { summary: "none" });
    expect(out.text).toMatch(/^Error: Invalid parameter value\(s\)/);
    expect(spy).not.toHaveBeenCalled();
  });

  it("the schema bounds format, summary and summary_extra", async () => {
    const spy = forbidFetch();
    for (const input of [{ format: "csv" }, { summary: "some" }, { summary_extra: "by_month" }]) {
      const out = await call("discover", "run_get", RUN_ID, input);
      expect(out.text, JSON.stringify(input)).toMatch(/^Error: Invalid parameter value\(s\) for socialcrawl_manage/);
    }
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("API-459: kind on every export line", () => {
  it("run_export says the last line is a trailer", async () => {
    stubFetch(200, null, '{"kind":"post","id":"r1"}\n{"kind":"trailer","complete":true,"status":"completed"}\n');
    const out = await call("discover", "run_export", RUN_ID);
    expect(out.text).toContain('"kind":"trailer"');
    expect(out.text).toMatch(/`kind`/);
  });
});

describe("API-460: CSV exports", () => {
  it("run_results_csv GETs results.csv with the export filters and renders CSV", async () => {
    const csv = "﻿row_id,platform,question.q1\r\nr1,tiktok,yes\r\n";
    const cap = stubFetch(200, null, csv);
    const out = await call("discover", "run_results_csv", RUN_ID, { platform: "tiktok", state: "kept" });
    expect(cap().url).toBe(`${BASE}/v1/prism/discover/runs/${RUN_ID}/results.csv?platform=tiktok&state=kept`);
    expect(out.text).toContain("```csv");
    expect(out.text).toContain("question.q1");
    expect(out.text).toContain("0 credits");
  });

  it("run_comments_csv GETs comments.csv", async () => {
    const cap = stubFetch(200, null, "post_id,comment_id,text\r\n");
    await call("discover", "run_comments_csv", RUN_ID);
    expect(cap().url).toBe(`${BASE}/v1/prism/discover/runs/${RUN_ID}/comments.csv`);
  });

  it("a run that is not posts is a free 400 csv_posts_only, with guidance", async () => {
    stubFetch(400, { success: false, error: { type: "INVALID_PARAMETER", message: "results.csv exports post rows", details: { reason: "csv_posts_only" } } });
    const out = await call("discover", "run_results_csv", RUN_ID);
    expect(out.text).toContain("csv_posts_only");
    expect(out.text).toMatch(/run_export/);
  });
});

describe("API-461: a comments pass over a finished posts run", () => {
  it("POSTs runs/{run_id}/comments with the pass fields", async () => {
    const cap = stubFetch(202, ok({ run: { run_id: RUN_ID, status: "running" } }));
    const out = await call("discover", "run_comments", RUN_ID, { top_posts: 5, per_post: 50, platforms: ["tiktok"], labels: ["sentiment"], max_credits: 300 });
    expect(cap().method).toBe("POST");
    expect(cap().url).toBe(`${BASE}/v1/prism/discover/runs/${RUN_ID}/comments`);
    expect(JSON.parse(cap().body!)).toEqual({ top_posts: 5, per_post: 50, platforms: ["tiktok"], labels: ["sentiment"], max_credits: 300 });
    expect(out.text).toMatch(/metered/);
  });

  it("dry_run sends dry_run in the body and is a free quote", async () => {
    expect(DRY_RUN_ACTIONS.discover).toEqual(["run_comments"]);
    const cap = stubFetch(200, ok({ dry_run: true, estimate: { credits: { min: 0, expected: 40, max: 90 } } }));
    const out = await call("discover", "run_comments", RUN_ID, { top_posts: 3 }, { dry_run: true });
    expect(JSON.parse(cap().body!)).toEqual({ top_posts: 3, dry_run: true });
    expect(out.text).toMatch(/^Dry run/);
    expect(out.structured).toMatchObject({ ok: true, dry_run: true });
  });

  it("refuses out-of-range fields locally, free", async () => {
    const spy = forbidFetch();
    for (const input of [{ top_posts: 51 }, { per_post: 0 }, { labels: Array.from({ length: 11 }, () => "spam") }, { platforms: [] }]) {
      const out = await call("discover", "run_comments", RUN_ID, input);
      expect(out.text, JSON.stringify(input)).toMatch(/^Error: Invalid parameter value\(s\)/);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("passes the 409s through with guidance", async () => {
    stubFetch(409, { success: false, error: { type: "RUN_STATE_CONFLICT", message: "The run is running", details: { reason: "run_running" } } });
    expect((await call("discover", "run_comments", RUN_ID)).text).toMatch(/run_status/);
    stubFetch(409, { success: false, error: { type: "RUN_STATE_CONFLICT", message: "owes work", details: { reason: "run_has_unsent_work" } } });
    expect((await call("discover", "run_comments", RUN_ID)).text).toMatch(/run_resume/);
  });
});

describe("API-462: attach stored comment pages", () => {
  it("run_resume sends attach_stored_only alone", async () => {
    const cap = stubFetch(200, ok({ attached: { posts: 3, pages: 4 } }));
    const out = await call("discover", "run_resume", RUN_ID, { attach_stored_only: true });
    expect(JSON.parse(cap().body!)).toEqual({ attach_stored_only: true });
    expect(out.text).toMatch(/bills nothing/);
  });

  it("refuses it beside max_credits or retry_failed, free", async () => {
    const spy = forbidFetch();
    const out = await call("discover", "run_resume", RUN_ID, { attach_stored_only: true, max_credits: 100 });
    expect(out.text).toMatch(/^Error: Invalid parameter value\(s\): `attach_stored_only`/);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("API-457, 463 to 465: documented on the discover-runs topic", () => {
  it("names the new reads, fields and costs, and no supplier", () => {
    for (const needle of [
      "runs/{run_id}/status",
      "poll_url",
      "notify_url",
      "progress.stages",
      "eta_s",
      "results.csv",
      "comments.csv",
      "csv_posts_only",
      "runs/{run_id}/comments",
      "attach_stored_only",
      "summary_extra",
      "`kind`",
      "language_source",
      "geo.country.known",
      "recommended_max_credits",
    ]) {
      expect(DISCOVER_RUNS_DOC, needle).toContain(needle);
    }
    expect(findBanned(DISCOVER_RUNS_DOC)).toBeUndefined();
  });
});

// ── API-466 to API-471: registry-driven text and fields ─────────────────

describe("API-466 to API-471: comments, audience, badges, Ad Library, Amazon", () => {
  it("prism/comments states the post's comment count, the scope and a language per comment", () => {
    const d = ep("prism", "comments").description;
    expect(d).toMatch(/data\.post\.comment_count/);
    expect(d).toMatch(/comment_count_includes_replies/);
    expect(d).toMatch(/data\.scope/);
    expect(d).toMatch(/computed\.language/);
  });

  it("facebook/post/comments fills comment.url; tiktok/post/comments promises none (withdrawn, DR-TT-126)", () => {
    expect(ep("facebook", "post/comments").description).toMatch(/`comment\.url` is the post's link with `\?comment_id=`/);
    expect(outputsFor(ep("tiktok", "post/comments"))?.never_filled ?? []).toContain("comment.url");
    expect(ep("tiktok", "post/comments").description).not.toMatch(/comment_id=|`comment.url`/);
  });

  it("tiktok/user/audience describes data.countries, n and basis", () => {
    expect(ep("tiktok", "user/audience").description).toMatch(/countries \(country_code, country, count and a numeric share from 0 to 1\), n \(the followers sampled\) and basis/);
  });

  it("tiktok/search/users author.verified is nullable", () => {
    expect(fieldsOf(ep("tiktok", "search/users")).find((f) => f.path === "author.verified")).toMatchObject({ type: "boolean", nullable: true });
  });

  it("facebook/adlibrary/search/companies ranks exact name, verified, followers", () => {
    expect(ep("facebook", "adlibrary/search/companies").description).toMatch(/a name equal to your query first, then verified pages, then followers/);
  });

  it("amazon/reviews: data.total is the full count, 10 reviews without sign-in", () => {
    expect(ep("amazon", "reviews").description).toMatch(/`data\.total` is the product's full review count/);
  });
});

// ── API-472 to API-475: meters the local quote follows ─────────────────

describe("API-472: google_trends/explore, 5 credits per place", () => {
  const e = () => ep("google_trends", "explore");

  it("is metered 5 to 50 and takes up to 10 places", () => {
    expect(e().pricing).toMatchObject({ model: "metered", cost: 5, minCost: 5, maxCost: 50 });
    expect(opt(e(), "location")?.description).toMatch(/Up to 10 places, comma-separated/);
    expect(e().description).toMatch(/by_location/);
    expect(bandExplained(e())).toBe(true);
  });

  it("holds 5 per distinct place, 5 with none", () => {
    expect(localQuote(e(), { keywords: "uv index" })).toBe(5);
    expect(localQuote(e(), { keywords: "uv index", location: "US" })).toBe(5);
    expect(localQuote(e(), { keywords: "uv index", location: "US,GB,KR" })).toBe(15);
    expect(localQuote(e(), { keywords: "uv index", location: "US, us ,GB" })).toBe(10);
    expect(localQuote(e(), { keywords: "uv index", location: "US,GB,KR,DE,FR,JP,BR,IN,IT,ES" })).toBe(50);
    expect(localQuote(e(), { keywords: "uv index", location: "US,GB,KR,DE,FR,JP,BR,IN,IT,ES,MX" })).toBe(50);
  });

  it("an offline estimate quotes 5 per place", async () => {
    const out = await estimateStructured(offline, { id: "google_trends/explore", params: { keywords: "uv index", location: "US,GB" } });
    expect((out.structured.quote as Record<string, unknown>).hold).toBe(10);
  });
});

describe("API-473: google_trends/regions", () => {
  it("is 5 credits on the ladder, with resolution and value_type stated", () => {
    const e = ep("google_trends", "regions");
    expect(e.pricing).toMatchObject({ model: "ladder", cost: 5 });
    expect(localQuote(e, { keywords: "buldak,samyang", location: "US", resolution: "metro" })).toBe(5);
    expect(opt(e, "resolution")?.enumValues).toEqual(["country", "region", "metro", "city"]);
    expect(e.description).toMatch(/`value_type` names the scale/);
    expect(e.description).toMatch(/returns 404 at 0 credits/);
  });
});

describe("API-474: Naver breakdowns, 5 credits per request sent", () => {
  const st = () => ep("naver", "search-trend");
  const sk = () => ep("naver", "shopping-insight/keyword");

  it("search-trend holds one request per segment, narrowed by the matching filter", () => {
    expect(st().pricing).toMatchObject({ model: "metered", minCost: 5, maxCost: 55 });
    expect(localQuote(st(), { keywords: "a" })).toBe(5);
    expect(localQuote(st(), { keywords: "a", gender: "f" })).toBe(5);
    expect(localQuote(st(), { keywords: "a", breakdown: "gender" })).toBe(10);
    expect(localQuote(st(), { keywords: "a", breakdown: "device" })).toBe(10);
    expect(localQuote(st(), { keywords: "a", breakdown: "age" })).toBe(55);
    expect(localQuote(st(), { keywords: "a", breakdown: "age", ages: "3,4" })).toBe(10);
    expect(localQuote(st(), { keywords: "a", breakdown: "age", ages: "3,3,99" })).toBe(5);
    expect(localQuote(st(), { keywords: "a", breakdown: "gender", gender: "m" })).toBe(5);
    expect(localQuote(st(), { groups: "a,b|c", breakdown: "device", device: "mo" })).toBe(5);
    expect(bandExplained(st())).toBe(true);
  });

  it("shopping-insight/keyword holds one request per keyword with a breakdown", () => {
    expect(sk().pricing).toMatchObject({ model: "metered", minCost: 5, maxCost: 25 });
    expect(localQuote(sk(), { category_code: "50000000", keyword: "a,b,c" })).toBe(5);
    expect(localQuote(sk(), { category_code: "50000000", keyword: "a,b,c", breakdown: "age" })).toBe(15);
    expect(localQuote(sk(), { category_code: "50000000", keyword: "a,b,c,d,e,f,g", breakdown: "gender" })).toBe(25);
    expect(localQuote(sk(), { category_code: "50000000", keyword: "a", breakdown: "device" })).toBe(5);
    expect(bandExplained(sk())).toBe(true);
  });

  it("both carry segment and segment_label on data.series", () => {
    expect(opt(st(), "breakdown")?.description).toMatch(/`segment` and `segment_label`/);
    expect(sk().description).toMatch(/`segment` and a readable `segment_label`/);
  });
});

describe("API-475: prism/find-accounts platforms=facebook", () => {
  const e = () => ep("prism", "find-accounts");

  it("lists facebook as an opt-in platform at 1 credit plus 1 judged", () => {
    expect(opt(e(), "platforms")?.description).toMatch(/Threads, YouTube and Facebook are searched only when named/);
    expect(e().pricing.description).toMatch(/Threads, YouTube or Facebook, when named, is 1 credit for its search plus 1 for its judging/);
    expect(bandExplained(e())).toBe(true);
  });

  it("holds each platform's search plus 1 judged, as the API's estimator does", () => {
    expect(localQuote(e(), { name: "Ogilvy" })).toBe(6);
    expect(localQuote(e(), { name: "Ogilvy", platforms: "facebook" })).toBe(2);
    expect(localQuote(e(), { name: "Ogilvy", platforms: "instagram,facebook" })).toBe(4);
    expect(localQuote(e(), { name: "Ogilvy", type: "company" })).toBe(17);
    expect(localQuote(e(), { name: "Ogilvy", type: "company", platforms: "linkedin,facebook" })).toBe(13);
  });

  it("adds the profile lookups profile_check makes, never one for a Facebook page", () => {
    expect(localQuote(e(), { name: "a", profile_check: "true" })).toBe(8);
    expect(localQuote(e(), { name: "a", platforms: "facebook", profile_check: true })).toBe(2);
    expect(localQuote(e(), { name: "a", type: "company", profile_check: "true" })).toBe(28);
    expect(localQuote(e(), { name: "a", type: "company", profile_check: "true", candidates: 2 })).toBe(26);
    expect(localQuote(e(), { name: "a", type: "company", profile_check: "true", profile_check_scope: "leader" })).toBe(24);
    expect(localQuote(e(), { name: "a", type: "company", profile_check: "true", platforms: "linkedin,instagram,tiktok,twitter,threads,youtube,facebook" })).toBe(35);
  });

  it("an offline estimate quotes a Facebook-only call at 2", async () => {
    const out = await estimateStructured(offline, { id: "prism/find-accounts", params: { name: "Ogilvy", platforms: "facebook" } });
    expect((out.structured.quote as Record<string, unknown>).hold).toBe(2);
  });
});

describe("the unit meters apply to these four lanes only", () => {
  it("matches exactly explore, search-trend, shopping-insight/keyword and find-accounts", () => {
    const metered = ENDPOINTS.filter((x) => unitMeter(x) !== undefined).map((x) => `${x.platform}/${x.resource}`).sort();
    expect(metered).toEqual(["google_trends/explore", "naver/search-trend", "naver/shopping-insight/keyword", "prism/find-accounts"]);
  });
});

describe("socialcrawl_pricing quotes the same hold as the cost guard", () => {
  const quoteOf = (platform: string, resource: string, params: Record<string, string>, method = "GET"): string =>
    pricing({ action: "endpoint", platform, resource, method, params } as never).split("## Your quote")[1] ?? "";

  it.each([
    ["facebook", "post/comments/full", { url: "https://www.facebook.com/x/posts/1", limit: "100" }, 25],
    ["tiktokshop", "affiliates/similar", { query: "magnesium", limit: "5" }, 535],
    ["twitter", "tweet/replies", { url: "https://x.com/a/status/1", sort: "likes" }, 2],
    ["google_trends", "explore", { keywords: "uv", location: "US,GB" }, 10],
    ["naver", "search-trend", { keywords: "a", breakdown: "age", ages: "3,4" }, 10],
    ["prism", "find-accounts", { name: "Ogilvy", type: "company" }, 17],
  ] as const)("%s/%s", (platform, resource, params, hold) => {
    const out = quoteOf(platform, resource, { ...params });
    expect(out).toContain(`**Per page:** up to **${hold}cr**`);
    expect(localQuote(ep(platform, resource), { ...params })).toBe(hold);
  });
});

describe("API-463: a discover run's background charges keep x-client-tag", () => {
  it("the bundled guide no longer says a run's own searches are not tagged", async () => {
    const { GUIDE } = await import("../data/guide.js");
    expect(GUIDE).not.toMatch(/not tagged/);
    expect(GUIDE).toContain("`GET /v1/credits/usage?group_by=tag`, which the run's searches, comment pages and judging keep");
  });

  it("the discover-runs topic says the tag covers every background charge", () => {
    expect(DISCOVER_RUNS_DOC).toContain("tags every background charge, so `credits/usage?group_by=tag` equals the run's spend");
  });
});
