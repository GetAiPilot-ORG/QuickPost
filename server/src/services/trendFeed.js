import { communityFeedPost } from "./socialpilotPublishing.js";
import IORedis from "ioredis";
import crypto from "crypto";
import axios from "axios";
import { decryptToken as decryptTokenEncryption } from "./tokenEncryption.js";
import { decryptToken as decryptInstaPilotToken } from "./instapilot.js";
import { findDeletedInstagramTrendPostIds } from "../utils/instagramTrendSync.js";
import {
  fetchYouTubeTrends,
  fetchYouTubeShorts,
  fetchGoogleTrends,
  fetchTrendingNews,
  fetchUnsplashTrends,
  fetchPexelsTrends,
  fetchPinterestTrends,
  filterAndRankPosts,
  calculateRelevance,
} from "./trends/trendSources.js";
import { extractKeywords } from "./trends/trendRelevance.js";
import {
  resolveTargetTopics,
  calculateItemTopicMatch,
  getTopicDefinition,
  getPinterestTopicQuery,
  isItemRelevantToTopic,
} from "./trends/trendTopics.js";
import { getUserTrendPreferences } from "./trends/userTrendPreferencesService.js";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 60;
const CANDIDATE_LIMIT = 500;
const HALF_LIFE_HOURS = 72;
const CACHE_TTL_SECONDS = Number(process.env.TREND_FEED_CACHE_TTL_SECONDS || 60);

let redisClient;

export function getCanonicalPostKey(post) {
  if (!post) return "";
  if (post.video_id) {
    return `yt_${post.video_id}`;
  }
  const ytMatch = String(post.source_url || post.embed_html || "").match(/(?:shorts\/|v=|embed\/|youtu\.be\/)([\w-]{11})/i);
  if (ytMatch?.[1]) {
    return `yt_${ytMatch[1]}`;
  }
  const pinMatch = String(post.source_url || "").match(/pin\/([\w-]+)/i);
  if (pinMatch?.[1]) {
    return `pin_${pinMatch[1]}`;
  }
  const pxMatch = String(post.source_url || "").match(/video[s]?\/(\d+)/i);
  if (pxMatch?.[1]) {
    return `px_${pxMatch[1]}`;
  }
  if (typeof post.id === "string" && post.id.startsWith("un_")) {
    return post.id;
  }
  if (post.source_url) {
    const cleanUrl = post.source_url.split("?")[0].replace(/\/+$/, "").toLowerCase();
    if (cleanUrl.length > 10) return cleanUrl;
  }
  if (post.title) {
    const cleanTitle = post.title.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    if (cleanTitle.length > 6) {
      return `${post.source_platform || "post"}_${cleanTitle.slice(0, 40)}`;
    }
  }
  return String(post.id || "");
}

export function dedupePostsByCanonicalKey(posts = []) {
  if (!Array.isArray(posts)) return [];
  const seenKeys = new Set();
  const seenIds = new Set();
  const result = [];

  for (const post of posts) {
    if (!post) continue;
    const id = post.id ? String(post.id) : null;
    const cKey = getCanonicalPostKey(post);

    if (id && seenIds.has(id)) continue;
    if (cKey && seenKeys.has(cKey)) continue;

    if (id) seenIds.add(id);
    if (cKey) seenKeys.add(cKey);
    result.push(post);
  }

  return result;
}

function toLimit(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_LIMIT;
  return Math.min(parsed, MAX_LIMIT);
}

export function encodeTrendCursor(post, page) {
  if (!post?.rank_score || !post?.id) {
    return Buffer.from(JSON.stringify({ page: (page || 1) + 1, rank_score: 1, id: "next" })).toString("base64url");
  }
  const payload = { rank_score: post.rank_score, id: post.id };
  if (page !== undefined && page !== null) payload.page = page;
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

export function decodeTrendCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(String(cursor), "base64url").toString("utf8"));
    if (!Number.isFinite(Number(parsed?.rank_score)) || !parsed?.id) return null;
    parsed.rank_score = Number(parsed.rank_score);
    if (parsed.page !== undefined) parsed.page = Number(parsed.page);
    return parsed;
  } catch {
    return null;
  }
}

async function defaultSupabase() {
  const { default: supabase } = await import("./supabase.js");
  return supabase;
}

function getRedisUrl() {
  return process.env.REDIS_URL || process.env.BULLMQ_REDIS_URL || null;
}

export function getTrendFeedCache() {
  const url = getRedisUrl();
  if (!url) return null;
  if (!redisClient) {
    redisClient = new IORedis(url, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      lazyConnect: true,
    });
    redisClient.on("error", () => {});
  }
  return redisClient;
}

function hashSeededScore(key, seed) {
  const s = String(key || "");
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % 100000) / 100000;
}

function cacheKey(params) {
  const seenHash = crypto
    .createHash("sha1")
    .update(
      [
        params.userId || "anon",
        (params.seenIds || []).join(","),
        (params.interests || []).join(","),
        (params.topics || []).join(","),
        (params.recentSearches || []).join(","),
        params.topic || "",
        params.type || "all",
        params.category || "all",
        params.region || "IN",
        params.search || "",
        params.page || 1,
        params.seed || 0,
      ].join("|")
    )
    .digest("hex")
    .slice(0, 12);
  return `trend:feed:v4:${params.limit || DEFAULT_LIMIT}:${params.cursor || "first"}:${seenHash}`;
}

async function readCache(cache, key) {
  if (!cache) return null;
  try {
    const cached = await cache.get(key);
    return cached ? JSON.parse(cached) : null;
  } catch {
    return null;
  }
}

async function writeCache(cache, key, value) {
  if (!cache) return;
  try {
    await cache.set(key, JSON.stringify(value), "EX", CACHE_TTL_SECONDS);
  } catch {}
}

export async function invalidateTrendFeedCache(cache = getTrendFeedCache()) {
  if (!cache) return;
  try {
    const keys = await cache.keys("trend:feed:v4:*");
    if (keys.length > 0) {
      await cache.del(...keys);
    }
  } catch {}
}

const igTrendPruneCooldown = new Map();
const IG_TREND_PRUNE_INTERVAL_MS = 45 * 1000;

function safeDecryptTrendIgToken(encToken) {
  if (!encToken) return null;
  let decrypted = null;
  if (typeof encToken === "string" && encToken.startsWith("enc:v1:")) {
    try {
      decrypted = decryptInstaPilotToken(encToken);
    } catch {
      try {
        decrypted = decryptTokenEncryption(encToken);
      } catch {
        decrypted = encToken;
      }
    }
  } else {
    try {
      decrypted = decryptTokenEncryption(encToken);
    } catch {
      decrypted = encToken;
    }
  }
  if (typeof decrypted === "object" && decrypted !== null) {
    return decrypted.pageAccessToken || decrypted.userAccessToken || decrypted.accessToken || null;
  }
  if (typeof decrypted === "string" && decrypted.startsWith("{")) {
    try {
      const parsed = JSON.parse(decrypted);
      return parsed.pageAccessToken || parsed.userAccessToken || parsed.accessToken || decrypted;
    } catch {}
  }
  return decrypted;
}

async function pruneDeletedBroadcastCommunityPosts(userId, rows = [], { supabase } = {}) {
  if (!userId || !supabase || !Array.isArray(rows) || rows.length === 0) return rows;

  const authorTag = `author:${userId}`;
  const ownedSpRows = rows.filter((r) => {
    if (r?.source_platform !== "socialpilot") return false;
    const tags = Array.isArray(r.niche_tags) ? r.niche_tags : [];
    return tags.includes(authorTag) || String(r.author_id || "") === String(userId);
  });
  if (ownedSpRows.length === 0) return rows;

  try {
    const { data: broadcasts, error } = await supabase
      .from("broadcasts")
      .select("id, platform_data, media_url, media_urls")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(300);
    if (error || !Array.isArray(broadcasts)) return rows;

    const activeIds = new Set();
    const activePubKeys = new Set();
    const activeMediaUrls = new Set();
    for (const b of broadcasts) {
      if (!b) continue;
      if (b.id) activePubKeys.add(String(b.id));
      const spId = b.platform_data?.results?.socialpilot?.postId || b.platform_data?.socialpilot?.postId;
      if (spId) activeIds.add(String(spId));
      const jobKey = b.platform_data?.sourceJobId || b.platform_data?.source_job_id;
      if (jobKey) activePubKeys.add(String(jobKey));
      if (b.media_url) activeMediaUrls.add(String(b.media_url));
      if (Array.isArray(b.media_urls)) {
        for (const u of b.media_urls) {
          if (u) activeMediaUrls.add(String(u));
        }
      }
    }

    const orphanedIds = new Set();
    for (const row of ownedSpRows) {
      const rowMedia = Array.isArray(row.media_urls) ? row.media_urls.map(String) : [];
      const hasMatch =
        activeIds.has(String(row.id)) ||
        (row.publication_key && activePubKeys.has(String(row.publication_key))) ||
        (rowMedia.length > 0 && rowMedia.some((u) => activeMediaUrls.has(u)));
      if (!hasMatch) {
        orphanedIds.add(String(row.id));
      }
    }

    if (orphanedIds.size > 0) {
      await supabase
        .from("posts")
        .delete()
        .eq("source_platform", "socialpilot")
        .in("id", Array.from(orphanedIds));
      return rows.filter((r) => !orphanedIds.has(String(r.id)));
    }
    return rows;
  } catch (err) {
    console.warn("[TREND-FEED] Broadcast prune notice:", err?.message);
    return rows;
  }
}

async function pruneDeletedInstagramCommunityPosts(userId, rows = [], { supabase, refresh = false, cache = null } = {}) {
  if (!userId || !supabase || !Array.isArray(rows) || rows.length === 0) return rows;

  const hasIgCandidate = rows.some((r) => {
    if (r?.source_platform !== "socialpilot") return false;
    const tags = Array.isArray(r.niche_tags) ? r.niche_tags : [];
    return tags.includes("platform:instagram") || String(r.creator || "").startsWith("@");
  });
  if (!hasIgCandidate) return rows;

  const lastChecked = igTrendPruneCooldown.get(String(userId)) || 0;
  if (!refresh && Date.now() - lastChecked < IG_TREND_PRUNE_INTERVAL_MS) {
    return rows;
  }
  igTrendPruneCooldown.set(String(userId), Date.now());

  try {
    const [{ data: igAccounts }, { data: socialTokens }] = await Promise.all([
      supabase
        .from("instagram_accounts")
        .select("id, instagram_business_account_id, instagram_username, access_token_encrypted")
        .eq("user_id", userId)
        .eq("is_connected", true),
      supabase
        .from("social_tokens")
        .select("account_id, instagram_business_id, username, access_token")
        .eq("user_id", userId)
        .eq("provider", "instagram"),
    ]);

    const accountsToCheck = [];
    const seenIgIds = new Set();

    for (const acc of igAccounts || []) {
      const igId = acc.instagram_business_account_id || acc.id;
      const tokenRow = (socialTokens || []).find(
        (t) => String(t.account_id) === String(igId) || String(t.instagram_business_id) === String(igId)
      );
      const token = safeDecryptTrendIgToken(tokenRow?.access_token) || safeDecryptTrendIgToken(acc.access_token_encrypted);
      if (igId && token && !seenIgIds.has(String(igId))) {
        seenIgIds.add(String(igId));
        accountsToCheck.push({ igId: String(igId), username: acc.instagram_username || tokenRow?.username, token });
      }
    }

    for (const row of socialTokens || []) {
      const igId = row.instagram_business_id || row.account_id;
      const token = safeDecryptTrendIgToken(row.access_token);
      if (igId && token && !seenIgIds.has(String(igId))) {
        seenIgIds.add(String(igId));
        accountsToCheck.push({ igId: String(igId), username: row.username, token });
      }
    }

    if (accountsToCheck.length === 0) return rows;

    const snapshots = [];
    for (const acc of accountsToCheck) {
      try {
        const isDirect = acc.token.startsWith("IG") || acc.token.startsWith("IGA");
        const primaryUrl = isDirect
          ? `https://graph.instagram.com/v24.0/${acc.igId}/media`
          : `https://graph.facebook.com/v21.0/${acc.igId}/media`;
        let res;
        try {
          res = await axios.get(primaryUrl, {
            params: { access_token: acc.token, fields: "id,caption,permalink,timestamp", limit: 50 },
            timeout: 4500,
          });
        } catch (err) {
          if (!isDirect) throw err;
          res = await axios.get("https://graph.instagram.com/v24.0/me/media", {
            params: { access_token: acc.token, fields: "id,caption,permalink,timestamp", limit: 50 },
            timeout: 4500,
          });
        }
        if (Array.isArray(res?.data?.data)) {
          snapshots.push({
            username: acc.username,
            mediaItems: res.data.data,
            limit: 50,
          });
        }
      } catch {
        // Ignore transient Graph API failures so valid Trend Feed posts are never dropped
      }
    }

    const idsToDelete = findDeletedInstagramTrendPostIds(rows, userId, snapshots);
    if (idsToDelete.length > 0) {
      await supabase.from("posts").delete().in("id", idsToDelete);
      await invalidateTrendFeedCache(cache);
      const deletedSet = new Set(idsToDelete.map(String));
      return rows.filter((r) => !deletedSet.has(String(r.id)));
    }
  } catch (err) {
    console.warn("[TREND-FEED] External Instagram post prune notice:", err?.message);
  }

  return rows;
}

export function scoreTrendPost(post, now = new Date()) {
  if (post.source_platform === "socialpilot") {
    // SocialPilot posts are original user uploads: keep base score high and fresh
    const publishedAt = new Date(post.published_at || post.ingested_at || now);
    const ageHours = Math.max((now - publishedAt) / 36e5, 0.1);
    return Number((50000 / Math.sqrt(ageHours)).toFixed(6));
  }
  const publishedAt = new Date(post.published_at || post.ingested_at || now);
  const ageHours = Math.max((now - publishedAt) / 36e5, 1);
  const recencyDecay = Math.pow(0.5, ageHours / HALF_LIFE_HOURS);
  const engagementVelocity = Number(post.engagement_score || 0) / ageHours;
  return Number((recencyDecay * engagementVelocity).toFixed(6));
}

export function parseTrendInterests(value) {
  return String(value || "")
    .split(",")
    .map((interest) => interest.trim().toLowerCase())
    .filter((interest) => /^[a-z0-9][a-z0-9 _-]{0,38}$/i.test(interest))
    .slice(0, 50);
}

function getInterestMatches(post, interests) {
  if (!interests.length) return 0;
  const haystack = [
    post.caption,
    post.title,
    post.source_url,
    ...(Array.isArray(post.niche_tags) ? post.niche_tags : []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return interests.filter((interest) => haystack.includes(interest)).length;
}

function compareRankedPosts(a, b) {
  if (a.is_user_post && !b.is_user_post) return -1;
  if (!a.is_user_post && b.is_user_post) return 1;
  if (a.source_platform === "socialpilot" && b.source_platform !== "socialpilot") return -1;
  if (a.source_platform !== "socialpilot" && b.source_platform === "socialpilot") return 1;

  if (b.rank_score !== a.rank_score) return b.rank_score - a.rank_score;
  return String(b.id).localeCompare(String(a.id));
}

function applyRankCursor(posts, cursor) {
  const decoded = decodeTrendCursor(cursor);
  if (!decoded) return posts;
  // If cursor has a page number and we are paginating external feeds by page,
  // do not drop items with higher scores than the previous page boundary.
  // Deduplication across pages is handled via seen IDs.
  if (decoded.page !== undefined && Number(decoded.page) > 1) {
    return posts;
  }
  return posts.filter(
    (post) =>
      post.rank_score < decoded.rank_score ||
      (post.rank_score === decoded.rank_score && String(post.id) < String(decoded.id))
  );
}

export function parseSeenPostIds(value) {
  return String(value || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 200);
}

// Fetch live external posts based on active type / category & page number & user onboarding topics
async function fetchLiveExternalPosts({
  type = "all",
  category = "all",
  region = "IN",
  search = "",
  targetTopics = [],
  tunedTopics = [],
  searchQueries = [],
  searchTopicObjects = [],
  isFilteredToSingleTopic = false,
  activeTopic = null,
  page = 1,
  seed = 0,
  token = null,
}) {
  const promises = [];
  const extPage = seed > 0 ? page + (seed % 3) : page;

  // Case 1: Explicit search term typed by user
  if (search && String(search).trim()) {
    const q = String(search).trim();
    if (type === "all" || type === "pinterest" || type === "visuals") {
      const pLimit = type === "pinterest" ? 40 : 25;
      promises.push(
        fetchPinterestTrends({ category, query: q, limit: pLimit, page, token, region })
          .then((pins) => (Array.isArray(pins) ? pins.map((p) => ({ ...p, matched_topic: q, topic_emoji: "🔍" })) : []))
          .catch(() => [])
      );
    }
    if (type === "all" || type === "shorts" || type === "videos") {
      promises.push(
        fetchYouTubeShorts({ region, category, query: q, maxResults: 25, page })
          .then((shorts) => (Array.isArray(shorts) ? shorts.map((s) => ({ ...s, matched_topic: q, topic_emoji: "🔍" })) : []))
          .catch(() => [])
      );
    }
    if (type === "all" || type === "videos") {
      promises.push(
        fetchYouTubeTrends({ region, category, query: q, maxResults: 25, page })
          .then((videos) => (Array.isArray(videos) ? videos.map((v) => ({ ...v, matched_topic: q, topic_emoji: "🔍" })) : []))
          .catch(() => [])
      );
      promises.push(
        fetchPexelsTrends({ category, query: q, perPage: 25, page, region })
          .then((items) => (Array.isArray(items) ? items.map((i) => ({ ...i, matched_topic: q, topic_emoji: "🔍" })) : []))
          .catch(() => [])
      );
    }
    if (type === "all" || type === "visuals") {
      promises.push(
        fetchUnsplashTrends({ category, query: q, perPage: 25, page, region })
          .then((items) => (Array.isArray(items) ? items.map((i) => ({ ...i, matched_topic: q, topic_emoji: "🔍" })) : []))
          .catch(() => [])
      );
    }
    if (type === "all" || type === "news") {
      promises.push(
        fetchTrendingNews({ category, region, query: q, page })
          .then((items) => (Array.isArray(items) ? items.map((i) => ({ ...i, matched_topic: q, topic_emoji: "🔍" })) : []))
          .catch(() => [])
      );
    }
    if (type === "searches") {
      promises.push(
        fetchGoogleTrends({ geo: region, page })
          .then((items) => (Array.isArray(items) ? items.map((i) => ({ ...i, matched_topic: q, topic_emoji: "🔍" })) : []))
          .catch(() => [])
      );
    }
  }
  // Case 2: Specific category selected by user from category pills (e.g. Gaming, Tech & AI, Design & Art)
  else if (category && category !== "all") {
    const pLimit = type === "pinterest" ? 40 : 25;
    const ytMax = seed > 0 ? 30 : 25;

    if (type === "all" || type === "pinterest" || type === "visuals") {
      promises.push(fetchPinterestTrends({ category, query: "", limit: pLimit, page: extPage, token, region }));
    }
    if (type === "all" || type === "shorts" || type === "videos") {
      promises.push(fetchYouTubeShorts({ region, category, query: "", maxResults: ytMax, page }));
    }
    if (type === "all" || type === "videos") {
      promises.push(fetchYouTubeTrends({ region, category, maxResults: ytMax, page }));
      promises.push(fetchPexelsTrends({ category, query: "", perPage: 25, page: extPage, region }));
    }
    if (type === "all" || type === "visuals") {
      promises.push(fetchUnsplashTrends({ category, query: "", perPage: 25, page: extPage, region }));
    }
    if (type === "all" || type === "news") {
      promises.push(fetchTrendingNews({ category, region, query: "", page: extPage }));
    }
    if (type === "searches") {
      promises.push(fetchGoogleTrends({ geo: region, page }));
    } else if (type === "all" && page === 1) {
      promises.push(
        fetchGoogleTrends({ geo: region, page: 1 })
          .then((items) => (Array.isArray(items) ? items.slice(0, 2) : []))
          .catch(() => [])
      );
    }
  }
  // Case 3: Personalized feed based on selected onboarding topics (when category is 'all')
  else if (targetTopics.length > 0 || searchQueries.length > 0) {
    if (isFilteredToSingleTopic && activeTopic) {
      const pinQ = getPinterestTopicQuery(activeTopic);
      const ytQ = activeTopic.searchQuery || activeTopic.label;
      const subCat = activeTopic.subCategory || "all";

      if (type === "all" || type === "pinterest" || type === "visuals") {
        promises.push(
          fetchPinterestTrends({ category: subCat, query: pinQ, limit: 25, page: extPage, token, region })
            .then((pins) =>
              Array.isArray(pins)
                ? pins
                    .filter((p) => isItemRelevantToTopic(p, activeTopic))
                    .map((p) => ({
                      ...p,
                      matched_topic: activeTopic.label,
                      interest_topic: activeTopic.id,
                      topic_emoji: activeTopic.emoji,
                    }))
                : []
            )
            .catch(() => [])
        );
      }
      if (type === "all" || type === "shorts" || type === "videos") {
        promises.push(
          fetchYouTubeShorts({ region, category: subCat, query: ytQ, maxResults: seed > 0 ? 30 : 20, page })
            .then((shorts) =>
              Array.isArray(shorts)
                ? shorts
                    .filter((s) => isItemRelevantToTopic(s, activeTopic))
                    .map((s) => ({
                      ...s,
                      matched_topic: activeTopic.label,
                      interest_topic: activeTopic.id,
                      topic_emoji: activeTopic.emoji,
                    }))
                : []
            )
            .catch(() => [])
        );
      }
      if (type === "all" || type === "videos") {
        promises.push(
          fetchYouTubeTrends({ region, category: subCat, query: ytQ, maxResults: seed > 0 ? 30 : 25, page })
            .then((videos) =>
              Array.isArray(videos)
                ? videos
                    .filter((v) => isItemRelevantToTopic(v, activeTopic))
                    .map((v) => ({
                      ...v,
                      matched_topic: activeTopic.label,
                      interest_topic: activeTopic.id,
                      topic_emoji: activeTopic.emoji,
                    }))
                : []
            )
            .catch(() => [])
        );
      }
      if (type === "visuals" || activeTopic.label.toLowerCase().includes("stock")) {
        promises.push(fetchPexelsTrends({ category: subCat, query: pinQ, perPage: 20, page: extPage, region }));
        promises.push(fetchUnsplashTrends({ category: subCat, query: pinQ, perPage: 20, page: extPage, region }));
      }
      if (type === "all" || type === "news") {
        promises.push(fetchTrendingNews({ category: subCat, region, query: ytQ, page: extPage }));
      }
    } else {
      // MIXED FEED: Prioritize user's searched topics and tuned topics at the very front of the pool!
      const topicsPool = [];
      const seenTopicKeys = new Set();

      const pushTopic = (t) => {
        if (!t) return;
        const key = (t.label || t.id || "").toLowerCase().trim();
        if (key && !seenTopicKeys.has(key)) {
          seenTopicKeys.add(key);
          topicsPool.push(t);
        }
      };

      // 1. Explicit tuned topics from "Tune Feed" modal (creator role, custom keywords) LEAD the feed!
      (tunedTopics || []).forEach(pushTopic);

      // 2. Searched topics lead next
      (searchTopicObjects || []).forEach(pushTopic);

      // 3. User onboarding selected topics
      (targetTopics || []).forEach(pushTopic);

      // 4. Any raw search queries
      (searchQueries || []).forEach((q) => {
        pushTopic({
          label: q,
          searchQuery: q,
          subCategory: "all",
          emoji: "🔍",
          id: `search_${q.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          keywords: [q.toLowerCase()],
          isSearchedTopic: true,
        });
      });

      // If user is specifically on "searches" tab, include Google Trends
      if (page === 1 && type === "searches") {
        promises.push(
          fetchGoogleTrends({ geo: region, page: 1 })
            .then((items) => (Array.isArray(items) ? items.slice(0, 3) : []))
            .catch(() => [])
        );
      }

      // In personalized feed, fetch across user's topics (up to 6 topics on Page 1 for rich diverse niche coverage)
      // Rotate starting topic by seed on page reload / refresh so content changes while topics stay the same
      const countForPage = page === 1 ? Math.min(topicsPool.length, 6) : Math.min(topicsPool.length, 4);
      const topicRotation = seed > 0 && topicsPool.length > 1 ? seed % topicsPool.length : 0;
      const startIndex = ((page - 1) * countForPage + topicRotation) % topicsPool.length;
      let topicsForPage = topicsPool.slice(startIndex, startIndex + countForPage);
      if (topicsForPage.length < countForPage && topicsPool.length >= countForPage) {
        topicsForPage = [...topicsForPage, ...topicsPool.slice(0, countForPage - topicsForPage.length)];
      }
      const limitPerTopic = Math.max(Math.floor(36 / topicsForPage.length), 8);
      const ytPerTopic = seed > 0 ? Math.min(Math.max(limitPerTopic * 2, 18), 30) : limitPerTopic;

      for (const tDef of topicsForPage) {
        const pinQ = getPinterestTopicQuery(tDef);
        const ytQ = tDef.searchQuery || tDef.label;
        const subCat = tDef.subCategory || "all";

        if (type === "all" || type === "pinterest" || type === "visuals") {
          promises.push(
            fetchPinterestTrends({ category: subCat, query: pinQ, limit: limitPerTopic, page: extPage, token, region })
              .then((pins) =>
                Array.isArray(pins)
                  ? pins
                      .filter((p) => isItemRelevantToTopic(p, tDef))
                      .map((p) => ({
                        ...p,
                        matched_topic: tDef.label,
                        interest_topic: tDef.id,
                        topic_emoji: tDef.emoji,
                      }))
                  : []
              )
              .catch(() => [])
          );
        }
        if (type === "all" || type === "shorts" || type === "videos") {
          promises.push(
            fetchYouTubeShorts({ region, category: subCat, query: ytQ, maxResults: ytPerTopic, page })
              .then((shorts) =>
                Array.isArray(shorts)
                  ? shorts
                      .filter((s) => isItemRelevantToTopic(s, tDef))
                      .map((s) => ({
                        ...s,
                        matched_topic: tDef.label,
                        interest_topic: tDef.id,
                        topic_emoji: tDef.emoji,
                      }))
                  : []
              )
              .catch(() => [])
          );
        }
        if (type === "all" || type === "videos") {
          promises.push(
            fetchYouTubeTrends({ region, category: subCat, query: ytQ, maxResults: ytPerTopic, page })
              .then((videos) =>
                Array.isArray(videos)
                  ? videos
                      .filter((v) => isItemRelevantToTopic(v, tDef))
                      .map((v) => ({
                        ...v,
                        matched_topic: tDef.label,
                        interest_topic: tDef.id,
                        topic_emoji: tDef.emoji,
                      }))
                  : []
              )
              .catch(() => [])
          );
        }
      }

      // Visuals & News for primary topic of this page (strictly verified against topic)
      const primary =
        topicsForPage[(page - 1 + (seed > 0 ? seed % topicsForPage.length : 0)) % topicsForPage.length] ||
        topicsForPage[0];
      if (primary) {
        const pQuery = getPinterestTopicQuery(primary);
        const pYt = primary.searchQuery || primary.label;
        const pCat = primary.subCategory || "all";
        if (type === "visuals" || primary.label.toLowerCase().includes("stock")) {
          promises.push(
            fetchPexelsTrends({ category: pCat, query: pQuery, perPage: 12, page: extPage, region })
              .then((items) =>
                Array.isArray(items)
                  ? items
                      .filter((p) => isItemRelevantToTopic(p, primary))
                      .map((p) => ({
                        ...p,
                        matched_topic: primary.label,
                        interest_topic: primary.id,
                        topic_emoji: primary.emoji,
                      }))
                  : []
              )
              .catch(() => [])
          );
          promises.push(
            fetchUnsplashTrends({ category: pCat, query: pQuery, perPage: 12, page: extPage, region })
              .then((items) =>
                Array.isArray(items)
                  ? items
                      .filter((p) => isItemRelevantToTopic(p, primary))
                      .map((p) => ({
                        ...p,
                        matched_topic: primary.label,
                        interest_topic: primary.id,
                        topic_emoji: primary.emoji,
                      }))
                  : []
              )
              .catch(() => [])
          );
        }
        if (type === "all" || type === "news") {
          promises.push(
            fetchTrendingNews({ category: pCat, region, query: pYt, page: extPage })
              .then((items) =>
                Array.isArray(items)
                  ? items
                      .filter((p) => isItemRelevantToTopic(p, primary))
                      .map((p) => ({
                        ...p,
                        matched_topic: primary.label,
                        interest_topic: primary.id,
                        topic_emoji: primary.emoji,
                      }))
                  : []
              )
              .catch(() => [])
          );
        }
      }
    }
  }
  // Case 3: Global unpersonalized fallback
  else {
    const ytMax = seed > 0 ? 30 : 25;
    if (type === "all" || type === "pinterest" || type === "visuals") {
      const pLimit = type === "pinterest" ? 40 : 25;
      promises.push(fetchPinterestTrends({ category, query: "", limit: pLimit, page: extPage, token, region }));
    }
    if (type === "all" || type === "shorts" || type === "videos") {
      promises.push(fetchYouTubeShorts({ region, category, maxResults: ytMax, page }));
    }
    if (type === "all" || type === "videos") {
      promises.push(fetchYouTubeTrends({ region, category, maxResults: ytMax, page }));
      promises.push(fetchPexelsTrends({ category, query: "", perPage: 25, page: extPage, region }));
    }
    if (type === "all" || type === "visuals") {
      promises.push(fetchUnsplashTrends({ category, query: "", perPage: 25, page: extPage, region }));
    }
    if (type === "all" || type === "news") {
      promises.push(fetchTrendingNews({ category, region, query: "", page: extPage }));
    }
    if (type === "searches") {
      promises.push(fetchGoogleTrends({ geo: region, page }));
    } else if (type === "all" && page === 1) {
      promises.push(
        fetchGoogleTrends({ geo: region, page: 1 })
          .then((items) => (Array.isArray(items) ? items.slice(0, 2) : []))
          .catch(() => [])
      );
    }
  }

  try {
    const results = await Promise.allSettled(promises);
    const rawList = results
      .filter((r) => r.status === "fulfilled" && Array.isArray(r.value))
      .flatMap((r) => r.value);
    return dedupePostsByCanonicalKey(rawList);
  } catch (error) {
    console.error("[TREND-FEED] External source aggregation error:", error);
    return [];
  }
}

export async function getCommunityFeedPage(params = {}, options = {}) {
  const db = options.supabase || (await defaultSupabase());
  const limit = toLimit(params.limit);
  let query = db.from('posts').select('id,source_platform,source_url,thumbnail_url,caption,creator,creator_avatar_url,author_id,media_urls,media_type,published_at,ingested_at,engagement_score,niche_tags')
    .eq('source_platform', 'socialpilot').order('published_at', { ascending: false }).order('id', { ascending: false });
  if (params.cursor) {
    let cursor;
    try { cursor = JSON.parse(Buffer.from(String(params.cursor), 'base64url').toString('utf8')); } catch { throw new Error('Invalid community feed cursor'); }
    if (!/^\d{4}-\d{2}-\d{2}T[0-9:.]+Z$/.test(cursor.at || '') || !Number.isFinite(Date.parse(cursor.at)) || !/^[0-9a-f-]{36}$/i.test(cursor.id || '')) throw new Error('Invalid community feed cursor');
    query = query.or(`published_at.lt.${cursor.at},and(published_at.eq.${cursor.at},id.lt.${cursor.id})`);
  }
  const search = String(params.search || params.q || '').trim().slice(0, 200);
  if (search) query = query.ilike('caption', `%${search}%`);
  const { data, error } = await query.limit(limit + 1);
  if (error) throw error;
  let fetchedRows = data || [];
  if (options.userId && options.skipExternal !== true) {
    fetchedRows = await pruneDeletedInstagramCommunityPosts(options.userId, fetchedRows, {
      supabase: db,
      refresh: Number(params.seed || params.refresh || 0) > 0,
      cache: options.cache === undefined ? getTrendFeedCache() : options.cache,
    });
  }
  const rows = fetchedRows.slice(0, limit);
  const hasMore = fetchedRows.length > limit;
  const last = rows.at(-1);
  return { success: true, items: rows.map(communityFeedPost), hasMore, nextCursor: hasMore ? Buffer.from(JSON.stringify({ at: new Date(last.published_at).toISOString(), id: last.id })).toString('base64url') : null, cached: false };
}

export async function getTrendFeedPage(params = {}, options = {}) {
  if (params.type === "community") return getCommunityFeedPage(params, options);
  const limit = toLimit(params.limit);
  const supabase = options.supabase || (await defaultSupabase());
  const now = options.now || new Date();
  const seenIds = parseSeenPostIds(params.seen);
  const refreshSeed = Math.max(0, Number.parseInt(params.seed || params.refresh || "0", 10) || 0);
  const interests = parseTrendInterests(params.interests || params.topics);
  const type = params.type || "all";
  const category = params.category || "all";
  const region = params.region || params.geo || "IN";
  const search = (params.search || params.q || "").trim().toLowerCase();

  const topicParam = search ? "" : (params.topic || "");
  let topicsParam = search ? "" : (params.topics || "");
  let rawInterests = search ? "" : (params.interests || "");

  // Auto-load preferences & recent search history strictly from database for authenticated user
  const userId = options.userId || params.userId || null;
  let recentSearches = [];

  if (userId) {
    try {
      const dbPrefs = await getUserTrendPreferences(userId);
      if (dbPrefs) {
        // Authenticated user: DB is authoritative
        const dbTopicIds = Array.isArray(dbPrefs.selectedTopicIds) ? dbPrefs.selectedTopicIds : [];
        if (dbTopicIds.length > 0) {
          topicsParam = dbTopicIds.join(",");
        }

        const dbInterests = [dbPrefs.work, dbPrefs.interests, dbPrefs.goal].filter(Boolean).join(", ");
        rawInterests = [dbInterests, rawInterests].filter(Boolean).join(", ");

        const dbSearches = Array.isArray(dbPrefs.recentSearches) ? dbPrefs.recentSearches : [];
        const clientSearches = String(params.searches || "").split(",").map((s) => s.trim()).filter(Boolean);
        const searchList = search ? [search, ...dbSearches, ...clientSearches] : [...dbSearches, ...clientSearches];
        recentSearches = Array.from(new Set(searchList));
      }
    } catch (e) {
      console.warn("[TREND-FEED] Could not load DB preferences:", e.message);
    }
  } else {
    // Only unauthenticated/anonymous visitors use query parameters
    const searchesParam = params.searches || null;
    const searchList = [];
    if (search) searchList.push(search);
    if (searchesParam) {
      searchList.push(...String(searchesParam).split(",").map((s) => s.trim()).filter(Boolean));
    }
    recentSearches = Array.from(new Set(searchList));
  }

  let targetTopics = [];
  let tunedTopics = [];
  let searchQueries = [];
  let keywords = [];
  let isFilteredToSingleTopic = false;
  let activeTopic = null;
  let searchTopicObjects = [];
  let allTopicDefs = [];
  let allKeywords = [];

  if (search) {
    const searchKw = extractKeywords(search);
    const searchTopicDef = {
      id: `search_${search.replace(/[^a-z0-9]+/g, "_")}`,
      label: search,
      searchQuery: search,
      pinterestQuery: search,
      blueskyQuery: search,
      keywords: searchKw,
      subCategory: "all",
      emoji: "🔍",
      isSearchedTopic: true,
    };
    targetTopics = [searchTopicDef];
    searchTopicObjects = [searchTopicDef];
    allTopicDefs = [searchTopicDef];
    allKeywords = searchKw;
    searchQueries = [search];
    keywords = searchKw;
  } else {
    const resolved = resolveTargetTopics({
      topics: topicsParam,
      topic: topicParam,
      interests: rawInterests,
      recentSearches,
    });
    targetTopics = resolved.targetTopics;
    tunedTopics = resolved.tunedTopics || [];
    searchQueries = resolved.searchQueries;
    keywords = resolved.keywords;
    isFilteredToSingleTopic = resolved.isFilteredToSingleTopic;
    activeTopic = resolved.activeTopic;

    // Build searchTopicObjects for searched topics (leads feed personalization)
    const rawSearchTopicObjects = (recentSearches || [])
      .map((q) => String(q || "").trim())
      .filter((q) => q.replace(/^#/, "").trim().length > 1)
      .map((q) => {
        const cleanQ = q.replace(/^#/, "").trim();
        const cleanLower = cleanQ.toLowerCase();
        // Check if there is an existing registry topic definition for this search
        const existingDef =
          getTopicDefinition(cleanQ) ||
          targetTopics.find(
            (t) => t.label.toLowerCase() === cleanLower || t.id.toLowerCase() === cleanLower
          );
        if (existingDef) {
          return {
            ...existingDef,
            isSearchedTopic: true,
          };
        }
        return {
          id: `search_${cleanLower.replace(/[^a-z0-9]+/g, "_")}`,
          label: cleanQ,
          searchQuery: cleanQ,
          pinterestQuery: cleanQ,
          blueskyQuery: cleanQ,
          keywords: cleanLower.split(/\s+/).filter((w) => w.length > 1),
          subCategory: "all",
          emoji: "🔍",
          isSearchedTopic: true,
        };
      });

    // Deduplicate searchTopicObjects
    const seenSearchKeys = new Set();
    for (const st of rawSearchTopicObjects) {
      const k = (st.label || st.id).toLowerCase();
      if (!seenSearchKeys.has(k)) {
        seenSearchKeys.add(k);
        searchTopicObjects.push(st);
      }
    }

    const uniqueTopicDefs = [];
    const seenTopicLabels = new Set();
    const rawDefs = (isFilteredToSingleTopic && activeTopic)
      ? [activeTopic]
      : [...tunedTopics, ...searchTopicObjects, ...targetTopics];
    for (const def of rawDefs) {
      const key = (def.label || def.id || "").toLowerCase().trim();
      if (key && !seenTopicLabels.has(key)) {
        seenTopicLabels.add(key);
        uniqueTopicDefs.push(def);
      }
    }
    allTopicDefs = uniqueTopicDefs;
    allKeywords = Array.from(new Set([...keywords, ...allTopicDefs.flatMap((s) => s.keywords || [])]));
  }

  const decodedCursor = decodeTrendCursor(params.cursor);
  const pageNumber = Number(params.page || decodedCursor?.page || 1);

  const seen = new Set(seenIds);
  const cache = options.cache === undefined ? getTrendFeedCache() : options.cache;
  const key = cacheKey({
    userId,
    limit,
    cursor: params.cursor,
    seenIds,
    interests,
    topics: targetTopics.map((t) => t.id),
    recentSearches,
    topic: topicParam,
    type,
    category,
    region,
    search,
    page: pageNumber,
    seed: refreshSeed,
  });

  const cached = await readCache(cache, key);
  if (cached) return { ...cached, cached: true };

  // 1. Fetch DB candidates
  let dbRows = [];
  if (search) {
    try {
      const { data } = await supabase
        .from("posts")
        .select("id,source_platform,source_url,embed_html,thumbnail_url,caption,engagement_score,niche_tags,published_at,ingested_at,creator,creator_avatar_url,author_id,media_urls,media_type")
        .ilike("caption", `%${search}%`)
        .order("published_at", { ascending: false })
        .limit(30);
      dbRows = (data || []).map(communityFeedPost);
    } catch (err) {
      console.warn("[TREND-FEED] DB search query notice:", err?.message);
    }
  } else {
    try {
      // Explicitly query all recent SocialPilot community posts so they never get crowded out
      const { data: spRows } = await supabase
        .from("posts")
        .select("id,source_platform,source_url,publication_key,embed_html,thumbnail_url,caption,engagement_score,niche_tags,published_at,ingested_at,creator,creator_avatar_url,author_id,media_urls,media_type")
        .eq("source_platform", "socialpilot")
        .order("published_at", { ascending: false })
        .limit(50);

      let query = supabase
        .from("posts")
        .select("id,source_platform,source_url,publication_key,embed_html,thumbnail_url,caption,engagement_score,niche_tags,published_at,ingested_at,creator,creator_avatar_url,author_id,media_urls,media_type")
        .order("ingested_at", { ascending: false });

      if (type === "social") {
        query = query.in("source_platform", ["reddit", "socialpilot"]);
      } else if (type === "videos" || type === "shorts") {
        query = query.in("source_platform", ["youtube", "socialpilot"]);
      } else if (type === "pinterest") {
        query = query.eq("source_platform", "pinterest");
      }

      const { data, error } = await query.limit(CANDIDATE_LIMIT);
      let cleanedSpRows = spRows || [];
      if (userId) {
        cleanedSpRows = await pruneDeletedBroadcastCommunityPosts(userId, cleanedSpRows, { supabase });
      }
      if (userId && options.skipExternal !== true) {
        cleanedSpRows = await pruneDeletedInstagramCommunityPosts(userId, cleanedSpRows, {
          supabase,
          refresh: refreshSeed > 0,
          cache,
        });
      }
      const deletedSpIds = new Set(
        (spRows || [])
          .filter((r) => !cleanedSpRows.some((kept) => String(kept.id) === String(r.id)))
          .map((r) => String(r.id))
      );
      const combined = [...cleanedSpRows, ...(data || []).filter((r) => !deletedSpIds.has(String(r.id)))];
      const uniqueMap = new Map();
      for (const r of combined) {
        if (!uniqueMap.has(r.id)) uniqueMap.set(r.id, r);
      }
      dbRows = Array.from(uniqueMap.values()).map(communityFeedPost);
      // If a specific non-Indian country was chosen (e.g. US, GB, CA, AU), do not let ingested Indian YouTube posts drown out live items
      const targetRegionUpper = String(region || "IN").toUpperCase();
      if (targetRegionUpper !== "IN" && targetRegionUpper !== "GLOBAL") {
        dbRows = dbRows.filter((p) => {
          if (p.source_platform === "socialpilot") return true;
          if (p.region === targetRegionUpper || p.country === targetRegionUpper) return true;
          if (Array.isArray(p.niche_tags) && p.niche_tags.includes(`region:${targetRegionUpper}`)) return true;
          return false;
        });
      }
    } catch (err) {
      console.warn("[TREND-FEED] DB query notice:", err?.message);
    }
  }

  // 2. Fetch live external items for current page
  let externalRows = [];
  if (options.skipExternal !== true && type !== "community") {
    try {
      const token = params.pinterestToken || options.pinterestToken || null;
      externalRows = await fetchLiveExternalPosts({
        type,
        category,
        region,
        search,
        targetTopics,
        tunedTopics,
        searchQueries,
        searchTopicObjects,
        isFilteredToSingleTopic,
        activeTopic,
        page: pageNumber,
        seed: refreshSeed,
        token,
      });
    } catch (e) {
      console.warn("[TREND-FEED] External items skipped:", e.message);
    }
  }

  // Merge items and deduplicate candidates by canonical key
  let allCandidates = dedupePostsByCanonicalKey([...externalRows, ...dbRows]);

  // Apply precision relevance scoring & spam filter when search keyword is provided
  if (search) {
    if (type === "pinterest") {
      // Retain direct live pins matching Pinterest's search results without artificial keyword dropping
      allCandidates = allCandidates.filter((item) => item.source_platform === "pinterest");
    }
    allCandidates = filterAndRankPosts(allCandidates, search);
    // Hard guarantee: reject anything with calculateRelevance <= 0
    allCandidates = allCandidates.filter((item) => calculateRelevance(item, search) > 0);
  } else if (isFilteredToSingleTopic && activeTopic) {
    // When filtered to a single topic, prioritize/keep matching items
    const topicFiltered = allCandidates.filter((item) => {
      if (item.interest_topic === activeTopic.id || item.matched_topic === activeTopic.label) return true;
      const match = calculateItemTopicMatch(item, [activeTopic], activeTopic.keywords);
      return match.matchCount > 0;
    });
    if (topicFiltered.length > 0) {
      allCandidates = topicFiltered;
    }
  } else if (allTopicDefs.length > 0) {
    // PERSONALIZED "ALL TOPICS" FEED:
    // Strictly retain ONLY items relevant to user's selected onboarding, searched, or tuned topics
    // (plus user's own uploads). Filter out any unrelated generic DB or external posts!
    const personalizedFiltered = allCandidates.filter((item) => {
      const isUserOwn = Boolean(
        options.userId && (
          item.author_id === options.userId ||
          (Array.isArray(item.niche_tags) && item.niche_tags.includes(`author:${options.userId}`))
        )
      );
      if (isUserOwn) return true;

      // Strictly verify relevance across active user topic definitions
      return allTopicDefs.some((tDef) => isItemRelevantToTopic(item, tDef));
    });

    if (personalizedFiltered.length > 0) {
      allCandidates = personalizedFiltered;
    }
  }

  // Apply type filter if not 'all'
  if (type === "shorts") {
    allCandidates = allCandidates.filter(
      (item) =>
        item.content_type === "short" ||
        item.is_short ||
        item.source_url?.includes("/shorts/") ||
        item.content_type === "reel_video" ||
        ((item.source_platform === "youtube" || item.target_platform === "youtube") &&
          (item.source_url?.includes("/shorts/") ||
            (Array.isArray(item.niche_tags) && (item.niche_tags.includes("shorts") || item.niche_tags.includes("reel")))))
    );
  } else if (type === "videos") {
    allCandidates = allCandidates.filter(
      (item) =>
        item.source_platform === "youtube" ||
        item.source_platform === "pexels" ||
        item.content_type === "video" ||
        item.content_type === "reel_video" ||
        item.content_type === "short"
    );
  } else if (type === "news") {
    allCandidates = allCandidates.filter(
      (item) =>
        item.source_platform === "gnews" ||
        item.source_platform === "newsapi" ||
        item.content_type === "news"
    );
  } else if (type === "searches") {
    allCandidates = allCandidates.filter(
      (item) => item.source_platform === "google_trends" || item.content_type === "trend_query"
    );
  } else if (type === "visuals") {
    allCandidates = allCandidates.filter(
      (item) =>
        item.source_platform === "unsplash" ||
        item.source_platform === "pinterest" ||
        item.content_type === "visual"
    );
  } else if (type === "pinterest") {
    allCandidates = allCandidates.filter((item) => item.source_platform === "pinterest");
  } else if (type === "community") {
    allCandidates = allCandidates.filter((item) => item.source_platform === "socialpilot");
  } else if (type === "social") {
    allCandidates = allCandidates.filter(
      (item) => item.source_platform === "reddit" || item.source_platform === "socialpilot"
    );
  }

  // Rank posts
  const rankPosts = (posts) =>
    applyRankCursor(
      posts
        .map((post) => {
          const isUserOwn = Boolean(
            options.userId && (
              post.author_id === options.userId ||
              (Array.isArray(post.niche_tags) && post.niche_tags.includes(`author:${options.userId}`))
            )
          );
          const isSocialpilot = post.source_platform === "socialpilot";

          const matchResult = calculateItemTopicMatch(post, allTopicDefs, allKeywords);
          const hasDirectTopic = Boolean(post.matched_topic || post.interest_topic);
          const matches = hasDirectTopic ? Math.max(matchResult.matchCount, 3) : matchResult.matchCount;
          const score = scoreTrendPost(post, now);

          let topicBoost = 1;
          if (allTopicDefs.length > 0 || allKeywords.length > 0) {
            topicBoost = matches > 0 ? 500 + matches * 150 : 0.05;
          }

          // Check match with explicit keywords configured in "Tune Feed" modal (role, custom keywords, formats)
          const isTunedMatch = (tunedTopics || []).some((tune) => {
            if (post.matched_topic && post.matched_topic.toLowerCase() === tune.label.toLowerCase()) return true;
            if (post.interest_topic && post.interest_topic === tune.id) return true;
            const textHaystack = `${post.title || ""} ${post.caption || ""}`.toLowerCase();
            return tune.keywords.some((kw) => kw.length > 2 && textHaystack.includes(kw));
          });

          // Check match with user's recent searches or searched topics
          const isSearchedMatch =
            (searchTopicObjects || []).some((sTopic) => {
              if (post.matched_topic && post.matched_topic.toLowerCase() === sTopic.label.toLowerCase()) return true;
              if (post.interest_topic && post.interest_topic === sTopic.id) return true;
              const textHaystack = `${post.title || ""} ${post.caption || ""} ${Array.isArray(post.niche_tags) ? post.niche_tags.join(" ") : ""}`.toLowerCase();
              return (sTopic.keywords || [sTopic.label.toLowerCase()]).some((kw) => kw.length > 1 && textHaystack.includes(kw));
            }) ||
            (recentSearches || []).some((term) => {
              const cleanTerm = String(term || "").trim().toLowerCase().replace(/^#/, "");
              if (cleanTerm.length < 2) return false;
              const textHaystack = `${post.title || ""} ${post.caption || ""} ${Array.isArray(post.niche_tags) ? post.niche_tags.join(" ") : ""}`.toLowerCase();
              return textHaystack.includes(cleanTerm);
            });

          const targetRegionUpper = String(region || "IN").toUpperCase();
          const isMatchingRegion =
            post.region === targetRegionUpper ||
            post.country === targetRegionUpper ||
            (Array.isArray(post.niche_tags) && post.niche_tags.includes(`region:${targetRegionUpper}`));

          const isCountryPulse =
            (post.source_platform === "google_trends" || post.content_type === "trend_query") &&
            (targetRegionUpper === "GLOBAL" || isMatchingRegion);

          // Extract actual reach metrics (views & likes) to heavily favor genuine viral/trending posts
          const postViews = Number(
            post.metrics?.viewCount ??
              (typeof post.metrics?.views === "number" ? post.metrics.views : 0) ??
              0
          );
          const postLikes = Number(
            post.metrics?.likeCount ??
              (typeof post.metrics?.likes === "number" ? post.metrics.likes : 0) ??
              0
          );
          const reachBonus = postViews > 0
            ? Math.round(Math.log10(postViews + 1) * 3000000 + (postLikes * 2.5))
            : Number(post.engagement_score || 0);

          // Prioritize user's own uploads at top, followed by user's searched, tuned, and interest topics with viral reach!
          let rankScore;
          if (search) {
            const relScore = calculateRelevance(post, search);
            const ownBonus = isUserOwn ? 50000000 : 0;
            rankScore = ownBonus + (relScore * 1000000) + reachBonus + score;
          } else if (isUserOwn) {
            rankScore = 200000000 + score;
          } else if (isTunedMatch) {
            const regMultiplier = isMatchingRegion ? 1.4 : 1.0;
            rankScore = (95000000 * regMultiplier) + reachBonus + (score * 500) + matches * 30000;
          } else if (isSearchedMatch) {
            const regMultiplier = isMatchingRegion ? 1.4 : 1.0;
            rankScore = (90000000 * regMultiplier) + reachBonus + (score * 500) + matches * 25000;
          } else if (hasDirectTopic || matches > 0) {
            const regMultiplier = isMatchingRegion ? 1.4 : 1.0;
            rankScore = (70000000 * regMultiplier) + reachBonus + (score * 400) + matches * 10000;
          } else if (isCountryPulse) {
            rankScore = 30000000 + reachBonus + score;
          } else if (isSocialpilot) {
            rankScore = 20000000 + score;
          } else {
            const regMultiplier = isMatchingRegion ? 2.5 : 1.0;
            rankScore = Number((score * topicBoost * regMultiplier + reachBonus).toFixed(6));
          }

          const matchedTopicLabel = search ? search : (post.matched_topic || matchResult.matchedTopic?.label || null);
          const topicEmoji = search ? "🔍" : (post.topic_emoji || matchResult.matchedTopic?.emoji || null);
          const interestTopicId = search ? `search_${search.replace(/[^a-z0-9]+/g, "_")}` : (post.interest_topic || matchResult.matchedTopic?.id || null);

          return {
            ...post,
            matched_topic: matchedTopicLabel,
            interest_topic: interestTopicId,
            topic_emoji: topicEmoji,
            interest_match_count: matches,
            is_user_post: isUserOwn,
            is_country_pulse: isCountryPulse,
            rank_score: rankScore,
          };
        })
        .sort(compareRankedPosts),
      params.cursor
    );

  // Interleave different media formats and topics in authentic Pinterest waterfall fashion
  function interleavePinterestFeed(posts, targetLimit) {
    if (!posts || posts.length === 0) return [];

    const targetRegionUpper = String(region || "IN").toUpperCase();
    const result = [];
    const seenIds = new Set();
    const seenKeys = new Set();

    function isSeen(item) {
      if (!item) return true;
      if (item.id && seenIds.has(String(item.id))) return true;
      const cKey = getCanonicalPostKey(item);
      if (cKey && seenKeys.has(cKey)) return true;
      return false;
    }

    function recordSeen(item) {
      if (!item) return;
      if (item.id) seenIds.add(String(item.id));
      const cKey = getCanonicalPostKey(item);
      if (cKey) seenKeys.add(cKey);
    }

    // When searching, strictly preserve relevance ranking and ensure NO unrelated items slip through!
    if (search) {
      for (const post of posts) {
        if (result.length >= targetLimit) break;
        if (!isSeen(post)) {
          if (calculateRelevance(post, search) <= 0) {
            continue;
          }
          recordSeen(post);
          result.push({
            ...post,
            matched_topic: search,
            topic_emoji: "🔍",
          });
        }
      }
      return dedupePostsByCanonicalKey(result);
    }

    const isPersonalized = allTopicDefs.length > 0;

    // 1. User's own uploads directly at the very top!
    const userOwnPosts = posts.filter((p) => p.is_user_post);
    for (const post of userOwnPosts) {
      if (result.length < targetLimit && !isSeen(post)) {
        result.push({
          ...post,
          matched_topic: post.matched_topic || "My Upload",
          topic_emoji: post.topic_emoji || "✨",
        });
        recordSeen(post);
      }
    }

    // 2. Personalized Feed: Evenly mixed topic interleaving with ZERO unrelated leakage
    if (isPersonalized) {
      const topicBuckets = new Map();
      allTopicDefs.forEach((t) => {
        topicBuckets.set(t.label.toLowerCase(), {
          def: t,
          items: [],
        });
      });

      const candidatePosts = posts.filter((p) => !p.is_user_post);

      for (const p of candidatePosts) {
        let matchedBucket = null;

        // 1. Check direct matched_topic (verified against topic definition)
        if (p.matched_topic) {
          const b = topicBuckets.get(p.matched_topic.toLowerCase());
          if (b && isItemRelevantToTopic(p, b.def)) {
            matchedBucket = b;
          }
        }

        // 2. Check interest_topic ID (verified against topic definition)
        if (!matchedBucket && p.interest_topic) {
          const matchedDef = allTopicDefs.find(
            (t) => t.id && t.id.toLowerCase() === String(p.interest_topic).toLowerCase()
          );
          if (matchedDef) {
            const b = topicBuckets.get(matchedDef.label.toLowerCase());
            if (b && isItemRelevantToTopic(p, b.def)) {
              matchedBucket = b;
            }
          }
        }

        // 3. Fallback: match via isItemRelevantToTopic against allTopicDefs
        if (!matchedBucket) {
          for (const tDef of allTopicDefs) {
            if (isItemRelevantToTopic(p, tDef)) {
              matchedBucket = topicBuckets.get(tDef.label.toLowerCase());
              if (matchedBucket) {
                break;
              }
            }
          }
        }

        if (matchedBucket) {
          p.matched_topic = matchedBucket.def.label;
          p.interest_topic = matchedBucket.def.id;
          p.topic_emoji = matchedBucket.def.emoji;
          matchedBucket.items.push(p);
        }
        // If not matched to any active user topic, it is DISCARDED! Strictly "uske alawa kuch nhi".
      }

      const compareSeededItems = (a, b) => {
        const seenDiff = Number(Boolean(a._wasPreviouslySeen)) - Number(Boolean(b._wasPreviouslySeen));
        if (seenDiff !== 0) return seenDiff;
        if (refreshSeed > 0) {
          const ha = hashSeededScore(getCanonicalPostKey(a) || a.id, refreshSeed);
          const hb = hashSeededScore(getCanonicalPostKey(b) || b.id, refreshSeed);
          if (hb !== ha) return hb - ha;
        }
        return (b.rank_score || 0) - (a.rank_score || 0);
      };

      // Sort items within each bucket (unseen first, seeded variation on refresh/reload)
      for (const bucket of topicBuckets.values()) {
        bucket.items.sort(compareSeededItems);
      }

      const activeBuckets = Array.from(topicBuckets.values()).filter((b) => b.items.length > 0);

      if (activeBuckets.length === 1) {
        // Single topic: interleave across formats (shorts, pins, videos, visuals)
        const singleItems = activeBuckets[0].items;
        const shorts = [];
        const pins = [];
        const others = [];
        for (const item of singleItems) {
          if (item.source_platform === "pinterest") pins.push(item);
          else if (item.content_type === "short" || item.source_url?.includes("/shorts/") || item.is_short) shorts.push(item);
          else others.push(item);
        }
        const rawFormatBuckets = [shorts, pins, others].filter((f) => f.length > 0);
        const fOffset = refreshSeed > 0 && rawFormatBuckets.length > 1 ? refreshSeed % rawFormatBuckets.length : 0;
        const formatBuckets = fOffset > 0
          ? [...rawFormatBuckets.slice(fOffset), ...rawFormatBuckets.slice(0, fOffset)]
          : rawFormatBuckets;
        let hasMoreFormats = true;
        while (result.length < targetLimit && hasMoreFormats) {
          hasMoreFormats = false;
          for (const fb of formatBuckets) {
            if (fb.length > 0 && result.length < targetLimit) {
              const item = fb.shift();
              if (item && !isSeen(item)) {
                recordSeen(item);
                result.push(item);
                hasMoreFormats = true;
              }
            }
          }
        }
        return dedupePostsByCanonicalKey(result);
      }

      if (activeBuckets.length > 1) {
        // Balanced Round-Robin interleaving across all user topics
        // Within each topic, balance formats (shorts, videos, pins) and rotate start topic/order on refresh!
        const prefersShorts = allKeywords.some((k) => k === "short" || k === "shorts" || k === "video");
        const bucketQueues = activeBuckets.map((b, idx) => {
          const shorts = [];
          const others = [];
          for (const it of b.items) {
            const isShort = it.content_type === "short" || it.source_url?.includes("/shorts/") || it.is_short;
            if (isShort) shorts.push(it);
            else others.push(it);
          }
          return {
            def: b.def,
            shorts,
            others,
            all: b.items,
            nextIsShort: refreshSeed > 0 ? (refreshSeed + idx) % 2 === 0 : prefersShorts,
          };
        });

        let round = 0;
        const n = bucketQueues.length;
        const startTopicOffset = refreshSeed > 0 ? refreshSeed % n : 0;

        // Loop as long as targetLimit is not reached AND at least one queue has items
        while (
          result.length < targetLimit &&
          bucketQueues.some((bq) => bq.shorts.length > 0 || bq.others.length > 0)
        ) {
          let progressInRound = false;

          for (let step = 0; step < n && result.length < targetLimit; step++) {
            const bIndex = (startTopicOffset + round + step) % n;
            const bq = bucketQueues[bIndex];
            if (!bq) continue;

            // Find next unseen item in this bucket's format queues
            let item = null;
            while (bq.shorts.length > 0 || bq.others.length > 0) {
              let candidate = null;
              if (bq.nextIsShort && bq.shorts.length > 0) {
                candidate = bq.shorts.shift();
                bq.nextIsShort = false;
              } else if (!bq.nextIsShort && bq.others.length > 0) {
                candidate = bq.others.shift();
                bq.nextIsShort = true;
              } else if (bq.shorts.length > 0) {
                candidate = bq.shorts.shift();
              } else if (bq.others.length > 0) {
                candidate = bq.others.shift();
              }

              if (candidate && !isSeen(candidate)) {
                item = candidate;
                break;
              }
            }

            if (item) {
              recordSeen(item);
              result.push(item);
              progressInRound = true;
            }
          }

          round++;
          if (!progressInRound) break;
        }

        // Backfill from any remaining unseen candidate posts matching active topics if targetLimit not reached
        if (result.length < targetLimit) {
          for (const cand of candidatePosts) {
            if (result.length >= targetLimit) break;
            if (!isSeen(cand) && allTopicDefs.some((t) => isItemRelevantToTopic(cand, t))) {
              recordSeen(cand);
              result.push(cand);
            }
          }
        }

        return dedupePostsByCanonicalKey(result);
      }

      return dedupePostsByCanonicalKey(result);
    }

    // 3. Unpersonalized feed: showcase country breaking trends on Page 1
    if (pageNumber === 1 && !isPersonalized) {
      const countryPulsePosts = posts.filter(
        (p) =>
          !p.is_user_post &&
          (p.source_platform === "google_trends" ||
            p.content_type === "trend_query" ||
            p.is_country_pulse ||
            ((p.region === targetRegionUpper || p.country === targetRegionUpper) && (p.source_platform === "youtube" && !p.interest_topic)))
      );
      if (refreshSeed === 0) countryPulsePosts.sort((a, b) => (b.rank_score || 0) - (a.rank_score || 0));
      for (const post of countryPulsePosts.slice(0, 3)) {
        if (result.length < targetLimit && !isSeen(post)) {
          result.push(post);
          recordSeen(post);
        }
      }
    }

    // 4. Unpersonalized priority posts & community sparks
    const priorityPosts = posts.filter((p) => !p.is_user_post && p.rank_score >= 70000000 && !isSeen(p));
    if (refreshSeed === 0) priorityPosts.sort((a, b) => (b.rank_score || 0) - (a.rank_score || 0));
    const priorityCap = pageNumber === 1 && allTopicDefs.length > 1 ? 6 : targetLimit;
    let priCount = 0;
    for (const post of priorityPosts) {
      if (result.length < targetLimit && priCount < priorityCap && !isSeen(post)) {
        result.push(post);
        recordSeen(post);
        priCount++;
      }
    }

    const communityPosts = posts.filter(
      (p) =>
        p.source_platform === "socialpilot" &&
        !p.is_user_post &&
        (!isPersonalized || (p.interest_match_count && p.interest_match_count > 0)) &&
        !isSeen(p)
    );
    if (refreshSeed === 0) communityPosts.sort((a, b) => (b.rank_score || 0) - (a.rank_score || 0));
    const communityCap = pageNumber === 1 ? 2 : 1;
    let commCount = 0;
    for (const post of communityPosts) {
      if (result.length < targetLimit && commCount < communityCap && !isSeen(post)) {
        result.push(post);
        recordSeen(post);
        commCount++;
      }
    }

    const remainingLimit = targetLimit - result.length;
    if (remainingLimit <= 0) return dedupePostsByCanonicalKey(result);

    const nonCommunityPosts = posts.filter((p) => p.source_platform !== "socialpilot" && !p.is_user_post);

    // Default: Interleave across platforms for single topic or global trend feed
    const reels = [];
    const visuals = [];
    const videos = [];
    const news = [];
    const pinterest = [];
    const others = [];

    nonCommunityPosts.forEach((p) => {
      // If personalized feed, prevent zero-match items from taking high-priority rotation slots
      const isRelevant = !isPersonalized || (p.interest_match_count && p.interest_match_count > 0);
      if (!isRelevant) {
        others.push(p);
        return;
      }

      if (p.source_platform === "pinterest") {
        pinterest.push(p);
      } else if (p.source_platform === "pexels" || p.content_type === "short" || p.content_type === "reel_video") {
        reels.push(p);
      } else if (p.source_platform === "unsplash" || p.content_type === "visual") {
        visuals.push(p);
      } else if (p.source_platform === "youtube") {
        videos.push(p);
      } else if (p.source_platform === "gnews" || p.source_platform === "newsapi" || p.content_type === "news") {
        news.push(p);
      } else {
        others.push(p);
      }
    });

    const pattern = [pinterest, visuals, reels, videos, pinterest, visuals, reels, news, videos, others];
    let hasMore = true;

    while (result.length < targetLimit && hasMore) {
      hasMore = false;
      for (const bucket of pattern) {
        if (bucket.length > 0 && result.length < targetLimit) {
          const item = bucket.shift();
          if (item && !isSeen(item)) {
            result.push(item);
            recordSeen(item);
            hasMore = true;
          }
        }
      }
    }

    // Append any remaining items if limit not reached
    const remaining = [...pinterest, ...visuals, ...reels, ...videos, ...news, ...others];
    for (const item of remaining) {
      if (result.length >= targetLimit) break;
      if (!isSeen(item)) {
        recordSeen(item);
        result.push(item);
      }
    }

    if (result.length < targetLimit) {
      for (const item of nonCommunityPosts) {
        if (result.length >= targetLimit) break;
        if (!isSeen(item)) {
          recordSeen(item);
          result.push(item);
        }
      }
    }

    return dedupePostsByCanonicalKey(result);
  }

  const unseenRows = allCandidates.filter((post) => {
    if (pageNumber === 1 && refreshSeed === 0 && (post.source_platform === "socialpilot" || post.is_user_post)) return true;
    const cKey = getCanonicalPostKey(post);
    return !seen.has(post.id) && (!cKey || !seen.has(cKey));
  });

  const applyRefreshVariation = (list) => {
    if (refreshSeed <= 0 || !Array.isArray(list) || list.length <= 1) return list;
    return [...list].sort((a, b) => {
      const seenDiff = Number(Boolean(a._wasPreviouslySeen)) - Number(Boolean(b._wasPreviouslySeen));
      if (seenDiff !== 0) return seenDiff;
      const ha = hashSeededScore(getCanonicalPostKey(a) || a.id, refreshSeed);
      const hb = hashSeededScore(getCanonicalPostKey(b) || b.id, refreshSeed);
      return hb - ha;
    });
  };

  let ranked;
  if (unseenRows.length >= limit) {
    ranked = applyRefreshVariation(rankPosts(unseenRows));
  } else {
    // Put unseen items strictly first, then backfill with previously seen items rotated by seed
    const seenRows = allCandidates.filter((post) => {
      const cKey = getCanonicalPostKey(post);
      return seen.has(post.id) || (cKey && seen.has(cKey));
    });
    const rankedUnseen = applyRefreshVariation(
      rankPosts(unseenRows).map((p) => ({ ...p, _wasPreviouslySeen: false }))
    );
    const rankedSeen = applyRefreshVariation(
      rankPosts(seenRows).map((p) => ({ ...p, _wasPreviouslySeen: true }))
    );
    const seenSet = new Set(rankedUnseen.map((p) => p.id));
    ranked = [...rankedUnseen, ...rankedSeen.filter((p) => !seenSet.has(p.id))];
  }

  const deduplicatedRanked = dedupePostsByCanonicalKey(ranked);

  // Take current page slice (Interleaved for 'all', ranked/rotated slice for filtered tabs)
  const items = dedupePostsByCanonicalKey(
    type === "all" ? interleavePinterestFeed(deduplicatedRanked, limit) : deduplicatedRanked.slice(0, limit)
  ).map(({ _wasPreviouslySeen, ...rest }) => rest);
  const nextPage = pageNumber + 1;

  // Next cursor is always guaranteed for true infinite scroll
  const nextCursor =
    items.length > 0
      ? encodeTrendCursor(items[items.length - 1], nextPage)
      : encodeTrendCursor({ id: `page_${nextPage}`, rank_score: 0.1 }, nextPage);

  const page = {
    success: true,
    items,
    nextCursor,
    page: pageNumber,
    totalCandidateCount: ranked.length,
    cached: false,
    isPersonalized: Boolean(targetTopics.length > 0 || searchQueries.length > 0),
    activeTopic: activeTopic ? { id: activeTopic.id, label: activeTopic.label, emoji: activeTopic.emoji } : null,
    topics: targetTopics.map((t) => ({ id: t.id, label: t.label, emoji: t.emoji })),
    recentSearches: recentSearches.slice(0, 15),
  };

  await writeCache(cache, key, page);
  return page;
}

// Hot topics radar (using authentic Google Trends)
export async function getHotTopicsRadar({ geo = "IN", region } = {}) {
  const targetGeo = String(region || geo || "IN").trim().toUpperCase();
  const effectiveGeo = targetGeo === "GLOBAL" ? "US" : targetGeo;
  try {
    const googleTrends = await fetchGoogleTrends({ geo: effectiveGeo, page: 1 }).catch(() => []);
    const topics = [];

    // Map Google Trends
    for (const t of (googleTrends || []).slice(0, 12)) {
      topics.push({
        query: t.title,
        volume: t.metrics?.searchVolume || "200K+",
        related: t.related_queries || [],
        url: t.source_url,
        source: `Google Trends (${targetGeo})`,
      });
    }

    if (topics.length > 0) {
      return {
        success: true,
        hotTopics: topics,
      };
    }

    const HOT_TOPICS_BY_REGION = {
      IN: [
        { query: "IPL & Cricket", volume: "2M+", source: "India Trends" },
        { query: "AI in India", volume: "1M+", source: "India Tech" },
        { query: "Bollywood & Music", volume: "800K+", source: "India Entertainment" },
        { query: "Indian Startups & SaaS", volume: "500K+", source: "India Business" },
        { query: "Viral Reels India", volume: "650K+", source: "India Creators" },
      ],
      US: [
        { query: "Super Bowl & NFL Highlights", volume: "3.5M+", source: "US Sports" },
        { query: "Silicon Valley AI Models", volume: "2M+", source: "US Tech" },
        { query: "Hollywood & Box Office", volume: "1.2M+", source: "US Entertainment" },
        { query: "Wall Street Market Surge", volume: "900K+", source: "US Finance" },
        { query: "Viral TikTok & Reels USA", volume: "850K+", source: "US Creators" },
      ],
      GB: [
        { query: "Premier League Matches", volume: "2M+", source: "UK Sports" },
        { query: "BBC Breaking UK News", volume: "1.1M+", source: "UK News" },
        { query: "London Tech Startups", volume: "600K+", source: "UK Tech" },
        { query: "British Film & Arts", volume: "500K+", source: "UK Culture" },
        { query: "Viral UK Creators", volume: "450K+", source: "UK Viral" },
      ],
      CA: [
        { query: "NHL Hockey Tonight", volume: "1.5M+", source: "Canada Sports" },
        { query: "Toronto & Vancouver Tech", volume: "700K+", source: "Canada Tech" },
        { query: "Canadian Market News", volume: "500K+", source: "Canada Business" },
        { query: "TIFF & Film Canada", volume: "400K+", source: "Canada Arts" },
        { query: "Banff & Alberta Visuals", volume: "350K+", source: "Canada Travel" },
      ],
      AU: [
        { query: "AFL & Australian Cricket", volume: "1.8M+", source: "Australia Sports" },
        { query: "Sydney & Melbourne Tech", volume: "650K+", source: "Australia Tech" },
        { query: "Australian Open Action", volume: "800K+", source: "Australia Tennis" },
        { query: "Bondi & Coastal Lifestyle", volume: "400K+", source: "Australia Lifestyle" },
        { query: "Reef & Wildlife Discoveries", volume: "350K+", source: "Australia Nature" },
      ],
      GLOBAL: [
        { query: "Artificial Intelligence 2026", volume: "4M+", source: "Global Tech" },
        { query: "SpaceX Starship Orbital", volume: "2.5M+", source: "Global Science" },
        { query: "Global Creator Economy", volume: "1.2M+", source: "Global Creators" },
        { query: "World Technology Summit", volume: "900K+", source: "Global Innovation" },
        { query: "Viral Reels Strategy", volume: "750K+", source: "Global Viral" },
      ],
    };

    const fallbackList = HOT_TOPICS_BY_REGION[targetGeo] || HOT_TOPICS_BY_REGION.GLOBAL;
    return {
      success: true,
      hotTopics: fallbackList,
    };
  } catch (err) {
    const fallbackList = [
      { query: "Artificial Intelligence", volume: "1M+", source: "Global" },
      { query: "Social Media Growth", volume: "500K+", source: "Global" },
      { query: "Viral Reels Strategy", volume: "350K+", source: "Global" },
      { query: "AI Content Creation", volume: "250K+", source: "Global" },
    ];
    return {
      success: true,
      hotTopics: fallbackList,
    };
  }
}
