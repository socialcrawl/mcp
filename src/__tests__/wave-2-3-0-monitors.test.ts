import { describe, it, expect, vi, afterEach } from "vitest";
import { monitors } from "../tools/monitors.js";
import { manage, MANAGE_ACTIONS } from "../tools/manage.js";
import { MonitorsInputSchema } from "../schemas/tools.js";
import { getDoc } from "../data/docs.js";
import type { ApiContext } from "../context.js";

/**
 * 2.3.0 monitors (UPGRADE-LOG API-118 to API-124, API-183). Contract from
 * api modules/monitors/{schema,router,create,track}.ts.
 */

const ctx: ApiContext = { apiKey: "sc_test_key", baseUrl: "https://www.socialcrawl.dev" };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubFetch(status = 200, payload: unknown = { monitor: { id: "mon_1" } }) {
  const cap = { url: "", method: "", body: undefined as string | undefined };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    cap.url = url;
    cap.method = (init.method ?? "GET").toString();
    cap.body = init.body as string | undefined;
    return new Response(JSON.stringify(payload), { status });
  });
  return cap;
}

const base = { recipe: "tiktok/profile", params: { handle: "x" }, cadence: "daily", webhook_url: "https://example.com/h" };

describe("monthly cap and email digest on create (API-118, API-120)", () => {
  it("sends max_credits_per_month and email_digest", async () => {
    const cap = stubFetch(201);
    await monitors(ctx, { action: "create", ...base, max_credits_per_month: 300, email_digest: "daily" });
    expect(JSON.parse(cap.body!)).toMatchObject({ max_credits_per_month: 300, email_digest: "daily" });
  });

  it("refuses a cap that is not a whole number from 1 to 10,000,000, free", () => {
    for (const bad of [0, 1.5, 10_000_001, -3]) {
      expect(MonitorsInputSchema.safeParse({ action: "create", ...base, max_credits_per_month: bad }).success, String(bad)).toBe(false);
    }
    expect(MonitorsInputSchema.safeParse({ action: "update", id: "mon_1", max_credits_per_month: null }).success).toBe(true);
    expect(MonitorsInputSchema.safeParse({ action: "create", ...base, email_digest: "weekly" }).success).toBe(false);
  });
});

describe("update: PATCH the cap or the digest (API-118, API-120)", () => {
  it("is an action of the monitors area", () => {
    expect(MANAGE_ACTIONS.monitors).toContain("update");
  });

  it("PATCHes only the fields sent; null removes the cap", async () => {
    const cap = stubFetch(200, { id: "mon_1", status: "active", max_credits_per_month: null, email_digest: "off" });
    await monitors(ctx, { action: "update", id: "mon_1", max_credits_per_month: null, email_digest: "off" });
    expect(cap.method).toBe("PATCH");
    expect(new URL(cap.url).pathname).toBe("/v1/monitors/mon_1");
    expect(JSON.parse(cap.body!)).toEqual({ max_credits_per_month: null, email_digest: "off" });
  });

  it("refuses an update with nothing to change, free", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const out = await monitors(ctx, { action: "update", id: "mon_1" });
    expect(out).toMatch(/^Error/);
    expect(spy).not.toHaveBeenCalled();
  });

  it("resume can carry a new cap in the same PATCH", async () => {
    const cap = stubFetch(200, { id: "mon_1", status: "active" });
    await monitors(ctx, { action: "resume", id: "mon_1", max_credits_per_month: 500 });
    expect(JSON.parse(cap.body!)).toEqual({ status: "active", max_credits_per_month: 500 });
  });

  it("reaches the tool through socialcrawl_manage", async () => {
    const cap = stubFetch(200, { id: "mon_1" });
    await manage(ctx, { area: "monitors", action: "update", id: "mon_1", input: { email_digest: "daily" } });
    expect(JSON.parse(cap.body!)).toEqual({ email_digest: "daily" });
  });
});

describe("export shape=rows (API-121)", () => {
  it("sends shape and keeps long the default", async () => {
    let cap = stubFetch(200, "x");
    await monitors(ctx, { action: "export", id: "mon_1", shape: "rows" });
    expect(new URL(cap.url).searchParams.get("shape")).toBe("rows");
    cap = stubFetch(200, "x");
    await monitors(ctx, { action: "export", id: "mon_1" });
    expect(new URL(cap.url).searchParams.get("shape")).toBeNull();
  });
});

describe("monitors docs (API-118 to API-124, API-183)", () => {
  const doc = () => getDoc("monitors") ?? "";
  it("covers the monthly cap, the digest, why a monitor paused and the rows export", () => {
    for (const s of ["max_credits_per_month", "monthly_cap", "runs_until_cap", "email_digest", "paused_because", "shape=rows", "legs_billed_separately", "would_be_refused"]) {
      expect(doc(), s).toContain(s);
    }
  });
  it("says an hourly monitor runs at its own minute of the hour (API-122)", () => {
    expect(doc()).toMatch(/own minute/);
  });
});
