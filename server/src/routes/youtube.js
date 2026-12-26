import express from "express";
import { authenticateUser } from "../middleware/authenticateUser.js";
import { requireWorkspaceEditor } from "../middleware/workspaceAuth.js";
import supabase, { getConnectedAccounts } from "../services/supabase.js";
import googleOAuth from "../services/googleOAuth.js";
import { reconcileYouTubeChannelStats } from "../utils/youtubeStats.js";

const router = express.Router();

router.get("/accounts", authenticateUser, async (req, res) => {
  try {
    const ownerUserId = req.user.workspaceOwnerId || req.user.userId;
    const workspaceId = req.user.workspaceId || null;
    const connected = await getConnectedAccounts(req.user);
    const accounts = connected.youtubeAccounts || [];
    const enriched = await Promise.all(accounts.map(async (account) => {
      try {
        const accessToken = await googleOAuth.getValidAccessToken(ownerUserId, account.id, workspaceId);
        const rawHealth = await googleOAuth.getChannelHealth(accessToken);
        const videos = await googleOAuth.listChannelUploads(accessToken, rawHealth.uploadsPlaylistId);
        const health = reconcileYouTubeChannelStats(rawHealth, videos);

        // Background sync thumbnail if it differs to fix connected accounts list missing pictures
        if (health.thumbnail && health.thumbnail !== account.profilePicture) {
          const updatedProfileData = { ...(account.profile_data || {}), picture: health.thumbnail };
          supabase.from("social_tokens")
            .update({ profile_data: updatedProfileData })
            .eq("id", account.id)
            .then(({ error }) => {
              if (error) console.error("Failed to sync YouTube thumbnail", error);
            });
        }

        return {
          ...account,
          username: health.title || account.username,
          profilePicture: health.thumbnail || account.profilePicture,
          youtube: health,
          videos,
        };
      } catch (error) {
        return {
          ...account,
          youtube: null,
          requiredActions: [{
            id: "youtube-reconnect",
            label: "Reconnect YouTube",
            description: error.message || "We could not refresh this YouTube account.",
            url: null,
          }],
        };
      }
    }));

    res.json({ success: true, accounts: enriched });
  } catch (error) {
    console.error("YouTube accounts error:", error);
    res.status(500).json({ success: false, error: "Failed to load YouTube accounts" });
  }
});

router.patch("/videos/:videoId/visibility", authenticateUser, requireWorkspaceEditor, async (req, res) => {
  const { accountId, privacyStatus } = req.body || {};
  if (!accountId) return res.status(400).json({ success: false, error: "YouTube account is required" });
  if (!["public", "private", "unlisted"].includes(privacyStatus)) {
    return res.status(400).json({ success: false, error: "Invalid visibility" });
  }

  try {
    const ownerUserId = req.user.workspaceOwnerId || req.user.userId;
    const workspaceId = req.user.workspaceId || null;
    const accessToken = await googleOAuth.getValidAccessToken(ownerUserId, accountId, workspaceId);
    const nextStatus = await googleOAuth.updateVideoVisibility(accessToken, req.params.videoId, privacyStatus);
    res.json({ success: true, privacyStatus: nextStatus });
  } catch (error) {
    console.error("YouTube visibility update error:", error);
    const rawError = error.response?.data || error.errors || error.message || "";
    const rawText = typeof rawError === "string" ? rawError : JSON.stringify(rawError);
    if (/insufficient|scope|forbidden/i.test(rawText)) {
      return res.status(403).json({
        success: false,
        action: "reconnect_youtube",
        error: "Reconnect this YouTube account to allow visibility changes.",
      });
    }
    const message = error.response?.data?.error?.message || error.errors?.[0]?.message || error.message || "Failed to update visibility";
    res.status(400).json({ success: false, error: message });
  }
});

export default router;
