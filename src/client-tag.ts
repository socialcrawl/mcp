/**
 * `x-client-tag` (UPGRADE-LOG API-210): an optional label stored on every
 * charge a request writes, so spend can be read per tag
 * (`GET /v1/credits/usage?group_by=tag`, `GET /v1/credits/transactions?tag=`).
 *
 * The rule is the API's own (social-api `credits/client-tag.ts`): trimmed,
 * 1-64 characters of letters, digits, `.`, `_`, `:` or `-`. The API ignores a
 * tag that breaks it (answering `X-Client-Tag-Ignored: invalid`); this server
 * does not send one at all, so a typo in config never reaches the wire.
 */
export const CLIENT_TAG_RE = /^[A-Za-z0-9._:-]{1,64}$/;

/** The tag to send, or undefined for a blank or invalid one. */
export function clientTagOf(raw: string | undefined | null): string | undefined {
  const tag = raw?.trim();
  return tag && CLIENT_TAG_RE.test(tag) ? tag : undefined;
}
