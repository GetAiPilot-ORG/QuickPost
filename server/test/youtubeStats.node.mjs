import test from "node:test";
import assert from "node:assert/strict";
import { reconcileYouTubeChannelStats } from "../src/utils/youtubeStats.js";

test("reconcileYouTubeChannelStats uses synced video views when channel viewCount lags at 0", () => {
  const health = {
    id: "channel-1",
    statistics: {
      subscriberCount: "1",
      videoCount: "1",
      viewCount: "0",
    },
  };
  const videos = [{ id: "vid-1", views: "6" }];

  const result = reconcileYouTubeChannelStats(health, videos);

  assert.equal(result.statistics.viewCount, "6");
  assert.equal(result.statistics.rawViewCount, "0");
  assert.equal(result.statistics.viewsReconciled, true);
});

test("reconcileYouTubeChannelStats preserves higher channel viewCount", () => {
  const health = {
    id: "channel-2",
    statistics: {
      subscriberCount: "100",
      videoCount: "50",
      viewCount: "50000",
    },
  };
  const videos = [
    { id: "vid-1", views: "1200" },
    { id: "vid-2", views: "800" },
  ];

  const result = reconcileYouTubeChannelStats(health, videos);

  assert.equal(result.statistics.viewCount, "50000");
  assert.equal(result.statistics.rawViewCount, "50000");
  assert.equal(result.statistics.viewsReconciled, false);
});

test("reconcileYouTubeChannelStats handles malformed or missing values safely", () => {
  assert.equal(reconcileYouTubeChannelStats(null, []), null);

  const result = reconcileYouTubeChannelStats(
    { id: "channel-3", statistics: { viewCount: "not-a-number" } },
    [{ views: "4" }, { views: "bad" }, { views: "-5" }],
  );

  assert.equal(result.statistics.viewCount, "4");
  assert.equal(result.statistics.viewsReconciled, true);
});
