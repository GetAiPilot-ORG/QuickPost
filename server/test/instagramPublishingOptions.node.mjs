import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeInstagramOptions,
  validateInstagramOptions,
  buildInstagramImageContainerPayload,
  buildInstagramReelContainerPayload,
  buildInstagramStoryContainerPayload,
  buildInstagramCarouselItemContainerPayload,
  buildInstagramCarouselContainerPayload,
  postInstagramFirstComment,
  getInstagramPublishingLimit,
  getCachedInstagramPublishingLimit,
  invalidateInstagramPublishingLimitCache,
  createInstagramContainerWithFallback,
  postCarouselToInstagram,
} from "../src/services/instagram.js";
import { reconcileInstagramMediaMetadata } from "../../client/src/components/composer/utils/instagramMediaSync.js";

test("normalizeInstagramOptions strips @ prefixes, dedupes handles, and clamps coordinates", () => {
  const normalized = normalizeInstagramOptions({
    collaborators: ["@Alice", "bob", "alice", "@carol.dev"],
    userTags: [
      { username: "@tag_one", x: 1.4, y: -0.2, mediaIndex: 0 },
      { username: "TAG_ONE", x: 0.2, y: 0.2, mediaIndex: 0 },
      { username: "@slide_two", x: 0.33333, y: 0.66666, mediaIndex: 1 },
    ],
    locationId: " 123456789 ",
    altText: "  Product flat lay  ",
    isAiGenerated: true,
    shareToFeed: false,
    audioName: "  Studio Vibe ",
    thumbOffset: 2500.4,
    trialReel: true,
    trialGraduationStrategy: "manual",
    firstComment: "  #launch #ai ",
  });

  assert.deepEqual(normalized.collaborators, ["Alice", "bob", "carol.dev"]);
  assert.equal(normalized.userTags.length, 2);
  assert.deepEqual(normalized.userTags[0], { username: "tag_one", mediaIndex: 0, x: 1, y: 0 });
  assert.deepEqual(normalized.userTags[1], { username: "slide_two", mediaIndex: 1, x: 0.3333, y: 0.6667 });
  assert.equal(normalized.locationId, "123456789");
  assert.equal(normalized.altText, "Product flat lay");
  assert.equal(normalized.isAiGenerated, true);
  assert.equal(normalized.shareToFeed, false);
  assert.equal(normalized.audioName, "Studio Vibe");
  assert.equal(normalized.thumbOffset, 2500);
  assert.equal(normalized.trialReel, true);
  assert.equal(normalized.trialGraduationStrategy, "MANUAL");
  assert.equal(normalized.firstComment, "#launch #ai");
});

test("validateInstagramOptions rejects invalid collaborators, handles, and location IDs", () => {
  const tooMany = validateInstagramOptions({
    collaborators: ["one", "two", "three", "four"],
    locationId: "not-a-number",
    userTags: [{ username: "bad handle!" }],
  });

  assert.equal(tooMany.valid, false);
  assert.ok(tooMany.errors.some((e) => e.includes("at most 3 collaborators")));
  assert.ok(tooMany.errors.some((e) => e.includes("Location ID")));
  assert.ok(tooMany.errors.some((e) => e.includes("Invalid Instagram tagged username")));

  // Story ignores feed-only fields so stale draft state never blocks story publishing
  const storyValidation = validateInstagramOptions(
    { collaborators: ["a", "b", "c", "d"], locationId: "bad" },
    { postType: "story" }
  );
  assert.equal(storyValidation.valid, true);
});

test("buildInstagramImageContainerPayload attaches all supported feed image fields", () => {
  const payload = buildInstagramImageContainerPayload(
    "https://cdn.example.com/photo.jpg",
    "Hello @world",
    "IGA_TOKEN",
    {
      collaborators: ["@collab1", "collab2"],
      userTags: [{ username: "@tagged", x: 0.25, y: 0.75 }],
      locationId: "987654321",
      altText: "Minimal studio photo",
      isAiGenerated: true,
    }
  );

  assert.deepEqual(payload, {
    image_url: "https://cdn.example.com/photo.jpg",
    caption: "Hello @world",
    access_token: "IGA_TOKEN",
    collaborators: ["collab1", "collab2"],
    user_tags: [{ username: "tagged", x: 0.25, y: 0.75 }],
    location_id: "987654321",
    alt_text: "Minimal studio photo",
    is_ai_generated: true,
  });
});

test("buildInstagramReelContainerPayload supports cover_url precedence, trial reels, audio_name, and share_to_feed", () => {
  const withThumbOffset = buildInstagramReelContainerPayload(
    "https://cdn.example.com/reel.mp4",
    "Reel caption",
    "IGA_TOKEN",
    {
      shareToFeed: false,
      audioName: "Custom Audio",
      thumbOffset: 3000,
      trialReel: true,
      trialGraduationStrategy: "SS_PERFORMANCE",
      collaborators: ["partner"],
      userTags: [{ username: "friend", x: 0.5, y: 0.5 }],
      locationId: "1122334455",
      isAiGenerated: true,
    }
  );

  assert.equal(withThumbOffset.media_type, "REELS");
  assert.equal(withThumbOffset.thumb_offset, 3000);
  assert.equal(withThumbOffset.cover_url, undefined);
  assert.equal(withThumbOffset.share_to_feed, false);
  assert.equal(withThumbOffset.audio_name, "Custom Audio");
  assert.deepEqual(withThumbOffset.trial_params, { graduation_strategy: "SS_PERFORMANCE" });
  assert.deepEqual(withThumbOffset.user_tags, [{ username: "friend" }]);
  assert.deepEqual(withThumbOffset.collaborators, ["partner"]);
  assert.equal(withThumbOffset.location_id, "1122334455");
  assert.equal(withThumbOffset.is_ai_generated, true);

  // When cover_url is provided, thumb_offset must be omitted
  const withCoverUrl = buildInstagramReelContainerPayload(
    "https://cdn.example.com/reel.mp4",
    "Reel caption",
    "IGA_TOKEN",
    { thumbOffset: 3000 },
    "https://cdn.example.com/cover.jpg"
  );
  assert.equal(withCoverUrl.cover_url, "https://cdn.example.com/cover.jpg");
  assert.equal(withCoverUrl.thumb_offset, undefined);
});

test("buildInstagramStoryContainerPayload stays backward compatible and supports is_ai_generated", () => {
  const basic = buildInstagramStoryContainerPayload(
    "https://cdn.example.com/story.jpg",
    "ignored",
    "image",
    "IGA_TOKEN"
  );
  assert.deepEqual(basic, {
    media_type: "STORIES",
    image_url: "https://cdn.example.com/story.jpg",
    access_token: "IGA_TOKEN",
  });

  const aiStory = buildInstagramStoryContainerPayload(
    "https://cdn.example.com/story.mp4",
    "ignored",
    "video",
    "IGA_TOKEN",
    { isAiGenerated: true }
  );
  assert.deepEqual(aiStory, {
    media_type: "STORIES",
    video_url: "https://cdn.example.com/story.mp4",
    access_token: "IGA_TOKEN",
    is_ai_generated: true,
  });
});

test("buildInstagramCarousel payloads route per-slide user_tags & alt_text to children and collab/location/AI to parent", () => {
  const opts = {
    collaborators: ["brand_partner"],
    locationId: "555666777",
    isAiGenerated: true,
    carouselAltTexts: ["Slide 1 alt", "Slide 2 alt"],
    userTags: [
      { username: "alice", x: 0.2, y: 0.3, mediaIndex: 0 },
      { username: "bob", mediaIndex: 1 },
    ],
  };

  const slide0 = buildInstagramCarouselItemContainerPayload("https://cdn.example.com/1.jpg", false, "IGA_TOKEN", opts, 0);
  const slide1 = buildInstagramCarouselItemContainerPayload("https://cdn.example.com/2.mp4", true, "IGA_TOKEN", opts, 1);
  const parent = buildInstagramCarouselContainerPayload(["c1", "c2"], "Carousel!", "IGA_TOKEN", opts);

  assert.deepEqual(slide0.user_tags, [{ username: "alice", x: 0.2, y: 0.3 }]);
  assert.equal(slide0.alt_text, "Slide 1 alt");
  assert.deepEqual(slide1.user_tags, [{ username: "bob" }]);
  assert.equal(slide1.alt_text, undefined);
  assert.deepEqual(parent, {
    media_type: "CAROUSEL",
    children: ["c1", "c2"],
    caption: "Carousel!",
    access_token: "IGA_TOKEN",
    collaborators: ["brand_partner"],
    location_id: "555666777",
    is_ai_generated: true,
  });
});

test("postInstagramFirstComment succeeds and handles Meta errors non-fatally", async () => {
  const calls = [];
  const mockHttp = {
    async post(url, body) {
      calls.push({ url, body });
      return { data: { id: "comment_123" } };
    },
  };

  const ok = await postInstagramFirstComment("media_99", "#growth #reels", { accessToken: "IGA_123" }, mockHttp);
  assert.deepEqual(ok, { success: true, commentId: "comment_123" });
  assert.ok(calls[0].url.includes("graph.instagram.com"));
  assert.ok(calls[0].url.endsWith("/media_99/comments"));
  assert.equal(calls[0].body.message, "#growth #reels");

  const failHttp = {
    async post() {
      const err = new Error("Forbidden");
      err.response = { data: { error: { code: 10, error_user_msg: "Permission missing" } } };
      throw err;
    },
  };
  const failed = await postInstagramFirstComment("media_99", "#growth", { accessToken: "IGA_123" }, failHttp);
  assert.equal(failed.success, false);
  assert.equal(failed.error, "Permission missing");
});

test("getInstagramPublishingLimit parses quota_usage and remaining", async () => {
  const mockHttp = {
    async get(url, cfg) {
      assert.ok(url.endsWith("/17841400/content_publishing_limit"));
      assert.equal(cfg.params.fields, "config,quota_usage");
      return {
        data: {
          data: [{ quota_usage: 7, config: { quota_total: 50, quota_duration: 86400 } }],
        },
      };
    },
  };

  const quota = await getInstagramPublishingLimit({ accessToken: "IGA_abc", businessId: "17841400" }, mockHttp);
  assert.deepEqual(quota, {
    quotaUsage: 7,
    quotaTotal: 50,
    remaining: 43,
    quotaDurationSeconds: 86400,
  });
});

test("postCarouselToInstagram sends options, fetches permalink, and posts firstComment", async () => {
  const postCalls = [];
  const getCalls = [];
  let containerSeq = 1;
  const mockHttp = {
    async post(url, body) {
      postCalls.push({ url, body });
      if (url.endsWith("/media")) return { data: { id: `container_${containerSeq++}` } };
      if (url.endsWith("/media_publish")) return { data: { id: "published_media_77" } };
      if (url.endsWith("/published_media_77/comments")) return { data: { id: "first_comment_55" } };
      throw new Error(`Unexpected POST ${url}`);
    },
    async get(url, cfg) {
      getCalls.push({ url, cfg });
      return { data: { permalink: "https://www.instagram.com/p/ABC123/" } };
    },
  };

  const result = await postCarouselToInstagram(
    ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"],
    "Multi-slide post",
    { accessToken: "IGA_xyz", businessId: "999000" },
    null,
    mockHttp,
    {
      collaborators: ["@coauthor"],
      locationId: "123456789",
      isAiGenerated: true,
      userTags: [{ username: "alice", x: 0.4, y: 0.6, mediaIndex: 0 }],
      carouselAltTexts: ["First image alt", "Second image alt"],
      firstComment: "#hashtags here",
    }
  );

  assert.equal(result.success, true);
  assert.equal(result.mediaId, "published_media_77");
  assert.equal(result.url, "https://www.instagram.com/p/ABC123/");
  assert.deepEqual(result.firstComment, { success: true, commentId: "first_comment_55" });

  // Child 1, Child 2, Parent Carousel, Publish, First Comment
  assert.equal(postCalls.length, 5);
  assert.deepEqual(postCalls[0].body.user_tags, [{ username: "alice", x: 0.4, y: 0.6 }]);
  assert.equal(postCalls[0].body.alt_text, "First image alt");
  assert.equal(postCalls[1].body.alt_text, "Second image alt");
  assert.deepEqual(postCalls[2].body.collaborators, ["coauthor"]);
  assert.equal(postCalls[2].body.location_id, "123456789");
  assert.equal(postCalls[2].body.is_ai_generated, true);
  assert.equal(postCalls[4].body.message, "#hashtags here");
});

test("createInstagramContainerWithFallback strips rejected optional flag and returns warning without failing post", async () => {
  const attempts = [];
  const mockHttp = {
    async post(url, body) {
      attempts.push({ url, body });
      if (attempts.length === 1) {
        const err = new Error("Invalid parameter");
        err.response = {
          data: {
            error: {
              code: 100,
              message: "(#100) Tried accessing nonexisting field (is_ai_generated) on node type (IGUser)",
            },
          },
        };
        throw err;
      }
      return { data: { id: "fallback_container_1" } };
    },
  };

  const res = await createInstagramContainerWithFallback({
    graphBaseUrl: "https://graph.instagram.com/v24.0",
    businessId: "12345",
    payload: {
      image_url: "https://cdn.example.com/a.jpg",
      caption: "Hi",
      access_token: "IGA_123",
      is_ai_generated: true,
      alt_text: "Keep me",
    },
    http: mockHttp,
  });

  assert.equal(res.containerId, "fallback_container_1");
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1].body.is_ai_generated, undefined);
  assert.equal(attempts[1].body.alt_text, "Keep me");
  assert.equal(res.warnings.length, 1);
  assert.ok(res.warnings[0].includes("AI info label"));
});

test("getCachedInstagramPublishingLimit caches for TTL, supports forceRefresh and invalidation", async () => {
  invalidateInstagramPublishingLimitCache();
  let calls = 0;
  const mockHttp = {
    async get() {
      calls++;
      return {
        data: { data: [{ quota_usage: calls, config: { quota_total: 50, quota_duration: 86400 } }] },
      };
    },
  };
  const tokens = { accessToken: "IGA_cache", businessId: "biz_cache_1" };

  const first = await getCachedInstagramPublishingLimit(tokens, { http: mockHttp });
  const second = await getCachedInstagramPublishingLimit(tokens, { http: mockHttp });
  assert.equal(calls, 1);
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(second.quotaUsage, 1);

  const forced = await getCachedInstagramPublishingLimit(tokens, { forceRefresh: true, http: mockHttp });
  assert.equal(calls, 2);
  assert.equal(forced.cached, false);
  assert.equal(forced.quotaUsage, 2);

  invalidateInstagramPublishingLimitCache("biz_cache_1");
  const afterInvalidate = await getCachedInstagramPublishingLimit(tokens, { http: mockHttp });
  assert.equal(calls, 3);
  assert.equal(afterInvalidate.quotaUsage, 3);
});

test("reconcileInstagramMediaMetadata re-indexes tags & alt text on slide reorder and prunes deleted slides", () => {
  const igData = {
    userTags: [
      { username: "alice", x: 0.2, y: 0.3, mediaIndex: 0, mediaId: "m1" },
      { username: "bob", x: 0.6, y: 0.7, mediaIndex: 1, mediaId: "m2" },
    ],
    carouselAltTexts: ["Alt 1", "Alt 2"],
    carouselAltTextsById: { m1: "Alt 1", m2: "Alt 2" },
    altText: "Alt 1",
  };

  // Reorder: swap m2 before m1
  const swapped = reconcileInstagramMediaMetadata(igData, ["m2", "m1"]);
  assert.ok(swapped);
  assert.equal(swapped.userTags.find((t) => t.username === "bob").mediaIndex, 0);
  assert.equal(swapped.userTags.find((t) => t.username === "alice").mediaIndex, 1);
  assert.deepEqual(swapped.carouselAltTexts, ["Alt 2", "Alt 1"]);
  assert.equal(swapped.altText, "Alt 2");

  // Delete m1 -> only m2 remains at index 0, alice tag dropped
  const deleted = reconcileInstagramMediaMetadata(igData, ["m2"]);
  assert.ok(deleted);
  assert.equal(deleted.userTags.length, 1);
  assert.equal(deleted.userTags[0].username, "bob");
  assert.equal(deleted.userTags[0].mediaIndex, 0);
  assert.deepEqual(deleted.carouselAltTexts, ["Alt 2"]);
  assert.deepEqual(deleted.carouselAltTextsById, { m2: "Alt 2" });
});

test("postCarouselToInstagram surfaces warning when first comment fails without failing post", async () => {
  const mockHttp = {
    async post(url) {
      if (url.endsWith("/media")) return { data: { id: "c_id" } };
      if (url.endsWith("/media_publish")) return { data: { id: "m_id" } };
      if (url.endsWith("/m_id/comments")) {
        const err = new Error("Forbidden");
        err.response = { data: { error: { code: 10, error_user_msg: "Missing comment scope" } } };
        throw err;
      }
      throw new Error(`Unexpected ${url}`);
    },
    async get() {
      return { data: { permalink: "https://www.instagram.com/p/OK/" } };
    },
  };

  const res = await postCarouselToInstagram(
    ["https://cdn.example.com/1.jpg", "https://cdn.example.com/2.jpg"],
    "Caption",
    { accessToken: "IGA_tok", businessId: "biz_warn" },
    null,
    mockHttp,
    { firstComment: "#tag" }
  );

  assert.equal(res.success, true);
  assert.equal(res.firstComment.success, false);
  assert.ok(Array.isArray(res.warnings) && res.warnings.length === 1);
  assert.ok(res.warnings[0].includes("Missing comment scope"));
});
