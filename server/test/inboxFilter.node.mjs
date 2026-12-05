import test from "node:test";
import assert from "node:assert/strict";
import {
  buildActiveAccountsByPlatform,
  getAllowedAccountIds,
  isConversationConnected,
  normalizeInboxPlatform,
} from "../src/utils/inboxFilter.js";

test("normalizeInboxPlatform maps google to youtube", () => {
  assert.equal(normalizeInboxPlatform("google"), "youtube");
  assert.equal(normalizeInboxPlatform("YouTube"), "youtube");
  assert.equal(normalizeInboxPlatform("instagram"), "instagram");
});

test("excludes disconnected YouTube channel while keeping connected Instagram & Facebook accounts", () => {
  const activeIg = [
    {
      id: "ig-row-1",
      instagram_business_account_id: "17841400001",
      page_id: "fb-page-1",
      webhook_instagram_user_id: "ig-hook-1",
    },
  ];
  const activeSocial = [
    { provider: "facebook", id: "fb-row-1", account_id: "fb-page-1", page_id: "fb-page-1" },
  ];

  const byPlatform = buildActiveAccountsByPlatform(activeIg, activeSocial);

  assert.equal(
    isConversationConnected({ platform: "youtube", account_id: "UC_disconnected_channel" }, byPlatform),
    false,
  );
  assert.equal(
    isConversationConnected({ platform: "instagram", account_id: "17841400001" }, byPlatform),
    true,
  );
  assert.equal(
    isConversationConnected({ platform: "facebook", account_id: "fb-page-1" }, byPlatform),
    true,
  );
  assert.deepEqual(getAllowedAccountIds(byPlatform, "youtube"), []);
  assert.ok(getAllowedAccountIds(byPlatform, "all").includes("17841400001"));
});

test("handles multi-account YouTube where one channel is disconnected and another stays connected", () => {
  const byPlatform = buildActiveAccountsByPlatform(
    [],
    [{ provider: "google", id: "yt-row-2", account_id: "UC_connected_2" }],
  );

  assert.equal(
    isConversationConnected({ platform: "youtube", account_id: "UC_disconnected_1" }, byPlatform),
    false,
  );
  assert.equal(
    isConversationConnected({ platform: "youtube", account_id: "UC_connected_2" }, byPlatform),
    true,
  );
});

test("cross-platform account IDs do not leak across disconnected platforms", () => {
  const byPlatform = buildActiveAccountsByPlatform(
    [],
    [{ provider: "facebook", id: "shared-1", account_id: "shared-id-123" }],
  );

  assert.equal(
    isConversationConnected({ platform: "youtube", account_id: "shared-id-123" }, byPlatform),
    false,
  );
  assert.equal(
    isConversationConnected({ platform: "facebook", account_id: "shared-id-123" }, byPlatform),
    true,
  );
});
