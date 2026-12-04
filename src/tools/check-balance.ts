import { makeRequest } from "../client.js";
import { clientTagOf } from "../client-tag.js";
import type { ApiContext } from "../context.js";
import { sessionTotal } from "../session-spend.js";
import { errorFromText, structureEnvelope, summaryLine } from "../result.js";
import type { ToolOutput } from "../result.js";

export interface CheckBalanceParams {
  /**
   * `balance` (default), `transactions` for the dispute-grade credit ledger, or
   * `usage` for spend per API key per day.
   */
  view?: "balance" | "transactions" | "usage";
  /** transactions: page size, default 50, hard-capped at 100. */
  limit?: number;
  /** transactions: opaque keyset cursor from a previous `next_cursor`. */
  cursor?: string;
  /** transactions: fetch the receipt(s) for one `req-…` request id. */
  requestId?: string;
  /** usage: first UTC day (YYYY-MM-DD), default 30 days ago. */
  from?: string;
  /** usage: last UTC day (YYYY-MM-DD), default today. A range covers at most 92 days. */
  to?: string;
  /** usage: any comma-separated mix of `api_key`, `day`, `endpoint`, `tag` (default `api_key,day`). */
  groupBy?: string;
  /** usage: scope to one API key id. */
  apiKeyId?: string;
  /** transactions: only receipts carrying this `x-client-tag` (last 92 days). */
  tag?: string;
}

/**
 * The account meta endpoints (api-key auth, 0 credits):
 *
 * - `GET /v1/credits/balance` — current balance + recent-deduction summary.
 * - `GET /v1/credits/transactions` — the credit ledger as paginated receipts.
 *   Deductions are negative, refunds positive, `balance_after` is the balance
 *   immediately after that row committed, and every row is keyed by
 *   `request_id` — so any charge can be reconciled against the exact request
 *   that produced it. This is how you verify what a metered endpoint actually
 *   charged after its upfront hold was refunded down.
 * - `GET /v1/credits/usage` — credits spent and requests made per API key per
 *   UTC day, across all the account's keys (`from`/`to` inclusive, at most
 *   92 days; `group_by` api_key | day | api_key,day; optional `api_key_id`).
 */
export async function checkBalance(
  ctx: ApiContext,
  params: CheckBalanceParams = {},
): Promise<string> {
  return (await checkBalanceStructured(ctx, params)).text;
}

/** Text for older clients plus the `structuredContent` object. */
export async function checkBalanceStructured(
  ctx: ApiContext,
  params: CheckBalanceParams = {},
): Promise<ToolOutput> {
  const view = params.view ?? "balance";

  if (view === "usage") {
    const query: Record<string, string> = {};
    if (params.from) query.from = params.from;
    if (params.to) query.to = params.to;
    if (params.groupBy) query.group_by = params.groupBy;
    if (params.apiKeyId) query.api_key_id = params.apiKeyId;

    const response = await makeRequest(ctx, {
      platform: "meta",
      resource: "credits/usage",
      params: Object.keys(query).length > 0 ? query : undefined,
    });

    const header = [
      "## SocialCrawl Credit Usage",
      "**Endpoint:** `GET /v1/credits/usage`",
      "**Credit cost:** 0 credits (meta endpoint)",
      "Credits spent and requests made, per API key per UTC day, across all this account's keys (default: the last 30 days; a range covers at most 92). Use it to see which key or day drove spend, then `view: \"transactions\"` for the itemised receipts.",
      "",
    ].join("\n");
    return format(header, response, view, ctx);
  }

  if (view === "transactions") {
    const query: Record<string, string> = {};
    if (params.limit !== undefined) query.limit = String(params.limit);
    if (params.cursor) query.cursor = params.cursor;
    if (params.requestId) query.request_id = params.requestId;
    if (params.tag !== undefined) {
      const tag = clientTagOf(params.tag);
      if (!tag) {
        const text = `Error: Invalid parameter value(s): \`tag\` "${params.tag}". A tag is 1-64 letters, digits, '.', '_', ':' or '-'. Nothing was sent or charged.`;
        return { text, structured: errorFromText(text) };
      }
      query.tag = tag;
    }

    const response = await makeRequest(ctx, {
      platform: "meta",
      resource: "credits/transactions",
      params: Object.keys(query).length > 0 ? query : undefined,
    });

    const header = [
      "## SocialCrawl Credit Ledger",
      "**Endpoint:** `GET /v1/credits/transactions`",
      "**Credit cost:** 0 credits (meta endpoint)",
      "Deductions are negative and refunds positive, so a page of `amount` values sums to the balance delta. Newest first; page with `cursor` until `next_cursor` is null.",
      "",
    ].join("\n");
    return format(header, response, view, ctx);
  }

  const response = await makeRequest(ctx, {
    platform: "meta",
    resource: "credits/balance",
  });

  const header = [
    "## SocialCrawl Credit Balance",
    "**Endpoint:** `GET /v1/credits/balance`",
    "**Credit cost:** 0 credits (meta endpoint)",
    'Pass `view: "transactions"` for the itemised ledger behind these numbers.',
    "",
  ].join("\n");
  return format(header, response, view, ctx);
}

/**
 * API-479: on a member of a team, `balance` is the team's spendable balance and
 * credits are added by the team's owner, so say so before the agent offers a
 * top-up. A personal account gets no line.
 */
function teamLine(parsed: Record<string, unknown>): string {
  const data = parsed.data as { billing?: { source?: unknown; team?: { name?: unknown } | null; own_balance_set_aside?: unknown } } | undefined;
  const billing = data?.billing;
  if (billing?.source !== "team") return "";
  const name = typeof billing.team?.name === "string" && billing.team.name ? `team ${billing.team.name}` : "the team";
  const aside = typeof billing.own_balance_set_aside === "number" && billing.own_balance_set_aside > 0
    ? ` Your own ${billing.own_balance_set_aside} credits are set aside while the team pays.`
    : "";
  return `**Paid by:** ${name}. \`balance\` is what the team can spend; credits are added by the team's owner, not bought by a member.${aside}\n`;
}

function format(header: string, response: string, view: "balance" | "transactions" | "usage", ctx: ApiContext): ToolOutput {
  if (/^Error(?::| \(\d+\):)/.test(response)) {
    const text = `${header}${response}`;
    return { text, structured: errorFromText(text) };
  }
  try {
    const parsed = JSON.parse(response) as Record<string, unknown>;
    const env = structureEnvelope(parsed);
    const spent = sessionTotal(ctx.apiKey);
    const structured = { ok: true, view, ...env, credits: { ...(env.credits as Record<string, unknown>), session_total: spent } };
    return {
      text: `${header}${view === "balance" ? teamLine(parsed) : ""}**Session spend:** ${spent} credits through this server since it started.\n**Result:** ${summaryLine(structured)}\n\n\`\`\`json\n${JSON.stringify(parsed)}\n\`\`\``,
      structured,
    };
  } catch {
    return { text: `${header}${response}`, structured: { ok: true, view, warnings: ["Response was not JSON."] } };
  }
}
