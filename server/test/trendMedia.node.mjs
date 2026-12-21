import test from "node:test";
import assert from "node:assert/strict";
import {
  isDirectVideoUrl,
  getDirectVideoUrl,
  getBestTrendMediaUrls,
  inferTrendMediaMimeType,
} from "../../client/src/utils/trendMedia.js";

test("getBestTrendMediaUrls prioritizes SocialPilot native video over JPG thumbnail", () => {
  const post = {
    source_platform: "socialpilot",
    media_type: "video",
    thumbnail_url: "https://res.cloudinary.com/demo/video/upload/v1/reel.jpg",
    media_urls: ["https://res.cloudinary.com/demo/video/upload/v1/reel.mp4"],
  };

  assert.equal(getDirectVideoUrl(post), "https://res.cloudinary.com/demo/video/upload/v1/reel.mp4");
  assert.deepEqual(getBestTrendMediaUrls(post), ["https://res.cloudinary.com/demo/video/upload/v1/reel.mp4"]);
});

test("getBestTrendMediaUrls prioritizes Pexels video_url over poster thumbnail_url", () => {
  const post = {
    source_platform: "pexels",
    thumbnail_url: "https://images.pexels.com/videos/123/free-video-123.jpg",
    video_url: "https://videos.pexels.com/video-files/123/123-hd_1080_1920_30fps.mp4",
  };

  assert.deepEqual(getBestTrendMediaUrls(post), [post.video_url]);
});

test("getBestTrendMediaUrls preserves multi-image carousels and falls back to thumbnail for YouTube embeds", () => {
  const carousel = {
    source_platform: "socialpilot",
    media_type: "carousel",
    thumbnail_url: "https://cdn.example.com/thumb.jpg",
    media_urls: ["https://cdn.example.com/1.jpg", "https://cdn.example.com/2.jpg"],
  };
  assert.deepEqual(getBestTrendMediaUrls(carousel), carousel.media_urls);

  const yt = {
    source_platform: "youtube",
    source_url: "https://www.youtube.com/shorts/abcDEF12345",
    thumbnail_url: null,
  };
  assert.deepEqual(getBestTrendMediaUrls(yt, "abcDEF12345"), [
    "https://img.youtube.com/vi/abcDEF12345/hqdefault.jpg",
  ]);
});

test("inferTrendMediaMimeType detects video MIME even for extensionless CDN URLs or octet-stream", () => {
  assert.equal(
    inferTrendMediaMimeType({
      blobType: "application/octet-stream",
      headerType: "",
      url: "https://videos.pexels.com/video-files/999/download?token=abc",
    }),
    "video/mp4"
  );
  assert.equal(
    inferTrendMediaMimeType({
      blobType: "",
      headerType: "video/mp4; charset=binary",
      url: "https://cdn.example.com/blob123",
    }),
    "video/mp4"
  );
  assert.equal(isDirectVideoUrl("https://res.cloudinary.com/demo/video/upload/v1/clip"), true);
  assert.equal(
    inferTrendMediaMimeType({ blobType: "", headerType: "", url: "https://cdn.example.com/photo.png" }),
    "image/png"
  );
});
