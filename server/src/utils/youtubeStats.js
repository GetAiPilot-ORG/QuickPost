/**
 * Reconciles YouTube channel-level statistics with synced upload video views.
 * YouTube's channels.list statistics.viewCount lags behind videos.list view counts
 * and excludes non-public video views, so use the synced video sum as a lower bound.
 *
 * @param {Object|null|undefined} health - Channel health payload from getChannelHealth
 * @param {Array<Object>} videos - Normalized upload videos from listChannelUploads
 * @returns {Object|null|undefined} Updated channel health object
 */
export function reconcileYouTubeChannelStats(health, videos = []) {
  if (!health || typeof health !== "object") return health;

  const rawViewCount = String(health.statistics?.viewCount ?? "0");
  const parsedChannelViews = Number(rawViewCount);
  const channelViews = Number.isFinite(parsedChannelViews) && parsedChannelViews >= 0 ? parsedChannelViews : 0;

  const videoViewsSum = (Array.isArray(videos) ? videos : []).reduce((sum, video) => {
    const parsed = Number(video?.views);
    return sum + (Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
  }, 0);

  const effectiveViewCount = Math.max(channelViews, videoViewsSum);

  return {
    ...health,
    statistics: {
      ...(health.statistics || {}),
      rawViewCount,
      viewCount: String(effectiveViewCount),
      viewsReconciled: effectiveViewCount > channelViews,
    },
  };
}
