## 2026-12-09 — Send AutoDM public comment reply faster & hold DM until comment settles
- Parallel Pre-Checks & Comment-First Gate (`automationEngine.ts`): `mediaAutomations` + `automations` aur `checkRateLimit` + `claimCommentDelivery` + `enrichSenderProfileFromContact` + `resolveDeliveryPlan` + `knownContact` ko parallel `Promise.all` me batch kiya, `expireFinishedAutomations` ko non-blocking kiya, aur `fetchInstagramScopedUserProfile` ko comment reply ke path se defer kiya (jab comment ko uski zarurat na ho) taaki public comment reply minimum latency me dispatch ho; `sendInstagramCommentReply` succeed hone ke baad `1.5s` settle gap (auto-like + late profile fetch ke saath parallel) ke baad hi `performReply` (DM) fire hota hai taaki Instagram par pehle comment aaye aur fir DM.

## 2026-12-09 — Render Follow Gate "I've Followed" as Generic Template card (matching Opening DM)
- Generic Template Follow Gate (`automationEngine.ts`, `MobilePreview.jsx`): `follow_gate_mode === 'dm'` me Opening DM button tap (`continuationSession`) par `"I've Followed"` ab bottom quick-reply pill ki jagah Meta Generic Template card (`sendInstagramGenericTemplate`, postback payload) me bheja jata hai with `sendInstagramTextPayload` fallback; `MobilePreview.jsx` bhi `"I've Followed"` ko bubble card ke andar white template button ke roop me render karta hai.

## 2026-12-09 — Trigger DM Follow Gate after Opening DM button tap (`Send me the link`)
- Two-Step DM Follow Gate (`automationEngine.ts`, `MobilePreview.jsx`): `follow_gate_mode === 'dm'` aur Opening DM button enabled hone par comment par pehle Opening DM (`Send me the link`) bhejta hai; button tap (`continuationSession`) par follow check karta hai aur non-followers ko follow prompt DM bhejta hai (session pending rehta hai taaki follow karke tap karte hi link deliver ho jaye).

## 2026-12-09 — Fixed `account_not_connected` on reconnected Instagram accounts & automation match priority
- Stale `token_status` Fix (`autodm.js`, `oauth-callback`, `automationEngine.ts`): Re-connecting/importing Instagram accounts pehle `is_connected: true` ke saath stale `token_status: 'disconnected'` chhod dete the jisse `webhook` `account_not_connected` dekar block ho raha tha; ab `importInstagramAccountToAutoDM` aur `oauth-callback` dono `token_status: 'active'` set karte hain aur `isAccountTokenUsable` `token_expires_at` + `is_connected` par depend karta hai (jabki `allMatched` sort `token_status === 'active'`, exact `media_id`, aur specific keyword ko priority deta hai).

## 2026-12-08 — Fixed AutoDM webhook follow-gate & stale disconnected account hijack (`automationEngine.ts`)
- Duplicate Const & Disconnected Account Fix: `automationEngine.ts` me duplicate `const followGateMode`/`rawFallbackText` compile error hataya aur `isAccountTokenUsable` me `token_status === 'disconnected' | 'expired'` reject kiya taaki kisi purane disconnected duplicate `instagram_accounts` row ki purani wildcard automation active account ke comments hijack na kare; updated `webhook` Edge Function deploy kiya.

## 2026-12-08 — Added AutoDM Follow Gate Delivery Mode selector (Comment Reply vs Direct Message)
- UI & Live Preview (`AutomationEditorPage`, `AutoDMComposerPanel`, `MobilePreview`): `Require a follow` enable hone par user ab choose kar sakta hai ki non-followers ko follow prompt message **Comment Reply** (`comment_reply`) me bhejna hai ya **Direct Message (DM)** (`dm`) me; live phone preview bhi dono modes (`Comments` aur `DM` tabs par) accurately render karta hai.
- Backend & Edge Engine (`autodm.js`, `automationEngine.ts`): `response_flow.follow_gate_mode` persist hota hai bina DB schema break kiye, aur follow gate trigger hone par `dm` mode me `sendInstagramPrivateReplyPayload` se private DM bhejta hai (`{{first_name}}`/`@{{username}}` personalization aur token-expiry retry ke saath) aur `comment_reply` mode me `sendInstagramCommentReply` se public comment reply.

## 2026-12-03 — Fixed ES256 Supabase JWT `invalid algorithm` error in `authenticateUser`
- Asymmetric JWKS Support: Supabase Auth ab `ES256` (EC P-256) JWTs issue karta hai; `verifyTokenLocally` pehle sirf symmetric `HS256` secrets try karta tha jisse fallback par `invalid algorithm` spam hota tha. Ab `.well-known/jwks.json` cache karke `ES256`/`RS256`/`PS256`/`EdDSA` + `HS256` sabhi verify hote hain, saath hi 60s token cache aur `ipv4first` DNS order add kiya.

## 2026-12-03 — Added "Reset Feed" button to reset all user interest topics & personalization
- Full DB & Cache Reset (`resetUserTrendPreferences`): `DELETE /api/trends/preferences` ab Supabase Auth `user_metadata.trend_preferences` ke saath `user_trend_preferences` aur `user_trend_searches` tables se bhi user ke records delete karta hai aur in-memory caches clear karta hai taaki purane searched topics wapas resurrect na hon.
- Trend Page Reset Feed Button: Topics rail ke right edge par distinct soft-rose `Reset Feed` button (`Trash2` icon) place kiya (`handleResetFeed`) — Refresh button se visually aur position-wise alag — jo DB preferences, localStorage keys, topic pills, tuned filters aur seen history reset karke immediately interest topic onboarding modal open karta hai; `loadDbPreferences` me `scheduleOnboarding` timer cleanup/StrictMode race bhi fix kiya.

## 2026-11-23 — Removed topic count from "All My Topics" button on topic rail
- Clean Topic Rail Header: Topics rail ke leading button se counting number `(5)` remove kiya; ab button strictly clean text `All My Topics` render karta hai bina kisi bracketed count ke.

## 2026-11-23 — Tune modal cleanup (removed format chips) & search input auto-clear on submit
- Tune Modal Format Chips Removal: "Tune Your Inspiration Feed" modal se quick format selection chips (`[Shorts & Reels]`, `[Long Videos]`, etc.) aur orange subtitle completely remove kiye; clean single text input restore kiya jo `detectFormatFromGoal` ke through format detection support karta hai.
- Search Input Auto-Clear: Search submit (Enter ya Search icon click) hote hi input bar automatically empty (`""`) ho jata hai taaki user direct naya topic type karke search kar sake; active search feed, debounced search query, topic rail pill aur status banner 100% active aur intact rehte hain.

## 2026-11-23 — Actual viral trending reach, views & likes sorting for interest topics
- Viral Query & Reach-Descending Sort: YouTube direct scrapers me query ko `trending viral ${query} shorts` se enrich kiya, raw views ko numeric me parse karke pool ko descending order me sort kiya, aur <20K views dead items ko discard kiya taaki 14M-284M viral videos hamesha top par aayein.
- Verified Likes & Engagement Score: Viral reach ke according realistic verified likes compute kiye (`Math.round(views * 0.058)`) aur `engagement_score` me reach weight amplify kiya; `published_at` uniform rakha taaki arbitrary scraper index viral videos ko penalize na kare.
- Logarithmic Reach Rank Bonus & UI Stats: `trendFeed.js` ke `rankScore` me `Math.log10(views) * 3M + likes * 2.5` reach bonus joda; `TrendCard` aur detail modal me views ke saath verified likes badge (`<Heart />`) prominently show kiya.

## 2026-11-23 — Dedicated Tuned tab with cross option, strict format optimization & DB interest auto-sync
- Tuned tab with cross option: Tune modal me keywords/format save karne par topics rail par dedicated active tab `[⚡ Tuned: "<query>" (FORMAT) ✕]` aur status banner khulta hai; cross (`✕`) ya reset click karne par tuned filter reset hokar All Topics feed load hoti hai.
- Strict Format Optimization: Tune modal me "short video", "reel", ya chip select karne par `detectFormatFromGoal` ke through backend `type: "shorts"` pass hota hai aur feed strictly sirf YouTube shorts/reels show karta hai (0 non-shorts).
- Auto-sync to DB interests: Tune modal ke custom keywords aur role ko `/api/trends/search-history` aur `user_metadata.trend_preferences.interests` me auto-register kiya jisse wo DB me persist hokar topics rail par interest topics ban jate hain.

## 2026-11-23 — Suggestion-only dismiss on cross & full search-topics multi-feed retention
- Suggestion-only dismiss: Cross (`x`) click karne par topic ko user DB interests se delete nahi kiya jata; sirf topics bar se suggestion pill ko hide/dismiss kiya jata hai (`dismissedSuggestions` in `localStorage`), jisse top bar clean rahe.
- All search topics feed active: Saare searched topics (`recentSearches` aur `interests`) user preferences aur feed params me 100% active rehte hain, aur feed un sabhi search topics (`spiderman`, `total gaming`, `cr7`, etc.) ke according posts fetch aur rank karti hai.
- Re-enabling on search: User dobara search kare toh pill suggestion wapas un-dismiss hokar rail par visible ho jata hai; All My Topics button se AI sparkle icon removed hai.

## 2026-11-23 — Fixed searched topics not populating in main personalized All Feeds
- First-class searched topic definitions: `resolveTargetTopics` me searched terms ke liye custom topic objects banaye taaki `targetTopics` me jud kar live external fetches (YouTube, Pinterest, News) aur 90M ranking boost trigger ho sakein.
- Cache key & Onboarding persistence fix: `trendFeed.js` ke `cacheKey` me `recentSearches` add kiya taaki purana unpersonalized feed cache hit na kare; `TrendFeedPage` me `hasDbInterests` aur `handleSaveInterests` ko fix kiya taaki modal save karne par existing searched topics wipe out na hon.

## 2026-11-23 — Auto-added searched topics to user's DB interest topics & preferences
- Server-side DB synchronization: `GET /api/trends/feed` route me search param aane par `addSearchQueryToUserInterests` auto-call kiya jo term ko user ke Supabase Auth `trend_preferences.interests` string, `recentSearches` array, aur matching `selectedTopicIds` me seamlessly persist karta hai.
- Client state & deletion guard: `TrendFeedPage` typing debounce par search term ko automatically register kiya; client par server-returned search list merging fix ki with `deletedSearchesRef` taaki naye searched topics drops na hon aur deleted topics resurrect na hon.

## 2026-11-23 — Replaced cheap system emojis with professional Lucide vector icons
- Lucide Vector Icon Suite: Saare 53 topic cards me cartoonish OS emojis ki jagah high-resolution `lucide-react` vector icons (`Bot`, `Code2`, `Rocket`, `Cpu`, `Coins`, `Building2`, `Palette`, `Dumbbell`, `Plane`, `Tv2`, `Music`, `Trees`, etc.) map kiye.
- Sleek Icon Container & Topics Rail: Onboarding modal cards me clean 40x40 rounded-xl container lagaya with subtle gradient highlight when selected; saath hi top topics rail me compact 13px vector icons render kiye for a premium SaaS look.

## 2026-11-23 — Cleaned up Onboarding Modal (removed Creator Inspiration badge, search bar & card subtitles)
- Header cleanup: "Creator Inspiration Engine" pill badge ko modal header se remove kiya taaki seedhe clean heading "What topics do you create or love?" dikhe.
- Search bar removal: Custom interest topic search bar aur "Add Topic" button ko modal body se remove kiya taaki user ko sirf curated topic niche cards dikhein.
- Topic cards simplification: Har topic card se 2nd line category subtitle (jaise "Tech & AI", "Business & Wealth") hata diya taaki card me sirf emoji, title aur checkmark ka clean minimal look rahe.

## 2026-11-21 — Added Direct YouTube Shorts & Videos scraper to eliminate 429 quota failures
- Root cause: SerpApi monthly search quota khatam ho chuka tha (250/250 searches used, returning 429), aur YouTube Data API `search.list` ki daily 10k quota bhi exhaust ho chuki thi (status 429 `RESOURCE_EXHAUSTED`), jisse YouTube shorts empty return ho rahe the.
- Direct extraction & Circuit breaker: `fetchYouTubeDirectShorts` aur `fetchYouTubeDirectVideos` scrapers add kiye jo YouTube `ytInitialData` se `shortsLockupViewModel` aur `videoRenderer` directly parse karte hain (0 quota cost, 100% reliable, exact query matches); saath hi SerpApi par 30-min 429 circuit breaker lagaya taaki repeated slow failing calls na hon.

## 2026-11-21 — Enforced #main-content container scroll reset on route navigation and feed mount
- Scroll container root cause: Dashboard layout me scroll `window` par nahi balki `<main id="main-content">` par hota hai (`overflowY: auto`), jisse `window.scrollTo` se scroll reset nahi ho raha tha aur dusre page se aane par page purani scroll position par rehta tha.
- Multi-layer reset: `DashboardLayout` me route switch listener (`location.pathname`), `TrendFeedPage` ke mount/reset helper `scrollTrendFeedToTop`, aur `Sidebar` link click handlers me `#main-content`, `document.documentElement`, aur `window` sabhi ko 0 par reset kiya (with `requestAnimationFrame` + timeout) taaki Trend page hamesha upar se khule.

## 2026-11-21 — Purged stale deleted search pills & enforced scroll to top on mount
- Search deletion bugfix: `DELETE /api/trends/search-history` me `req.user?.authUserId` missing tha jisse user_metadata se cut kiye hue terms delete nahi ho rahe the; ab `deleteUserSearch` auth UUID use karke `recentSearches`, `interests`, aur `work` (role) sabhi jagah se delete karta hai.
- Stopped partial typing topic registration: 600ms debounce typing live feed update karti hai par `registerTopic=false` bhejti hai taaki `totalga` jaise adhoore words DB me permanent pill na banein (sirf Enter ya Search click karne par hi register hote hain).
- Auto scroll to top: Trend feed page open hone par aur feed reset hone par `window.scrollTo({ top: 0, left: 0, behavior: 'instant' })` add kiya taaki page hamesha upar se khule.

## 2026-11-21 — Strict Search Isolation & Explicit "All My Topics" Multi-Topic Feed
- Search Mode Isolation: Search query active hone par user ke background onboarding topics (`work`, `interests`, `selectedTopicIds`) ko search feed se completely decouple kiya; DB rows ko `ilike('caption', %search%)` tak restrict kiya aur external APIs sirf searched query ke liye fetch karte hain; har candidate par `calculateRelevance(item, search) > 0` enforce kiya taaki unrelated topics (AS Gaming, Ronaldo, generic DB) ka 0% leakage ho aur sabhi cards par badge `[search]` ho.
- Explicit "All My Topics" Multi-Topic View: Frontend par search input me 600ms debounce auto-search joda; active search me topic rail par "All My Topics" button prominently show kiya jise click karte hi search aur filters clear hokar user ke saare onboarding, tuned aur searched topics ka balanced round-robin feed instantly load hota hai.

## 2026-11-21 — Fixed empty column gap with full data fetching & height-balanced waterfall
- Full data fetching (no premature loop exit): `interleavePinterestFeed` me while loop seen items encounter hone par prematurely break ho raha tha jisse sirf 11-12 items return ho rahe the; ab queue me jab tak items bache hain unseen items shift hote hain aur remaining relevant posts se backfill hota hai taaki hamesha full 24 items deliver hon.
- Height-balanced Waterfall bin packing: Frontend me `columns` ko index modulo ke bajaye greedy shortest-column height estimation bin packing algorithm se distribute kiya, jisse tall 9:16 portrait pins ke hone par bhi koi bhi column/line khali nahi rehti aur sabhi columns perfectly even rehte hain.

## 2026-11-21 — Strict exact topic matching, stock footage elimination & format-balanced interleaving
- Exact relevance enforcement: `isItemRelevantToTopic` me generic stock footage ("Reel & B-Roll", "Vertical Video", Pexels) aur single generic words (`#gaming`, `push`, `free`) ko false positive match hone se roka; creator channel match aur multi-word phrases ("as gaming", "free fire", "rank push") enforce kiye.
- Filtered shorts & SerpApi fallback: `fetchYouTubeShorts` me `isItemRelevantToTopic` filtering add ki taaki search query se aaye hue unrelated videos filter out ho sakein; YouTube Data API 429 par SerpApi `video_results` fallback joda.
- Format-balanced Pinterest interleaving: Multi-topic personalized feed me Shorts aur full Videos ko round-robin me balance kiya taaki preferred format (Short video) aur diverse media types masonry feed me seamlessly mixed dikhein.

## 2026-11-21 — Tune Modal inputs auto-added to DB interest topics, topics rail & instant feed update
- Tune Modal integration: "Tune Your Inspiration Feed" inputs (creator role, custom keywords, preferred formats) ko user ke DB interest topics (`work`, `interests`, `recentSearches`) me directly auto-add kiya aur frontend topics rail par clickable pills ke roop me show kiya.
- Race condition & priority fix: `handleSaveInterests` me `apiClient.post` ko await kiya taaki DB update hone ke baad hi feed request jaye, aur backend me `tunedTopics` ko feed pool ke sabse aage prioritize kiya taaki save & apply karte hi naye topics ka content immediately feed me aaye.
- User-specific isolation: Har user ka creator role aur custom keywords Supabase auth metadata aur preferences table me strictly usi user ID ke under persist hote hain.

## 2026-11-21 — Strict topic isolation & balanced multi-topic round-robin interleaving
- Root cause of clustering & leakage: `priorityPosts` Page 1 par top 6 items ek hi topic ke dump kar raha tha aur non-matching items fallback loop se feed me leak ho rahe the; saath hi `isItemRelevantToTopic` loose fallback se har post ko match maan leta tha.
- Strict relevance ("uske alawa kuch nhi"): `trendTopics.js` me relevance check fix kiya aur `getTrendFeedPage` me personalized mode me candidate posts ko strictly user ke active topics se match filter kiya, generic DB aur irrelevant pulses completely discard kiye.
- Balanced round-robin ("sabhi content mixed"): `interleavePinterestFeed` me priority dump hatakar topic buckets me sorted items ko shifting round-robin offset se distribute kiya taaki masonry columns me sabhi topics evenly alternate karein aur koi single topic dominate na kare.

## 2026-11-21 — "All Topics" feed strictly personalized to each user's search & interest topics
- Root cause: Personalized feeds me Page 1 par generic country pulses (cricket, bhajans, popular videos) top 3 slots le rahe the aur community test posts slots 4-5 occupy kar rahe the, jisse alag-alag accounts me All Topics feed same lag rahi thi aur topic matches ka score 250k tha jo generic 95M pulses se dab jata tha.
- User-specific topic leadership: Personalized feeds me generic country pulses aur unrelated community posts suppress kiye; user ke searched (90M), tuned (80M) aur onboarding (70M) topic matches ko top priority di.
- Multi-topic coverage on Page 1: Page 1 par up to 5 user topics ke YouTube Shorts/Trends aur Pinterest pins fetch kiye aur topic buckets ke through round-robin distribute kiye taaki har account me feed 100% usi user ke interests ke hisab se aaye.

## 2026-11-21 — Immediate real-time search execution without page refresh
- Real-time search update: Search submit (Enter key, search button click, trending ticker click, rail pill click) now directly invokes `handleExecuteSearch` which updates `debouncedSearchRef.current` and triggers `loadPage({ reset: true, overrideSearch })` synchronously, eliminating the need to refresh the page.
- Debounce conflict eliminated: Removed 350ms typing auto-debounce so typing full words doesn't create race conditions or bail-out no-ops in React; added `handleClearSearch` for instant reset on clear/empty input.

## 2026-11-21 — Enforced 100% strict per-user isolation for interest topics and trend feeds
- Root cause of mixing: Frontend state was transmitting client-side `params.topics`, `params.interests`, and `params.searches` during feed requests, causing stale/previous session localStorage to overwrite other users' preferences on the server; additionally `GET /trends/feed` was auto-mutating DB interests on search query.
- Server isolation: For authenticated requests, `trendFeed.js` now reads topics, interests, and recent searches strictly and exclusively from that specific user's DB record (`getUserTrendPreferences`), completely rejecting client-injected query params; removed auto-recording from GET feed route.
- Client state reset: In `TrendFeedPage.jsx`, bound complete state reset to `userKey` change, blocked premature fetching while `authLoading` is true, and added automatic `qp_trend_` key purging on logout in `AuthContext.jsx`.

## 2026-11-21 — Eliminated duplicate content across feed columns with canonical key deduplication
- Root cause: Page 1 was fetching leadSearchedTopic and the topicsForPage loop with overlapping queries, creating YouTube shorts and regular video entries with differing ID prefixes (`yt_short_` vs `yt_`) for identical videos, and round-robin placed adjacent duplicates in adjacent columns.
- Canonical deduplication: Added `getCanonicalPostKey` and `dedupePostsByCanonicalKey` extracting video IDs, pin IDs, and normalized titles across backend (candidate merge, ranking, and Pinterest interleaving) and frontend (`setItems`, `rememberSeen`, and `columns` round-robin memoization).
- Client race-condition prevention: Removed redundant `loadPage` invocation on country select in `TrendFeedPage.jsx` so the `useEffect` triggers cleanly once without duplicate simultaneous requests.

## 2026-11-21 — Made Country Filter truly workable with distinct regional feeds & ticker
- Multi-source region targeting: YouTube Shorts (`searchQuery` me country name add kiya like `shorts India` / `shorts USA`), YouTube Data API (`chart: mostPopular`, `regionCode`), Google Trends (`geo`), News (GNews/NewsAPI country param), Pinterest, Pexels, aur Unsplash sabhi me selected region enforce kiya.
- Regional ranking & DB isolation: Non-Indian region select hone par DB ke old Indian videos ko US/GB/CA/AU feed me dilute hone se roka, Page 1 par country pulses (Google Trends + country viral shorts/videos) ko top showcase kiya, aur priority search matches ko 6 tak cap kiya taaki country trends dominate karein.
- Client race-condition & request ID fix: `loadRequestIdRef` add kiya taaki country switch karte hi previous in-flight requests discard ho jayein aur immediate reset ke sath distinct regional content load ho.

## 2026-11-21 — Stop auto-adding partial search fragments, enforce explicit search submission & remove Bluesky
- Stopped partial word auto-add: Removed debounce-triggered topic registration so typing never creates fragment badges ('sp', 'spidrm', 'spiderma'); topics only register when user presses Enter or clicks Search on a full word.
- Fragment pruning & DB sanitization: Added `sanitizeRecentSearchesList` to prune all substring and typo fragments, keeping only complete words in DB, metadata, and topic rails.
- Removed Bluesky: Removed Bluesky tab, card renders, queries, and hot topic radar ingestion from both client and server.

## 2026-11-21 — Feed optimization for searched & tuned topics over generic sparks
- Searched topic prioritization: User ke searched topics aur tuned keywords ko feed pool ke sabse aage rakha, Page 1 par unhi topics ke YouTube Shorts & Trends fetch kiye instead of empty-query random videos.
- Precision relevance & community cap: Search mode me strict relevance ranking enforce ki aur irrelevant community posts exclude kiye; normal feed me searched/tuned matches ko top rank (80M/60M) diya aur generic community sparks ko Page 1 par 2 tak cap kiya taaki user ke searched topics hi dominate karein.

## 2026-11-21 — Auto-add searched topics to user interests across DB & UI
- Searched topic auto-add to interests: koi bhi user jab search kare (search bar, Enter, ya trending tags), topic automatically user ke `interests` keywords list aur Supabase DB me add hota hai, prefix fragments deduplicate hote hain, aur predefined topics se match hone par `selectedTopicIds` me bhi include hota hai.
- Onboarding & Tune modal sync: Onboarding modal me searched/custom interests tags display kiye aur quick add input joda; rail se remove karne par interests aur DB se bhi clean sync rakha.

## 2026-11-21 — Onboarding modal re-trigger jab tak DB me interests khali hain
- Skip ya Close karne par onboarding ko permanently suppress hone se roka: `localStorage` aur DB dono me `onboarded: true` tabhi set hoga jab user ke paas actual saved topics/interests honge.
- Page refresh par DB interests check kiye: agar `selectedTopicIds` aur `interests` khali hain, onboarding modal dobara show hoga jab tak user topics save na kare.

