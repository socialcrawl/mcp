# Changelog

All notable changes to `socialcrawl-mcp` are documented here. The format
loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.8.0] - 2026-12-16

`/mcp/claude-directory` now serves its own hand-picked tools for topic, product and place research, instead of the seven `/mcp` tools. It has no people lookup, general request, web fetching, monitoring or writing tools, and it shows authors only by their public name. `get_more_rows` reads the rest of a large result free. Every other address is unchanged. See `docs/CLAUDE-DIRECTORY.md`.

## [2.7.6] - 2026-12-15

`socialcrawl_endpoint` now explains when Google Maps and Yelp review dates are available. Both the text and the structured contract distinguish a free empty result, a missing listing and a free 503. After a 503, wait for the interval in `Retry-After` before repeating the request.

Upgrade-log cursor: API-596 (open: API-027 held, API-063 decide, API-074 held, API-489 to API-492 decide, API-536, API-537, API-539 to API-544, API-546, API-547 decide, API-545, API-560 held, API-570 decide, API-571 decide).

## [2.7.5] - 2026-12-15

On `GET /v1/google/business/reviews`, a verified empty page is free. A free 503 includes `Retry-After` when the check is unavailable. Keep the place ID and retry after that interval. A confirmed missing place still returns 404.

Upgrade-log cursor: API-596 (open: API-027 held, API-063 decide, API-074 held, API-489 to API-492 decide, API-536, API-537, API-539 to API-544, API-546, API-547 decide, API-545, API-560 held, API-570 decide, API-571 decide).

## [2.7.4] - 2026-12-15

Covers API-566 through API-595 across 95 platforms and 837 endpoints. Registry `da35d3220070`.

### Google Maps, Yelp and Facebook

- For `GET /v1/google/business/reviews`, set `depth=1` through `20` to hold 3 base credits. With no depth, the request holds 5 credits for 100 reviews. Paid labels cost extra. History jobs keep their existing rates.
- Google Maps and Yelp review pages can return `data.review_dates` on the first unfiltered page sorted by newest. Either date can be null. Google ratings and edits can affect the dates.
- Both platforms expose address components and more photo details where available. The guide covers split opening hours, the local Yelp review date and Google's claimed status.
- Facebook profile checks now document the retry interval when the API cannot verify page access.

### Fixed

- **`estimate_cost` under-quoted Bluesky and Threads cohort members.** It priced each at 1 credit whatever the page budget, while the backend reserves 1 x `max_pages_per_identity` for both (Bluesky's lane has paged since 20/11/2026, Threads' since 11/12/2026). A `max_credits` sized from the quote was refused at submission. `estimate_cost`, the `max_pages_per_identity` description and the `cohorts` topic now say that only LinkedIn and Twitch serve one fixed page.

### Changed

- **TikTok WhatsApp shares** (API-582). Every video row of `tiktok/search`, `search/top`, `search/hashtag`, `profile/videos`, `playlist/videos`, `user/liked`, `location/posts` and `effect/videos` carries `post.ext.whatsapp_share_count`, TikTok's count of shares to WhatsApp and part of `post.engagement.shares`; `tiktok/post` does not. In each endpoint's outputs; the `tiktok/user/liked` sample pseudonymises its one mention so it passes the sample gate.
- **Threads account posts page back to the first post** (API-581). `threads/user/posts` pages by `cursor`: every page carries `pagination.next_cursor` while the account has older posts, the next 15 posts at 1 credit a page, an empty last page free. `max_items` / `max_pages` walk several pages in one call and `since` stops at a date. `cursor` with a `limit` above 15 is a free 400.
- **Amazon reviews past the first 10** (API-576 to API-578). `amazon/reviews` takes `depth` (up to 100 in one call), `sort=recent` and `rating` (`1` to `5`, `positive`, `critical`); `page` or `cursor` is a free 400 that points to `depth`. It declares a 100 s route budget, so 21 routes now carry `route_budget_ms`.
- **Instagram unfollows** (API-573). `instagram/following` with `mark_new=true` names confirmed unfollows in `data.mark_new.unfollowed`; walk with `max_pages=50`, then `cursor` if it stops.
- API-572 (in tree, not deployed), API-579 and API-580 (latency only) moved no registry text.
- **LinkedIn places by name** (API-568). The location filters (`geocode_location` on `linkedin/search/people`, `geocode` on `linkedin/search/jobs`, `linkedin/search/companies` and `linkedin/company/employees-count`) take a country or city by name (`Brazil`, `Brasil`, `BR`, `São Paulo, Brazil`), up to 10 comma-separated, at no extra cost. `_warnings` names the place used, and numeric geocode ids still work.
- **X search follower counts** (API-566). `twitter/search/tweets` with `author_stats=required` looks up each author whose row arrived without a follower count. A page on which some rows still have no follower count carries one `data._warnings` line starting `author_stats_unavailable` that says on how many rows `post.ext.author_followers` is null, with or without the parameter. The endpoint description and the `author_stats` parameter say so.
- **Other registry text.** `instagram/following` with `mark_new=true` also lists the accounts the profile stopped following in `data.mark_new.unfollowed` (API-573); `reddit/subreddit` and `reddit/profile/posts` take `stop_at_id`, the newest post you already hold, and end the page just before it.
- API-567, API-569 and API-571 moved no registry text; `get_prism_discover` with `cursor` was already free (API-569).
- **Our own outage 503s and the key release** (API-574, API-575, backend `433e961c2`, ahead of the cursor). The `errors` topic lists `IDEMPOTENCY_IN_PROGRESS` (409, retryable, `Retry-After` 1 to 30 s) and names the two reasons a 503 carries when our own service was briefly unavailable, `idempotency_store_unavailable` and `balance_unreadable`; neither is charged. The `idempotency` topic adds the in-progress and unavailable verdicts and says that a key a failed call held is freed within a few seconds of our database answering again.
- 18 corpus samples still fail the sample gate and ship without a sample (`--exclude-flagged`), the same 18 as in 2.7.3.

Upgrade-log cursor: API-595 (open: API-027 held, API-063 decide, API-074 held, API-489 to API-492 decide, API-536, API-537, API-539 to API-544, API-546, API-547 decide, API-545, API-560 held, API-570 decide, API-571 decide).

## [2.7.3] - 2026-12-07

Re-synced with the backend registry (UPGRADE-LOG API-536 to API-565, registry `d52a695abd96`, the fingerprint production serves on 07/12/2026; rows deployed 05/12/2026 to 06/12/2026, production `72effcbce`): 95 platforms / 832 → **837 endpoints**.

### Added

- **Web search by meaning, similar pages, research and lists** (API-563). `socialcrawl_web` (and `socialcrawl_manage` area web) gains five actions: `search_semantic` and `search_news` search the web and news by meaning, `similar` finds pages about the same thing as a URL, and `research` and `lists` start jobs you read with `job_get` (an answer with citations, and up to 100 rows with the columns you name).
- **`published_at` on `google/search` results** (API-565) when Google prints a date before the snippet. **`post.ext.author_followers`** on `bluesky/search` (API-538). **`mark_new=true`** on `instagram/following` (API-558) marks the accounts new since your last read.

### Changed

- **Date windows** (API-561): the guide says a page your `since` or `until` emptied while the list goes on is free, with a `_warnings` line, and the page where `since` ends a newest-first list is billed. It said every emptied page costs what a page costs.
- **`web/search` with `include_content=true` and `web/scrape`** answer from a second web index when the first cannot (API-564). **`twitter/user/followers`** walks go on through a second source (API-552). **`youtube/channel/about`** no longer waits for an email still being revealed; the 503 says when to retry (API-556).
- **ChatGPT surface**: parameter text in `/chatgpt` tools is cut at 130 characters (was 140), which keeps its `tools/list` at 1,552,532 bytes, under the 1.5 MB ChatGPT accepts; the five new endpoints had taken it to 1,580,949.
- 18 corpus samples still fail the sample gate and ship without a sample (`--exclude-flagged`), the same 18 as in 2.7.2.

Not MCP surface: API-548 to API-551, 553, 554, 555, 557, 559 and 562 (routing, error bodies and warning lines with no text an agent reads). Listening rows API-536, 537, 539 to 544, 546 and 547: the MCP has no listening tools (decide, with API-489 to API-492). API-545 (web monitors' first read) waits for its description; API-560 is held.

Upgrade-log cursor: API-565 (open: API-027 held, API-063 decide, API-074 held, API-489 to API-492 decide, API-536, API-537, API-539 to API-544, API-546, API-547 decide, API-545, API-560 held).

## [2.7.2] - 2026-12-05

Re-synced with the backend registry (UPGRADE-LOG API-521 to API-535, registry `7378120cea0f`, the fingerprint production serves on 05/12/2026; rows deployed 04/12/2026 to 05/12/2026, production `382de600e`): 95 platforms / 831 → **832 endpoints**.

### Added

- **`bluesky/post/comments`** (API-531): every reply under a Bluesky post in one call, up to 10 levels deep, as one list with `comment.parent_id` and `comment.ext.depth`, 1 credit. `bluesky/post` now points to it for replies; its text had promised a `replies` array the response never carried.
- **`author_opted_out`** on Bluesky post and reply rows (API-532): true when the author asked apps not to show their posts to signed-out readers.
- **`include=author` on `facebook/profile/posts`** (API-527): the Page's picture, vanity name and verified flag on its own rows, 1 more credit, refunded when the profile cannot be read; the price band is now 1 to 5 credits.

### Changed

- **Facebook page posts** (API-525, API-526, API-528): by `pageId`, a Page hidden from signed-out readers is a final free 404 `account_private`, and a Page with no posts a 200 with `empty_reason: no_matches`. The errors guide adds the posts 503's `error.details.reason`, `posts_not_read` or `posts_unconfirmed`.
- **Web webhooks** (API-533): `web/crawl` and web monitors deliver their own signed events (`crawl.started`, `crawl.page`, `crawl.completed`; `monitor.check.completed`, `monitor.page`) with `x-socialcrawl-signature`. A receiver built on the old backend payload must change.
- **Xiaohongshu** rows carry `post.ext.xsec_token`, and `post.url` keeps the token (API-524). **`instagram/following`** says a page is about 50 to 75 accounts, or about 200 in Instagram's larger view (API-534).
- 18 corpus samples still fail the sample gate and ship without a sample (`--exclude-flagged`), the same 18 as in 2.7.0.

Not MCP surface: API-521, 522, 523 (LinkedIn walk ends and time budget), 529, 530 and 535 (behaviour fixes with no text an agent reads).

Upgrade-log cursor: API-535 (open: API-027 held, API-063 decide, API-074 held, API-489 to API-492 decide).

## [2.7.1] - 2026-12-04

Closes the rows 2.7.0 left owed (UPGRADE-LOG API-469, API-477, API-479, API-480), on the same registry `d43ece429e2f` and 831 endpoints. Each row was live before this release, checked on production on 04/12/2026.

### Fixed

- **A team member's 402 no longer says "Top up".** A member does not buy credits, so the API's 402 names who adds them for the team (`error.details.billing.credits_added_by`) and carries no top-up link (API-480). The server's text said "Top up at socialcrawl.dev/dashboard/billing" on top of that, and the structured `fix` said the same. Both now relay the API's `next_step` (ask the team's owner, or leave the team when its balance is not available), and the error text carries a `next_step:` line.
- **`author.verified` on `tiktok/search/users`** is described as it has been served since 01/12/2026: true for the personal or the organisation badge, false for an empty badge field, null when the row carries no badge field (API-469). It said the API writes false when no label is present.

### Added

- **Who pays, on the balance.** `socialcrawl_account` balance (and `socialcrawl_check_balance`) adds a "Paid by" line when `data.billing.source` is `team`: the team's name, that `balance` is what the team can spend, and the member's own credits set aside (API-479). The `credits` docs topic gains a "Team billing" section on `data.billing` and the member's 402.
- **`data.attached.posts_expired`** on a discover run's `attach_stored_only` resume: a page whose stored rows have expired is counted there and left as it was, never written as a post with no comments (API-477, in the discover runs docs).

### Changed

- **No supplier names in the package or the repo (MCP-14).** The bundled endpoint data no longer carries the API's dispatch ids, which named its suppliers; it keeps one flag, `multiSource`, the only thing the server read from them (the "Reliability: multi-source" note). `registry-dump.json` carries opaque labels (`primary`, `fallback-1`, ...). The supplier word list matches the backend's again (11 names added), and a test scans every bundled data file and the dump for supplier names and dispatch ids.

Upgrade-log cursor: API-520 (open: API-027 held, API-063 decide, API-074 held, API-489 to API-492 decide).

## [2.7.0] - 2026-12-04

Re-synced with the backend registry (UPGRADE-LOG API-476 to API-520, registry `d43ece429e2f`, the fingerprint production serves on 04/12/2026; rows deployed 01/12/2026 to 04/12/2026 in `a65522401`, `0dccc67da`, `d16e6776e`, `917750c5e`, `245db0ab4`, `24fcf2557` and `4b73a43e3`): 95 platforms / 827 → **831 endpoints**.

### Added (API-481, API-482, API-504, API-505)

- **Open tenders with the buyer's email address.** `economy/tenders` and `economy/tender` read World Bank procurement notices; `economy/us-tenders` and `economy/us-tender` read US federal contract opportunities. Each row carries the submission email address and the subject line the buyer asks for where the notice gives one. 1 credit a page or a notice; no match, or an unknown id, is free.

### Added (API-503)

- **Google Maps on the bulk review job.** `POST /v1/prism/reviews/bulk` takes `platform: "google_maps"`: up to 20,000 places a job as place_ids from `google/business/search`, cids or Google Maps place links, newest first, up to 100,000 reviews a place, one `languages` code for the text. 1 credit per started 4 pages of 20, so 1,000 reviews cost about 13 credits. Each item reports `reviews_listed` and `complete`. The hand-written bulk topic (`socialcrawl_manage` docs) names the new platform.

### Added (API-506 to API-509)

- `instagram/profile` `include=posts` (with `posts=1` to `12`), metered 1 to 2. `instagram/search/profiles` `include=profile`, `min_followers` / `max_followers` and `country`. `prism/comments` `since` / `until` and `data.window`. `prism/post-stats` Instagram rows carry `ext.facebook_views` and the other Facebook counts.

### Added: monitors (API-502, API-514, API-520)

- **`timezone`** on `socialcrawl_manage` monitors `create`: an IANA zone a cron `cadence` is read in, daylight saving included; an unknown zone is a free 400 `INVALID_TIMEZONE`. `runs_per_month` counts a cron's real runs.
- **`webhook_format: "chat"`** posts each new row of a `track` monitor as one line of text to a Slack, Microsoft Teams, Google Chat or Discord incoming webhook.
- Deliveries carry the Standard Webhooks headers `webhook-id`, `webhook-timestamp` and `webhook-signature` beside `x-socialcrawl-signature`.

### Changed

- Facebook: a private answer is checked against a second source before the 404, which carries `details.account_status`; a public page that cannot be read on the call, or an empty first page of posts, is a free 503 with `Retry-After: 15` (API-510 to API-512). LinkedIn: `profile/skills/endorsers` matches the named skill list again, and `profile/skills` rows carry `endorsements` (API-515, API-516). YouTube channel tabs return up to 50 rows a page (API-487); `facebook/search/videos` fills reel avatars (API-488); `reddit/search/comments` gives a plain `comment.ext.post_url` (API-494); `g2/reviews` adds `review.ext.updated_at` (API-496); the Discover 202 carries `progress.eta_basis` and `credits_remaining` (API-476).
- Four new tool titles for the tender endpoints. The pricing and validation tests that used `instagram/profile` as a plain 1-credit example use `youtube/channel` and `threads/profile`, since `instagram/profile` is metered now.
- 18 corpus samples fail the sample gate and ship without a sample (`--exclude-flagged`): the same 15 as in 2.6.0, plus `twitter/community/members`, `twitter/community/moderators` and `twitter/list/followers` (an unredacted `country_name`). Their endpoints work; the corpus redactor needs the fix.

Upgrade-log cursor: API-520 (open: API-027 held, API-063 decide, API-074 held, API-469 owed, API-477, API-479, API-480, API-489 to API-492 decide). API-517 went live in `4b73a43e3` during this sync and its text is in this release; an earlier version of this line said it was not deployed.

## [2.6.0] - 2026-12-01

Re-synced with the backend registry (UPGRADE-LOG API-445 to API-475, registry `b7e3f9d86959` dumped from `971b197c3`; the rows deployed 30/11/2026 and 01/12/2026 in `e86e92d2d`, `61109109b`, `faf748395`, `1c269cd0d` and `000d86beb`): 95 platforms / 820 → **827 endpoints**.

### Added (API-447 to API-450)

- **`facebook/post/comments/full`.** A Facebook post's whole thread, every comment and reply with its author, from a post, reel, video or photo link. Metered by the rows returned: 1 credit per 4 rows, at least 3, so a 140-row thread costs 35. A call that waits for its answer returns up to 300 rows (75 credits held at the default), `async=true` up to 5,000 (1,250 held). `include=author_ids` looks up author ids (1 credit per id found, 100 held). A thread cut short comes back with `data.truncated` and a `thread_cut` warning, and is never cached. A `limit` below the thread's size returns that many rows (API-448). The call waits for its own 250 s route.
- **`tiktokshop/user/sales`.** A creator's TikTok Shop GMV for 7, 30 and 90 days and lifetime, growth, units sold, GMV per 1,000 views, price range, and the products and shops they promote (`author.ext.shop_sales`, with up to 100 promoted products in `author.ext.shop_products`). `markets` (US, GB, SG) and `period_days` (7, 30, 90). 36 credits flat whatever the markets; a creator with no figures is a free 404.
- **Four affiliate lanes.** `tiktokshop/affiliates/search` (filters on category, GMV, GMV per 1,000 views, growth, followers, median plays, likes and comments, and how recently a creator promoted), `product/affiliates` (`url` or `product_id`), `shop/affiliates` (`url` or `shop_id`) and `affiliates/similar` (`query`, a description of your product). Each row is the `user/sales` author. `limit` 1 to 25 (default 10); 107 credits per creator returned, `limit` x 107 held (1,070 at the default), an empty answer free. The source's daily limit is a free 503 with `Retry-After`.

### Added (API-454)

- **Author ids on Facebook comments.** `include=author_ids` on `facebook/post/comments` and `facebook/post/comment/replies` looks up the numeric id behind vanity, `profile.php?id=` and `/people/` author links (never a bare pfbid link), 1 credit per id found, at most 50 a page (100 on `comments/full`); a cached or failed lookup is refunded. The price ceiling of those two lanes is now 55 (was 5).

### Added (API-451, API-452)

- **`prism/profiles` `include=insights`.** For YouTube, TikTok and Instagram rows: `author.ext.insights` with 90-day growth, medians, gender, languages and the creator's published addresses as `contacts`, and `insights_status` on the row. The insights leaves (`family_friendly`, `private`, the growth and median figures, languages, `contacts`) are in the `prism/profiles` output contract. 1 credit per creator whose insights are added, 36 when a contact comes back, nothing when insights are not added; the call holds 36 credits a handle. Any other platform is a free 400.
- **`youtube/channel/about`.** `author.ext.public_email_in_description` and `author.ext.public_email_fresh`, nullable booleans filled when the button address comes from the first source, null otherwise.

### Added: discover runs (API-455 to API-465)

- **`run_status`** (`socialcrawl_manage` areas `discover` and `creator_runs`): `GET runs/{run_id}/status`, free, takes only `wait_s` (up to 25). It answers `run`, `next` and `_warnings`, about 2 KB where `run_get` is about 100 KB, so it is the read to poll. Every run answer's `next.poll_url` points at it, and `follow` takes it.
- **CSV exports.** `run_results_csv` (`results.csv`, one line per kept post row, then one `question.<id>` column per question) and `run_comments_csv` (`comments.csv`, keyed by `post_id`), free, with the same filters and cursor as `run_export`. A run that is not posts is a free 400 `csv_posts_only`.
- **`run_comments`.** `POST runs/{run_id}/comments` reads comments for a finished posts run: `top_posts` 1 to 50, `per_post` 1 to 200, `platforms`, `labels` (up to 10) and `max_credits`. The comment pages bill at their lanes' prices; `dry_run` quotes it free (the one discover route that takes a dry run). Refused free while the run runs (409 `run_running`) or owes other work (409 `run_has_unsent_work`).
- **`attach_stored_only`** on `run_resume` attaches comment pages the run stored but no row shows. It bills nothing and keeps the status; sent beside `max_credits` or `retry_failed` it is refused locally.
- **Read shape.** `format` (evidence, compact, text) and `fields` on `run_get` and the exports override the run's own; `summary` (full, kept, none) and `summary_extra` (`by_week`, `top_terms`) on `run_get`.
- **`notify_url`** on the `prism/discover` POST: one signed POST `discover.run_settled` when the run settles. The `discover-runs` docs topic covers it, the named stages and `eta_s`, `kind` on every export line (the last is the trailer), the new row fields (`language_source`, `author.display_name`, `author.url`, `judgments.stance.best` and `scores`, `geo.country.known`) and `recommended_max_credits` on a dry run.

### Added (API-466 to API-475)

- **Comments.** `prism/comments` names `data.post.comment_count`, `comment_count_includes_replies`, `data.scope` and `computed.language` on each comment. `facebook/post/comments` fills `comment.url` (the post link with `?comment_id=`). TikTok's `comment.url` on `tiktok/post/comments` stays null and listed as never filled: the API withdrew its link, which opened the post rather than the comment.
- **TikTok, Ad Library, Amazon.** `tiktok/user/audience` adds `data.countries` (numeric `share`), `n` and `basis`; `tiktok/search/users` `author.verified` is nullable; `facebook/adlibrary/search/companies` ranks an exact name first, then verified pages, then followers; `amazon/reviews` `data.total` is the product's full review count.
- **`google_trends/regions`.** Where 1 to 5 keywords are searched most: countries worldwide, or a country's regions, metros (US) or cities by `resolution`, with `timeframe` and `category`; `value_type` says whether the values are an index or a share. 5 credits; no data is a free 404.
- **Several places on `google_trends/explore`.** Up to 10 comma-separated places in `location` answer `data.by_location`, 5 credits per place that returns data (5 to 50).
- **Naver breakdowns.** `breakdown` (`device`, `gender`, `age`) on `naver/search-trend` is one request per segment at 5 credits (10 for gender or device, 55 for every age band, fewer when the matching filter narrows it); on `naver/shopping-insight/keyword` it is one request per keyword (up to 25). `data.series` carries `segment` and `segment_label`.
- **Facebook in `prism/find-accounts`.** `platforms=facebook` searches Facebook pages, 1 credit plus 1 judged; a page is never looked up by `profile_check`.
- **Also new in the registry (no upgrade-log row yet).** `prism/reviews/bulk` declares `include=business_full` and `country` (the App Store and Google Play storefront), and `yelp/business/reviews` reads aliases with non-Latin letters and names what its backup source leaves null.

### Changed (API-445, API-446, API-453)

Behaviour only; no price moved.

- **TikTok local trending.** `tiktok/trending` with `feed=local` starts its top-up while a slow first pull is still out, so a slow hour no longer ends on a short page. 5 credits as before.
- **Long transcripts.** `tiktok/post/transcript` with `language` takes a video up to 10 minutes whatever its file size, where one over 20 MB answered a free 400 `video_too_long`. 10 credits as before.
- **Discover comments.** `prism/discover` finishes its comments stage inside its deadline, and a cancelled run's held credits are released.

### Fixed (local quotes)

- **Per-row holds.** `socialcrawl_estimate`, the cost guard and the dry run quoted the page price of a band that meters on `limit`: `facebook/post/comments/full` showed 1 credit where it holds `ceil(limit / 4)` (at least 3, 75 by default), and the four affiliate lanes showed 10 where they hold `limit` x 107 (1,070 by default), so a call could pass `max_credits` or the confirmation threshold unchecked. Both now quote exactly from the rule's own wording, and the band counts as explained.
- **Per-handle holds.** `prism/profiles` quoted the 126,375-credit ceiling for any batch. A batch of handles now quotes each handle at its own platform's price, plus 36 a handle for `include=insights` on YouTube, TikTok and Instagram; a call that joins posts or comments still quotes the ceiling.
- **Per-unit holds.** `google_trends/explore`, `naver/search-trend`, `naver/shopping-insight/keyword` and `prism/find-accounts` are quoted from the units the call names (places, segments, keywords, platforms and profile lookups). The cost guard quoted the band's ceiling (50 for any `location`, 55 for any `breakdown`, `gender` or `device`, 25 for every shopping-insight call) and 6 for any find-accounts call, where a company call holds 17 and a call on every platform up to 35.
- **`socialcrawl_pricing` follows the rule's meter.** Its quote for one call showed the page price where the hold follows `limit`, a value price or the units above (`facebook/post/comments/full` with `limit=100`: 1 shown, 25 held; `twitter/tweet/replies` with `sort=likes`: 1 shown, 2 held). It now agrees with the cost guard.
- **`follow`** takes the status read and the CSV exports, and refuses the comments POST with the action to use.
- **`x-client-tag` on discover runs (API-463).** The bundled guide said a run's own searches are not tagged; a run's searches, comment pages and judging now keep the tag, so `credits/usage?group_by=tag` shows the run's spend.
- **Tool titles.** The six new endpoints have written titles on the hosted surface.

Upgrade-log cursor: API-475 (open: API-027 held, API-063 decide, API-074 held, API-469 backend field text). Registry fingerprint `b7e3f9d869595886d19cbcda5667391866924d4188f4d8bfbf7c842f33f31e80`.

## [2.5.0] - 2026-11-29

Re-synced with the backend registry (UPGRADE-LOG API-231 to API-444, registry `7ae238a672d1`, deployed 29/11/2026 and 30/11/2026 in `10b7b0703`, `49ce3219a`, `ceb7610e2`, `d46858346`, `c9af7c8a8`, `6c72625a0`, `e86e92d2d` and `00d9f442e`): 95 platforms / 802 → **820 endpoints**.

### Changed (API-442 to API-444)

Wording only; the registry fingerprint and every price stay the same.

- **Sponsor tags.** On the Instagram feed lanes, highlights, hashtag search, reel search and stories, `post.ext.sponsor_tags` `[]` means no paid partner and null means a paid partnership whose partners the record does not name. The `post.ext.sponsored_disclosed` contract now lists `instagram/search/hashtag`, `highlight/detail`, `tagged` and `stories` (with `include=branded`) among the lanes that carry it.
- **GitHub links in `prism/lookup`.** A GitHub link to anything inside a repo (a pull request, issue, file, folder, wiki or releases page) is read as that repository, with a note in `_warnings`.

### Added (data completeness batch 4, API-428 to API-439)

No new endpoints.

- **New params.** `tiktok/location/posts` takes `query`, a place name, in place of `location_id` (one of them; the place it chose is named in `_warnings`, and no match is a free 400). `instagram/stories` takes `include=branded` (the paid-partnership flag, sponsor tags and AI label on every story, at the same 5 credits). `linkedin/search/posts` takes `author_company_ids` (posts by people who currently work at those companies) and `author_industry` (posts by people in those industries), up to 10 values each.
- **LinkedIn reposts.** `linkedin/post/reposts` `post.ext.is_repost_quote` is null on every row, and the descriptions say the text, date, counts and reactions on a reposts row are the original post's. A backup source answers `post/reposts` and `post/reposters` when the first comes back empty, a reposts walk continues to every reshare, and `data.total` comes back on those rescue answers too.
- **Which fields read live.** A field's live flag in the output contracts now follows its most recent measurement, so 32 fields on 15 endpoints (for example `twitter/profile` `author.ext.bio_link`, `linkedin/profile` `author.ext.is_open_to_work`) read live, and a few that a recent measurement found empty no longer do.

### Added (data completeness batch 3, API-363 to API-427)

- **14 endpoints.** X: `twitter/trends` (a country's, the world's or a city's trending topics, 1 credit), `user/replies` (the replies an account wrote to other people's posts, 1 credit a page), `tweet/thread` (the author's whole thread from any post in it, `url` or `id`, 1 credit), and `list/members`, `list/followers`, `list/tweets`, `community/members` and `community/moderators` (`url` or `id`, pages of 20, metered by the rows returned: a page of accounts holds 4 and a page of posts 3, settled down, an empty page free). Instagram: `profile/reposts` (`handle` or `user_id`, 1 credit a page) and `search/hashtags` (tags with post counts, 1 credit). TikTok: `search/locations` (places with their `location_id`, 1 credit). Facebook: `marketplace/category` (browse one category near a place, 1 credit a page). Reddit: `domain/posts` (posts that link to a site, 1 credit a page) and `users/search` (accounts by name, 1 credit).
- **New `include=` options, each priced only when it lands.** `youtube/video` `include=details` (chapters, music credits, outbound links, caption languages, related videos, the AI-made flag; +1, at most 3 with `availability`); `twitter/profile` `include=details` (verified since, verification reason, listed count, professional type and category, highlights; +1); `twitter/user/followers` `include=verified` (+1 a page); `reddit/profile` `include=activity` and `reddit/subreddit/details` `include=community` (+1 each); `reddit/subreddit` and `reddit/search` `include=media` (1 a post whose media came back, up to 25); `instagram/profile/posts` `include=counts` (share, save and repost counts, 1 a post, up to 12; the band is now 1 to 41); `facebook/marketplace/item` `include=vehicle` (+1); `facebook/profile` `include=details` (free); `threads/post` `include=related` (free).
- **Transcripts metered by length.** `instagram/media/transcript` `include=segments` (timed segments, spoken language and length): 10 credits up to 2 minutes, then 4 a started minute, 42 held; `include=description` (scenes, a description and the sound, +17); both hold 59. `facebook/post/transcript` `include=segments`: 10 for the first minute, then 6 a started minute, 64 held. A plain call stays at 10.
- **New params.** `sort=likes` on `twitter/tweet/replies` (one page of up to about 35 direct replies ranked by likes, 2 credits; other orders 1 a page); `email_source=button` and `unique_emails=true` on `youtube/channel/about`; `category_id` on `facebook/marketplace/search`; `user_id` on `tiktok/profile` takes a `sec_uid`.
- **New fields.** Among them: X `post.ext.in_reply_to_id` and `in_reply_to_username` on `user/replies`, account-list rows with listed count, media count and professional type; Instagram `author.ext.broadcast_channels` and `account_type`, sponsor tags, AI labels, aspect ratio and edit flags on the feed lanes; Reddit `post.ext.media` and `alt_text`, `comment.ext.author_karma`; TikTok `author.ext.sec_uid`, `post.ext.place`, photo slides; YouTube community posts' `post.ext.linked_video`; Facebook `post.ext.top_comments`, `video_id` and captions; Threads reply controls and reply levels; `ai_labelled_share` on `prism/creators` and `prism/discover`.
- **Guessed paths the API now serves (API-369).** `instagram/posts`, `instagram/hashtag/posts`, `facebook/search`, `linkedin/search`, `twitter/search` (and `x/search`), `trustpilot/business/reviews` and `tiktok/video` resolve to their targets in `socialcrawl_request`, with a note that the call is billed at that endpoint's price, where they were a refusal naming the closest matches.

### Added (data completeness batch 2, API-341 to API-362)

No new endpoints and no price rises; every change is additive. The fields reach the agent through `socialcrawl_endpoint` and the output contracts.

- **Instagram.** `instagram/search/reels` takes `include=counts` (Instagram's own share and remix counts, the repost count where sent, the view count and duration where missing; 1 credit a reel filled, refunded for a reel it could not fill; the band is now 1 to 129). `instagram/post/comments`: `comment.flags.pinned`, `created_by_creator`, `comment.ext.author_id` and `author_private`. `author.private` on `followers`, `following`, `post/likers`, `comment/likers`, `similar` and `search/profiles`. Share, repost and remix counts on `instagram/tagged` and `search/hashtag` (descriptions).
- **Reddit.** `post.ext.subreddit_subscribers` and `subreddit_icon_url` on `reddit/post`, `search`, `search/media`, `profile/posts` and `subreddit/search` (null on a post to a person's own profile page); `post.ext.post_type` on every `search` and `subreddit/search` row.
- **TikTok.** `post.ext.captions` (language, automatic or not, format, file link and its expiry) on `tiktok/post`, `profile/videos`, `search`, `search/top`, `search/hashtag`, `song/videos`, `collection/videos` and `location/posts`.
- **YouTube.** `post.ext.is_short` on `youtube/video`; `include=languages` (free) on `video/transcript` for `data.available_languages`; `language` on `video/subtitles`; `comment.ext.is_channel_owner` on `video/comments` and `video/comment/replies`; `author.ext.default_language` and `country_name` on `youtube/channel`; `post.ext.live_broadcast` on `search/advanced`; a video link on the channel lanes and `sort=popular` on a small channel are now served (descriptions).
- **X.** Link cards: `post.ext.card` on `twitter/tweet`, `user/tweets`, `search/tweets`, `user/media` and `community/tweets`, and `comment.ext.card` on `tweet/replies`; `quoted_post`, `media`, `alt_text`, `article_preview` and `article_url` on those five post lanes, and `hashtags` and `mentions` on four of them (not `community/tweets`).
- **LinkedIn.** `linkedin/company/posts`, `people`, `jobs`, `job-count`, `insights` and `affiliated-pages` take `url` or `company_id` (one of them), where `company_id` was required; `company_id` takes the numeric id, a company link or a slug.
- **Discover.** `prism/discover` (GET and POST) takes `nsfw` and `ai_labelled` (`keep`, `exclude` or `only`), on the platforms' own NSFW mark (Reddit) and AI-made label (TikTok).

### Added (upstream data completeness wave, API-315 to API-340)

- **`twitter/article`.** The full body of an X Article from a status link, an `x.com/i/article/<id>` link or the post `id` (one of `url`/`id`), 1 credit; a post that is no article is a free 404. Leaves: `post.ext.article_id`, `article_title`, `article_text`, `article_markdown`, `article_blocks`, `article_media_urls`, `article_cover_url`, `article_word_count`, `article_published_at`, `article_updated_at`.
- **`twitter/tweet` returns the article body** on an article post at no extra cost (`article=true` by default, `article=false` leaves it out), and accepts an `x.com/i/article/<id>` link.
- **New fields.** X: `post.ext.author_bio` and `author_joined_at` on `twitter/tweet`, `user/tweets`, `search/tweets` and `user/media` (and `twitter/article`); `author_listed_count` and `author_professional_type` on `user/tweets`, `search/tweets` and `user/media` only, null where the source that answered does not report them. `twitter/profile` and `profile/about`: `author.ext.verification_type`, `affiliates_count`, `affiliate_label`, `media_count`, each null when a backup source answers. Reddit: `post.ext.edited_at` and `share_count` on the post lanes; `post.ext.locked`, `archived`, `award_count` and `crosspost_count` on `reddit/search`, `search/media` and `subreddit/search` (on `reddit/subreddit`, `post` and `profile/posts`, and `award_count` on `post/comments`, only a backup source reports them, so expect null there); `comment.ext.edited_at` on comments. TikTok: `post.ext.created_by_ai`, `ran_as_ad`, `content_language`. YouTube `channel/about`: `author.ext.public_email_via`, `public_email_verified`. LinkedIn `ad`: `post.ext.ad.impressions`. Facebook `profile/posts`: `post.engagement.shares`.
- **Wider input.** Facebook page links in every common form, LinkedIn company names with `&`, `.`, `'` or `+`, cross-routed profile and company links, `linkedin/company/*` by link, `linkedin/ads/search` dates moved into the accepted range with a notice, and a free 400 naming the right endpoint for an Instagram link of the wrong kind (registry descriptions, reached through `socialcrawl_endpoint`).
- **`route_budget_ms` from the dump.** The 18 routes with their own budget now carry it, so `youtube/channel/about` waits 275 s and `threads/search` 105 s.
- The `twitter/article` sample ships; the twitter blurb names the article lane.

### Added (API-231 to API-314)

- **Three endpoints.** `twitter/tweet/quotes` (the posts that quote a post, 20 a page, 0-1 credits, `sort` latest or top, `since`, `until`, `data.coverage` with the post's own quote count), `linkedin/post/reposters` (the members who reshared a post, 10 a page, 5 credits, walks with `max_pages`) and `github/repo/star-history` (stars per week since creation with `cumulative_stars`, 1 credit).
- **New params.** `sound` on `tiktok/search`, `search/top`, `search/hashtag` and `song/videos`, which also gains `country`, `exclude_country`, `max_age_days`, `min_views` and `sort_rows`; `country` on `tiktok/trending` (local feed); `pages` (1-5) on the six `{platform}/profile/full` lanes and `prism/format-lift`; `label=` on `reddit/profile/comments` and `threads/post/comments`; `include=country` on `bluesky/search` and `facebook/search/posts`, and a token list on the Threads lanes; `author_stats=required` on `twitter/search/tweets`; `creator_country` on `youtube/search/advanced`; relevance on `tiktok/adlibrary/search`; `stream` on `prism/answers`; `aliases` and `exclude_names` (`prism/ai-visibility`), `brand_domains` (`prism/earned-media`), `brand_description` (`prism/launch-echo`), `author_identity=hash` (`prism/creator-vet`, `prism/audience-overlap`), `profile_check_scope` (`prism/find-accounts`), `web_keywords` and `web_exclude` (`prism/share-of-voice`). `hackernews/search` no longer requires `query`: `tags=author_<name>` alone lists an author's items.
- **A route's own budget is waited for.** An endpoint whose dump entry carries `route_budget_ms` (transcripts, review histories, discover and the universal search run 70 to 270 s on their own function) gets a client timeout of that budget plus 5 s, up to 290 s, instead of the 60 to 120 s default, so a long call is not abandoned while the server still bills it.
- **A refused dry run says so.** A `prism/discover` or `prism/creators` dry run that the live call would refuse (`valid: false`, `data.refusal`, API-231) adds the refusal's next step, with the `max_credits` to approve, to `warnings`.

### Changed

- **Prices.** `{platform}/profile/full` is metered 5-9 (LinkedIn 5-25) with `pages`; `prism/format-lift` 4-8; `threads/search` 1-218 and `threads/user/posts` to 167 with `include=country` (2 credits an author); `facebook/search/posts` 1-17 (1 credit an author); `instagram/search/reels` to 129 (99 before `include=counts`); `reddit/profile/comments` 2-204 and `threads/post/comments` to 14 with a paid label; `tiktok/adlibrary/search` to 21; `prism/find-accounts` to 33.
- **The `pages` lever is quoted exactly.** The local quote and `socialcrawl_estimate` hold the flat price plus each further page at the posts endpoint's page price (`tiktok/profile/full` `pages=3` holds 7, `linkedin/profile/full` `pages=3` holds 15, matching the API's estimator), where they held the band's ceiling. The itemised estimate lists the further pages as their own row.
- **`prism/answers` is called for one JSON envelope** (`Accept: application/json`): the endpoint now streams only by default (`sse-default`, API-238), and its JSON answer is cached and honours `Idempotency-Key`, so a retry cannot bill twice. Send `stream=true` for the stream. It never runs as a background job, matching the backend.
- **Docs topics.** `errors`: the fast free 503 with `Retry-After: 5` on saturation and on a request out of time, the 54 s envelope, nothing-matching answers as 200 with `data.empty_reason` at 0 credits, `no_captions` vs `video_gone` vs `video_too_long`. `pagination`: the walk's `oldest_published_at`, `newest_published_at`, `gaps`, `end_reason: "source_depth"`, `rows_dropped_by_relevance`, `page_error` with a resume cursor, the 50-page default under `max_credits` or `max_items`, and lanes that do not walk. `credits`: the `pages` lever, composites' partial-answer refund, `premium_credits` and `walk_request_id` on every page of a walk. `judgments`: `retry_after_seconds`. `idempotency`: `prism/answers` replays.
- The held-out ranking fixture accepts `github/repo/star-history` beside `github/repo` for "github repo stars".
- **The sample gate accepts the corpus redactor's numeric pseudonym** (`990000` plus 8 digits, type-preserving on purpose), and only that band, as a placeholder for a person's id. Five samples ship again: `twitter/tweet/quotes`, `gab/search/posts`, `instagram/comment/likers`, `weibo/search/users` and `linkedin/company/affiliated-pages`. 15 still fail for other reasons and ship without a sample (`--exclude-flagged`): `booking/hotel/reviews`, `gab/user/posts`, `goodreads/quotes`, `instagram/reels/trending`, `linkedin/company/people`, `linkedin/search/people`, `prism/adverse-screen`, `prism/comment-lookup`, `prism/creator-vet`, `prism/crisis-postmortem`, `prism/leads`, `producthunt/product/comments`, `telegram/search`, `tiktok/search/mentions` and `weibo/search`.
- **A `post.ext.mentions` entry that the row's kept post text shows is post content.** The gate passes a mention that appears, case-insensitively and as a whole handle, as an @handle in the same row's `post.content.text` (the corpus keeps the subject's own public post, so "RT @handle: ..." already names it), and still flags any other. `twitter/user/tweets` and `facebook/profile/posts` keep their samples after the batch-2 captures, and `kwai/post` ships one again.
- `algolia` joins the supplier-token list, and the Hacker News platform description and endpoint text no longer name their search provider.
- **Two joins on the same sibling are both held.** The local quote drops a requested `include=` lane only when a wider lane on a different sibling answers it (`creator` covers `country`). `instagram/search/reels` `include=counts,engagement` reads `post/stats` for both and the API holds 1 + 30 + 30 = 61, so the quote is 61, not 31, and the 129-credit band is explained exactly.
- **Prices stated in words are quoted exactly.** Two levers the registry states in its text and not as join lanes are read from that text (`src/value-prices.ts`): a value that sets the page price (`sort=likes` on `twitter/tweet/replies`: 2 a page, 6 with `label=spam`) and a fixed `include=` add-on (`segments` and `description` on the transcripts; `stats` on `instagram/profile/reels`, whose 18-credit band, 1 + 12 + 1 + 4, is now explained, so `include=stats` quotes 2 where it quoted the ceiling). `sort` is listed among the price-driving parameters there.
- **Three more samples are held back.** The `twitter/list/followers`, `community/members` and `community/moderators` captures carry real account handles the gate flags, so those three ship without a sample, beside the 15 above (18 in all; 659 ship).
- Docs counts: 820 endpoints (537 ladder, 77 flat of which 29 free, 206 metered).

Upgrade-log cursor: API-444 (open: API-027 held, API-063 decide, API-074 held). Registry fingerprint `7ae238a672d167c1d9b41e01b19992ac5e988b23433fe43ee17d4ec209af9fa4`.

### Added (store listings)

- **One address per store listing** (`POST /mcp/<listing>`, 24 slugs in `src/listings.ts`: `claude-directory`, `cursor-marketplace`, `registry`, `connect-page`, `docs`, `site` and the rest). Each serves the same seven tools as `/mcp`, has its own OAuth resource with metadata at `/.well-known/oauth-protected-resource/mcp/<listing>` and its own 401 challenge, and forwards `X-SocialCrawl-Client: mcp:<listing>` on every API call, so the accounts each store brings can be counted. `/chatgpt` sends `mcp:chatgpt`. An unknown slug serves the same tools but is unlabelled and has no OAuth resource of its own: its 401 points to `/mcp`'s resource, so a client that follows the challenge signs in for `/mcp` and that token works on the slug. A client that asks for the slug's own address as the resource is refused by the authorization server (`invalid_target`), because only the 24 listed addresses are issued as audiences. `/mcp` itself is unchanged and unlabelled.
- **The Official MCP Registry entry points at its own listing** (`server.json`): the remote is `https://mcp.socialcrawl.dev/mcp/registry`, the description is the store one-liner cut to the Registry's 100 characters ("Read public posts, comments, profiles and transcripts across social platforms, from one sign-in."), the repository is `github.com/socialcrawl/mcp`, the entry is named `io.github.socialcrawl/socialcrawl` (and so is the npm package's `mcpName`, which the Registry checks against it), with the old `io.github.RidioDevelopment/socialcrawl` entry kept until the new one is live, and the API key header stays as an optional alternative to the OAuth sign-in. The release workflow publishes the entry only when GitHub's sign-in can publish its name (`io.github.<repository owner>/`), and otherwise says in the run summary that it needs a manual publish, instead of failing after npm has published.
- **`save_tiktok_post_media` and `save_instagram_post_media` on `/chatgpt`.** They keep hosted copies of a post's media (`download_media=true`) and are marked as writes (`readOnlyHint: false`, not destructive, manage scope).

### Fixed

- **/chatgpt tool text passes OpenAI's tool scan of 30/11/2026.** Read-only tools no longer take `seen`, `retention_days` or `new_run`, and no read says it carries on in the background. Descriptions name other tools by tool name, not API path. Comparisons, "every/any/complete" titles, arrows and conflicting prices are rewritten (`src/chatgpt-text.ts`), and eight tests hold these rules for every tool, so a new endpoint cannot bring one back. `/mcp` is unchanged.
- **No `/chatgpt` tool marked read-only can write anything** (OpenAI tool scan, 28/11/2026). `get_tiktok_post` and `get_instagram_post` no longer take `download_media`; the save tools above do that. `get_prism_discover` and `get_prism_creators` no longer take `async` and always send `async=false`, so they never carry on in the background; their descriptions point to `run_prism_discover` and `run_prism_creators` for a run too big for one call.
- **`/chatgpt` titles are at most 60 characters and never end in "…".** 82 long summaries have written titles in `TOOL_TITLES`, and a test fails when a new summary over 60 characters arrives without one.
- **Open-ended metered costs read as a floor.** "Costs 0 to 10000000 credits per call" is now "Costs from 0 credits per call, depending on how much it returns. Set max_credits to cap it." (any ceiling of 10,000 or more).

## [2.4.0] - 2026-11-28

Adds a second hosted address for the ChatGPT plugin directory. `/mcp`, the npm package and every existing tool are unchanged.

### Added

- **`https://mcp.socialcrawl.dev/chatgpt`, one tool per endpoint.** The ChatGPT plugin directory requires every operation the model can call to be its own tool (plugin guidelines 6.2b), so the discovery tool plus generic executor that `/mcp` offers is refused there. This address turns each bundled endpoint into its own tool (`get_tiktok_profile`, `search_reddit_comments`, `create_web_monitors` and so on, 801 in all) plus `get_account_balance`. Each tool has typed arguments, a description that states its credit cost, and explicit `readOnlyHint`, `destructiveHint` and `openWorldHint`. Calls run through the same request path as `socialcrawl_request`, so validation, quotes, the confirmation threshold and billing are identical. A call quoted above the threshold returns unbilled and asks for `confirm_spend: true`. Following the directory's rules on selling credits and on minimal data, results on this address carry no checkout, top-up or set-up links and no request or trace ids, and an out-of-credits answer points to `https://www.socialcrawl.dev/pricing`. `POST prism/jobs` is left out, because it runs any endpoint by name.
- **Its own OAuth resource.** `/.well-known/oauth-protected-resource/chatgpt` names `https://mcp.socialcrawl.dev/chatgpt` as the resource, and tokens are checked against that audience, so a token minted for `/mcp` is refused on `/chatgpt` and the reverse. Tools are listed anonymously; any tool call without an account gets the 401 that starts sign-in. New env var `SOCIALCRAWL_OAUTH_CHATGPT_RESOURCE` (default `https://mcp.socialcrawl.dev/chatgpt`).
- `src/__tests__/fixtures/mcp-surface-golden.json` pins every `/mcp` tool name, argument, required field and annotation as of 28/11/2026, so a breaking change to `/mcp` fails the suite.
- `GET /.well-known/openai-apps-challenge` serves the OpenAI Apps domain-verification token as plain text, for the ChatGPT plugin listing.

### Changed

- The shared limiters and the 405 answers for GET and DELETE cover `/chatgpt` as well as `/mcp`.
- OAuth sign-in is live on the hosted server since 27/11/2026. The README, `docs/GETTING-STARTED.md`, `docs/REMOTE-STREAMABLE-HTTP.md` and the registry entry's header description now say a client can sign in instead of sending a key.

## [2.3.0] - 2026-11-23

Re-synced with the backend registry: 75/733 → **95 platforms / 802 endpoints** (UPGRADE-LOG API-106 to API-230). Review history on Google Maps and Yelp, bulk review jobs, stored discover lists, the monitors cap and digest, and the client tag sit outside the registry, so they were written by hand from the route code.

### Added

- **71 endpoints and 20 platforms.**
  - **New platforms:** Zillow, Redfin, Realtor.com, Apartments.com, Homes.com, Apple Maps, Yahoo, Yandex, Baidu, Wikipedia, Stack Overflow, npm, PyPI, Steam, SoundCloud, IKEA, Kroger, Sprouts, Best Buy and idealo.
  - **Google:** Maps reviews (`google/business/reviews`, up to 1,000 deep) and an async review history up to 10,000 reviews, contributor reviews, popular times, photos, menu, Images, Patents, AI Overview and autocomplete.
  - **Jobs:** company boards on Greenhouse, Lever, Ashby and Workday, Google Jobs and Levels.fyi.
  - **Reviews at scale:** `POST yelp/business/reviews/history` and `POST prism/reviews/bulk` (up to 20,000 Yelp, Tripadvisor, App Store or Google Play items in one job).
  - **Other new endpoints:** `facebook/group/events`, `telegram/post/comments`, `github/search/repos`, `youtube/channel/search` and `channel/podcasts`, `bing/images` and Bing Shopping, `booking/hotel/rooms`, `amazon/search/suggestions`, `hackernews/stories`, `pinterest/profile`, `spotify/playlist`, `bluesky/user/followers`, `google_play/books/search` and `movies/search`, `naver/ai-overview`.
- **New and changed params** on 26 endpoints, among them `threads/search` `coverage=full`, `yelp/business/reviews` `limit`/`sort`/`rating`/`language`/`query`/`not_recommended`, `tiktok/ads/top` `include=total`, `g2/reviews` `depth`, `trustpilot/reviews` `url`, `airbnb/search` filters, Indeed filters, `yelp/search` `bbox`, `youtube/search` `features`, `web/scrape` `accept_language`, and `relevant_to` on `reddit/search/comments`, `naver/kin/search` and `naver/brief`.
- **`socialcrawl_manage` area `review_history`:**
  - `get` now polls Google Maps (`platform: "google"`) and Yelp (`platform: "yelp"`) jobs as well as Trustpilot and Tripadvisor.
  - Yelp pages are read while the job runs and follow `next_offset`.
  - A settled page reports `credits_charged` from `data.job`.
  - New `bulk_get` and `bulk_cancel` actions for `prism/reviews/bulk` jobs.
- **`socialcrawl_manage` area `discover`:** `input_list`, `input_append` and `input_delete` for stored author and exclude lists (API-112, API-113). All free.
- **Monitors:**
  - `max_credits_per_month` and `email_digest` on create.
  - New `update` action, which PATCHes the cap (`null` removes it) or the digest. `pause` and `resume` can carry both.
  - `shape=rows` on `export`.
- **Client tag (API-210):**
  - `SOCIALCRAWL_CLIENT_TAG` (stdio), or the caller's own `x-client-tag` header (HTTP), is sent on every call, so this server's charges can be read per tag.
  - `socialcrawl_account` gains `tag` on transactions and takes any mix of `api_key`, `day`, `endpoint`, `tag` in `group_by`.
- **The estimate shows both figures (API-205):** `hold` (the most a call can bill) and `upfront_hold` (what is deducted when it starts), with the API's `quote_basis`.

### Changed

- **Prices that moved:**
  - `include=exact_counts`, `include=account` and `include=availability` are +1, were +2: `tiktok/profile`, `tiktok/post` and `youtube/video` are 1–2, and the TikTok video lists hold page + 10 (1–11 or 1–15).
  - `yelp/business/reviews` is 1 credit a page (1–5), was 5–9.
  - `facebook/profile` `include=details` costs no extra credit.
  - Wider bands: `threads/search` 1–178 (`coverage=full`, 3 credits a post), `tiktok/ads/top` 10–400 (`include=total`), `instagram/search/hashtag` 1–61 (`include=engagement`), `g2/reviews` 5–54, and the Tripadvisor review lanes 1–11.
  - Newly metered: `reddit/search/comments` 1–5, `naver/kin/search` 1–5, `youtube/channel/community-posts` 1–2.
- **Free joins are described as free.** `facebook/profile include=details`, `linkedin/company include=related` and `google/ad include=first_shown` no longer read "0cr per row … held up front". On a mixed endpoint (`linkedin/company`) the paid lane's rate is no longer applied to the free one.
- **Docs topics:**
  - `errors` adds free answers for wrong input (age-restricted pages, wrong link types, bad date pairs), expired cursors, `breaker_open`, `site_not_supported` and `url_unreachable`, `Retry-After: 30` on 504s and rate-limited Reddit, `error.details` on 429, and the monitors and jobs error envelope.
  - `pagination` adds how a search that has run out ends (`has_more: false` at 0 credits after a repeated empty cursor; 10 minutes on Facebook post search), sort-bound and portable cursors, and the walk params at their real bounds (`max_pages` 1–50, `max_items`, `max_credits`).
  - `batch-jobs` adds GET endpoints as jobs (up to 1,000 items), walks that resume inside a job (`data.walk.resumes`, `walk_incomplete`) and `credits_max` at the walk ceiling.
  - `response-schema` adds `computed.country` on every comment, `comments_disabled`, and `empty_reason_note`.
  - `credits` adds the client tag. `pricing` explains `hold`, `upfront_hold`, `quote_basis` and `credits_ceiling`.
  - `discover-runs` covers four review-history platforms, bulk reviews and stored lists, and says runs are kept 30 days.
  - `monitors` covers the cap, the digest, `paused_because`, the quote's `monthly_cap`/`runs_until_cap`/`would_be_refused`, `shape=rows`, and the per-monitor minute of the hour.
- **OAuth for claude.ai connectors turns on with one value.**
  - Setting `SOCIALCRAWL_OAUTH_KEY_LOOKUP_SECRET` switches the resource-server mode on. The issuer, JWKS and key-lookup URLs default to production, and the key header keeps working.
  - `SOCIALCRAWL_OAUTH=1` alone, without the secret, fails at boot and names the secret.
- **Trimmed duplicated tool-description prose** to keep `tools/list` under its 5,000-token budget.

### Removed

- `tripadvisor/cruises` (cruise ship search, withdrawn) and `yelp/search/suggestions` (withdrawn). The generator no longer bundles samples for endpoints the registry dropped.

### Held, not published

- **API-074 `include=contacts`** is still held (legal gate open); `src/held-surfaces.ts` strips it.
- **API-063 `/v1/listening/streams`** still has no MCP surface (owner decision; the skill publishes it).

### Notes

- The same 20 corpus samples still fail the sample gate and ship without a sample (`--exclude-flagged`); the redactor backlog is unchanged since 2.2.0.
- The registry entry for `POST prism/reviews/bulk` lacks `include=business_full` and `country`, which the route accepts. That is a backend registry gap.

Upgrade-log cursor: API-230 (open: API-027 held, API-063 decide, API-074 held). Registry fingerprint `270ffedde607a5bc95116cff6dc5db7f305609990af355fbb0787c9c6299a295`.

## [2.2.0] - 2026-11-08

Re-synced with the backend registry: 69/675 → **75 platforms / 733 endpoints** (UPGRADE-LOG API-048 to API-105). The universal-search runs, creator runs, async GET jobs and the notifications inbox sit outside the registry, so they were written by hand from the route code.

### Added

- **58 endpoints and six platforms.**
  - **New platforms:** Weibo (8), Goodreads (10), Airbnb (4), Booking.com (3), Bing (4), DuckDuckGo (7).
  - **Product Hunt:** leaderboards back to 2013, product, launch comments, topic.
  - **LinkedIn:** skill endorsers, seven profile sections (languages, projects, patents, organizations, courses, test scores, featured), and `company/bulk` (up to 25 companies).
  - **Other new endpoints:** `twitter/profile/about`, `instagram/trending/searches`, Facebook and Google Ad Library advertiser profiles, `polymarket/search`, `POST prism/post-comments` (up to 25 post URLs), `GET`/`POST prism/creators`, and `POST search/everywhere` for lists and watches.
- **New and changed params.**
  - The row-walk params `max_items`, `max_pages` and `max_credits` now appear on about 200 lists.
  - `include=exact_counts` on `tiktok/post` and 11 TikTok lists, `include=account` on `tiktok/profile`, and `include=availability` on `youtube/video`.
  - Universal search gains its whole URel0–URel4 parameter set: date windows, platforms, languages, country, `depth`, `label`, and comment and author follow-ups.
  - Ad Library filters on Facebook and TikTok, `linkedin/search/posts` mention filters, and `reddit/search` `limit` up to 1,000.
- **`socialcrawl_manage` area `search_runs`.**
  - Universal-search runs: `run_list`, `run_get` (long-poll), `run_export`, `run_legs`, `run_cancel`, `run_resume`, and `run_more` (20 credits per search; `dry_run` quotes it).
  - `run_include` fetches comments, authors or body for chosen rows; `dry_run` quotes it.
  - Watches: `watch_list`, `watch_get`, `watch_pause`, `watch_resume`, `watch_delete`.
  - `follow` for `data.next.*` links.
- **`socialcrawl_manage` area `creator_runs`.** The same run actions for `prism/creators`, plus `run_save`, which stores the creators as author lists (free) and returns a ready `data.next.follow` schedule.
- **Any GET as a background job (API-071).**
  - `params: { async: "true" }` returns a `bj_` job, and the poll hint points at the free `prism/jobs/{job_id}`.
  - Before, a job from a non-prism GET was told to poll `<platform>/jobs/{id}`, a route that does not exist.
  - Any other `async` value is refused locally, free.
- **`socialcrawl_account` view `notifications`.** The account inbox (`unread`, `kind`, `limit`, `cursor`), 0 credits.
- **New docs topic `search-runs`.**
  - `batch-jobs` now covers async GETs.
  - `pagination` covers `next_page_credits` and `typical_page_size`.
  - `errors` covers renamed common params, feed-path aliases and the free 400 on single-source lanes.
  - `response-schema` covers `format=raw` without the source's billing fields.

### Changed

- **Common param names are reported truthfully (API-051).**
  - The API now renames `sort`, `country`, `limit` and a dated `since`/`until`, plus their sibling spellings, onto the endpoint's own name.
  - The request note now says "`sort` is sent as `sort_by`" where it used to say "dropped". The backend's alias tables are ported in `src/param-aliases.ts`.
- **Feed-path aliases resolve.** `tiktok/profile/posts` (and 13 more) and `x/…` call the real endpoint and say which one.
- **`socialcrawl_collect` budgets the next page at the API's own `pagination.next_page_credits`** when the API sends it, so a walk stops before a page it cannot afford, not after.
- **Unasked joins no longer inflate a quote.**
  - When an endpoint's charge depends on more than its joins and judgments, the band's ceiling now drops the joins the call does not send (`tiktok/search` at `limit=120`: 42, not 62).
  - When the band is nothing but joins and judgments, the quote is exact: `tiktok/profile` with only a handle is 1, not 3.
- **Prices that moved:**
  - Ladder to metered: `tiktok/profile` 1–3, `tiktok/post` 1–3, `youtube/video` 1–3, `linkedin/company` 5–8, `facebook/post` 1–2, `tiktok/trending` 5–25, and seven TikTok video lists 1–21.
  - Wider bands: `tiktok/search` 1–62, `tiktok/profile/videos` 1–25, `reddit/search` 1–48, `facebook/search/hashtag` 0–9.
  - Cheaper: `instagram/search/hashtag` 1–31 (was 5–35).
- **The hydration docs group identical lanes** (TikTok's eleven `exact_counts` lists) so the topic stays one page.

### Fixed

- **Lanes that join an internal lookup** (`tiktok/profile include=account`, `youtube/video include=availability`) no longer point agents at a `/v1/…` path that does not exist.

### Held, not published

- **API-074 `include=contacts`** (the contact walk with `roles`, `min_confidence` and `max_duration`, on 8 profile endpoints) is in the registry but held: its legal gate is open and it has not been announced. `src/held-surfaces.ts` strips it at generation, and `held-surfaces.test.ts` guards it. Delete the entry to publish it.
- **API-063 `/v1/listening/streams`** has no MCP surface (owner decision).

### Notes

- 20 sample responses in the codebase corpus fail the sample gate, so they were left out of the bundle (`--exclude-flagged`). Their endpoints still work; they just ship without a sample. The corpus redactor needs fixing for: `booking/hotel/reviews`, `gab/search/posts`, `gab/user/posts`, `goodreads/quotes`, `instagram/comment/likers`, `instagram/reels/trending`, `kwai/post`, `linkedin/company/affiliated-pages`, `linkedin/company/people`, `linkedin/search/people`, `prism/adverse-screen`, `prism/comment-lookup`, `prism/creator-vet`, `prism/crisis-postmortem`, `prism/leads`, `producthunt/product/comments`, `telegram/search`, `tiktok/search/mentions`, `weibo/search/users` and `weibo/search`.

Upgrade-log cursor: API-105 (open: API-027 held, API-063 decide, API-074 held). Registry fingerprint `e1eecd2aeb103cf5b19dfe45db80fa3e26fe61dc44240813d0e1e5051abd7c62`.

## [2.1.0] - 2026-10-24

Re-synced with the committed backend registry: 68/646 → **69 platforms / 675 endpoints**. This release also adds the background-work and account surfaces the MCP could not reach, and puts a floor under client timeouts.

### Added

- **29 endpoints and the Gab platform.**
  - **Gab:** profiles, timelines, posts, comment threads, search.
  - **Instagram:** `profile/country`, `hashtag`, `location`, `comment/likers`, `search/mentions`.
  - **Naver local marketing:** `place/rank`, `place/search`, `place`, `place/reviews`, `blog`, `blog/posts`.
  - **Prism:** `discover` (GET and POST, capped by `max_credits`), `discover/inputs`, `profile/comments`.
  - **Mention and hashtag search** on X, Facebook and TikTok.
  - **Single endpoints:** `telegram/search`, `youtube/video/related`, `google/business/search`, `utility/ai-detection` (1 credit).
  - **Platform blurbs** updated for every platform that grew.
- **`socialcrawl_manage` area `discover`.** Discover runs (`run_list`, `run_get` with long-poll, `run_export`, `run_legs`, `run_cancel`, `run_resume`, `run_more`), schedules (`schedule_list`, `schedule_get`, `schedule_pause`, `schedule_resume`, `schedule_delete`), and a guarded `follow` for `data.next.*` links (configured base URL and free reads only).
- **`socialcrawl_manage` area `review_history`.** Polls an async review-history job (Trustpilot, Tripadvisor).
- **`socialcrawl_manage` area `events`.**
  - The account event feed: `feed` with long-poll, and consumer `ack`.
  - Webhook endpoints: `endpoint_create` (the secret is shown once), `endpoint_list`, `endpoint_get`, `endpoint_update`, `endpoint_delete`, `endpoint_rotate_secret`, `endpoint_test`, `endpoint_attempts`.
- **`socialcrawl_account` view `usage`.** Credits and requests per API key per day (`GET /v1/credits/usage`, up to 92 days).
- **Monitors:**
  - An `export` action (CSV/NDJSON).
  - `track` checks, `webhook_format` (full|rows), `webhook_rows` (all|new), and the `rows_new` alert rules.
  - `include=result|numbers` on runs, and a `row` filter on the timeseries.
- **Cohorts:** optional topic matching (`match`, `topics`). Newly added on the backend and subject to availability.
- **New docs topics:** `pricing-rules`, `discover-runs`, `events`.
- **Requests send `User-Agent: socialcrawl-mcp/<version>`**, so the API's usage analytics can tell MCP traffic apart.

### Changed

- **Client timeouts have a 60s floor.** The rule is `max(60s, recommended_timeout_s + 5s)`, capped at 120s.
  - Before, the default was 30s, and an endpoint's measured p99 was used as the deadline itself: `tiktok/profile` got 21s and the streaming `prism/answers` got 38s.
  - The API hard-kills at 60s and still bills a call the client abandoned, so giving up earlier only paid for an unseen answer.
- **The full metered rules moved from the `pricing` topic to `pricing-rules`.** The pricing reference stays within its page budget (2 pages each).
- **Overlapping row joins are quoted once.** `instagram/search/reels` `include=creator,country` is priced as `creator` alone (61, not 91), matching the backend: the creator card already carries the country.

### Fixed

- **`npm run generate:data` on Windows.** The recipe export spawned the `node_modules/.bin/tsx` shell shim (ENOENT), and a backend startup notice printed on stdout broke the JSON parse.
- **GETTING-STARTED and HOW-IT-WORKS** were still on the 67/631 counts and the 30s timeout.
- **The cohorts docs had Twitter's paging backwards:** Twitter pages; LinkedIn, Bluesky, Threads and Twitch are one fixed page.

### Changed (OAuth preview, unreleased since 2.0.2)

- **OAuth preview: lazy sign-in.** With `SOCIALCRAWL_OAUTH=1`, an anonymous caller keeps `initialize`, `tools/list` and the free discovery tools (`find`, `endpoint`, `estimate`); only a `tools/call` that needs an account (`account`, `request`, `collect`, `manage`, an unknown tool, or a body that is not parsed JSON) gets the HTTP 401 challenge. Before, every anonymous request got the 401, so the free tools stopped working the moment OAuth was on. The 401 is sent before the SDK runs because clients such as Claude start sign-in only on an HTTP 401, never on a tool error inside a 200, which is why a keyless paid call used to end at "No API key configured" with no way to sign in. Allow-list: `ANONYMOUS_TOOLS` in `src/oauth/scopes.ts`.
- **OAuth preview: stricter access tokens.** A JWT must carry header `typ: at+jwt` (RFC 9068), so another JWT the authorization server signs with the same key (a Better Auth session JWT) is refused, and a DPoP-bound token (`cnf` claim) is refused because proofs are not checked.

Upgrade-log cursor: API-047 (open: API-027 held, API-044 decide). Registry fingerprint `1e09ca1013553f6cda46fd44a0d7db6d893f63915ea4d23c6a397d54906c1476`.

## [2.0.2] - 2026-10-07

### Fixed

- **The monitor suggestion no longer over-triggers.** `socialcrawl_find` reads schedule and alert words (alert, notify, monitor, watch, schedule, whenever, daily/weekly/hourly, every day/week/hour, track ... over time, when ... posts/changes) on the task's words only, with URLs and @handles taken out. A YouTube `watch?v=` URL had made "get views and likes for each of these posts" lead with a monitors pointer.
- **Batch calls carry the task's URLs and handles.** For a batch POST endpoint, the suggested call fills the list param from every URL and @handle in the task, shaped like the param's registry example: `body.urls` for `prism/post-stats`, `body.items` as `{ platform, handle }` for `prism/profiles` (platforms the task names), `{ <..._url> }` items for URL lists. It was `body: {}` or one URL.
- **"Most recent" tasks.** When a task says newest, most recent or latest, the suggested params carry the endpoint's own newest-first sort value (read from its `sort` enum) and, where the endpoint has `scan_pages`, enough pages for the count asked (e.g. `tiktok/post/comments`: `sort=recent`, `scan_pages=3` for 100).
- **Monitors document `track`.** `socialcrawl_endpoint id=monitors` documents `track` (`metrics` as `items[].<numeric path>`, `row_key`, `max_rows`), that `rows_new` requires it, and the whole new-items pattern; `webhook_url` is optional with `track`. The manage description says rows_new alerts need track, and find's monitor suggestion says to keep `track` and `alert_rules` together.


## [2.0.1] - 2026-10-04

### Fixed

- **One freshness answer.** `socialcrawl_account` view `freshness` and the one-line "catalogue is behind" note on tool results now use the same check (`checkFreshness` in `src/freshness.ts`): the live registry fingerprint first, the platform and endpoint counts only when no fingerprint is published. Before, the account view compared counts while the note compared fingerprints, and the note's answer was kept for the life of the process, so a long-running (hosted) server that started before an API redeploy kept saying "behind" while the account view said "up to date". An answer now stands for 10 minutes. The account view shows both fingerprints and what it compared.
- **No 1.x names in 2.0 text.** The freshness view names `socialcrawl_endpoint` (not `action: "endpoint"`); `socialcrawl_estimate`'s overview and platform tables point at `socialcrawl_estimate` / `socialcrawl_endpoint` instead of the 1.x pricing tool's `action: ...` arguments; the judgments and overview docs topics no longer point at 1.x arguments.


## [2.0.0]

### Fixed: first-run friction from a fresh-agent trial

- **One argument shape everywhere.** `socialcrawl_request`, `collect`, `estimate` (and its `plan[]`) and `endpoint` each take an endpoint as `id: "platform/resource"`, `platform` + `resource`, or `path: "/v1/platform/resource"`. `fields` takes a comma string or an array; an array given as `estimate.calls` is read as the plan. One shared preprocessor does it (`src/schemas/normalize.ts`); the advertised schemas are unchanged, and an unknown key is refused with the key to use instead.
- **`socialcrawl_find` returns ready calls.** The API's `params_filled` is in each Call example (in `body` for a POST endpoint), every result carries a ready `socialcrawl_estimate` call, and a monitoring task ("alert when ... posts", "notify me when this page changes", "every week") also gets a `socialcrawl_manage` pointer: a recipe monitor or a web change monitor, with the cadence and a `dry_run: true` call.
- **`socialcrawl_manage` `dry_run: true`** validates and quotes monitors/cohorts create and web `monitor_create`/`monitor_update` via `?dry_run=1`. Anything the API creates anyway is deleted at once and the call is refused.
- **Stored results readable through a tool.** `socialcrawl_collect` with `result_id` (+ `offset`, `limit`, `format`) reads a stored walk or request body, free. Results up to 200 rows and 60 KB come back whole from collect and request; long cursors are shortened in the text (full value in structuredContent).
- **The cost guard prices the exact request.** A POST endpoint called with `params` and no `body` has them moved to `body` (with a warning), and the confirmation threshold is checked against the API's quote for that exact call, not the endpoint's ceiling.
- **Estimates never return a null max.** The "per-page price not proven" notes fold into one walk caveat on top of the one-call quote.
- **Round 2.** A single-object endpoint's main object (the contract's `rows_at`, e.g. `data.quote`) is never omitted to fit; its arrays and long strings are trimmed instead, with a note. Top-level endpoint params on `socialcrawl_request` (`limit`, `url`, ...) move into params with a warning. `socialcrawl_account` takes `action` for `view` and `ledger`/`history` for `transactions`. Stored-result notes say "read it in this session with result_id"; collect inlines rows whenever they fit in the requested format (CSV is checked as CSV). The monitor suggestion for "alert when ... posts a new video" is a complete tracking monitor: `track`, the guide's `rows_new` rule, `suppress_webhook_unless_alert`, a `webhook_url` placeholder, `dry_run: true`; `socialcrawl_manage` monitors create now accepts `track`.
- README: no hard-coded platform or endpoint counts, a working `claude mcp add ... -e SOCIALCRAWL_API_KEY=...` install line, and Install first.

### Added: resources, templates, completions and prompts (MCP-05)

- 7 static resources: `socialcrawl://guide` (the skill body), `recipes` (JSON with typed inputs and computed cost), `pricing`, `errors`, `llms`, `quickstart`, `capabilities`.
- Resource templates: `platform/{platform}` (endpoint table), `endpoint/{platform}/{+resource}` (the same contract text as `socialcrawl_endpoint`), `schema/{archetype}`, `example/{platform}/{+resource}` (redacted two-row sample, 448 endpoints) and the existing `results/{request_id}`.
- Completions for `platform`, `resource` (for the platform already chosen) and `archetype`.
- 41 prompts: every recipe with up to three inputs (`brand_listening`, `bulk_url_stats`, ...) plus `creator_discovery`, `competitor_monitor`, `compare_reviews` and `comment_export`. Each expands into the recipe's calls with your values filled in, the computed cost and the pitfalls.
- `npm run generate:data` also writes `src/data/{recipes,guide,examples}.ts` from the sibling codebase (`packages/social-api/scripts/export-recipes.ts`, the skill's `SKILL.md` and `errors.md`, `src/docs/examples/`). Adds about 1.9 MB to `dist/`, nearly all of it samples.
- OAuth: `resources/*`, `prompts/*` and `completion/complete` need only a valid token (only `tools/call` is scope-gated).

### Breaking: seven tools instead of eleven (MCP-04)

The tool surface is consolidated so an agent can route fast: `tools/list` drops from about 12,800 tokens (11 tools) to about 4,750 (7 tools, chars / 4). Set `SOCIALCRAWL_LEGACY_TOOLS=1` to also register the nine retired names as thin wrappers over the same modules, for this major version.

| 1.x tool | 2.0 tool |
|----------|----------|
| `socialcrawl_list_platforms` | `socialcrawl_find` with no arguments |
| `socialcrawl_list_endpoints` (`platform`) | `socialcrawl_find` with `platform`; `socialcrawl_endpoint` with the platform slug |
| `socialcrawl_list_endpoints` (`search`) | `socialcrawl_find` with `task` |
| `socialcrawl_pricing` (`action: "endpoint"`) | `socialcrawl_estimate` with `id: "platform/resource"`, `params`, `calls` |
| `socialcrawl_pricing` (`overview` / `platform`) | `socialcrawl_estimate` with no `id` / a platform slug as `id` |
| `socialcrawl_pricing` (`hydration` / `judgments`) | `socialcrawl_endpoint` with `id: "hydration"` / `"judgments"` |
| `socialcrawl_discover` (`endpoint`) | `socialcrawl_endpoint` |
| `socialcrawl_discover` (`catalog`, `plan`) | `socialcrawl_find`; `socialcrawl_estimate` with `plan` |
| `socialcrawl_discover` (`freshness`, `status`) | `socialcrawl_account` with `view: "freshness"` / `"status"` |
| `socialcrawl_discover` (`quickstart`, `capabilities`, `llms`) | legacy flag only; now also resources `socialcrawl://quickstart`, `socialcrawl://capabilities`, `socialcrawl://llms` |
| `socialcrawl_list_endpoints` filters `method`, `maxCost`, `hydrating`, `detail` | legacy flag only; `socialcrawl_find` ranks by task, `socialcrawl_endpoint` shows one contract |
| `socialcrawl_pricing` `list` (rank/filter endpoints by price) | legacy flag only; the `pricing` topic (`socialcrawl_endpoint` `id: "pricing"`) has the full tables |
| `socialcrawl_get_docs` | `socialcrawl_endpoint` with the topic as `id` (and `page`) |
| `socialcrawl_check_balance` | `socialcrawl_account` (`requestId` is now `request_id`) |
| `socialcrawl_monitors` | `socialcrawl_manage` with `area: "monitors"` (fields in `input`, monitor id in `id`) |
| `socialcrawl_web` | `socialcrawl_manage` with `area: "web"` (`input` and `id` as before) |
| `socialcrawl_cohorts` | `socialcrawl_manage` with `area: "cohorts"` (`id` is the cohort id, or the query id for `query_*`) |
| `socialcrawl_request`, `socialcrawl_collect` | unchanged names; `platform` is a plain string (the 67-value enum is gone) with a did-you-mean |

Job poll hints (`structuredContent.job.poll`): a Prism job names `socialcrawl_request` (`GET prism/jobs/{job_id}`, callable with the spend scope alone); a web job names `socialcrawl_manage` (`area: "web"`, action `job_get`). OAuth scopes: `find`, `endpoint`, `estimate`, `account` need `socialcrawl:read`; `request` and `collect` need `spend`; `manage` needs `spend` + `manage`. The 1.x names keep their 1.x scopes.

### Changed (review fixes)

- **`fields` paths are root-qualified** (identity is kept under every row root, as the API does, and a path that matches nothing is named in a warning even when the others match), as `socialcrawl_endpoint` lists them (`post.id,post.content.text,post.engagement.*`, `comment.text,comment.engagement.likes`); the tool descriptions, instructions and Getting Started say so. Local projection always keeps identity (`id`, `url`, and `<root>.id` / `<root>.url`), never re-projects rows the API already projected (rows holding only the requested roots plus identity), and warns, naming the row root, when the paths match nothing. A path that names a key keeps its whole subtree even when a child of it is also named.
- **CSV and summary read canonical rooted rows.** The leading CSV columns are taken under the row's root (`comment.id`, `comment.url`, `comment.text`, `comment.author.username`, `comment.published_at`, then `comment.engagement.*`); `format=summary` computes engagement stats on `<root>.engagement.*`.
- **Contracts say how much is known about the fields.** `outputs.source` (`field_map`, `inferred_sample`, `unknown`) is in the structured contract; an unknown field list reads "Fields not published yet — see the sample response (`socialcrawl://example/<platform>/<resource>`) or call it once with a small limit"; an inferred one says "inferred from a sample".
- **Live contract.** `socialcrawl_endpoint` reads the Phase-1 contract at `data.contract` (`purpose`, `outputs`, `cost`, `paging`, `latency_ms` with `recommended_timeout_s`, `next` with `to` / `bind`, `freshness`) as well as the older top-level `credits` / `links`. Bundled and live paging share one schema (`style`, `page_size`, `page_size_max`, `max_pages`, `per_n_items`, `cursor_param`, `limit_param`, `note`); next steps are `{ id, why, bind? }`. Malformed blocks and rows are skipped, never thrown on.
- **Ranking.** A named platform's endpoints now come before cross-platform hits (precedence, not a boost); a mistyped platform name is recognised (edit distance 1-2, same first letter, only for words the catalogue does not know: "tiktk", "instagarm"); `android` / `play store` name Google Play, `iphone` / `ios` the App Store, `maps` Google (business), `trends` Google Trends; a named family member beats its parent (`google_trends` over `google`, TikTok Shop over TikTok), and a soft alias yields to a platform named outright; "who <verb>ed" looks for the people who did it (retweeters, likers); collection words (feed, history, ...) ask for a list and detail words (details, info) for the single object; -ing / -ed folding; `tweet` / `tweets` and `stock` / `ticker` name Twitter / Finance while staying search words; `r/<name>` names Reddit and fills `subreddit`; generic verbs (search, find, ...) count little outside the id, and "search" / "mentioning" prefer a `.../search` endpoint; plural or "list" queries prefer list endpoints; batch-by-id POSTs only when asked. New held-out fixture `src/search/__fixtures__/rank-heldout.json` (45 phrasings): top-1 95.6%, top-3 100%; the 50 original cases still pass.
- **Discovery routes.** When `/v1/utility/{find,resolve,plan,endpoint,estimate}` is not deployed (the router's 404 `ENDPOINT_NOT_FOUND` naming that route's own path), the route is skipped for 10 minutes per base URL. A deployed route's 404 for an unknown id ("Unknown endpoint '<id>'") never marks it, so one bad id cannot turn live answers off for other calls or users. Each of these calls times out after 5 s. A multi-step task ("... and then ...", "for each ...") asks `/v1/utility/plan` before the local ranker. A live ranking that names an endpoint this server does not bundle says so. A plan quote shows each call's `hold_total` and a plan-level `valid: false` with its rejection. An `@handle` also fills `username` / `user` style params.
- **Package.** Source maps and compiled tests are no longer published (`files` excludes `dist/**/*.map` and `dist/__tests__`): 301 → 120 files.

### Added (find the right endpoint fast)

- **`socialcrawl_find`.** A task in plain words → the best endpoints (3 by default, `limit` up to 10), each with `params_filled` (URLs and `@handles` from the task), `params_missing`, `credits` (`min`, `max`, `hold`; `estimate` when the API quoted a metered one) and `call`, the exact tool call to make. With a key it calls `GET /v1/utility/find` and `GET /v1/utility/resolve`; neither is deployed yet, so a 404 or any failure falls back to the local ranker and local URL / handle filling.
- **Ranked search (`src/search/rank.ts`).** Dependency-free BM25F over each endpoint's id tokens, summary, returns, use_when, tags and low-weight extras (archetype, param names, label presets), with light stemming, platform detection by slug, name or alias, a head-noun boost, a few synonyms, and a resource-coverage boost (see the review fixes above for the precedence and intent rules). `src/search/__fixtures__/rank-cases.json` holds 50 query → expected-endpoint cases (all pass); the codebase ranker will port the algorithm and reuse the fixture. `socialcrawl_list_endpoints` `search` (legacy) uses the same ranker instead of a substring match.
- **`socialcrawl_endpoint`.** The contract for one endpoint: purpose (summary, returns, use when, not for), params, outputs (`rows_at`, archetype, up to 25 fields with meaning and fill, page-level keys), cost, paging, measured latency, timeout, next endpoints and a sample-response link. Live through `GET /v1/utility/endpoint` when a key is set, laid over the bundled contract. Also serves platform tables and every docs topic.
- **`socialcrawl_estimate`.** One call or a plan, through `GET /v1/utility/estimate` (`id` + `params=` JSON; `plan=` base64url JSON), falling back to the bundled pricing. The cost guard's estimate client now sends the same `params=` form.
- **`socialcrawl_account`** (balance, transactions, status, freshness) and **`socialcrawl_manage`** (monitors, cohorts, web, Prism jobs, validated against each area's own schema before anything is sent).
- **Did you mean.** An unknown platform or resource in `request`, `find`, `endpoint`, `estimate` or the legacy `list_endpoints` suggests the nearest slugs or endpoint ids.

### Changed (data)

- `scripts/generate-data.ts` accepts registry dump schema v3 and v4. v4 adds `purpose`, `taxonomy` and `latency_ms` to each endpoint and writes the response-field contract to the new `src/data/outputs.ts` (an absent `meaning` / `fill` / `live` becomes null). Regenerated from dump v4: 633 endpoints on 67 platforms. `budget_ms` is now present for about half the endpoints, so their client timeouts follow it.
- `src/instructions.md` names the new tools (1,664 characters rendered). Agent-facing hints, docs topics and platform descriptions name the 2.0 tools.

### Added (freshness, vendor neutrality, docs)

- **Catalogue freshness check (MCP-10).** `src/freshness.ts` compares the bundled `REGISTRY_FINGERPRINT` with `GET /v1/utility/endpoints?fingerprint=1` once per process and base URL (stdio at startup, HTTP on the first request), with a 2.5 s timeout and never blocking a call. The route is not deployed yet, so a 404 or any error falls back to the endpoint/platform count comparison `socialcrawl_discover` `freshness` uses. When behind, one line is appended to the next tool result and to `structuredContent.warnings`; offline or keyless is silent. `SOCIALCRAWL_FRESHNESS_CHECK=off` disables it.
- **Vendor-neutrality test.** `tools/list`, the instructions, every `get_docs` topic and `list_endpoints detail=full` for every platform are scanned for the skill's banned supplier list (`src/__tests__/fixtures/supplier-tokens.ts`).

### Changed (freshness, vendor neutrality, docs)

- Removed upstream supplier names from agent-facing text: the `socialcrawl_web` description and the `web`, `google_news` and `google_trends` platform descriptions (also in `scripts/generate-data.ts`), and the per-endpoint `Sources: <vendor> primary, falling back to ...` line in `list_endpoints` and the platform docs, now `Reliability: multi-source with automatic fallback; charged once.`
- Refreshed `docs/HOW-IT-WORKS.md` (stdio plus Streamable HTTP, `ApiContext`, generator sync and CI workflow, dump schema v3, freshness), `docs/GETTING-STARTED.md` (all 11 tools, `socialcrawl_collect`, `max_credits` / `confirm`, `fields` / `max_items` / `format`, result links, OAuth preview) and the README tool list.

### Added (long-running calls)

- **Per-endpoint timeouts.** The fixed 30 s is now chosen per endpoint (`src/timeouts.ts`): `recommended_timeout_s`, else `budget_ms` plus 5 s, else 120 s for a streaming endpoint, else 30 s; never above 120 s. The two optional fields are carried through `scripts/generate-data.ts` when the registry dump has them (none do yet, so today only the streaming default applies). The timeout message names the limit used.
- **SSE endpoints return one assembled result.** `socialcrawl_request` sends `Accept: text/event-stream` for `streaming=always` endpoints (`prism/answers`) and when the registry's trigger param is set (`prism/video-intel` with `include=transcript`), reads the stream server-side (`src/sse.ts`) and folds it into the normal envelope (`data.items`, `data.legs`, `data.summary`, `credits.used`). A stream that fails before delivering data is reported as an error, with the refund state. When the client sends a `progressToken`, each chunk becomes a `notifications/progress`.
- **Async jobs return a handle with a `poll` hint.** A submitted job (`prism/jobs`, `socialcrawl_web` crawl / batch_scrape / agent) now carries `structuredContent.job = { id, status, poll: { tool, arguments, after_s } }` and a text line with the same call. SDK 1.29 has no tasks extension for spec 2026-07-28, so the handle is the fallback; `after_s` is the server's `Retry-After`, else 5.
- **`Retry-After` is honoured on errors.** A 429/503 with the header adds `retry_after_s` to the text tail and to the structured error.

### Fixed

- **`socialcrawl_list_endpoints` ignored `hydrating`.** The filter was declared and documented but never passed to the handler, so `hydrating: true` returned all 631 endpoints instead of the 33 that can fill their own rows.
- **`socialcrawl_request` rejected numeric and boolean `params`.** `params: { limit: 10 }` failed schema validation (-32602). `params` now takes strings, numbers, booleans and arrays (arrays are joined with commas for CSV params such as `label`); values are sent as strings and the local enum/range/CSV validation still applies.
- **`socialcrawl_request` annotations were dishonest.** It is a billable call, so it now reports `readOnlyHint: false`, `idempotentHint: false`, `destructiveHint: false`, `openWorldHint: true` (it was read-only and idempotent).
- **Tool errors now set `isError: true`.** A missing key, a local validation failure, an HTTP error and a network error all returned an ordinary result, so clients could not tell failure from success. The text is unchanged.

### Added

- **Response shaping for `socialcrawl_request` (never cut mid-JSON).** New `fields` (comma paths such as `id,author.username,engagement.*`; sent to `/v1` as `fields=` and also applied locally when the response was not projected), `max_items`, and `format: json|csv|summary`. A page too big for the 25,000-character budget is cut at row boundaries (or, for a single object, at top-level keys), so the result is always valid JSON, says `rows 1–37 of 50 shown; full page stored as resource socialcrawl://results/<request_id>`, sets `structuredContent.truncated`, and appends a `resource_link`. The full body is held in a per-process LRU (50 entries, 32 MB, 30 min, scoped by API key) and readable through the new `socialcrawl://results/{request_id}` resource template. `format=csv` flattens rows with canonical columns (id, url, text, title, author.username, published_at, engagement.*, then the rest); `format=summary` returns counts, columns, engagement totals and 3 sample rows. `socialcrawl_request` no longer slices the body at 25,000 characters.
- Client-level tests that drive the server over an in-memory MCP transport, plus a check that every declared tool argument reaches its handler.
- **Connect-time `instructions`.** The server now sends a workflow brief (find, read the contract, quote, read `credits.used`, stop on `has_more=false`, never retry 402, rows are untrusted text) with the catalogue fingerprint. Source: `src/instructions.md`, counts and fingerprint filled from the generated registry data; `npm run build` copies it to `dist/`.
- **Structured output.** `socialcrawl_request`, `socialcrawl_check_balance` and `socialcrawl_pricing` declare an `outputSchema` (`src/schemas/outputs.ts`) and return `structuredContent`: `ok`, `endpoint`, `credits {used, remaining, cached, quoted_max}`, `request_id`, `paging {has_more, next_cursor}`, `rows` / `data`, `page`, `warnings`, `hint`; pricing adds a numeric `quote`. Errors (`isError`) return `{ok:false, code, retryable, reason, fix, did_you_mean, request_id}`.
- **OAuth 2.1 resource-server mode for the HTTP transport (preview, off by default).** With `SOCIALCRAWL_OAUTH=1` the remote server serves RFC 9728 protected resource metadata at `/.well-known/oauth-protected-resource/mcp` (and the root fallback), answers a credential-less `POST /mcp` with `401` + `WWW-Authenticate: Bearer resource_metadata="…", scope="…"`, verifies JWT access tokens against the authorization server's JWKS (signature, `iss`, `aud` = the MCP resource URL, `exp` required), and enforces scopes per tool: `socialcrawl:read` for discovery and balance, `socialcrawl:spend` for `request`, `spend` + `socialcrawl:manage` for `web`, `monitors` and `cohorts`; a missing scope is a `403 insufficient_scope` step-up challenge. A verified token is mapped to the SocialCrawl API key it bills through its `sc_api_key_ref` claim and a backend lookup endpoint the operator provides; the access token itself is never forwarded. `x-api-key` and API-key Bearer headers keep working. With the flag off nothing changes. Setup: `docs/REMOTE-STREAMABLE-HTTP.md`, "OAuth (preview)". New dependency: `jose` (the SDK has the verifier interface but no JWT/JWKS verification).
- **`socialcrawl_collect` (MCP-07).** Walks a paged endpoint in one call: `id` (`platform/resource`), `params`, `items`, `max_credits`, `format` (`jsonl` default, `json`, `csv`), `fields`. It supplies each page's cursor, dedupes rows by id, and stops at `items`, the last page, the credit budget, a page that adds nothing new, or a 402 (keeping what it has and returning the cursor to resume). Rows are stored behind a `socialcrawl://results/<id>` resource link; `structuredContent` carries `items {collected, requested, duplicates}`, `pages`, `stop_reason`, `credits`, `paging` and a 3-row `sample`. Needs `socialcrawl:spend` under OAuth.
- **Cost guard (MCP-08).** `socialcrawl_request` and `socialcrawl_collect` take `max_credits` and `confirm`. A call is quoted first (`GET /v1/utility/estimate` when the route is deployed, else the bundled pricing; the estimate is only asked when the local quote could trip a guard) and refused, free, when the hold exceeds `max_credits`. Above `SOCIALCRAWL_CONFIRM_ABOVE` (default 100 credits) nothing bills until the user approves: the server asks through MCP elicitation when the client supports it, otherwise it returns a non-billed `CONFIRMATION_REQUIRED` result with the quote and the call is repeated with `confirm: true`. `credits.session_total` (credits spent through this server, per API key) appears in request and collect results and in `socialcrawl_check_balance`.

### Changed

- **Compact text output.** `socialcrawl_request` and `socialcrawl_check_balance` text is now a short summary (`Result:` line) plus the envelope as compact JSON, about half the size of the pretty-printed body it replaces. HTTP error text gains `status:` and `error_code:` lines (and `did_you_mean:` when the API sends one).

## [1.13.0] - 2026-10-02

Registry re-sync from 575 to 631 endpoints and 65 to 67 platforms, on dump schema v3, with first-class support for the API's judgment layer and its cost levers.

### Added

- **56 endpoints and 2 platforms.** Prices below are the bands every surface quotes.
  - **Xiaohongshu** (new platform): `search`, `trending`, `profile/posts`, `post/comments` (5-100cr, 5 per row returned); `profile`, `post` (5cr).
  - **Product Hunt** (new platform): `launches` (1cr).
  - **LinkedIn (22)**: `profile/all` (5-50cr), `profile/complete`, `profile/with-posts`, `search/companies`, `search/hashtag`, `search/people/by-url` (10cr); `company/by-domain`, `company/also-viewed`, `company/employees-count`, `profile/similar`, `profile/posted-jobs`, `job/hiring-team`, `profile/articles`, `article`, `article/comments`, `article/reactions`, `profile/activity`, `profile/interests/{schools,newsletters,top-voices}`, `profile/position-skills`, `profile/top-position`, `post/with-comments` (5cr).
  - **Facebook**: `search/posts` (1-9cr), `search/groups` (1-15cr), `search/pages`, `search/people`, `search/videos` (1cr).
  - **Prism**: `find-accounts` (2-17cr), `mentions` (1-9cr), `adverse-screen` (25-75cr), `brief-check` (15cr), `format-lift` (4cr), `earliness` (25cr), `trend-board` (30cr), `audience-language` (2-26cr), `comment-leads` (0-243cr), `investigate` (1cr), and **async background jobs**: `POST jobs` (the batch endpoint's own per-row price, whole job held at submit), `GET jobs` and `GET jobs/{job_id}` (free).
  - **Also new:** `search/multi` (0-28cr, the sum of each platform's native page), `tiktok/similar` (5cr), `instagram/media/screen-text` (5cr), `pinterest/trends` (10cr), `apple_music/charts` (1cr), `bluesky/search` (1cr), and the free `utility/capabilities` and `utility/plan`.
- **Judgments.** The dump's `judgments` block (labels and relevance) is carried on every one of the 49 judged endpoints. `src/judgments.ts` ports the backend's hold arithmetic (`labelHoldCredits`, `relevanceHoldCredits`, `paidLabelPresets`, `judgedRowCap`), so a quote is the hold the API takes: free default presets cost 0; a metered preset, `intent` with `offer=`, or `relevant_to=` holds 1 credit per started 25 rows of the judged-row cap (4 on a 100-row page; 5 on `tiktok/search`; 8 on `linkedin/search/posts` and `search/multi`).
  - `socialcrawl_pricing` gains **`action: "judgments"`**: every judged lane with its free and metered presets and its hold.
  - `socialcrawl_request` quotes the judgment hold on the call that spends it, says when free default judgments are on the rows, and warns about `label=mention` without `brand=` and about `relevant_to` without `relevance=`.
  - A test cross-checks the mirrored row caps against every authored "holds N extra credits" sentence, so a backend change cannot drift silently.
- **Exact per-call and per-job quotes.** `socialcrawl_pricing` `action: "endpoint"` takes **`params`** (the exact query you will send) and **`calls`**. It returns an itemised hold: the page, each `include=` join, each metered judgment, × `max_pages` (each page walked is billed as one call), × `calls`. A metered band that depends on more than joins and judgments is budgeted at its ceiling, with a note saying so.
- **Cost levers.** Every endpoint that declares `max_pages`, `seen`, `since`, `stop_at_id`, `scan_pages`, `min_views`, `max_age_days`, `sort_rows`, `trim`, `fit`, `download_media` or `dry_run` names it with its price effect in pricing, listings and guides. `priceDrivingParams` now names `label`, `offer`, `relevant_to`, `max_pages`, `seen` and `scan_pages` wherever they are declared.
- **`socialcrawl_discover`** gains `capabilities` (`/v1/utility/capabilities`; answers from bundled data without a key, filter with `param`) and `plan` (`/v1/utility/plan`, a plain-words job turned into priced calls; needs a key).
- **Featured params and related endpoints** (dump v3 `featuredParams`, `related`) appear in listings and endpoint guides; the guide's "Related" line uses the registry's curated list instead of a same-platform guess.
- **Automatic joins.** YouTube's free exact-date join, which runs unless `exact_dates=false`, ships as `automaticJoins`, separate from the opt-in `include=` lanes. It is described wherever the endpoint is, and never offered as an `include` token.
- **`socialcrawl_request`** resolves path-param endpoints (`prism/jobs/{job_id}` with `params: { job_id }`, or the concrete path) and takes `method` for resources served by GET and POST, inferring POST from a `body`.
- **Docs topics** `judgments` (generated from the registry) and `batch-jobs` (batches and `/v1/prism/jobs`). `overview`, `credits`, `pagination` and `discovery` cover the free default judgments, `max_pages`, `seen`, `since` / `stop_at_id`, `scan_pages`, `dry_run`, dropped-param `data._warnings`, `meta.hint` and `X-SocialCrawl-Hints: off`.
- `REGISTRY_FINGERPRINT` (the backend's hash of every method, path and parameter name) is bundled and shown by `freshness`.

### Changed

- **60 endpoints changed price.** Most moved from a ladder rate to a metered band as they gained `label=`, `max_pages`, `seen` or `scan_pages`. For example: `tiktok/search` 1 → 1-42cr, `linkedin/profile/posts` 5 → 5-200cr, `linkedin/search/posts` 5 → 1-56cr, `instagram/search/reels` 1 → 1-69cr, `tiktok/search/users` 1-31 → 1-100cr, the review lanes 5 → 5-9cr, and `search/creators` 10 → 10-12cr. Metered endpoints 71 → 130, flat 61 → 70, ladder 443 → 431.
- 569 parameters were added to existing endpoints, chiefly `judgments`, `label`, `label_evidence`, `dry_run`, `fit`, `goal`, `fit_tokens`, `exclude`, `reports`, `brand`, `offer`, `relevance`, `relevant_to`, `max_pages`, `seen`, `since` and `stop_at_id`. Local validation covers each one's enum, range, coupling and CSV limits.
- Endpoint search in `socialcrawl_list_endpoints` also matches parameter names and label presets, so a search like `stop_at_id` or `purchase_intent` finds the right lanes. Integer bounds with only one side print as `min N` / `max N` instead of `range N-`.
- An undeclared param is reported as dropped, with a pointer to the API's `data._warnings` line, instead of "ignored".
- The pricing doc's metered rules print each clause shared across several rules once, as `[S1]` to `[Sn]`. The repeated judgment, `seen` and `max_pages` wording would otherwise have pushed the doc onto a fourth page. Every rule stays exact.
- Platform descriptions were refreshed for LinkedIn, Facebook, Prism, TikTok, Instagram, Pinterest, Apple Music, Bluesky, Universal Search and Utility.
- `scripts/generate-data.ts` requires dump schema v3 with a `registryFingerprint`.

### Known gaps (backend)

- `linkedin/profile/all` (5-50cr) is metered with no authored charging rule; the backend extractor flags it too. The MCP quotes the band. The pricing test lists it as the one known exception, so a new unauthored endpoint still fails.

### Tests

- `EXPECTED_ENDPOINTS` 575 → 631, `EXPECTED_PLATFORMS` 65 → 67.
- New `judgments.test.ts` (29 tests), and a guard that no fixed docs topic shares a platform slug (`jobs` is a platform, hence `batch-jobs`).
- 326 → 356 tests.

### Fixed

- **API errors now keep the server's message, reason, and `request_id`.** A
  customer reported errors such as "Upstream error fetching data. Credits have
  been auto-refunded." with no request id to quote, although the API body
  carried a top-level `request_id` and a specific `error.message`. The 401,
  404 (`RESOURCE_NOT_FOUND`), 405, 429, 502 and 503 branches of
  `formatHttpError` returned fixed strings that dropped both. Every branch now
  passes the server's `error.message` through (a short lead-in only names the
  category; the fixed wording is kept as the fallback when the body has no
  message), adds `reason: …` from `error.details.reason` when present, and
  ends with `request_id: req-…` on its own line, read from the body or, when
  the body is missing or not JSON, from the `X-Request-Id` header. Applies to
  every tool, since `makeRequest` and `apiRequest` share the formatter.
  - 429 now says which limit was hit (600 requests/minute or 50 in flight)
    instead of always blaming concurrency.
  - 402 `KEY_BUDGET_EXCEEDED` no longer tells the agent to top up the account,
    which does not clear a per-key cap.
  - README, `docs/GETTING-STARTED.md` and `docs/HOW-IT-WORKS.md` describe the
    new format.

## [1.12.0] - 2026-09-14

Registry re-sync: three new endpoints, two new price levers, and a pricing-doc
guard that no longer fails on the next endpoint the backend ships.

### Added

- **`tiktok/hashtags/popular`** (6-96cr metered) — TikTok's own trending-hashtag
  board for a market and time window: the overall board plus 15 industry
  boards. 2 credits per hashtag returned, minimum 6; one board is 6 credits and
  `industry=all` holds 96 for sixteen boards, settling around 88-92. A ranked
  leaderboard with no second page.
- **`tiktok/videos/popular`** (26-45cr metered) — the Top Videos board for the
  US, Japan, Vietnam, Thailand or Indonesia, orderable by views, engagement or
  six-second views. 25 credits per board plus 1 per video returned.
- **`google_trends/trending`** (5cr) — Trending Now by location, filtered by
  hour window, category, status and sort.
- **`coverage=full` on `instagram/followers` and `instagram/following`** — a
  merged walk that adds accounts from several reads and never repeats one
  across pages, until the rows reach the profile's own `data.total`. Requires
  `handle` and a cursor from this mode only continues this mode.
- **`feed=global|local` on `tiktok/trending`** — the worldwide web feed
  (~13 videos, 3-12s) or the For You feed as a phone in `region` would see it
  (median 24 videos, 12-35s, mostly in-country).

### Changed

- **Re-synced with the backend registry: 572 → 575 endpoints, 24 further
  endpoints changed.** Platforms stay at 65.
- **`instagram/followers` and `instagram/following` moved from a flat ladder
  rate to a 5-10cr metered band**, because `coverage=full` doubles the page
  price. Metered endpoints 67 → 71, ladder 444 → 443. The band matters here:
  measured 13/09, a full following list of 2,652 accounts took 54 pages (540
  credits) and a follower list of 2,360 took 59 (590), since the later pages of
  a follower walk add fewer new accounts. `socialcrawl_pricing` names
  `coverage` as the lever that moves the bill.
- **`instagram/location/posts` now pages with a cursor.** It was declared
  single-page ("Instagram serves this location grid as one page of roughly 60
  recent posts"); the upstream exposes a working cursor now, so the endpoint
  carries a real pagination descriptor and the single-page note is gone.
- `threads/search` refined its metered rule: a post Threads publishes no view
  count for is now free rather than billed (it still gets its pinned flag).
- Descriptions refreshed on 19 endpoints; upstream source chains on 3.

### Fixed

- **The pricing doc's page-1 guard was one endpoint away from failing for no
  reader-visible reason.** It asserted `## Cost per endpoint` onto page 1,
  which sat at 24,975 of 25,000 characters. The summary a caller actually needs
  without paging — the three models, free, flat overrides, the metered bands
  and the row-join table — is what is pinned to page 1 now; the grouped
  per-endpoint price table and the authored metered rules are a reference that
  is looked up rather than read, so they are asserted as reachable instead.
  The page ceiling moved 2 → 3, with a note that three pages is the point to
  re-read the doc for duplication rather than raise the number again.

### Tests

- `EXPECTED_ENDPOINTS` 572 → 575 (the intentional drift guard).
- 325 → 326 tests.

## [1.11.0] - 2026-09-12

Row hydration: the opt-in `include=` joins, and the 79-endpoint registry
re-sync that came with them.

### Added

- **Row hydration is a first-class surface.** 33 joins across 28 endpoints let
  a list fill its own rows from a sibling endpoint inside the same call — a
  Pinterest search that carries save and comment counts, a LinkedIn people
  search whose rows hold exact follower and connection counts, a YouTube
  playlist with view counts, durations and subscriber counts, Facebook photo
  and event lists with their details, a Reddit community search with
  subscriber counts, Threads and TikTok searches with engagement and profile
  data. Before this the caller paid for the page and then paid again, per row,
  to fill it in.
  - `src/hydration.ts` is a port of the backend's single pricing leaf
    (`hydrate/pricing.ts`), so a quote here is the number the API actually
    holds rather than an approximation of the prose. It covers the row-cap
    rule (`limit` shrinks the hold), a lane's `defaultRowLimit` (the Instagram
    similar roster holds its top 20, not all 80), and batch siblings, where
    the charge is the cheaper of per-row and per-chunk (a YouTube 50-id
    lookup is capped at 5 credits, not 50).
  - `socialcrawl_pricing` gains **`action: "hydration"`** — every join, what it
    fills, its per-row rate, its row cap and what a fully-joined page holds,
    optionally scoped to one platform.
  - `socialcrawl_pricing` with `action: "endpoint"` gains **`include` and
    `rows`**. Describe the call you intend to make and the band becomes
    arithmetic: `include: "profile", rows: 3` on `linkedin/search/people`
    returns "holds 22 credits (10cr page + 12cr for 3 rows)", itemised per
    join, for free.
  - `socialcrawl_list_endpoints` gains **`hydrating: true`**, and prints each
    join in the full parameter reference and as a marker in the summary row.
  - `socialcrawl_get_docs` gains the **`hydration`** topic: the billing model,
    the `data.hydration` report, the `_warnings` tokens, the null-only rule,
    and a table of every lane — generated from the lanes themselves, so it
    cannot drift from the engine.
  - `socialcrawl_request` now either quotes what a join actually held for the
    `include=` you sent, or — when the endpoint offers one and you did not ask
    — says so and what it would cost. That is the path that turns an
    "engagement is null" ticket into one extra token.

### Changed

- **Re-synced with the backend registry (79 endpoints changed).** Platform and
  endpoint totals are unchanged at 65 / 572; the drift was in the contracts.
- **26 endpoints stopped being flat ladder prices and became metered bands**
  (41 metered endpoints → 67), because a row join moves the bill. The MCP was
  quoting several of these materially wrong: `linkedin/search/people` and
  `linkedin/post/reactions` are 10-50cr, not 10; `instagram/similar` is
  5-85cr, not 5; `threads/user/posts` is 1-165cr, not 1; `pinterest/search`
  and `reddit/subreddits/search` are 1-26cr, not 1.
- 42 endpoints gained optional params (`include`, and a `limit` that caps the
  rows joined and the credits together), 10 gained or refined a pagination
  descriptor, 9 more declare a `limitParam`, and 3 changed archetype or
  response shape (`linkedin/post/reactions` now names its `author` item key).
- **The `pricing` doc was restructured** so it still opens with the whole
  summary. The metered table on page 1 now carries the band and the params
  that move it; the full authored rules moved to their own section further
  down, and a row-hydration summary sits between them. Still 2 pages, still
  complete.
- `priceDrivingParams` names a hydrating endpoint's `include` and row-cap
  params from the lane itself rather than fishing them out of the rule text —
  they are the meter, not a mention of it.

### Data layer

- `scripts/extract-mcp-data.ts` (backend) emits a new **`hydration`**
  projection from the registry's `HydrateSpec`, flattened one entry per opt-in
  token: the sibling, the leaves it writes, the per-row rate, the row cap, the
  batch cap, the warning tokens and the `replaceApproximate` leaves. The MCP
  reads real declarations instead of parsing prose.
- `src/types.ts` gains `HydrationLane`; `scripts/generate-data.ts` renders it.

### Tests

- New `src/__tests__/hydration.test.ts` (25 tests). The load-bearing one
  reconciles every metered band the registry authored against the ceiling
  re-derived from the lanes — two independent derivations of the same number,
  so a drift in either is caught before a customer budgets against it. Also
  pinned: every lane's sibling exists in this build and is on the same
  platform, every token is an accepted `include` value (or the API would 400
  it), a multi-token endpoint can actually send both, an endpoint with a join
  is never still priced as a ladder, and no surface hides a join.
- 300 → 325 tests.

## [1.10.0] - 2026-09-08

Re-sync with the backend registry (**48 platforms / 381 endpoints → 65 platforms /
572 active endpoints**, +194/-3) and closure of the last stateful-family gap.
Eighteen platforms land at once, thirteen existing ones grow, and `google_finance`
is superseded by a broader `finance` platform.

The MCP had drifted three weeks behind the backend. Everything an agent could
see — the catalogue, the parameter contracts, the prices — was a snapshot of a
surface that had since grown by half. This release regenerates all of it from
the live registry and adds the one customer-facing family the server had never
covered: **Cohorts**.

### Added

- **New `socialcrawl_cohorts` tool (tool count 9 → 10)** for the stateful
  audience-filtered mention search at `/v1/cohorts/*` and
  `/v1/cohort-queries/*`. It answers the inverse of social listening: not "who
  is talking about X?" but "which of *these specific* public identities is?"
  Nine actions cover all eight routes — `create`, `add_members`, `query`,
  `query_status`, `query_results`, `query_cancel`, `get`, `delete` — plus
  `estimate_cost`, which computes the credit ceiling locally with no API call.
  Like monitors and the stateful web surface, cohorts are not registry
  endpoints, so `socialcrawl_request` could never express them.
  - **The reservation is a computed ceiling, not a flat number.** A query
    reserves `Σ(member × route page cap × credits per page)` — 5 per page for
    LinkedIn, 2 per page-round for Instagram and YouTube (two routes per
    member), 1 elsewhere, and a fixed cap of 1 page on the four single-page
    sources (X, Bluesky, Threads, Twitch) that cannot be paged at all. Quoting
    a single `maxCost` would be wrong here, so `estimate_cost` returns the
    per-platform breakdown and the exact number `max_credits` has to clear.
  - **`PUT` is the only PUT in the API**, and `POST`/`PUT` require an
    `Idempotency-Key` UUID. The tool generates one when the caller omits it and
    **echoes it back in the response**, because reusing that key is what makes
    a retry replay the original call instead of creating a second cohort or
    reserving a second query.
  - Every contract bound is checked locally before the call: the ten supported
    identity platforms, 1,000 members per upload, 20 keywords, page/item/credit
    caps, `retention_days` 7-90, results `limit` 1-500, and the 21-character
    nanoid / UUID id shape (which is interpolated into the path, so a crafted
    id cannot redirect a DELETE at another resource).
  - New `cohorts` docs topic covering the lifecycle, the limits, the
    deterministic matching rules, the coverage contract, and the credit model.
- **Every endpoint now says where its rows live.** The dump carries the
  registry's `responseShape` (417 of the 572 endpoints have one), and
  `list_endpoints` and the platform docs print it: `data.items[]` with a
  per-row `itemKey` for a list, `data.author` / `data.post` / `data.product`
  for a singular object. An agent no longer has to guess between `data`,
  `data.items`, and a wrapper key. Absent on the passthrough archetypes
  (Analytics, Transcript, Audience, WebPage), whose payload has no fixed shape.
- **`socialcrawl_discover` gains `action: "status"`** over the public
  `GET /v1/status` meta route — every platform's live circuit-breaker state.
  It is the honest answer to "should I retry this 502?", and it is the one call
  in the server that needs no API key at all. The render leads with the
  platforms that are *not* operational, because a 65-row all-green table buries
  the line that matters.
- **Eighteen new platforms.** Marketplaces and retail: **Klarna** (18 — offers,
  price history, professional reviews, buying guides), **Sephora** (11),
  **Gumtree** (11 — UK classifieds), **AliExpress** (9), **G2** (7 — software
  reviews), **H&M** (6), **Kohl's** (5), **Yelp** (5), **Etsy** (4),
  **Wayfair** (3). Data: **US Congress Trades** (19 — STOCK Act disclosures with
  the full statistics suite), **Jobs** (11 — LinkedIn/Indeed/Bing/Xing search
  and detail plus salary bands), **Finance** (7 — quotes, news, price history,
  financial statements, options chains), **On-Page** (1 — single-URL SEO audit).
  Social: **Douyin** (8), **Quora** (7), **Apple Music** (4), **Telegram** (3).
- **Thirteen platforms grew.** Tripadvisor 2 → 16 (hotels, restaurants,
  attractions, cruises — search, detail, and reviews for each); TikTok 21 → 34
  (Ad Library incl. the metered top-ads board, playlists, collections, liked
  videos, place feeds, effects, music search, hashtag detail, search
  suggestions); Twitter 8 → 15 (tweet and user
  search, replies, media, followers, following, retweeters); Reddit 8 → 14 (user
  profiles with post and comment history, comment/media/subreddit search);
  Instagram 33 → 37; Amazon 5 → 8 (Best Sellers, deals, seller profiles);
  Home Depot 2 → 4 (keyword search, store lookup); LinkedIn 44 → 45 (the metered
  `profile/posts/archive` full-history walk); Facebook 23 → 24 (groups);
  YouTube 28 → 29 (`channel/about` contact-email lookup, billed only when an
  address is returned); Google Shopping 4 → 5 (price history); Snapchat 1 → 2
  (Spotlight comments); Search 3 → 4 (`creators`, a fused TikTok + Threads +
  Instagram creator-discovery lane).

### Changed

- **`search/news` is now a 2-62cr band, up from 2-14cr.** Adding the bing engine
  put per-article billing behind a lane that used to be per-leg. The worked
  example in the `setup` docs topic now reads its band from the registry data
  rather than a retyped literal, so it cannot go stale again.
- **409 and 422 are no longer assumed to be idempotency errors.** Those are the
  registry surface's codes, but the stateful families reuse them for their own
  conflicts (`COHORT_IDENTITY_CONFLICT`, `COHORT_QUERY_NOT_READY`). The error
  formatter now claims an idempotency problem only when the envelope says so and
  otherwise passes the server's own message through, and 413 is surfaced rather
  than falling into the generic branch.
- **`apiRequest` supports `PUT`** (cohorts' member upload) and an `anonymous`
  mode for the routes that carry `security: []`.
- The pricing docs topic no longer fits one 25k page at 572 endpoints. It pages
  instead of dropping rows: the drift guard now asserts that **every endpoint's
  price is reachable across the pages**, that page 1 still carries the whole
  summary (models, free, flat overrides, metered bands), and that the doc stays
  within two pages — a completeness guarantee in place of a size assertion.
- Platform descriptions, tool descriptions, the README platform table, and the
  category labels all rewritten for the new surface. The README table is now
  generated against the dump, so an endpoint count in it cannot drift.

### Removed

- **`google_finance`** (3 endpoints) — superseded by **`finance`** (7), which
  keeps quotes, ticker search, and the markets overview and adds instrument
  news, daily price-history bars, company financial statements, and options
  chains.

### Fixed

- Data-integrity drift guards updated to 65 platforms / 572 endpoints — the
  hardcoded totals are intentional and are the signal to re-run the two-step
  regeneration pipeline.

## [1.9.0] - 2026-08-18

Re-sync with the backend registry (**44 platforms / 357 endpoints → 48 platforms /
381 active endpoints**, +28/-4) *and* a rebuild of what the MCP knows about each
one. The old extract threw away most of the registry: pricing was a single
integer, optional params carried no bounds or couplings, and pagination, cache,
delivery mode, and upstream sourcing were absent entirely. The dump is now
**schema v2** and carries all of it, so the server can price, validate, and
explain a call the way the backend actually behaves.

Two headline tools: **`socialcrawl_discover`**, which drives the API's own free
`/v1/utility/*` self-description family (and checks whether this server's bundled
catalogue has fallen behind the live API), and **`socialcrawl_pricing`**. Quoting a metered
endpoint's base cost understates every call — `/v1/search/news` has a 1cr base
and really charges 2-14cr — so pricing is now modelled as ladder / flat /
metered, and a metered endpoint is always quoted as a band with its rule.

### Added

- **New `socialcrawl_pricing` tool (tool count 7 → 8).** Four actions:
  `overview` (the tier ladder, every free endpoint, every flat override, all 26
  metered endpoints with their min-max band and exact charging rule, cache TTLs,
  and the full refund matrix), `endpoint` (one endpoint's price, rule,
  price-driving parameters, paging cost, and worst case), `platform` (a whole
  platform's cost table), and `list` (rank/filter across platforms by
  `maxCost`/`minCost`/`model`/`search`/`sort` — "everything I can call for 1
  credit", "the 10 most expensive endpoints"). No API key required.
- **New `socialcrawl_discover` tool (tool count 8 → 9) — the `/v1/utility/*`
  family.** Four endpoints, all **0 credits**, served in-process from the live
  endpoint registry (no upstream, no network hop), so they can never drift from
  what is actually callable. Five actions:
  - `quickstart` (`GET /v1/utility/quickstart`) — auth, base URL, a runnable
    first call, the success and error envelopes, the billing model, the **full
    error taxonomy** with statuses and meanings, rate limits, and the paging
    contract, in one response.
  - `catalog` (`GET /v1/utility/endpoints`) — every endpoint with its live
    metered-aware price label, params, `oneOf` groups, and paging flag. The tool
    prefers `credits_label` over the bare `credits` base, so `web/search` reads
    `2-120 (metered)` rather than `2`. Filter by platform / search / method.
  - `endpoint` (`GET /v1/utility/endpoint`) — the deepest per-endpoint object the
    API exposes: every parameter with type and example, the exact pricing rule,
    cache TTL, paging recipe, an example response with its schema URL, a
    copy-paste curl, and related endpoints. Accepts an id, a path, or a full URL.
  - `llms` (`GET /v1/utility/llms`) — the agent context corpus for the whole API
    or one platform, as markdown or JSON.
  - `freshness` — compares the live registry totals against this server's bundled
    catalogue and says whether to upgrade. Probes with a filter that matches
    nothing, because the `stats` block is whole-registry regardless of filter —
    a few hundred bytes instead of all 381 rows.

  Without an API key every action except `llms` still answers from bundled data,
  clearly labelled: discovery has to work before a key exists.
- **New `setup` docs topic** — how to configure SocialCrawl correctly and drive it
  well: per-client key configuration (Claude Code/Desktop, Cursor, VS Code,
  Windsurf, remote HTTP, plain curl), per-key spend caps, how to verify the setup,
  when bundled data is not enough, and the operating rules that decide what you
  actually pay (read `credits_used` not the sticker price; let the cache work;
  page on `has_more`; make retries idempotent; prefer one composite call to a
  hand-rolled fan-out).
- **Four new platforms:** `walmart` (5), `target` (5), `home_depot` (2),
  `ebay` (2) — product details, reviews, keyword/category search, seller offers,
  store lookup, and eBay sold/completed listings with realised prices.
- **Free API self-discovery endpoints** now in the catalogue: `utility/endpoints`,
  `utility/endpoint`, `utility/quickstart`, `utility/llms`. The `discovery` docs
  topic is a full reference for the family — every parameter, every response
  field worth reading, and when to prefer the live answer over bundled data.
- **New endpoints on existing platforms:** `reddit/post` (post detail),
  `threads/post/comments`, `tiktok/video/screen-text` (on-screen text),
  `facebook/profile/reels/full`, `search/news` (metered multi-country news lane),
  and the Naver Data Lab family (`naver/search-trend`,
  `naver/shopping-insight/category`, `naver/shopping-insight/keyword`) plus
  `naver/errata` and `naver/adult`.
- **Credit ledger in `socialcrawl_check_balance`.** `view: "transactions"` calls
  the `GET /v1/credits/transactions` meta endpoint (0 credits) for itemised,
  dispute-grade receipts — every deduction and refund with `amount`,
  `balance_after`, `endpoint`, and `request_id`, filterable by `requestId` and
  pageable with `limit`/`cursor`. This is how you confirm what a metered
  endpoint actually settled at after its upfront hold was refunded down.
- **Cross-platform endpoint search.** `socialcrawl_list_endpoints` now takes an
  optional `search` term (with `platform` omitted, it searches all 381
  endpoints), plus `method`, `maxCost`, and `detail` filters. Finding "the
  transcript endpoints" no longer means guessing a platform first.
- **Two free `socialcrawl_web` actions:** `job_errors` (a crawl/batch job's
  per-page failure feed) and `crawl_preview` (dry-run a crawl's parameters
  before paying for it). Both are stateful-router routes with no registry row,
  so neither was reachable before.
- **Seven new docs topics:** `setup`, `discovery`, `pagination` (the universal `cursor` contract,
  `has_more`, `sc.` tokens, the free anti-burn 400, page-size vs
  collect-until-N), `caching` (TTL table, free hits, cache-key rules,
  `Cache-Control: no-cache`), `response-schema` (the envelope, archetypes,
  `ext`, computed fields, response headers), and `limits` (600/min rate, 50
  concurrent, timeouts, circuit breaker, retry guidance).

### Changed

- **Dump schema v1 → v2** (`extract-mcp-data.ts` in the backend). Now emits the
  full pricing model (ladder/flat/metered + the `PRICING` min-max band + the
  registry's authored `creditCostDescription`), optional-param `minimum` /
  `maximum` / `requires` / `couplesWith`, `csvConstraints`, the pagination
  descriptor plus `paginatable` / `singlePage` / `collectUntilN`, cache category
  and resolved TTL, `execution` / `streaming`, upstream kind and fallback kinds,
  `emptyOn404`, `family`, `actionLabel`, `group`, `tags`, `contractDetails`, and
  per-platform `social` / `category`. The generator refuses a v1 dump rather
  than silently producing a thinner data layer. New `src/data/registry-meta.ts`
  carries `REGISTRY_STATS`, `CREDIT_LADDER`, and `CACHE_TTLS`.
- **`socialcrawl_request` validates values, not just presence.** It now mirrors
  the backend's pre-billing validator: enum membership, integer ranges,
  `requires` and `couplesWith` couplings, and CSV entry limits — each a free 400
  at the API, now an instant local error instead of a wasted round trip.
  Undeclared params are reported rather than silently forwarded, and an unknown
  resource suggests near matches.
- **Every price quote goes through one formatter** (`src/pricing.ts`), so
  `list_endpoints`, `request`, `web`, `pricing`, and the docs can never
  disagree — and a metered endpoint is never quoted as its base cost.
  `socialcrawl_web`'s response header now shows the band and the registry's own
  rule (e.g. crawl: "1 credit per page crawled… unused portion refunded").
- **`socialcrawl_get_docs` pages instead of truncating.** The `full` reference is
  ~300k characters; it used to be cut at 25k with advice to pick a narrower
  topic, which for a platform topic did not exist. Long topics are now split at
  line boundaries with a `page` parameter and a "page N of M" footer, so every
  endpoint is reachable. The `pricing` topic was compacted (price-grouped rows
  per platform) to fit on one page while gaining the metered bands and rules.
- **`socialcrawl_list_endpoints` prints the full parameter contract** — integer
  ranges, enum sets, CSV limits, param couplings, paging style and native
  cursor, cache TTL, async/streaming mode, upstream fallbacks, and
  `emptyOn404` semantics.
- **`socialcrawl_list_platforms` groups by category** (major social, additional
  social, commerce, ad libraries, link pages, research/web/composites) and shows
  each platform's credit range.
- **Docs refreshed against the current backend**: the `credits` topic covers all
  three billing models and the metered settle-down mechanic; `errors` adds
  `RATE_LIMITED`, `KEY_BUDGET_EXCEEDED`, and `PAYLOAD_TOO_LARGE` with a
  retryable column; the 405 row no longer claims `/v1/*` is GET-only.
- **Price-driving parameters are matched on word boundaries.** A substring test
  reported `to` as a price driver on `search/news`, because its pricing rule says
  "settles down to the actual charge". Names shorter than three characters are
  excluded outright.
- The hand-maintained `isFlatPriced` exemption list in the data-integrity tests
  is gone — `pricing.model` comes from the registry, so the ladder rule is now
  asserted for exactly the endpoints that claim it.

### Removed

- `utility/age-gender` and the Naver `book/search`, `shop/search`, `doc/search`
  endpoints (withdrawn upstream).
- The hand-copied `CREDIT_COSTS` literal in `constants.ts`, superseded by the
  generated `CREDIT_LADDER`.

### Tests

127 → **252 tests**, all green. New coverage for the pricing tool and helpers,
the local value validator (enums, ranges, couplings, CSV limits), cross-platform
endpoint search, the credit ledger view, the two new web actions, paging, and the
`/v1/utility/*` discovery family (anonymous fallback, live call shapes, id
normalisation, metered-label preference, and the freshness drift check).
New drift guards assert every metered endpoint quotes a band or a rule, that
ladder-priced endpoints charge their tier rate, and that param couplings and CSV
constraints only name params the endpoint actually declares. A new
**surface-coverage** suite asserts that every one of the 381 endpoints is
callable through some tool, priced by `socialcrawl_pricing`, present in its
platform docs, and listed with every one of its params and enum values across
the paged listing — so an endpoint added upstream cannot go silently unreachable.

## [1.8.0] - 2026-07-10

Re-sync with the backend registry, bringing coverage from 42 platforms /
323 endpoints to **44 platforms / 357 active endpoints** (+34). This wave adds
the first **non-GET** endpoints to the surface, so the data layer and request
path are now **method-aware** (GET/POST/PATCH/DELETE), and the stateful web
platform gets its own tool. Data regenerated via the standard pipeline (the
backend's `extract-mcp-data.ts` → `npm run generate:data`).

### Added

- **New `socialcrawl_web` tool → the `web` platform (22 endpoints).** Full web
  scraping, search, and browser automation (Firecrawl-backed), driven by one
  `action` parameter. Sync reads (`scrape`, `search`, `map`, `extract`); async
  jobs with a poll/cancel lifecycle (`crawl`, `batch_scrape`, `agent` →
  `job_get`/`job_list`/`job_cancel`); stateful change **monitors**
  (`monitor_create`/`list`/`get`/`update`/`delete`/`checks`); and interactive
  browser **sessions** (`session_create`/`list`/`get`/`execute`/`close`). Path
  ids are validated and URL-encoded (same hardening as `socialcrawl_monitors`).
  `web/parse` (multipart upload) is documented but served directly via REST.
- **New `google_trends` platform (2 endpoints):** `explore` (interest-over-time)
  and `rising` (breakout related queries), DataForSEO-backed.
- **Batch POST endpoints on `socialcrawl_request`.** New `body` parameter carries
  the JSON body for POST batch endpoints — `youtube/videos`, `youtube/channels`,
  `youtube/transcripts`, `prism/comment-lookup`, `prism/profiles` (plus the
  existing `prism/post-stats`). Array/object params (ids/urls/items) go in
  `body`; scalar query params (e.g. YouTube `hl`, marked `in: "query"` in the
  registry) are auto-routed to the query string. JSON-string arrays are coerced
  to real arrays.
- **New endpoints on existing platforms:** `tiktok/comment` and
  `instagram/comment` (single-comment lookup), `youtube/videos` /
  `youtube/channels` / `youtube/transcripts` (batch), `google_play/search-suggestions`,
  `app_store/search-suggestions`, and `prism/handle-audit`.
- **`get_docs` `web` topic** and a `[query param]` marker in `list_endpoints`
  for `in:query` params on POST endpoints.

### Changed

- **Data layer is now method-aware.** `Endpoint.method` is a
  `GET | POST | PATCH | DELETE` union (was the literal `"GET"`); optional params
  can carry an `in: "query" | "body"` marker; `findEndpoint(platform, resource,
  method?)` disambiguates the stateful web resources that share a resource path
  across methods. The extract script (`extract-mcp-data.ts`) now emits the `in`
  marker; `generate-data.ts` emits the real method.
- **`socialcrawl_request` is method-aware** and refuses the `web` platform with a
  pointer to `socialcrawl_web`. GET endpoints are unchanged (query params).
- **Pricing surfaces are method-aware.** The `pricing` doc, `list_endpoints`, and
  per-endpoint doc blocks all show the HTTP method; the pricing table is grouped
  by platform with the shared `/v1/{slug}/…` base in the section header (keeping
  the doc under the 25k truncation limit as the endpoint count grew).
- **Repriced (backend):** `instagram/post/comments`, `reddit/post/comments`,
  `instagram/search/hashtag`, and `twitter/ai-search` moved from standard (1cr)
  to advanced (5cr). Tier split is now standard/advanced/premium = 210/117/30.
- Bumped to **1.8.0** across `package.json`, `server.json`, `constants.ts`,
  README, and the in-server docs; tool count is now **7**.

## [1.7.0] - 2026-07-02

### Added

- **Remote Streamable HTTP transport.** New hosted endpoint `https://mcp.socialcrawl.dev/mcp` (spec rev 2025-11-25, stateless). Auth via `Authorization: Bearer <key>` or `x-api-key` header; the discovery tools work anonymously. New `socialcrawl-mcp-http` bin / `npm run start:http` for self-hosting, plus a Dockerfile.
- **Internal:** credentials are now per-request (`ApiContext`) instead of process-global env; stdio behavior is unchanged.

## [1.6.0] - 2026-06-26

Re-sync with the backend registry, bringing coverage from 42 platforms /
264 endpoints to **42 platforms / 323 active endpoints** (+59). No new
platforms — the growth lands on existing surfaces via new upstreams and
composites. Data layer regenerated via the standard pipeline (the backend's
`extract-mcp-data.ts` → `npm run generate:data`).

### Added

- **LinkedIn expansion → 44 endpoints** (was 9). Re-sourced to the Fresh
  LinkedIn Scraper upstream with a unified-schema port: canonical profiles &
  company pages, `post`, `profile/posts`, `profile/reactions`,
  `post/reposts`, `group/posts`, `company/posts`, `post/comments` +
  `/replies`, people & company-people search, `company/affiliated-pages`,
  the new **`Job`/`JobList`** archetype (`search/jobs`, `company/jobs`,
  `job`), structured profile sub-resources (experiences, educations, skills,
  honors, certifications, publications, volunteers, recommendations,
  interests, images, videos), company insights & job-count, groups, and
  location/school/industry search.
- **Instagram expansion → 32 endpoints** (was 16). New private-API-backed
  capabilities: `followers`, `following`, `similar`, `post/likers`,
  `tagged`, `location/posts`, `stories`, `story/download`, `engagement`
  analytics, `post/stats` (reshare counts), `search/location`,
  `search/music`, `username-suggestions`, and `music/trending`; plus two
  flat-5cr composites — **`profile/reels/full`** and **`profile/posts/full`**
  — that return a creator's whole reels/posts page *with* the per-item share
  count in one call (previously one `post/stats` call per item), each
  reporting a `shares_coverage` fraction and per-leg transparency.
- **YouTube expansion → 25 endpoints** (was 17). New second-upstream
  capabilities: `videos/trending`, `search/advanced`, `playlist/items`,
  `search/suggestions` (autocomplete), and the new **`MediaList`**
  archetype for downloadable media — `video/audio`, `video/files`,
  `video/subtitles`, `video/thumbnails`.

### Changed

- Bumped to **1.6.0**. Tool descriptions, README, badges, `server.json`,
  `package.json`, and the platform table now report 42 platforms /
  323 endpoints.
- **`youtube/video/transcript` re-sourced & repriced — 10cr → 3cr.** Richer
  per-segment data; the segment fields changed from `startMs`/`endMs` to
  `offset`/`duration` (both in seconds). This is the one customer-facing
  shape change. `data-integrity.test.ts` exempts it from the 1/5/10 tier
  ladder (flat 3cr override).
- **Content Analysis aggregates repriced — flat 20cr.** The six
  `content_analysis` data endpoints (`search`, `summary`, `sentiment`,
  `rating-distribution`, `phrase-trends`, `category-trends`) moved off the
  5cr advanced tier to a flat 20cr (`CONTENT_ANALYSIS_COST`); the
  `languages`/`locations`/`categories`/`filters` reference endpoints stay at
  1cr. Credits/overview docs and the tier table updated accordingly.
- `data-integrity.test.ts` — endpoint count → 323; the credit-cost ladder
  exemption now also covers `youtube/video/transcript` and the flat-priced
  `content_analysis` aggregates.
- Platform descriptions for LinkedIn, Instagram, and YouTube refreshed in
  the generator to reflect the new capabilities.

## [1.5.0] - 2026-06-16

Re-sync with the backend registry, bringing coverage from 39 platforms /
221 endpoints to **42 platforms / 264 active endpoints**. Headlined by the
new cross-platform **Prism** composite family. Data layer regenerated via
the standard pipeline (the backend's `extract-mcp-data.ts` →
`npm run generate:data`).

### Added

- **Prism** (30 endpoints) — server-side composite intelligence that fans
  out across many platforms and folds the legs into one unified report,
  each with a per-leg transparency array. Includes universal URL `lookup`
  (0cr), full `comments` harvesting, `brand-mentions`, `demand-signals`,
  `ai-visibility` (AI share-of-voice / GEO), `crisis-radar` +
  `crisis-postmortem`, `reputation`, `share-of-voice`, `creator-vet`,
  `review-integrity`, multi-engine AI consensus `answers`, `video-intel`,
  `app-reviews`, `apps-lookup`, `product-reviews`, `post-stats`,
  `creator-card`, `voice`, and more. Pricing is flat or metered per
  recipe (0–50cr) rather than the 1/5/10 tier ladder.
- **Per-platform Prism composites** — `profile/full` "profile-360" cards
  on TikTok, Instagram, YouTube, Twitter/X, Facebook, and LinkedIn (5cr),
  and `reddit/omni-search` VoC sweep. These keep their platform path and
  carry a `family: "prism"` flag in the backend.
- **Google News** (1: `search`) — real-time Google News SERP search.
- **Google Finance** (3: `quote`, `markets`, `ticker-search`) — financial
  instrument quotes, markets overview, and ticker search.
- **New meta-search lane** — `search/forums` (10cr) alongside
  `search/everywhere`; `naver/brief` (10cr) summary endpoint.
- **`socialcrawl_monitors` tool (new)** — first-class coverage for the
  stateful monitors family (`/v1/monitors/*`), which is deliberately
  **not** a registry endpoint and so isn't reachable through
  `socialcrawl_request` (GET-only). Actions: `create`, `list`, `get`,
  `runs`, `timeseries`, `pause`, `resume`, `delete`. A monitor re-runs any
  registered endpoint or Prism composite on a cadence
  (hourly/daily/weekly/cron), delivers each result to an HMAC-signed
  webhook, evaluates alert rules, and accumulates a per-run time-series.
  Managing monitors costs 0 credits; each scheduled run bills the recipe's
  normal cost. Backed by a new generic `apiRequest` client helper that
  speaks POST/GET/PATCH/DELETE with JSON bodies and `:id` path params.
- **`monitors` docs topic** — `socialcrawl_get_docs` now serves the full
  monitors contract (operations table, create params, alert DSL, billing).
- **Endpoint additions on existing platforms** — Facebook (now 22),
  TikTok (19), YouTube (17), Instagram (16), Naver (12), LinkedIn (9),
  Twitter/X (8), Reddit (7) — largely the `profile/full` / `omni-search`
  composites listed above.

### Changed

- Bumped to **1.5.0**. Tool descriptions, README, badges, `server.json`,
  `package.json`, and the platform table now report 42 platforms /
  264 endpoints.
- `data-integrity.test.ts` — platform count → 42, endpoint count → 264,
  and the credit-cost assertions now recognize flat/metered composite
  pricing (Prism, `profile/full`, `search/*`, `naver/brief`) as
  intentional overrides of the 1/5/10 ladder via an `isFlatPriced`
  exemption; all other endpoints still must follow the ladder.
- `pricing` docs topic now lists every Prism/composite cost as a flat
  override (computed from the endpoint data, so it can never drift).
- Platform descriptions added for `prism`, `google_news`, and
  `google_finance` in `scripts/generate-data.ts`.

### Notes

- **Count scope:** the 42 platforms / 264 endpoints headline counts the
  registry data surface only. Monitors are a stateful resource family, not
  registry rows, so they don't change that headline — they're exposed as
  the separate `socialcrawl_monitors` tool (7 operations).
- Prism composites that stream (`prism/comments`, `reddit/omni-search`)
  are read as JSON through the `socialcrawl_request` tool — SSE chunks
  require calling the HTTP endpoint directly with `Accept:
  text/event-stream`. Metered endpoints display their base cost in the
  request header; actual billing (with auto-refunds) is reported in the
  response envelope's `credits_used`.

## [1.4.0] - 2026-06-12

Full re-sync with the backend registry, bringing total coverage from
27 platforms / 133 endpoints to **39 platforms / 221 active endpoints**.
The data layer is now generated straight from the backend registry via a
durable pipeline (`scripts/generate-data.ts` + the backend's
`extract-mcp-data.ts`) instead of one-off extraction scripts.

### Added

- **Commerce & product reviews** — Amazon (5: product search, ASIN
  detail, reviews, sellers, shop pages) and Google Shopping (4: product
  search, product detail, cross-retailer reviews, sellers).
- **App stores** — Google Play (8) and Apple App Store (8): app search,
  full app details, reviews, store charts, the premium listings-search
  database, and categories/locations/languages reference data.
- **Places & travel** — Tripadvisor (2: place search, traveler reviews)
  and Google Business Profile / Travel under `google` (info, extended
  reviews, owner updates, Q&A, hotel search, hotel details).
- **Business reputation** — Trustpilot (2: business search, company
  reviews).
- **Naver** (11) — Korea's #1 search portal: blog, news, book,
  encyclopedia, cafe article, KiN, local, shopping, doc, image, web.
- **Content Analysis** (10) — cross-web brand mentions with 6-axis
  sentiment, summaries, rating distributions, phrase/category trends,
  and reference data.
- **New social platforms** — Kwai (3), Bluesky (3), Rumble (5),
  Spotify (6), TikTok Shop (5, split out of `tiktok`).
- **Many endpoint additions on existing platforms** — Facebook events +
  Marketplace + ad transcripts (now 21), TikTok comment replies / songs
  / profile region (18), Instagram trending reels + hashtag/profile
  search (15), YouTube sponsors / playlists / lives / community posts
  (16), LinkedIn post search + transcripts (8), Pinterest url-stats (5),
  Twitch videos + schedules (4).
- **`pricing` docs topic** — `socialcrawl_get_docs` now serves a
  generated per-endpoint pricing reference: tier ladder with live
  counts, flat overrides, and the cost of every endpoint grouped by
  platform. Computed from the endpoint data so it can never drift.
- **`npm run generate:data`** — regenerates `src/data/endpoints.ts` and
  `src/data/platforms.ts` from `registry-dump.json` (produced by the
  backend's `packages/social-api/scripts/extract-mcp-data.ts`).

### Changed

- Tool descriptions, README, badges, `server.json`, and the platform
  table now report 39 platforms / 221 endpoints, with counts computed
  from the bundled data instead of hardcoded strings.
- `credits` docs topic expanded: tier examples cover the commerce /
  app-store / content-analysis surfaces and point to the new `pricing`
  topic.
- Endpoint data now reflects current registry semantics — e.g.
  `tiktok/profile` accepts `handle` OR `user_id` (oneOf group).

### Removed

- Soft-disabled endpoints are no longer advertised (they 503 at the
  router): TikTok Creative Center (`songs/popular`, `creators/popular`,
  `hashtags/popular`, `videos/popular`), `reddit/ad` + `reddit/ads/search`
  (dropped upstream), SoundCloud (all 3, broken upstream), and
  `polymarket/search`.

## [1.3.0] - 2026-05-05

Adds 6 new platforms and 25 new endpoints, bringing total coverage to
**27 platforms / 133 endpoints**. Mirrors the backend additions shipped
on 2026-04-28.

### Added

- **GitHub** (12 endpoints) — `profile`, `profile/repos`, `repo`,
  `repo/readme`, `repo/releases`, `repo/issues`, `issue`,
  `issue/comments`, `search`, plus three server-side composite endpoints
  (`repo/top-issues` 5cr, `repo/dossier` 5cr, `user/profile-velocity`
  10cr). Backed by the official GitHub REST API.
- **Hacker News** (4 endpoints) — `search`, `story`, `story/comments`,
  `profile`. Backed by the public Algolia HN API; no upstream auth.
- **Polymarket** (2 endpoints) — `search` (1cr) and `research` (5cr,
  multi-query fan-out + ranking).
- **Tavily** (4 endpoints) — `search` (with optional LLM-synthesised
  answer), `extract`, `map`, `crawl`. All standard tier.
- **Perplexity** (1 endpoint) — `research` via Sonar with cited sources.
- **Universal Search** (1 endpoint) — `GET /v1/search/everywhere`. Fans
  one query out across 12 platforms in parallel with LLM-planned,
  RRF-fused, LLM-reranked results. Flat **20 credits** per call (the
  first endpoint to override the 1/5/10 tier ladder).
- **Twitter `ai-search`** — natural-language X search via xAI Grok with
  `from_handles` / `exclude_handles` / `from_date` / `to_date` filters.
  Returns `{ answer, sources, tool_calls_count }`. Twitter platform now
  has 7 endpoints (was 6).

### Changed

- README, badges, and platform table updated to reflect 27 platforms /
  133 endpoints.
- `server.json` and `package.json` descriptions broadened to mention web
  research, prediction markets, and universal meta-search.
- `getDoc("credits")` now documents the flat 20cr `search/everywhere`
  override.
- `data-integrity.test.ts` adjusted: platform count → 27, endpoint count
  → 133, allowed credit costs include 20 for the universal-search
  override.

### Notes

- Streaming SSE on `/v1/search/everywhere` is not exposed through the
  MCP tool — the `socialcrawl_request` tool always reads JSON. Agents
  who want live chunks should call the HTTP endpoint directly with
  `Accept: text/event-stream`.
- No new MCP tool was added; the new endpoints flow through the
  existing `socialcrawl_request` tool. They are discoverable via
  `socialcrawl_list_platforms` / `socialcrawl_list_endpoints`.

## [1.2.0] - prior release

Initial published baseline tracked in this changelog. See git history
for details.
