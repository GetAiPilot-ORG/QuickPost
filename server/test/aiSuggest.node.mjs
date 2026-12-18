import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeImageDataUrl,
  buildAiSuggestRequest,
  parseAiSuggestResponse,
  mapOpenAiError,
  checkAiSuggestRateLimit,
  resetAiSuggestRateLimits,
} from "../src/routes/ai.js";

test("sanitizeImageDataUrl accepts valid raster base64 images and rejects invalid/oversized values", () => {
  const valid = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
  assert.equal(sanitizeImageDataUrl(valid), valid);
  assert.equal(sanitizeImageDataUrl("data:image/svg+xml;base64,PHN2Zz4="), null);
  assert.equal(sanitizeImageDataUrl("https://example.com/img.jpg"), null);
  assert.equal(sanitizeImageDataUrl(""), null);
});

test("buildAiSuggestRequest creates multimodal vision payload without requiring caption text", () => {
  const img = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
  const req = buildAiSuggestRequest({
    text: "",
    type: "all",
    platforms: ["instagram:acc-1", "facebook:page-2"],
    postType: "reel",
    imageDataUrl: img,
    mediaSummary: { count: 1, mediaTypes: ["image"], filenames: ["coffee.jpg"] },
    existingIdeas: ["Old idea"],
  });

  assert.equal(req.response_format.type, "json_object");
  assert.equal(req.messages.length, 2);
  assert.ok(Array.isArray(req.messages[1].content));
  assert.equal(req.messages[1].content[1].type, "image_url");
  assert.equal(req.messages[1].content[1].image_url.url, img);
  assert.ok(req.messages[1].content[0].text.includes("instagram, facebook"));
  assert.ok(req.messages[1].content[0].text.includes("Content format: reel"));
  assert.ok(req.messages[1].content[0].text.includes("Old idea"));
});

test("parseAiSuggestResponse strips markdown fences, dedupes ideas, and normalizes hashtags", () => {
  const raw = '```json\n{"ideas": ["Hook one ✨", "hook one ✨", "Second angle"], "hashtags": ["growth", "#Growth", "#Reels Tips"]}\n```';
  const all = parseAiSuggestResponse(raw, "all");
  assert.deepEqual(all.ideas, ["Hook one ✨", "Second angle"]);
  assert.deepEqual(all.hashtags, ["#growth", "#ReelsTips"]);

  const ideasOnly = parseAiSuggestResponse(raw, "ideas");
  assert.deepEqual(ideasOnly, { ideas: ["Hook one ✨", "Second angle"] });

  const tagsOnly = parseAiSuggestResponse(raw, "hashtags");
  assert.deepEqual(tagsOnly, { hashtags: ["#growth", "#ReelsTips"] });
});

test("mapOpenAiError maps invalidated key and quota errors to actionable responses", () => {
  const invalidated = mapOpenAiError({
    response: { status: 401, data: { error: { code: "token_invalidated", message: "Your API key has been invalidated." } } },
  });
  assert.equal(invalidated.httpStatus, 503);
  assert.equal(invalidated.code, "AI_KEY_INVALID");

  const quota = mapOpenAiError({
    response: { status: 429, data: { error: { code: "insufficient_quota", message: "Quota exceeded" } } },
  });
  assert.equal(quota.httpStatus, 429);
  assert.equal(quota.code, "AI_QUOTA_EXCEEDED");

  const exhausted = mapOpenAiError({
    response: { status: 429, data: { error: { code: "credit_balance_exhausted", type: "insufficient_quota", message: "No credits" } } },
  });
  assert.equal(exhausted.httpStatus, 429);
  assert.equal(exhausted.code, "AI_QUOTA_EXCEEDED");
});

test("checkAiSuggestRateLimit enforces per-user sliding window and recovers after window expires", () => {
  resetAiSuggestRateLimits();
  const base = 1_700_000_000_000;

  assert.equal(checkAiSuggestRateLimit("user_a", { maxRequests: 2, windowMs: 60_000, now: base }).allowed, true);
  assert.equal(checkAiSuggestRateLimit("user_a", { maxRequests: 2, windowMs: 60_000, now: base + 1000 }).allowed, true);

  const blocked = checkAiSuggestRateLimit("user_a", { maxRequests: 2, windowMs: 60_000, now: base + 2000 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 58);

  // Other user is isolated and still allowed
  assert.equal(checkAiSuggestRateLimit("user_b", { maxRequests: 2, windowMs: 60_000, now: base + 2000 }).allowed, true);

  // After window passes, user_a is allowed again
  assert.equal(checkAiSuggestRateLimit("user_a", { maxRequests: 2, windowMs: 60_000, now: base + 61_000 }).allowed, true);
});
