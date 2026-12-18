import test from "node:test";
import assert from "node:assert/strict";
import {
  hydrateYouTubeVideoDetails,
  parseNumericViews,
} from "../src/services/trends/trendSources.js";

test("parseNumericViews parses K/M/B/Lakh/Crore and returns null when unavailable", () => {
  assert.equal(parseNumericViews("368K views"), 368000);
  assert.equal(parseNumericViews("1.8M views"), 1800000);
  assert.equal(parseNumericViews("Trending"), null);
  assert.equal(parseNumericViews(""), null);
});

test("hydrateYouTubeVideoDetails returns real channelTitle, viewCount, likeCount, and commentCount", async () => {
  let calledParams = null;
  const mockGet = async (_url, config) => {
    calledParams = config.params;
    return {
      data: {
        items: [
          {
            id: "krFGBH9jQjU",
            snippet: {
              title: "THIS IS NOT LOKI",
              channelTitle: "Miss Minutes",
              channelId: "UC123",
              publishedAt: "2026-12-01T10:00:00Z",
              thumbnails: { high: { url: "https://i.ytimg.com/vi/krFGBH9jQjU/hqdefault.jpg" } },
            },
            statistics: {
              viewCount: "40269",
              likeCount: "657",
              commentCount: "33",
            },
            contentDetails: { duration: "PT45S" },
          },
        ],
      },
    };
  };

  const map = await hydrateYouTubeVideoDetails(["krFGBH9jQjU", "invalid-id"], {
    apiKey: "test-key",
    httpGet: mockGet,
  });

  assert.equal(calledParams.id, "krFGBH9jQjU");
  assert.equal(calledParams.part, "snippet,statistics,contentDetails");
  assert.equal(map.size, 1);
  const item = map.get("krFGBH9jQjU");
  assert.equal(item.channelTitle, "Miss Minutes");
  assert.equal(item.viewCount, 40269);
  assert.equal(item.likeCount, 657);
  assert.equal(item.commentCount, 33);
});
