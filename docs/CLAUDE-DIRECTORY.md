# SocialCrawl in the Claude directory

This page describes the edition of SocialCrawl that Claude's connector directory lists. Its address is `https://mcp.socialcrawl.dev/mcp/claude-directory`.

It is a smaller server than the one at `https://mcp.socialcrawl.dev/mcp`. It has one purpose: research into what people publish about a topic, a product or a place.

## What it can do

| Job | Sources |
|---|---|
| Find posts about a topic | TikTok, Instagram, YouTube, Reddit, X, Threads, Bluesky, Hacker News, Stack Overflow, Naver blogs, news |
| Read one post you have a link to | TikTok, Instagram, YouTube, Reddit, X |
| Read the comments or answers under it | TikTok, Instagram, YouTube, Reddit, X, Bluesky, Hacker News, Product Hunt, Stack Overflow |
| Get a video's transcript | TikTok, YouTube, Instagram |
| Find a product, business or app and read its reviews | Amazon, Trustpilot, Google Maps, Yelp, G2, App Store, Google Play |
| See what is rising | Google Trends, TikTok hashtags, YouTube, X, Product Hunt |
| Find open-source projects and their issues | GitHub |

Two more tools are free: one shows your own credit balance, and one reads the rest of a result that was too large to show at once.

Example prompts:

1. "Search Reddit for what people say about standing desks and sum up the main complaints."
2. "Find coffee shops in London on Google Maps and tell me what the reviews of the first one praise."
3. "Read the latest Google Play reviews of Spotify and group them by problem."

## What it leaves out

- **Looking up people.** There are no profile, follower, people search, creator search, LinkedIn or contact tools. Searches on Reddit, X, Threads, Bluesky and GitHub refuse operators that narrow a search to one account, such as `from:`, and Reddit user pages are refused.
- **Details about authors.** The author of a post, comment or review is shown only by the public name they used. Follower counts, bios, links, locations and every other author detail are removed, and so are e-mail addresses and phone number fields. Text that people wrote is otherwise unchanged.
- **Monitoring.** Nothing runs on a schedule or in the background, and nothing follows an account.
- **General web access.** No tool opens a web address of your choice, crawls a site, drives a browser or calls an endpoint by name. Tools that take a link take a link to a post, video, product or repository on the platform they are named after.
- **Writing.** No tool creates, changes, sends or deletes anything, on SocialCrawl or on a platform. Calls do spend credits.

## Where the data comes from

The tools call SocialCrawl's own API. The API collects public pages itself and through data providers. Hacker News search, GitHub and Bluesky search use those services' public APIs. Most other sources are not read through the platform's official API. SocialCrawl is not affiliated with the platforms.

Authors are not notified when a public post, comment or review appears in a result. Anyone can object, or ask to be left out, through the [Public Data Notice](https://www.socialcrawl.dev/legal/public-data-notice). Our [terms](https://www.socialcrawl.dev/legal/terms-and-conditions) forbid using the data for surveillance of individuals or to follow private individuals.

A result too large to show is kept in memory for up to 30 minutes so the rest can be read. The [privacy policy](https://www.socialcrawl.dev/legal/privacy-policy) covers everything else we keep.

## Sign-in and cost

Claude asks you to sign in to SocialCrawl on the first call. A new account is free and has 100 credits. Each tool's description states its price. A call quoted above 100 credits asks you before it spends, and failed calls are free.

To disconnect, remove SocialCrawl from your connectors in Claude, or end the connection on the Connected apps page of your SocialCrawl dashboard.

Questions: socialcrawl@ridio.io

## For maintainers

The tools are a hand-written list in `src/claude-directory-surface.ts`, so a catalogue sync never adds one. This page and the directory listing promise the limits above, and `src/__tests__/claude-directory-surface.test.ts` holds them. Change all three together, and tell Anthropic about material changes (directory policy 3.H).
