import test from "node:test";
import assert from "node:assert/strict";
import {
  formatMetricCount,
  formatPostTimestamp,
  resolvePostMetrics,
} from "../../client/src/utils/postMetrics.js";

test("resolvePostMetrics reads real Instagram metrics including zero counts without fake fallbacks", () => {
  const now = new Date("2026-12-05T11:16:00Z").getTime();
  const post = {
    status: "sent",
    posted_at: "2026-09-17T10:48:00Z",
    metrics: { likes: 0, comments: 0 },
    platform_data: {
      instagram: { likes: 0, comments: 0 },
    },
  };

  const metrics = resolvePostMetrics(post, "instagram", "instagram:123", now);
  assert.equal(metrics.likes, 0);
  assert.equal(metrics.comments, 0);
  assert.equal(metrics.views, null);
  assert.equal(metrics.shares, null);
  assert.equal(metrics.timestamp, "Sep 17, 2026");
  assert.equal(formatMetricCount(metrics.likes), "0");
});

test("resolvePostMetrics isolates per-platform metrics on multi-channel broadcasts", () => {
  const now = new Date("2026-12-05T11:16:00Z").getTime();
  const post = {
    status: "sent",
    posted_at: "2026-12-05T09:16:00Z",
    metrics: { views: 500, likes: 25, comments: 4 },
    platform_data: {
      youtube: { views: 120, likes: 15, comments: 3 },
      instagram: { likes: 42, comments: 9 },
      facebook: { reactions: 11, comments: 2 },
    },
  };

  const yt = resolvePostMetrics(post, "youtube", "youtube", now);
  assert.equal(yt.views, 120);
  assert.equal(yt.likes, 15);
  assert.equal(yt.comments, 3);
  assert.equal(yt.timestamp, "2h ago");

  const ig = resolvePostMetrics(post, "instagram", "instagram", now);
  assert.equal(ig.likes, 42);
  assert.equal(ig.comments, 9);

  const fb = resolvePostMetrics(post, "facebook", "facebook", now);
  assert.equal(fb.likes, 11);
  assert.equal(fb.comments, 2);
});

test("formatPostTimestamp handles scheduled and recent posts accurately", () => {
  const now = new Date("2026-12-05T11:16:00Z").getTime();
  assert.equal(formatPostTimestamp({ status: "scheduled", scheduled_for: "2026-12-06T10:00:00Z" }, now), "Scheduled");
  assert.equal(formatPostTimestamp({ status: "sent", posted_at: "2026-12-05T11:15:30Z" }, now), "Just now");
  assert.equal(formatPostTimestamp({ status: "sent", posted_at: "2026-12-05T10:46:00Z" }, now), "30m ago");
});
