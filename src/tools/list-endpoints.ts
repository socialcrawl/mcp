import { findPlatform, PLATFORMS } from "../data/platforms.js";
import { ENDPOINTS, getEndpointsByPlatform } from "../data/endpoints.js";
import { page } from "../paginate.js";
import {
  endpointLabel,
  formatCost,
  formatRange,
  formatTtl,
  worstCaseCost,
} from "../pricing.js";
import { describeLane } from "../hydration.js";
import { explainAutomaticJoins, explainJudgments, leversOf } from "../judgments.js";
import type { Endpoint } from "../types.js";
import { searchEndpoints, suggestPlatforms } from "../search/catalog.js";

export interface ListEndpointsParams {
  platform?: string;
  search?: string;
  method?: string;
  maxCost?: number;
  /** Only endpoints that can fill their own rows via an `include=` join. */
  hydrating?: boolean;
  detail?: "compact" | "full";
  /** 1-based page for output longer than one response. */
  page?: number;
  /** Footer for the next page; defaults to repeating this call. Not a tool argument. */
  pageHint?: (next: number) => string;
}

/**
 * Endpoint catalogue for one platform, or a cross-platform search when no
 * platform is given. `full` detail (the default for a single platform) prints
 * every parameter with its type, bounds, enum values, and couplings — the
 * things that decide whether a call 400s before it is ever billed.
 */

function optionalParamLine(e: Endpoint, opt: Endpoint["optionalParams"][number]): string {
  const bits: string[] = [];

  if (opt.type === "enum" && opt.enumValues) {
    bits.push(`enum: ${opt.enumValues.join("|")}`);
  } else {
    bits.push(opt.type);
  }
  if (opt.minimum !== undefined || opt.maximum !== undefined) {
    bits.push(formatRange(opt.minimum, opt.maximum));
  }
  const csv = e.csvConstraints?.[opt.name];
  if (csv) {
    const csvBits: string[] = ["CSV"];
    if (csv.max !== undefined) csvBits.push(`max ${csv.max} entries`);
    if (csv.enumValues) csvBits.push(`each of ${csv.enumValues.join("|")}`);
    bits.push(csvBits.join(", "));
  }
  if (opt.in === "query" && e.method !== "GET") bits.push("query param");

  const suffixes: string[] = [];
  if (opt.requires) {
    suffixes.push(`Only honoured alongside \`${opt.requires}\` (400 without it).`);
  }
  if (opt.couplesWith) {
    suffixes.push(
      `Requires \`${opt.couplesWith.param}=${opt.couplesWith.value}\` (auto-injected when absent, 400 when it conflicts).`,
    );
  }
  if (opt.example) suffixes.push(`Example: \`${opt.example}\``);

  const desc = opt.description ? ` — ${opt.description}` : "";
  const tail = suffixes.length > 0 ? ` ${suffixes.join(" ")}` : "";
  return `- \`${opt.name}\` (${bits.join("; ")})${desc}${tail}`;
}

function detailBlock(e: Endpoint): string[] {
  const lines: string[] = [`### \`${e.method} ${e.resource}\` — ${formatCost(e.pricing)}`];

  if (e.description && e.description !== e.summary) {
    lines.push("", e.description);
  }

  if (e.params.length > 0) {
    lines.push("", e.method === "POST" ? "**Required** (JSON body unless noted):" : "**Required:**");
    for (const p of e.params) {
      const csv = e.csvConstraints?.[p.name];
      const csvNote = csv
        ? ` (CSV${csv.max !== undefined ? `, max ${csv.max} entries` : ""}${csv.enumValues ? `, each of ${csv.enumValues.join("|")}` : ""})`
        : "";
      lines.push(`- \`${p.name}\`${csvNote}: ${p.description} Example: \`${p.example}\``);
    }
  }

  for (const group of e.oneOfGroups) {
    lines.push(
      "",
      `**Constraint:** supply at least one of ${group.map((n) => `\`${n}\``).join(", ")}.`,
    );
  }

  if (e.featuredParams && e.featuredParams.length > 0) {
    lines.push(
      "",
      `**Worth knowing:** ${e.featuredParams.map((f) => `\`${f.name}=${f.example}\` — ${f.benefit}`).join(" · ")}`,
    );
  }

  if (e.optionalParams.length > 0) {
    lines.push("", "**Optional:**");
    for (const opt of e.optionalParams) lines.push(optionalParamLine(e, opt));
  }

  // Facts that change how a caller must drive the endpoint.
  const notes: string[] = [];
  if (e.pricing.model === "metered" && e.pricing.description) {
    notes.push(`**Metered:** ${e.pricing.description}`);
  }
  if (e.pagination) {
    notes.push(
      `**Paging:** ${e.pagination.style} style — pass \`cursor\` (universal alias for \`${e.pagination.nativeParam}\`)` +
        (e.pagination.limitParam
          ? `, page size via \`${e.pagination.limitParam}\`${e.pagination.limitMax !== undefined ? ` (max ${e.pagination.limitMax})` : ""}`
          : "") +
        `. Stop on \`pagination.has_more === false\`.`,
    );
  }
  if (e.paginatable) {
    notes.push("**Paging:** walks every page server-side — one call returns the complete set.");
  }
  if (e.collectUntilN) {
    notes.push(`**\`limit\` is collect-until-N**, not a page size: ${e.collectUntilN}`);
  }
  if (e.singlePage) {
    notes.push(`**Single page:** ${e.singlePage}`);
  }
  if (e.execution === "async") {
    notes.push("**Async:** submits a job (202) — poll for the result.");
  }
  if (e.streaming) {
    notes.push(
      e.streaming === "accept-header"
        ? "**Streaming:** send `Accept: text/event-stream` for SSE, or `application/json` for one sync envelope."
        : e.streaming === "sse-default"
          ? "**Streaming:** SSE by default; `stream=false` or `Accept: application/json` returns one JSON envelope."
          : e.streaming === "always"
          ? "**Streaming:** always SSE — there is no sync variant."
          : `**Streaming:** streams SSE when \`${e.streaming}\`.`,
    );
  }
  if (e.emptyOn404) {
    notes.push("**Empty is not an error:** an upstream 404 here means zero items — returned as 200 `{items: []}` with the credit refunded.");
  }
  if (e.upstream.fallbackKinds && e.upstream.fallbackKinds.length > 0) {
    notes.push(
      "**Reliability:** multi-source with automatic fallback; charged once.",
    );
  }
  for (const lane of e.hydration ?? []) {
    notes.push(`**Row join:** ${describeLane(lane)}`);
    notes.push(
      `  Fills ${lane.fills.map((f) => `\`${f}\``).join(", ")} where the row lacks them. ` +
        `Kept only for a row a fresh lookup filled — cached and unfillable rows are refunded. ` +
        `Read \`data.hydration\` for what it did; \`_warnings\` carries \`${lane.warnings.partial}\` if only some rows filled.`,
    );
  }
  notes.push(...explainAutomaticJoins(e));
  notes.push(...explainJudgments(e));
  const levers = leversOf(e).filter((l) => l.param !== "dry_run" || !e.judgments);
  if (levers.length > 0) {
    notes.push(`**Cost levers:** ${levers.map((l) => `\`${l.param}\` (${l.cost})`).join("; ")}`);
  }
  if (e.related && e.related.length > 0) {
    notes.push(`**Related:** ${e.related.map((r) => `\`${r.id}\` (${r.why})`).join("; ")}`);
  }
  if (e.responseShape) {
    notes.push(
      `**Rows at:** \`${e.responseShape.root}\`${
        e.responseShape.itemKey ? `, each row wrapped as \`${e.responseShape.itemKey}\`` : ""
      } — read them there rather than guessing at the envelope.`,
    );
  }
  notes.push(
    `**Cache:** ${formatTtl(e.cache.ttlSeconds)} (\`${e.cache.category}\`) — a hit costs 0 credits.`,
  );
  if (e.contractDetails && e.contractDetails.length > 0) {
    notes.push(`**Contract:** ${e.contractDetails.join(" ")}`);
  }

  lines.push("", ...notes);
  lines.push("");
  return lines;
}

function summaryRow(e: Endpoint, withPlatform: boolean): string {
  let paramsCell: string;
  if (e.params.length > 0) {
    paramsCell = e.params.map((p) => `\`${p.name}\``).join(", ");
  } else if (e.oneOfGroups.length > 0) {
    paramsCell = e.oneOfGroups
      .map((g) => `one of ${g.map((n) => `\`${n}\``).join("/")}`)
      .join("; ");
  } else {
    paramsCell = "*(none)*";
  }
  if (e.optionalParams.length > 0) {
    paramsCell += ` +${e.optionalParams.length} optional`;
  }
  // The token is worth calling out in a one-line row: it is the difference
  // between a thin page and a filled one, and between the sticker price and
  // several times it.
  if (e.hydration && e.hydration.length > 0) {
    paramsCell += ` · join: ${e.hydration.map((l) => `\`${l.param}=${l.token}\``).join(", ")}`;
  }
  if (e.judgments) {
    paramsCell += ` · judged: ${[
      ...(e.judgments.labels ? ["`label`"] : []),
      ...(e.judgments.relevance ? ["`relevance`"] : []),
    ].join(", ")}`;
  }
  const label = withPlatform
    ? `/v1/${e.platform}/${e.resource}`
    : e.resource;
  return `| ${e.method} | \`${label}\` | ${paramsCell} | ${formatCost(e.pricing)} | ${e.archetype} | ${e.summary} |`;
}

/**
 * Page rather than truncate. A single platform can hold 44 endpoints whose full
 * parameter contract runs past the response limit, and "narrow your filters" is
 * not an answer when the caller wants the whole platform.
 */
function paged(text: string, input: ListEndpointsParams): string {
  const filters = [
    input.platform ? `platform "${input.platform}"` : null,
    input.search ? `search "${input.search}"` : null,
    input.method ? `method "${input.method}"` : null,
    input.maxCost !== undefined ? `maxCost ${input.maxCost}` : null,
    input.hydrating ? "hydrating true" : null,
    input.detail ? `detail "${input.detail}"` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return page(
    text,
    input.page ?? 1,
    input.pageHint ??
      ((next) =>
        `Call socialcrawl_list_endpoints again with ${filters ? `${filters} and ` : ""}page ${next} for the rest. Or narrow the result with \`search\`, \`method\`, or \`maxCost\`, or use \`detail: "compact"\`.`),
  );
}

function searchAcrossPlatforms(params: ListEndpointsParams): string {
  const q = (params.search ?? "").trim();
  const keep = (e: Endpoint): boolean => {
    if (params.method && e.method !== params.method.toUpperCase()) return false;
    if (params.maxCost !== undefined && worstCaseCost(e.pricing) > params.maxCost) return false;
    if (params.hydrating && (e.hydration?.length ?? 0) === 0) return false;
    if (params.platform && e.platform !== params.platform) return false;
    return true;
  };
  // A search term is ranked (search/rank.ts: BM25 over id, purpose, tags,
  // param names and label presets), best match first; no term lists in order.
  const matches = q
    ? searchEndpoints(q, { platform: params.platform }).map((h) => h.endpoint).filter(keep)
    : ENDPOINTS.filter(keep);

  if (matches.length === 0) {
    return [
      `No endpoints match ${q ? `"${params.search}"` : "those filters"}.`,
      "",
      `Try other words, or \`socialcrawl_find\` with no task to browse the ${PLATFORMS.length} platforms.`,
    ].join("\n");
  }

  const detail = params.detail ?? "compact";
  const lines: string[] = [
    `# Endpoint search${params.search ? ` — "${params.search}"` : ""}`,
    "",
    `${matches.length} of ${ENDPOINTS.length} endpoints match across ${new Set(matches.map((e) => e.platform)).size} platform(s).`,
    "",
    "| Method | Endpoint | Required params | Price | Response | Description |",
    "|--------|----------|-----------------|-------|----------|-------------|",
    ...matches.map((e) => summaryRow(e, true)),
  ];

  if (detail === "full") {
    lines.push("", "## Parameter details", "");
    for (const e of matches) {
      lines.push(`## \`/v1/${e.platform}/${e.resource}\``, "");
      lines.push(...detailBlock(e));
    }
  } else {
    lines.push(
      "",
      'Pass `detail: "full"` for every parameter, or `socialcrawl_endpoint` with an id for one endpoint\'s contract.',
    );
  }

  return paged(lines.join("\n"), params);
}

export function listEndpoints(params: ListEndpointsParams | string): string {
  // Back-compat: a bare platform slug string.
  const input: ListEndpointsParams =
    typeof params === "string" ? { platform: params } : params;

  if (!input.platform) {
    return searchAcrossPlatforms(input);
  }

  const platformInfo = findPlatform(input.platform);
  if (!platformInfo) {
    const near = suggestPlatforms(input.platform);
    return [
      `Error: Unknown platform "${input.platform}". Use socialcrawl_find to see the platforms.`,
      ...(near.length > 0 ? ["", "Did you mean:", ...near.map((p) => `- \`${p}\``)] : []),
    ].join("\n");
  }

  // A search term alongside a platform narrows within that platform.
  if (input.search) {
    return searchAcrossPlatforms(input);
  }

  let endpoints = getEndpointsByPlatform(input.platform);
  if (input.method) {
    endpoints = endpoints.filter((e) => e.method === input.method!.toUpperCase());
  }
  if (input.maxCost !== undefined) {
    endpoints = endpoints.filter((e) => worstCaseCost(e.pricing) <= input.maxCost!);
  }
  if (input.hydrating) {
    endpoints = endpoints.filter((e) => (e.hydration?.length ?? 0) > 0);
  }
  if (endpoints.length === 0) {
    return `Error: No endpoints on platform "${input.platform}" match those filters.`;
  }

  const isWeb = input.platform === "web";
  const detail = input.detail ?? "full";

  const lines: string[] = [
    `# ${platformInfo.name} — ${endpoints.length} endpoint${endpoints.length === 1 ? "" : "s"}`,
    "",
    platformInfo.description,
    "",
    ...(isWeb
      ? [
          "> Call these through **`socialcrawl_manage`** with `area: \"web\"` (not `socialcrawl_request`). Each row's method + path maps to an action — e.g. `GET /scrape` → `action: \"scrape\"`, `GET /jobs/{job_id}` → `action: \"job_get\"` with `id`.",
          "",
        ]
      : []),
    "| Method | Resource | Required params | Price | Response | Description |",
    "|--------|----------|-----------------|-------|----------|-------------|",
    ...endpoints.map((e) => summaryRow(e, false)),
  ];

  // Group chips (web's Crawl Jobs / Monitors / Sessions rows) when declared.
  const groups = [...new Set(endpoints.map((e) => e.group).filter(Boolean))] as string[];
  if (groups.length > 0) {
    lines.push("", `**Groups:** ${groups.map((g) => `${g} (${endpoints.filter((e) => e.group === g).map((e) => `\`${endpointLabel(e)}\``).join(", ")})`).join(" · ")}`);
  }

  if (detail === "full") {
    lines.push("", "## Parameter details", "");
    for (const e of endpoints) lines.push(...detailBlock(e));
  }

  lines.push(
    isWeb
      ? "Call these through `socialcrawl_manage` with `area: \"web\"` — pick the `action` matching the method + resource, pass parameters in `input`, and the path id (job/monitor/session) in `id`."
      : "Use `socialcrawl_request` with the platform, resource, and required parameters (POST batch endpoints take their array/object body in `body`) to make an API call. Use `socialcrawl_endpoint` for one endpoint's contract and `socialcrawl_estimate` for exact costs.",
  );

  return paged(lines.join("\n"), input);
}
