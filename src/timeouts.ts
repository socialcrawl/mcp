import type { Endpoint } from "./types.js";

/**
 * The floor for every call. The API's own clocks are a 48s deadline, a 54s
 * fallback that answers 504 (refunded) and a 60s hard kill, and it recommends a
 * 60s client timeout. A client-side abort does not stop the server call: it
 * still runs, bills and caches, so giving up before the server does only pays
 * for an answer the agent never sees.
 */
export const DEFAULT_TIMEOUT_S = 60;
export const MAX_TIMEOUT_S = 120;
/**
 * Most a call on a route with its own budget may wait. The longest own routes
 * (transcripts of long videos) run 270 s on a 300 s function.
 */
export const MAX_ROUTE_TIMEOUT_S = 290;
/** Headroom added to a server-side latency budget so the client does not give up first. */
const BUDGET_MARGIN_S = 5;

type TimeoutFields = Pick<Endpoint, "recommended_timeout_s" | "budget_ms" | "streaming" | "execution"> &
  Partial<Pick<Endpoint, "route_budget_ms">>;

const positive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/**
 * Client timeout for one endpoint, in seconds, read from the registry data in
 * priority order: `recommended_timeout_s` plus a margin, then `budget_ms` plus a
 * margin, then the execution-mode default (a streaming endpoint with no
 * measured latency may run for minutes). Never below the 60s floor the API
 * recommends (a measured p99 is not a deadline), never above 120.
 *
 * A route with its own budget (`route_budget_ms`: transcripts, review
 * histories, discover and the universal search run 70 to 270 s on their own
 * function) is waited for past that budget, up to MAX_ROUTE_TIMEOUT_S: a client
 * that gives up first still pays for the answer, because the server call runs,
 * bills and caches.
 */
export function timeoutSecondsFor(endpoint: TimeoutFields | undefined): number {
  if (endpoint && positive(endpoint.route_budget_ms)) {
    const own = Math.ceil(endpoint.route_budget_ms / 1000) + BUDGET_MARGIN_S;
    return Math.min(MAX_ROUTE_TIMEOUT_S, Math.max(DEFAULT_TIMEOUT_S, own));
  }
  let s = DEFAULT_TIMEOUT_S;
  if (endpoint) {
    if (positive(endpoint.recommended_timeout_s)) s = Math.ceil(endpoint.recommended_timeout_s) + BUDGET_MARGIN_S;
    else if (positive(endpoint.budget_ms)) s = Math.ceil(endpoint.budget_ms / 1000) + BUDGET_MARGIN_S;
    else if (endpoint.streaming) s = MAX_TIMEOUT_S;
  }
  return Math.min(MAX_TIMEOUT_S, Math.max(DEFAULT_TIMEOUT_S, s));
}

/** The streaming mode of an endpoint that streams unless the request asks for JSON (prism/answers, API-238). */
export const SSE_DEFAULT = "sse-default";

const isTrue = (v: unknown): boolean =>
  v === true || (typeof v === "string" && ["true", "1"].includes(v.trim().toLowerCase()));

/**
 * Whether this call is answered as an SSE stream, so the client should ask for
 * one. `always` streams unconditionally; `"<param>=<value>"` streams when that
 * param's CSV carries the value. `accept-header` endpoints stay on JSON: the
 * assembled result is the same and the JSON path supports idempotent replay.
 * `sse-default` endpoints are called for JSON the same way (see
 * `wantsJsonEnvelope`) unless the caller sends `stream=true`.
 */
export function wantsStream(
  endpoint: Pick<Endpoint, "streaming"> | undefined,
  params: Record<string, unknown>,
): boolean {
  const mode = endpoint?.streaming;
  if (!mode) return false;
  if (mode === "always") return true;
  if (mode === SSE_DEFAULT) return isTrue(params.stream);
  const eq = mode.indexOf("=");
  if (eq < 0) return false;
  const value = params[mode.slice(0, eq)];
  if (typeof value !== "string") return false;
  const want = mode.slice(eq + 1);
  return value.split(",").some((m) => m.trim() === want);
}

/**
 * Whether the request must ask for one JSON envelope (`Accept:
 * application/json`): an `sse-default` endpoint answers a plain request, or one
 * that accepts anything, with a stream (the API's `requestsJsonEnvelope`). The
 * JSON answer is cached and honours `Idempotency-Key`, so a retry cannot bill
 * twice.
 */
export function wantsJsonEnvelope(
  endpoint: Pick<Endpoint, "streaming"> | undefined,
  params: Record<string, unknown>,
): boolean {
  return endpoint?.streaming === SSE_DEFAULT && !wantsStream(endpoint, params);
}
