export function formatPostTimestamp(post, now = Date.now()) {
  if (!post) return "";
  if (post.status === "scheduled") return "Scheduled";

  const rawDate = post.posted_at || post.created_at || post.scheduled_for;
  if (!rawDate) return "";

  const date = new Date(rawDate);
  const timeMs = date.getTime();
  if (!Number.isFinite(timeMs)) return "";

  const diffSeconds = Math.max(0, Math.floor((now - timeMs) / 1000));
  if (diffSeconds < 60) return "Just now";

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function pickNumericMetric(sources, keys) {
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    for (const key of keys) {
      const raw = source[key];
      if (raw === undefined || raw === null || raw === "") continue;
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0) return num;
    }
  }
  return null;
}

/**
 * Resolves real engagement metrics and timestamp for a broadcast post
 * from platform-specific API payloads, post.metrics, and post columns.
 * Returns null for any metric not provided by the platform API.
 */
export function resolvePostMetrics(post, platformId = null, channel = null, now = Date.now()) {
  if (!post || typeof post !== "object") {
    return {
      likes: null,
      comments: null,
      views: null,
      shares: null,
      timestamp: "",
    };
  }

  const basePlatform = platformId ? String(platformId).split(":")[0].toLowerCase() : null;
  const platformData = post.platform_data || {};

  const sources = [
    channel ? platformData?.results?.[channel] : null,
    basePlatform ? platformData?.results?.[basePlatform] : null,
    channel ? platformData?.[channel] : null,
    basePlatform ? platformData?.[basePlatform] : null,
    post.metrics,
    post.analytics,
    platformData.analytics,
    platformData.metrics,
    post,
  ].filter(Boolean);

  const prefix = basePlatform ? `${basePlatform}_` : "";
  const likeKeys = [
    ...(prefix ? [`${prefix}likes`, `${prefix}reactions`, `${prefix}like_count`] : []),
    "likes",
    "like_count",
    "reactions",
    "reaction_count",
  ];
  const commentKeys = [
    ...(prefix ? [`${prefix}comments`, `${prefix}comment_count`, `${prefix}comments_count`] : []),
    "comments",
    "comments_count",
    "comment_count",
  ];
  const viewKeys = [
    ...(prefix ? [`${prefix}views`, `${prefix}view_count`] : []),
    "views",
    "view_count",
    "impressions",
    "reach",
  ];
  const shareKeys = [
    ...(prefix ? [`${prefix}shares`, `${prefix}share_count`] : []),
    "shares",
    "share_count",
    "reposts",
    "retweets",
  ];

  return {
    likes: pickNumericMetric(sources, likeKeys),
    comments: pickNumericMetric(sources, commentKeys),
    views: pickNumericMetric(sources, viewKeys),
    shares: pickNumericMetric(sources, shareKeys),
    timestamp: formatPostTimestamp(post, now),
  };
}

export function formatMetricCount(value, fallback = "0") {
  if (value === undefined || value === null || !Number.isFinite(Number(value))) {
    return fallback;
  }
  return Number(value).toLocaleString();
}
