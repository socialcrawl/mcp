import { describe, it, expect, vi, afterEach } from "vitest";
import { manage, MANAGE_ACTIONS } from "../tools/manage.js";
import type { ManageParams } from "../tools/manage.js";
import { resolveFollowUrl } from "../tools/async-common.js";
import type { ApiContext } from "../context.js";

/**
 * 2.3.0 hand-written routes outside the registry (UPGRADE-LOG API-112, 113,
 * 148, 149, 188): review history on Google Maps and Yelp, bulk review jobs,
 * and stored discover inputs. Contracts from social-api
 * platforms/{review-history,yelp-review-history,reviews-bulk}/http.ts and
 * platforms/prism/discover/inputs-routes.ts.
 */

const BASE = "https://www.socialcrawl.dev";
const ctx: ApiContext = { apiKey: "sc_test_key", baseUrl: BASE };
const JOB = "job_ziJygy91eDlzFJLzzUgIY";
const LIST = "din_ziJygy91eDlzFJLzzUgIY";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface Captured { url: string; method: string; body?: string; calls: number }

function stubFetch(status: number, payload: unknown): () => Captured {
  const cap: Captured = { url: "", method: "", calls: 0 };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    cap.calls += 1;
    cap.url = url;
    cap.method = (init.method ?? "GET").toString();
    cap.body = init.body as string | undefined;
    return new Response(JSON.stringify(payload), { status });
  });
  return () => cap;
}

const forbidFetch = () => {
  const spy = vi.fn();
  vi.stubGlobal("fetch", spy);
  return spy;
};

const ok = (data: unknown) => ({ success: true, data, credits_used: 0, request_id: "req-1" });
const call = (area: ManageParams["area"], action: string, id?: string, input?: Record<string, unknown>) =>
  manage(ctx, { area, action, ...(id ? { id } : {}), ...(input ? { input } : {}) });

describe("review_history: Google Maps and Yelp (API-148, API-149, API-188)", () => {
  it("offers the bulk job actions beside get", () => {
    expect(MANAGE_ACTIONS.review_history).toEqual(["get", "bulk_get", "bulk_cancel"]);
  });

  it("polls a Google Maps job at /v1/google/business/reviews/history/{job_id}", async () => {
    const cap = stubFetch(200, ok({ items: [{ review: { id: "r1" } }], job: { job_id: JOB, status: "succeeded", credits_hold: 50, credits_charged: 10, expires_at: "2026-11-30T00:00:00Z" } }));
    const out = await call("review_history", "get", JOB, { platform: "google", limit: 50 });
    expect(new URL(cap().url).pathname).toBe(`/v1/google/business/reviews/history/${JOB}`);
    expect(new URL(cap().url).searchParams.get("limit")).toBe("50");
    expect(out.structured.ok).toBe(true);
    // A settled page carries data.job: the final charge is readable.
    expect(out.text).toMatch(/credits_charged/);
  });

  it("polls a Yelp job at /v1/yelp/business/reviews/history/{job_id} and pages by next_offset", async () => {
    const cap = stubFetch(200, ok({ job: { job_id: JOB, status: "running" }, items: [{}, {}], total: 120, next_offset: 2 }));
    const out = await call("review_history", "get", JOB, { platform: "yelp" });
    expect(new URL(cap().url).pathname).toBe(`/v1/yelp/business/reviews/history/${JOB}`);
    // Yelp rows are readable while the job runs; next_offset says where the next page starts.
    expect(out.text).toMatch(/offset 2/);
    expect(out.text).not.toMatch(/Not ready/);
  });

  it("says a Yelp page with next_offset null is the last", async () => {
    stubFetch(200, ok({ job: { job_id: JOB, status: "succeeded" }, items: [{}], total: 1, next_offset: null }));
    const out = await call("review_history", "get", JOB, { platform: "yelp" });
    expect(out.text).toMatch(/last page/i);
  });

  it("refuses an unknown platform locally, free", async () => {
    const spy = forbidFetch();
    const out = await call("review_history", "get", JOB, { platform: "amazon" });
    expect(out.text).toMatch(/^Error: Invalid parameter value/);
    expect(spy).not.toHaveBeenCalled();
  });

  it("bulk_get reads a prism/reviews/bulk job with offset and limit, free", async () => {
    const cap = stubFetch(200, ok({ job: { job_id: JOB, status: "running", items_total: 3, items_done: 1 }, combined_url: null, manifest_url: null, items: [], next_offset: null }));
    const out = await call("review_history", "bulk_get", JOB, { offset: 100, limit: 100 });
    const u = new URL(cap().url);
    expect(cap().method).toBe("GET");
    expect(u.pathname).toBe(`/v1/prism/reviews/bulk/${JOB}`);
    expect(u.searchParams.get("offset")).toBe("100");
    expect(out.text).toMatch(/1 hour|3,600|3600/);
  });

  it("bulk_cancel POSTs to /cancel and warns the status reads running until it settles", async () => {
    const cap = stubFetch(200, ok({ job_id: JOB, status: "running", cancel: "cancelled" }));
    const out = await call("review_history", "bulk_cancel", JOB);
    expect(cap().method).toBe("POST");
    expect(new URL(cap().url).pathname).toBe(`/v1/prism/reviews/bulk/${JOB}/cancel`);
    expect(out.text).toMatch(/running/);
    expect(out.text).toMatch(/billed|kept/);
  });

  it("SECURITY: refuses a path-traversal bulk id without calling the API", async () => {
    const spy = forbidFetch();
    for (const evil of ["../credits", "job_a/b", "job_abc%2F..", "din_abcdefghijk"]) {
      expect((await call("review_history", "bulk_cancel", evil)).text, evil).toMatch(/^Error: Invalid parameter value/);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("follow reads Google, Yelp and bulk job URLs, never the cancel POST", () => {
    expect(resolveFollowUrl(ctx, `/v1/google/business/reviews/history/${JOB}`)).toHaveProperty("path");
    expect(resolveFollowUrl(ctx, `/v1/yelp/business/reviews/history/${JOB}?offset=50`)).toHaveProperty("path");
    expect(resolveFollowUrl(ctx, `/v1/prism/reviews/bulk/${JOB}`)).toHaveProperty("path");
    expect(resolveFollowUrl(ctx, `/v1/prism/reviews/bulk/${JOB}/cancel`)).toHaveProperty("error");
  });
});

describe("discover: stored inputs (API-112, API-113)", () => {
  it("offers input_list, input_append and input_delete", () => {
    for (const a of ["input_list", "input_append", "input_delete"]) expect(MANAGE_ACTIONS.discover).toContain(a);
  });

  it("input_list GETs /v1/prism/discover/inputs with no query", async () => {
    const cap = stubFetch(200, ok({ lists: [], live: 0, limit: 500 }));
    const out = await call("discover", "input_list");
    const u = new URL(cap().url);
    expect(cap().method).toBe("GET");
    expect(u.pathname).toBe("/v1/prism/discover/inputs");
    expect(u.search).toBe("");
    expect(out.text).toMatch(/500/);
  });

  it("input_append POSTs the exclude entries to /{id}/entries", async () => {
    const cap = stubFetch(200, ok({ exclude_list_id: LIST, kind: "exclude", item_count: 3, added: 2, expires_at: "x" }));
    await call("discover", "input_append", LIST, { exclude: ["instagram:a", "tiktok:b"] });
    expect(cap().method).toBe("POST");
    expect(new URL(cap().url).pathname).toBe(`/v1/prism/discover/inputs/${LIST}/entries`);
    expect(JSON.parse(cap().body!)).toEqual({ exclude: ["instagram:a", "tiktok:b"] });
  });

  it("input_append needs 1 to 50,000 entries, checked locally", async () => {
    const spy = forbidFetch();
    expect((await call("discover", "input_append", LIST, {})).text).toMatch(/^Error/);
    expect((await call("discover", "input_append", LIST, { exclude: [] })).text).toMatch(/^Error/);
    expect(spy).not.toHaveBeenCalled();
  });

  it("input_delete DELETEs one list", async () => {
    const cap = stubFetch(200, ok({ id: LIST, deleted: true }));
    await call("discover", "input_delete", LIST);
    expect(cap().method).toBe("DELETE");
    expect(new URL(cap().url).pathname).toBe(`/v1/prism/discover/inputs/${LIST}`);
  });

  it("SECURITY: refuses a list id that is not din_ + letters and digits", async () => {
    const spy = forbidFetch();
    for (const evil of ["../x", "din_a/b", "din_abc?x=1", RUN_ID_LIKE]) {
      expect((await call("discover", "input_delete", evil)).text, evil).toMatch(/^Error: Invalid parameter value/);
    }
    expect(spy).not.toHaveBeenCalled();
  });
});

const RUN_ID_LIKE = "run_abcdefghijklmnopqrstuv";
