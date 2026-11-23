import { describe, it, expect, vi, afterEach } from "vitest";
import { accountStructured } from "../tools/account.js";
import { AccountInputSchema } from "../schemas/tools.js";
import { apiRequest, makeRequest } from "../client.js";
import { contextFromEnv } from "../context.js";
import { clientTagOf } from "../client-tag.js";
import type { ApiContext } from "../context.js";

/**
 * API-210: `x-client-tag` labels a request's charge; usage groups by it and
 * the ledger filters by it. Rule from social-api credits/client-tag.ts:
 * trimmed, 1-64 characters of [A-Za-z0-9._:-]; anything else is ignored.
 */

const BASE = "https://www.socialcrawl.dev";
const ctx: ApiContext = { apiKey: "sc_test_key", baseUrl: BASE };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function stubFetch(payload: unknown = { success: true, data: { items: [] }, credits_used: 0 }) {
  const cap = { url: "", headers: {} as Record<string, string> };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    cap.url = url;
    cap.headers = (init.headers as Record<string, string>) ?? {};
    return new Response(JSON.stringify(payload), { status: 200 });
  });
  return cap;
}

describe("client tag rule", () => {
  it("accepts 1-64 letters, digits, '.', '_', ':' or '-', trimmed", () => {
    expect(clientTagOf("  acme:prod-1  ")).toBe("acme:prod-1");
    expect(clientTagOf("a".repeat(64))).toBe("a".repeat(64));
  });

  it("ignores a blank, over-long or out-of-alphabet tag", () => {
    for (const bad of [undefined, "", "   ", "a".repeat(65), "has space", "slash/no", "émoji"]) expect(clientTagOf(bad), String(bad)).toBeUndefined();
  });
});

describe("SOCIALCRAWL_CLIENT_TAG tags every call", () => {
  it("stdio reads the tag from env", () => {
    vi.stubEnv("SOCIALCRAWL_CLIENT_TAG", "agent-7");
    expect(contextFromEnv().clientTag).toBe("agent-7");
  });

  it("sends x-client-tag on registry and manage calls when set", async () => {
    const tagged: ApiContext = { ...ctx, clientTag: "agent-7" };
    let cap = stubFetch();
    await makeRequest(tagged, { platform: "tiktok", resource: "profile", params: { handle: "x" } });
    expect(cap.headers["x-client-tag"]).toBe("agent-7");
    cap = stubFetch();
    await apiRequest(tagged, { method: "GET", path: "/v1/monitors" });
    expect(cap.headers["x-client-tag"]).toBe("agent-7");
  });

  it("sends no tag when none is set, or when it breaks the rule", async () => {
    let cap = stubFetch();
    await makeRequest(ctx, { platform: "tiktok", resource: "profile", params: { handle: "x" } });
    expect(cap.headers["x-client-tag"]).toBeUndefined();
    cap = stubFetch();
    await apiRequest({ ...ctx, clientTag: "bad tag" }, { method: "GET", path: "/v1/monitors" });
    expect(cap.headers["x-client-tag"]).toBeUndefined();
  });
});

describe("socialcrawl_account: usage by tag, receipts for one tag (API-210)", () => {
  it("accepts any mix of api_key, day, endpoint and tag in group_by", () => {
    for (const g of ["tag", "endpoint", "api_key,day", "day,tag", "api_key,endpoint,tag"]) {
      expect(AccountInputSchema.safeParse({ view: "usage", group_by: g }).success, g).toBe(true);
    }
    expect(AccountInputSchema.safeParse({ view: "usage", group_by: "country" }).success).toBe(false);
  });

  it("sends group_by=tag to /v1/credits/usage", async () => {
    const cap = stubFetch();
    await accountStructured(ctx, { view: "usage", group_by: "day,tag" });
    const u = new URL(cap.url);
    expect(u.pathname).toBe("/v1/credits/usage");
    expect(u.searchParams.get("group_by")).toBe("day,tag");
  });

  it("filters the ledger by tag", async () => {
    const cap = stubFetch();
    await accountStructured(ctx, { view: "transactions", tag: "agent-7" });
    const u = new URL(cap.url);
    expect(u.pathname).toBe("/v1/credits/transactions");
    expect(u.searchParams.get("tag")).toBe("agent-7");
  });

  it("refuses a tag filter the API would refuse, free", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const out = await accountStructured(ctx, { view: "transactions", tag: "bad tag" });
    expect(out.text).toMatch(/^Error: Invalid parameter value/);
    expect(spy).not.toHaveBeenCalled();
  });
});
