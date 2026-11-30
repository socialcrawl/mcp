/**
 * Written text for /chatgpt tools whose registry wording OpenAI's tool scan
 * refused or would refuse (30/11/2026): a read whose text says it carries on
 * in the background, a comparison with another product, a title that says
 * "every" over a capped call, two prices in one description, telegraphic
 * text with arrows. Only this surface reads it; /mcp and the API docs keep
 * the registry text.
 *
 * Every fact here comes from the endpoint's own registry entry. Paths such as
 * `blog/search` are fine: the surface turns them into tool names. The rules in
 * chatgpt-surface.test.ts hold for every tool, so a new endpoint whose
 * registry text breaks one fails the suite until it has an entry here.
 */
export interface ToolText {
  title?: string;
  summary?: string;
  useWhen?: string;
  /** Replaces the cost sentence when the price is not per call. */
  cost?: string;
  /** Argument descriptions to replace; null leaves the argument out. */
  params?: Record<string, string | null>;
}

export const TOOL_TEXT: Record<string, ToolText> = {
  // ── Reads whose text promised background work or stored state ──
  get_prism_discover: {
    summary: "Search many platforms for posts on a topic or brand, keep a date window, judge each row for relevance and return the posts.",
    useWhen: "Use it to collect what people say about a topic or a brand across platforms in one call.",
    params: {
      keywords: "Comma-separated searches, up to 6 in one call. Each runs once on each platform.",
      depth: "quick (at most 3 fast platforms, about 15 s) or standard (the default).",
      pages_per_platform: "Pages per search, 1 (the default) to 3.",
      continue: "The token in data.next.continue_url: fetches the next platform pages of the searches that reported more.",
    },
  },
  get_prism_creators: {
    summary:
      "Find creators (influencers) who post about a niche on TikTok, Instagram, YouTube, X and LinkedIn, or measure and rank creators you already have.",
    useWhen: "Use it to search for or rank creators in one call.",
    params: {
      limit: "Creators to deliver, up to 100 (default 20).",
      depth: "quick (profile-level creators, no posts read, at most three platforms) or standard (the default, which reads each creator's recent posts).",
      deadline_s: "Seconds this call may wait, 10 to 96 (default 40, quick 15).",
    },
  },
  get_prism_profile_comments: {
    useWhen: "Use it to check an account's own recent posts for new comments, passing a recent since date.",
  },
  get_prism_jobs_by_job_id: {
    useWhen: "Use it to check a background job's progress and read its rows page by page.",
    params: { job_id: "The job id (bj_…) from the job's data.job_id." },
  },
  get_twitter_ai_search: {
    title: "Ask a question about posts on X",
    summary: "Answer an open question about posts on X, using a model that searches X and cites the posts it used.",
    useWhen: "Use it for open questions such as what an account said this week. A thin answer means few posts were found, so confirm with search_twitter_tweets.",
  },
  search_telegram: {
    params: { date_posted: "Only pages the search index dates within this window: last-hour, last-day, last-week, last-month or last-year." },
  },
  search_linkedin_hashtag: { useWhen: "Use it to find posts that carry a hashtag. Keyword search across posts is search/posts." },
  search_linkedin_posts: {
    useWhen: "Use it to find public LinkedIn posts that match a keyword; it reads LinkedIn's own post search at request time, newest first with sort_by=date_posted or by relevance.",
  },
  get_linkedin_company_job_count: { useWhen: "Use it to read a company's current open job count without paging through company/jobs." },
  get_naver_place_reviews: {
    useWhen: "Use it to read recent visitor reviews; send since to keep only reviews from that date on, and read the sentiment labels on each review.",
  },
  get_naver_blog_posts: {
    title: "List a Naver blog's posts, newest first (블로그 글 목록)",
    summary: "List the posts of a Naver blog, newest first, page by page (블로그 글 목록).",
    useWhen: "Use it to read a blog's posts with the cursor. To find posts by keyword, use blog/search.",
  },

  // ── Comparisons with other products or ways of working ──
  get_reddit_profile_comments: {
    summary: "Read a Reddit account's own comments, newest first.",
    useWhen:
      "Use it when you need the account's actual comment history. It costs 2 credits per comment returned; search/comments with query=author:<name> costs 1 credit a page but returns fewer rows.",
  },
  get_naver_search_trend: {
    useWhen: "Use it to see how Korean search demand for a term changes over time. To compare terms, put them in one call as groups; separate calls are not on the same scale.",
  },
  get_linkedin_profile_posts_archive: {
    title: "A LinkedIn member's post history, 100 per page",
    summary: "Read a LinkedIn member's posts 100 a page, further back than profile/posts goes, with exact publish times and share counts.",
    useWhen: "It costs 5 credits per post returned, so check profile/posts first: it covers up to 100 posts at a lower price.",
  },
  get_douyin_profile: {
    summary: "Get a Douyin creator profile, without its videos.",
    useWhen: "Use it to read a creator's follower count; call it again later to see how the count changes.",
  },
  get_youtube_playlist: { useWhen: "Use it when you have a playlist id; playlist/items returns the same rows." },
  get_youtube_playlist_items: { useWhen: "Use it when you have a playlist id; add include=engagement for counts and durations." },
  get_prism_ai_visibility: {
    title: "Measure a brand's mentions in AI answers",
    summary: "Ask a set of prompts to AI engines several times and report how often each brand appears, with a ranking of the domains the answers cite.",
    useWhen: "Use it to track a brand's visibility in AI answers and see which sites those answers cite.",
  },
  get_prism_korea_gap: {
    summary: "Compare what is said about a brand or topic worldwide with what is said on Naver in Korea, both ways.",
    useWhen: "Use it to see whether a brand's Korean conversation matches its global one.",
  },
  get_prism_audience_overlap: {
    summary: "Measure how much two TikTok creators' commenter audiences overlap, with the shared-fan count and a confidence label.",
    useWhen: "Use it to check for duplicate reach before booking both creators.",
  },
  get_prism_share_of_voice: {
    summary: "Compare 2 to 5 brands by engagement-weighted share of voice, split between web and social, with an emotion breakdown.",
    useWhen: "Use it to compare brands against each other in one call; brand-mentions covers a single keyword.",
  },
  get_prism_review_integrity: {
    summary: "Check a product's or business's reviews across sources for signs of inflated or paid ratings, using fixed statistical rules.",
    useWhen: "Use it when you suspect inflated or paid reviews; product-reviews tells you what buyers said.",
  },
  get_utility_llms: {
    title: "Get an overview of the API for AI agents",
    summary: "Return an overview of the SocialCrawl API for an AI agent to read.",
    useWhen: "Use it when an agent should learn the API in one call.",
    cost: "Costs 0 credits per call.",
  },

  get_youtube_profile_full: {
    useWhen: "Use it when you want the channel and its recent videos together; if the videos cannot be fetched you still get the profile with those metrics empty.",
  },
  get_twitter_profile_full: {
    useWhen:
      "Use it when you want the profile and recent posts together. The metrics are computed from one fetch of the account's posts, so check _warnings before reading cadence as a true rate.",
  },
  get_facebook_profile_full: {
    useWhen: "Use it when you want the profile and recent posts together; the profile still comes back even if the posts part fails.",
  },
  get_search_multi: {
    useWhen: "Use it to see each platform's own results for one query; for a ranked, summarised answer, use get_search_everywhere.",
  },

  // ── API paths with no tool behind them ──
  create_prism_discover_inputs: {
    useWhen: "Use it when a list of authors to keep, or of posts you hold, is too long for a URL; pass its id to get_prism_discover.",
  },
  run_google_business_reviews_history: {
    useWhen: "Use it when a place has more reviews than the 1,000 one business reviews call returns.",
    params: { depth: "How many reviews to collect, 1 to 10,000. The job's results are read page by page with offset and limit." },
  },
  run_trustpilot_reviews_history: {
    params: { depth: "How many reviews to collect, 1 to 10,000. The job's results are read page by page with offset and limit." },
  },

  // ── Titles that promised every, any or everything ──
  get_google_business_contributor_reviews: {
    title: "Get a Google Maps reviewer's reviews",
    summary: "Get the reviews one Google Maps reviewer has written, up to the limit you set.",
    useWhen: "Use it when a review looks suspicious or influential and you want to see what else that reviewer has posted, or to profile a Local Guide.",
  },
  get_prism_comments: {
    title: "Get a post's comments with replies nested",
    summary: "Get a post's comments with replies nested, paging through them up to the max you set (default 1,000 top-level comments).",
    useWhen: "Use it to collect a comment thread in one request, without paging the platform's own comments tool.",
  },
  get_prism_video_intel: {
    title: "Get a video's details, stats and top comments",
    summary: "Get one video's details, stats and top comments from a YouTube, TikTok, Rumble or Instagram URL, with an optional transcript and commenter sample.",
    useWhen: "Use it to read one video in one call rather than separate detail, comments and transcript calls.",
  },
  get_prism_lookup: {
    title: "Look up a post, video, product or repo URL",
    summary: "Take the URL of one post, video, product or repository and return its details from the matching platform.",
    useWhen: "Use it when you have such a URL and do not know which platform tool fits. Profile, channel and storefront URLs are not accepted.",
  },
  get_search_everywhere: {
    title: "Search a topic across 18 platforms",
    summary: "Search one topic across up to 18 social platforms and return ranked results.",
    useWhen: "Use it when you want a topic's coverage across platforms in one call.",
    cost: "Costs 20 credits per search; each keyword and each language you add is its own search.",
    params: {
      sort: "relevance, recent or engagement.",
      max_per_platform: "1 to 100 rows per platform.",
      deadline_s: "Time limit in seconds, 8 to 96.",
    },
  },
  run_search_everywhere: {
    summary: "Run a list of searches across platforms as one background run, or turn a search into a watch that repeats on a schedule and delivers only new rows.",
    cost: "Costs 20 credits per search; dry_run is free.",
  },
  get_twitter_tweet_thread: { title: "Get an X thread in order from one of its posts" },
  get_linkedin_profile_complete: { title: "LinkedIn profile with experience, education and skills" },
  get_g2_categories: { title: "List G2 category URLs" },
  get_walmart_offers: { title: "Get the sellers offering a Walmart product" },
  get_utility_endpoints: { title: "List the available endpoints" },
  get_utility_endpoint: { title: "How to use one endpoint" },
  get_producthunt_leaderboard: { title: "Product Hunt leaderboard for a period" },
  get_goodreads_book_editions: {
    title: "List editions of a Goodreads book",
    summary: "List the editions of a Goodreads book, up to the limit you set.",
  },
  get_github_repo_dossier: {
    title: "Get a GitHub repository overview",
    summary: "Get an overview of a GitHub repository in one call: its details, README, releases and issues.",
    useWhen: "Use it when a single call should give you enough to summarise a project.",
  },
  get_github_user_profile_velocity: {
    title: "Get a GitHub user's activity summary",
    summary: "Get a summary of how active a GitHub developer is and where they contribute.",
  },
  get_us_congress_trades_ticker_trades: { useWhen: "Use it after stats/tickers to list the filings on that symbol, paged with limit and offset." },
  get_us_congress_trades_stats: { title: "US Congress trades dataset summary", useWhen: "Use it first to see how many trades the dataset holds before paging through them." },
  search_redfin: { useWhen: "Use it to list an area's homes for sale or recent sales; narrow the area when a search reaches its limit." },

  // ── One price and one behaviour per tool ──
  search_instagram_hashtag: {
    title: "Get posts for an Instagram hashtag",
    summary: "Get posts for one Instagram hashtag, ranked top, recent or clips, paged with a cursor.",
    useWhen: "Use it when you already have the hashtag. For keyword or topic discovery, use search/reels.",
  },
  search_instagram_reels: {
    title: "Search Instagram reels by keyword",
    summary: "Search Instagram for reels about a brand, phrase or subject, with view counts.",
    useWhen: "Use it for keyword and topic discovery on Instagram. For a hashtag you already have, use search/hashtag; for share counts, post/stats.",
  },
  get_youtube_channel_about: {
    summary: "Get a YouTube channel's public contact email and country.",
    useWhen: "Use it for outreach when get_youtube_channel returned no email. A first read can take up to 5 minutes.",
    cost: "Costs 25 credits when an address comes back; you are charged only when an address is returned.",
  },
  get_yelp_business_info: {
    title: "Get a Yelp business by its id",
    summary: "Get one Yelp business by its Yelp id (encid).",
    useWhen: "Use it when you already have the business id; to find businesses by term and location, use search_yelp.",
  },
  get_linkedin_profile_all: {
    title: "A LinkedIn member's profile, counts and interests",
    summary: "Get a LinkedIn member's profile, counts, interests and similar profiles in one call.",
    useWhen: "Use it when you want those parts together rather than calling get_linkedin_profile, profile/complete, profile/stats and the interests tools one by one.",
  },

  // ── Text a reader could not follow ──
  get_instagram_media_screen_text: {
    summary: "Read the text shown in an Instagram post's images or video, such as carousel headlines or text on a reel's cover.",
    useWhen:
      "Use it for text designed into the post itself. The caption comes from get_instagram_post and the spoken words from media/transcript. On a reel it reads the cover unless frames is all.",
  },
  get_tiktok_video_screen_text: {
    summary: "Read the text shown on screen in a TikTok video, such as overlay captions.",
    useWhen: "Use it for text designed into the video itself. The caption comes from get_tiktok_post and the spoken words from post/transcript.",
  },
  get_youtube_transcripts: { summary: "Get transcripts for up to 100 YouTube videos, one row per video id. Failed ids are refunded." },
  get_reddit_omni_search: {
    summary: "Search Reddit for one keyword and return matching threads with their subreddit and top comments.",
    useWhen: "Use it to read what people say about a topic on Reddit in one call. It is slow, and some threads may be only loosely related.",
  },
  get_prism_answers: {
    summary: "Ask one question to Perplexity, Grok and Tavily and return each answer as written, with merged citations and a table of where the answers agree.",
    useWhen: "Use it when you want several AI answers to one question and the sources they cite.",
  },
  get_prism_post_stats: { summary: "Take up to 100 post URLs from different platforms and return each post's current engagement. Failed URLs are refunded." },
  get_prism_profiles: { summary: "Take up to 50 platform and handle pairs and return one profile per row. Failed handles are refunded." },
  get_prism_post_comments: {
    summary: "Take up to 25 post URLs from different platforms and return each post's comments in one call, priced per page like the comment tools.",
  },
  get_prism_demand_signals: {
    title: "Get a consumer demand index for a product",
    summary: "Combine app-review velocity, web mention trend, Reddit velocity and commerce review levels into one demand index for a product.",
    useWhen: "Use it to gauge whether interest in a product is rising.",
  },
  get_prism_crisis_radar: {
    summary: "Check whether a brand's daily mention volume and negative share are unusually high against recent days, and grade the severity if so.",
    useWhen: "Use it to check for a sudden spike in negative chatter; when it triggers, crisis-postmortem gives the full timeline.",
  },
  get_prism_devtool_pulse: {
    summary: "Report on a developer tool from its GitHub repository, Hacker News reaction, Reddit posts and developer-blog mentions, in one call.",
    useWhen: "Use it to judge a developer tool's momentum in one request.",
  },
  get_prism_earned_media: {
    summary: "List news, tech-press and recent web coverage of a brand, with duplicates removed and ranked, and a count by outlet.",
    useWhen: "Use it to track press coverage in one call, and add a competitor to see which outlets covered them.",
  },
  get_prism_truthsocial_pulse: {
    summary: "Get a Truth Social account's profile, recent posts, post details and related news in one call.",
    useWhen: "Use it to follow one Truth Social account in a single request; the platform has no search.",
  },
  get_prism_creator_card: {
    summary: "Return the profiles for one handle on TikTok, Instagram, YouTube, X and more platforms.",
    useWhen: "Use it to look up the same handle on several platforms at once; handle-audit adds scoring and estimates.",
  },
  get_prism_format_lift: {
    summary: "Compare a creator's posts by the kind of opening hook, with each post's result divided by that creator's own median.",
    useWhen: "Use it to see which kind of hook performs best for one creator.",
  },
  get_prism_earliness: {
    summary: "Show when a term first appeared on each platform, and whether that came before it showed in search trends or in ads.",
    useWhen: "Use it to see how early a term surfaced. A different subject that shares the words does not count as a first sighting.",
  },
  get_prism_handle_audit: {
    summary: "Score a handle on several platforms, rank the best matches, and estimate the data volume and credit cost of collecting it.",
    useWhen: "Use it to vet a creator or brand name across platforms in one call.",
  },
  get_prism_apps_lookup: {
    summary: "Find one app on Google Play and the App Store, check that the titles match, and compare ratings and listings across both stores.",
  },
  get_prism_launch_echo: {
    useWhen: "Use it right after a launch to gather the reaction in one call; devtool-pulse covers a tool's ongoing health.",
  },
  get_search_forums: {
    summary: "Search Reddit, Hacker News and Naver 지식iN and 카페 in one call, with top comments included on the leading threads.",
    useWhen: "Use it when you want what people are asking and answering in forums; get_search_everywhere also covers video, code and social posts.",
  },
  get_search_creators: {
    summary: "Find creators on TikTok, Threads and Instagram for a topic, ranked by relevance, followers and verification. Add YouTube, X or Facebook with sources.",
    useWhen: "Use it to find creators about a topic in one call; add country for one Latin American, Spanish or Brazilian market.",
  },
  get_search_news: {
    title: "Search news in several countries",
    summary: "Search news for one query across several countries in one call, from two news indexes, and merge the articles.",
    useWhen: "Use it for news coverage across several countries at once; for one topic across social platforms, use get_search_everywhere.",
  },
  get_polymarket_research: {
    title: "Research Polymarket markets on a topic",
    summary: "Find Polymarket markets on a topic by running several searches and dropping results that are not about it.",
    useWhen: "Use it to get a focused list of markets on a subject.",
  },
  get_pinterest_board: {
    summary: "Get the pins on a Pinterest board from its URL, about 15 pins a page.",
    useWhen: "Use it when you have a board URL; pass the cursor for the next page, and add include=engagement for pin dates at 1 credit a row. user/boards finds a user's boards.",
  },
  get_tiktok_trending: {
    summary: "Get TikTok's trending feed, worldwide by default or for one country with feed=local.",
    useWhen: "Use feed=local for videos mostly from one country. The default feed is largely worldwide whatever region you pass, so filter on post.ext.region.",
  },
  get_instagram_story_download: {
    title: "Get one Instagram story's media",
    summary: "Get the media of one Instagram story.",
    useWhen: "Use it after get_instagram_stories: pass the author's user_id and the story_id it returned.",
  },
  get_finance_news: {
    useWhen: "Use it to find news that may explain a price move. Pass a bare ticker such as AAPL, or quote's AAPL:NASDAQ form; the suffix is ignored. The news is delayed.",
  },
  run_web_sessions_by_session_id_execute: {
    title: "Run code in an open web session",
    summary: "Run a snippet of node, python or bash code in a web session you already opened, to click, type or read the live page.",
    useWhen: "Use it to work a page step by step. With node the value comes back as the result; bash and python return what they print.",
  },
};
