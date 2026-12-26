import express from 'express';
import axios from 'axios';
import { authenticateUser } from '../middleware/authenticateUser.js';
import { requireWorkspaceEditor } from '../middleware/workspaceAuth.js';
import { getEntitlements } from '../services/entitlements.js';
import supabase from '../services/supabase.js';
import { decryptToken as decryptTokenEncryption } from '../services/tokenEncryption.js';
import { decryptToken as decryptInstaPilotToken } from '../services/instapilot.js';
import { deleteSocialpilotPostsForBroadcasts } from '../services/socialpilotPublishing.js';
import { invalidateTrendFeedCache } from '../services/trendFeed.js';
import {
  getBroadcasts,
  cancelBroadcast,
  updateScheduledBroadcast,
  retryFailedBroadcast,
  getScheduledBroadcasts,
  getScheduledStats,
} from '../services/broadcasts.js';

const router = express.Router();

function safeDecryptBroadcastToken(encToken) {
  if (!encToken) return null;
  let decrypted = null;

  if (typeof encToken === 'string' && encToken.startsWith('enc:v1:')) {
    try {
      decrypted = decryptInstaPilotToken(encToken);
    } catch {
      try {
        decrypted = decryptTokenEncryption(encToken);
      } catch {
        decrypted = encToken;
      }
    }
  } else {
    try {
      decrypted = decryptTokenEncryption(encToken);
    } catch {
      decrypted = encToken;
    }
  }

  if (typeof decrypted === 'object' && decrypted !== null) {
    return decrypted.pageAccessToken || decrypted.userAccessToken || decrypted.accessToken || null;
  }
  if (typeof decrypted === 'string' && decrypted.startsWith('{')) {
    try {
      const parsed = JSON.parse(decrypted);
      return parsed.pageAccessToken || parsed.userAccessToken || parsed.accessToken || decrypted;
    } catch { }
  }
  return decrypted;
}

async function fetchInstagramMediaInsights(graphBase, mediaId, accessToken) {
  const result = {};
  const applyInsightItems = (items = []) => {
    for (const item of items) {
      const val = item.values?.[0]?.value ?? item.total_value?.value;
      if (val !== undefined && val !== null && Number.isFinite(Number(val))) {
        if (item.name === 'shares') result.shares = Number(val);
        if (item.name === 'views' || item.name === 'reach' || item.name === 'impressions') {
          if (result.views === undefined || item.name === 'views') result.views = Number(val);
        }
      }
    }
  };

  try {
    const insightsRes = await axios.get(`${graphBase}/${mediaId}/insights`, {
      params: {
        access_token: accessToken,
        metric: 'shares,saved,reach,views',
      },
      timeout: 4000,
    });
    applyInsightItems(insightsRes.data?.data);
  } catch {
    try {
      const sharesRes = await axios.get(`${graphBase}/${mediaId}/insights`, {
        params: { access_token: accessToken, metric: 'shares' },
        timeout: 4000,
      });
      applyInsightItems(sharesRes.data?.data);
    } catch { }

    try {
      const viewsRes = await axios.get(`${graphBase}/${mediaId}/insights`, {
        params: { access_token: accessToken, metric: 'views' },
        timeout: 4000,
      });
      applyInsightItems(viewsRes.data?.data);
    } catch {
      try {
        const reachRes = await axios.get(`${graphBase}/${mediaId}/insights`, {
          params: { access_token: accessToken, metric: 'reach,impressions' },
          timeout: 4000,
        });
        applyInsightItems(reachRes.data?.data);
      } catch { }
    }
  }

  return result;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveInstagramAccessToken(userId, targetAccountId = null, workspaceId = null) {
  if (targetAccountId) {
    const idStr = String(targetAccountId).trim();
    const isUuid = UUID_REGEX.test(idStr);
    const socialFilter = isUuid
      ? `account_id.eq.${idStr},instagram_business_id.eq.${idStr},id.eq.${idStr}`
      : `account_id.eq.${idStr},instagram_business_id.eq.${idStr}`;

    let exactSocialQuery = supabase
      .from('social_tokens')
      .select('access_token')
      .eq('provider', 'instagram')
      .or(socialFilter)
      .order('updated_at', { ascending: false })
      .limit(1);
    exactSocialQuery = workspaceId
      ? exactSocialQuery.eq('workspace_id', workspaceId)
      : exactSocialQuery.eq('user_id', userId);
    const { data: exactSocial } = await exactSocialQuery.maybeSingle();
    const token = safeDecryptBroadcastToken(exactSocial?.access_token);
    if (token) return token;

    const igFilter = isUuid
      ? `id.eq.${idStr},instagram_business_account_id.eq.${idStr},page_id.eq.${idStr}`
      : `instagram_business_account_id.eq.${idStr},page_id.eq.${idStr}`;

    let exactIgQuery = supabase
      .from('instagram_accounts')
      .select('access_token_encrypted')
      .eq('is_connected', true)
      .or(igFilter)
      .order('updated_at', { ascending: false })
      .limit(1);
    exactIgQuery = workspaceId
      ? exactIgQuery.eq('workspace_id', workspaceId)
      : exactIgQuery.eq('user_id', userId);
    const { data: exactIg } = await exactIgQuery.maybeSingle();
    const igToken = safeDecryptBroadcastToken(exactIg?.access_token_encrypted);
    if (igToken) return igToken;
  }

  let fallbackSocialQuery = supabase
    .from('social_tokens')
    .select('access_token')
    .eq('provider', 'instagram')
    .order('updated_at', { ascending: false })
    .limit(1);
  fallbackSocialQuery = workspaceId
    ? fallbackSocialQuery.eq('workspace_id', workspaceId)
    : fallbackSocialQuery.eq('user_id', userId);
  const { data: fallbackSocial } = await fallbackSocialQuery.maybeSingle();
  const socialToken = safeDecryptBroadcastToken(fallbackSocial?.access_token);
  if (socialToken) return socialToken;

  let fallbackIgQuery = supabase
    .from('instagram_accounts')
    .select('access_token_encrypted')
    .eq('is_connected', true)
    .order('updated_at', { ascending: false })
    .limit(1);
  fallbackIgQuery = workspaceId
    ? fallbackIgQuery.eq('workspace_id', workspaceId)
    : fallbackIgQuery.eq('user_id', userId);
  const { data: fallbackIg } = await fallbackIgQuery.maybeSingle();
  return safeDecryptBroadcastToken(fallbackIg?.access_token_encrypted) || process.env.INSTAGRAM_ACCESS_TOKEN || null;
}

/**
 * @route   GET /api/broadcasts
 * @desc    Get user's broadcast history (optionally filter by status)
 * @access  Protected
 * @query   status - optional: 'sent' | 'scheduled' | 'failed' | 'cancelled' | 'processing'
 */
router.get('/broadcasts', authenticateUser, async (req, res) => {
  try {
    const userId = req.user.workspaceOwnerId || req.user.userId;
    const workspaceId = req.user.workspaceId || null;
    const { status } = req.query;

    const entitlements = await getEntitlements(userId);
    let broadcasts = await getBroadcasts(
      userId,
      status || null,
      entitlements.limits.history_days,
      workspaceId,
    );

    // ── Live YouTube API Post Sync ──
    try {
      const { getConnectedAccounts } = await import('../services/supabase.js');
      const googleOAuth = (await import('../services/googleOAuth.js')).default;
      const connected = await getConnectedAccounts(req.user);
      const ytAccounts = connected?.youtubeAccounts || [];

      for (const account of ytAccounts) {
        try {
          const accessToken = await googleOAuth.getValidAccessToken(userId, account.id, workspaceId);
          const health = await googleOAuth.getChannelHealth(accessToken);
          if (health?.uploadsPlaylistId) {
            const liveVideos = await googleOAuth.listChannelUploads(accessToken, health.uploadsPlaylistId, 20);

            // Map live YouTube videos into normalized broadcast posts
            const livePosts = liveVideos.map((video) => ({
              id: `yt_live_${video.id}`,
              user_id: userId,
              caption: video.title + (video.description ? `\n\n${video.description}` : ''),
              media_type: 'video',
              media_url: video.url,
              thumbnail_url: video.thumbnail,
              status: 'sent',
              posted_at: video.publishedAt,
              created_at: video.publishedAt,
              selected_channels: [`youtube:${account.id}`, 'youtube'],
              youtube_success: true,
              youtube_video_id: video.id,
              youtube_url: video.url,
              youtube_views: video.views,
              youtube_comments: video.comments,
              youtube_likes: video.likes,
              metrics: {
                views: video.views,
                comments: video.comments,
                likes: video.likes,
              },
              platform_data: {
                youtube: {
                  videoId: video.id,
                  url: video.url,
                  views: video.views,
                  comments: video.comments,
                  likes: video.likes,
                }
              }
            }));

            // Merge live posts, deduplicating with existing broadcasts by video ID or URL
            const existingVideoIds = new Set(broadcasts.map(b => b.youtube_video_id).filter(Boolean));
            const newLive = livePosts.filter(p => !existingVideoIds.has(p.youtube_video_id));
            const liveVideoIds = new Set(livePosts.map(p => String(p.youtube_video_id)));
            const oldestYtTimestamp = livePosts.length > 0
              ? Math.min(...livePosts.map(p => new Date(p.posted_at).getTime()).filter(Boolean))
              : null;

            // Prune / Deactivate YouTube videos deleted externally on YouTube
            const deletedYtDbIds = [];
            broadcasts = broadcasts.filter(b => {
              if (!b.youtube_video_id || String(b.id).startsWith('yt_live_')) return true;
              const postTime = new Date(b.posted_at || b.created_at).getTime();
              const isWithinLiveWindow = oldestYtTimestamp ? (postTime >= oldestYtTimestamp - 60000) : true;
              if (isWithinLiveWindow && !liveVideoIds.has(String(b.youtube_video_id))) {
                console.log(`🗑️ [BROADCASTS] Detected YouTube video deleted externally: ${b.youtube_video_id} (broadcast ${b.id})`);
                const hasOtherLiveChannels = b.instagram_success || b.facebook_success || b.pinterest_success || b.linkedin_success || b.x_success || b.threads_success;
                if (!hasOtherLiveChannels) {
                  deletedYtDbIds.push(b.id);
                  return false;
                } else {
                  b.youtube_success = false;
                  b.youtube_video_id = null;
                  b.youtube_url = null;
                  supabase.from('broadcasts').update({ youtube_success: false, youtube_video_id: null, youtube_url: null }).eq('id', b.id).then();
                  return true;
                }
              }
              return true;
            });
            if (deletedYtDbIds.length > 0) {
              supabase.from('broadcasts').delete().in('id', deletedYtDbIds).then();
            }

            // Enrich existing broadcasts with fresh live YouTube metrics & thumbnails
            broadcasts = broadcasts.map(b => {
              if (b.youtube_video_id) {
                const liveMatch = livePosts.find(p => p.youtube_video_id === b.youtube_video_id);
                if (liveMatch) {
                  return {
                    ...b,
                    thumbnail_url: liveMatch.thumbnail_url || b.thumbnail_url,
                    caption: b.caption || liveMatch.caption,
                    youtube_views: liveMatch.youtube_views,
                    youtube_comments: liveMatch.youtube_comments,
                    youtube_likes: liveMatch.youtube_likes,
                    metrics: { ...(b.metrics || {}), ...(liveMatch.metrics || {}) },
                    platform_data: {
                      ...(b.platform_data || {}),
                      youtube: {
                        ...(b.platform_data?.youtube || {}),
                        ...(liveMatch.platform_data?.youtube || {}),
                      },
                    },
                  };
                }
              }
              return b;
            });

            if (status !== 'scheduled') {
              broadcasts = [...newLive, ...broadcasts];
            }
          }
        } catch (ytErr) {
          console.warn(`[BROADCASTS] Could not sync live YouTube posts for account ${account.id}:`, ytErr.message);
        }
      }
    } catch (ytSyncErr) {
      console.warn('[BROADCASTS] Live YouTube sync error:', ytSyncErr.message);
    }

    // ── Live Meta API (Instagram & Facebook) Post Sync ──
    try {
      const { getConnectedAccounts } = await import('../services/supabase.js');
      const connected = await getConnectedAccounts(req.user);
      const igAccounts = connected?.instagramAccounts || [];
      const fbAccounts = connected?.facebookAccounts || [];

      // 1. Live Sync for connected Instagram accounts via Meta Graph API
      for (const account of igAccounts) {
        const targetIgId = account.instagram_business_id || account.id;
        if (!targetIgId) continue;
        try {
          const accessToken = await resolveInstagramAccessToken(userId, targetIgId, workspaceId);
          if (accessToken) {
            const isDirectToken = accessToken.startsWith('IG') || accessToken.startsWith('IGA');
            const graphEndpoint = isDirectToken
              ? `https://graph.instagram.com/v24.0/${targetIgId}/media`
              : `https://graph.facebook.com/v19.0/${targetIgId}/media`;

            let igRes;
            try {
              igRes = await axios.get(graphEndpoint, {
                params: {
                  access_token: accessToken,
                  fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count',
                  limit: 50
                }
              });
            } catch (fetchErr) {
              if (isDirectToken) {
                igRes = await axios.get(`https://graph.instagram.com/v24.0/me/media`, {
                  params: {
                    access_token: accessToken,
                    fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count',
                    limit: 50
                  }
                });
              } else {
                throw fetchErr;
              }
            }

            const liveIgMedia = igRes?.data?.data || [];
            const igInsightsBase = isDirectToken
              ? (process.env.IG_GRAPH_BASE_URL || 'https://graph.instagram.com/v24.0').replace(/\/+$/, '')
              : `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v21.0'}`;
            const insightsByMediaId = new Map();
            const recentForInsights = liveIgMedia.slice(0, 20);
            const settledInsights = await Promise.allSettled(
              recentForInsights.map((item) => fetchInstagramMediaInsights(igInsightsBase, item.id, accessToken))
            );
            settledInsights.forEach((resItem, idx) => {
              if (resItem.status === 'fulfilled' && resItem.value) {
                insightsByMediaId.set(String(recentForInsights[idx].id), resItem.value);
              }
            });

            const liveIgPosts = liveIgMedia.map(item => {
              const insight = insightsByMediaId.get(String(item.id)) || {};
              return {
                id: `ig_live_${item.id}`,
                user_id: userId,
                caption: item.caption || '',
                media_type: item.media_type === 'VIDEO' ? 'video' : 'image',
                media_url: item.media_url || item.permalink,
                thumbnail_url: item.thumbnail_url || item.media_url,
                status: 'sent',
                posted_at: item.timestamp,
                created_at: item.timestamp,
                selected_channels: [`instagram:${targetIgId}`, 'instagram'],
                instagram_success: true,
                instagram_post_id: item.id,
                instagram_url: item.permalink,
                metrics: {
                  likes: item.like_count || 0,
                  comments: item.comments_count || 0,
                  ...(insight.shares !== undefined ? { shares: insight.shares } : {}),
                  ...(insight.views !== undefined ? { views: insight.views } : {}),
                },
                platform_data: {
                  instagram: {
                    mediaId: item.id,
                    url: item.permalink,
                    likes: item.like_count || 0,
                    comments: item.comments_count || 0,
                    ...(insight.shares !== undefined ? { shares: insight.shares } : {}),
                    ...(insight.views !== undefined ? { views: insight.views } : {}),
                  }
                }
              };
            });

            const liveIgIds = new Set(liveIgMedia.map(m => String(m.id)));
            const oldestTimestamp = liveIgMedia.length > 0
              ? Math.min(...liveIgMedia.map(m => new Date(m.timestamp).getTime()).filter(Boolean))
              : null;

            // Prune / Deactivate Instagram posts deleted externally on Instagram
            const deletedDbPostIds = [];
            const deletedMediaIds = [];
            const deletedBroadcastRecords = [];

            broadcasts = broadcasts.filter(b => {
              if (!b.instagram_post_id || String(b.id).startsWith('ig_live_')) return true;
              const postTime = new Date(b.posted_at || b.created_at).getTime();
              const isWithinLiveWindow = oldestTimestamp ? (postTime >= oldestTimestamp - 60000) : true;

              if (isWithinLiveWindow && !liveIgIds.has(String(b.instagram_post_id))) {
                console.log(`🗑️ [BROADCASTS] Detected Instagram post deleted externally: ${b.instagram_post_id} (broadcast ${b.id})`);
                deletedMediaIds.push(b.instagram_post_id);
                deletedBroadcastRecords.push(b);

                const hasOtherLiveChannels = b.youtube_success || b.facebook_success || b.pinterest_success || b.linkedin_success || b.x_success || b.threads_success;
                if (!hasOtherLiveChannels) {
                  deletedDbPostIds.push(b.id);
                  return false; // Remove from returned list
                } else {
                  b.instagram_success = false;
                  b.instagram_post_id = null;
                  b.instagram_url = null;
                  supabase.from('broadcasts').update({ instagram_success: false, instagram_post_id: null, instagram_url: null }).eq('id', b.id).then();
                  return true;
                }
              }
              return true;
            });

            // Asynchronously delete from DB, deactivate linked AutoDM automations, and remove from Trends page
            if (deletedDbPostIds.length > 0) {
              supabase.from('broadcasts').delete().in('id', deletedDbPostIds).then();
            }
            if (deletedBroadcastRecords.length > 0) {
              deleteSocialpilotPostsForBroadcasts(userId, deletedBroadcastRecords).then((deletedTrendIds) => {
                if (deletedTrendIds.length > 0) void invalidateTrendFeedCache();
              });
            }
            if (deletedMediaIds.length > 0) {
              supabase.from('automations')
                .update({ is_active: false, expired_at: new Date().toISOString() })
                .in('media_id', deletedMediaIds)
                .then();
            }

            const existingIgIds = new Set(broadcasts.map(b => b.instagram_post_id).filter(Boolean));
            const newIgLive = liveIgPosts.filter(p => !existingIgIds.has(p.instagram_post_id));

            // Enrich existing broadcasts with fresh live Meta metrics & media URLs
            broadcasts = broadcasts.map(b => {
              if (b.instagram_post_id) {
                const match = liveIgPosts.find(p => p.instagram_post_id === b.instagram_post_id);
                if (match) {
                  return {
                    ...b,
                    thumbnail_url: match.thumbnail_url || b.thumbnail_url,
                    media_url: match.media_url || b.media_url,
                    caption: b.caption || match.caption,
                    metrics: { ...(b.metrics || {}), ...(match.metrics || {}) },
                    platform_data: {
                      ...(b.platform_data || {}),
                      instagram: {
                        ...(b.platform_data?.instagram || {}),
                        ...(match.platform_data?.instagram || {}),
                      },
                    },
                  };
                }
              }
              return b;
            });

            if (status !== 'scheduled') {
              broadcasts = [...newIgLive, ...broadcasts];
            }
          }
        } catch (igErr) {
          console.warn(`[BROADCASTS] Could not sync live Instagram posts for account ${account.id}:`, igErr.message);
        }
      }

      // 2. Live Sync for connected Facebook Pages via Meta Graph API
      for (const account of fbAccounts) {
        if (!account.id) continue;
        try {
          const fbPageId = account.pageId || account.accountId || account.id;
          let accessToken = safeDecryptBroadcastToken(account.accessToken);
          if (!accessToken) {
            let fbTokQ = supabase
              .from('social_tokens')
              .select('access_token')
              .eq('provider', 'facebook')
              .or(`id.eq.${account.id},account_id.eq.${fbPageId}`)
              .limit(1);
            fbTokQ = workspaceId ? fbTokQ.eq('workspace_id', workspaceId) : fbTokQ.eq('user_id', userId);
            const { data: tokenRow } = await fbTokQ.maybeSingle();
            accessToken = safeDecryptBroadcastToken(tokenRow?.access_token);
          }

          accessToken = accessToken || process.env.FACEBOOK_ACCESS_TOKEN;
          if (accessToken) {
            const fbRes = await axios.get(
              `https://graph.facebook.com/v19.0/${account.id}/published_posts`,
              {
                params: {
                  access_token: accessToken,
                  fields: 'id,message,created_time,permalink_url,full_picture,reactions.summary(true),comments.summary(true),shares',
                  limit: 50
                }
              }
            );

            const liveFbPosts = (fbRes.data?.data || []).map(item => ({
              id: `fb_live_${item.id}`,
              user_id: userId,
              caption: item.message || '',
              media_type: item.full_picture ? 'image' : 'text',
              media_url: item.full_picture || null,
              thumbnail_url: item.full_picture || null,
              status: 'sent',
              posted_at: item.created_time,
              created_at: item.created_time,
              selected_channels: [`facebook:${account.id}`, 'facebook'],
              facebook_success: true,
              facebook_post_id: item.id,
              facebook_url: item.permalink_url,
              metrics: {
                reactions: item.reactions?.summary?.total_count || 0,
                comments: item.comments?.summary?.total_count || 0,
                shares: item.shares?.count || 0,
              },
              platform_data: {
                facebook: {
                  postId: item.id,
                  url: item.permalink_url,
                  reactions: item.reactions?.summary?.total_count || 0,
                  comments: item.comments?.summary?.total_count || 0,
                  shares: item.shares?.count || 0,
                }
              }
            }));

            const liveFbIds = new Set(liveFbPosts.map(p => String(p.facebook_post_id)));
            const oldestFbTimestamp = liveFbPosts.length > 0
              ? Math.min(...liveFbPosts.map(p => new Date(p.posted_at).getTime()).filter(Boolean))
              : null;

            const deletedFbDbIds = [];
            broadcasts = broadcasts.filter(b => {
              if (!b.facebook_post_id || String(b.id).startsWith('fb_live_')) return true;
              const postTime = new Date(b.posted_at || b.created_at).getTime();
              const isWithinLiveWindow = oldestFbTimestamp ? (postTime >= oldestFbTimestamp - 60000) : true;
              if (isWithinLiveWindow && !liveFbIds.has(String(b.facebook_post_id))) {
                console.log(`🗑️ [BROADCASTS] Detected Facebook post deleted externally: ${b.facebook_post_id} (broadcast ${b.id})`);
                const hasOtherLiveChannels = b.instagram_success || b.youtube_success || b.pinterest_success || b.linkedin_success || b.x_success || b.threads_success;
                if (!hasOtherLiveChannels) {
                  deletedFbDbIds.push(b.id);
                  return false;
                } else {
                  b.facebook_success = false;
                  b.facebook_post_id = null;
                  b.facebook_url = null;
                  supabase.from('broadcasts').update({ facebook_success: false, facebook_post_id: null, facebook_url: null }).eq('id', b.id).then();
                  return true;
                }
              }
              return true;
            });
            if (deletedFbDbIds.length > 0) {
              supabase.from('broadcasts').delete().in('id', deletedFbDbIds).then();
            }

            const existingFbIds = new Set(broadcasts.map(b => b.facebook_post_id).filter(Boolean));
            const newFbLive = liveFbPosts.filter(p => !existingFbIds.has(p.facebook_post_id));

            broadcasts = broadcasts.map(b => {
              if (b.facebook_post_id) {
                const match = liveFbPosts.find(p => p.facebook_post_id === b.facebook_post_id);
                if (match) {
                  return {
                    ...b,
                    thumbnail_url: match.thumbnail_url || b.thumbnail_url,
                    caption: b.caption || match.caption,
                    metrics: { ...(b.metrics || {}), ...(match.metrics || {}) },
                    platform_data: {
                      ...(b.platform_data || {}),
                      facebook: {
                        ...(b.platform_data?.facebook || {}),
                        ...(match.platform_data?.facebook || {}),
                      },
                    },
                  };
                }
              }
              return b;
            });

            if (status !== 'scheduled') {
              broadcasts = [...newFbLive, ...broadcasts];
            }
          }
        } catch (fbErr) {
          console.warn(`[BROADCASTS] Could not sync live Facebook posts for account ${account.id}:`, fbErr.message);
        }
      }
    } catch (metaErr) {
      console.warn('[BROADCASTS] Live Meta API sync error:', metaErr.message);
    }

    // ── Live Bluesky API Post Sync ──
    try {
      const { getConnectedAccounts } = await import('../services/supabase.js');
      const connected = await getConnectedAccounts(req.user);
      const bskyAccounts = connected?.blueskyAccounts || [];

      for (const account of bskyAccounts) {
        const actor = account.bluesky_did || account.did || account.bluesky_handle || account.handle || account.username;
        if (!actor) continue;

        try {
          const feedRes = await axios.get(
            'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed',
            {
              params: {
                actor,
                limit: 50,
                filter: 'posts_no_replies',
              },
              timeout: 5000,
            }
          );

          const feedItems = (feedRes.data?.feed || []).filter(
            (item) => item?.post && item.reason?.$type !== 'app.bsky.feed.defs#reasonRepost'
          );

          const liveBskyPosts = feedItems.map((item) => {
            const post = item.post;
            const uri = String(post.uri || '');
            const rkey = uri.split('/').pop() || uri;
            const authorHandle = post.author?.handle || account.bluesky_handle || account.handle || account.username || actor;
            const bskyUrl = `https://bsky.app/profile/${authorHandle}/post/${rkey}`;
            const images = post.embed?.images || post.embed?.media?.images || [];
            const mediaUrls = images.map((img) => img.fullsize || img.thumb).filter(Boolean);
            const videoThumb = post.embed?.thumbnail || post.embed?.media?.thumbnail || null;
            const isVideo = Boolean(post.embed?.$type?.includes('video') || videoThumb);
            const thumb = mediaUrls[0] || videoThumb || null;
            const createdAt = post.record?.createdAt || post.indexedAt || new Date().toISOString();

            return {
              id: `bsky_live_${rkey}`,
              user_id: userId,
              caption: post.record?.text || '',
              media_type: isVideo ? 'video' : (mediaUrls.length > 0 ? 'image' : 'text'),
              media_url: thumb,
              media_urls: mediaUrls,
              thumbnail_url: thumb,
              status: 'sent',
              posted_at: createdAt,
              created_at: createdAt,
              selected_channels: [`bluesky:${account.id}`, 'bluesky'],
              bluesky_success: true,
              bluesky_post_id: uri,
              bluesky_url: bskyUrl,
              metrics: {
                likes: post.likeCount || 0,
                comments: post.replyCount || 0,
                shares: (post.repostCount || 0) + (post.quoteCount || 0),
              },
              platform_data: {
                bluesky: {
                  uri,
                  rkey,
                  did: post.author?.did || account.bluesky_did || account.did,
                  url: bskyUrl,
                  likes: post.likeCount || 0,
                  comments: post.replyCount || 0,
                  reposts: post.repostCount || 0,
                  quotes: post.quoteCount || 0,
                },
              },
            };
          });

          const liveUris = new Set(liveBskyPosts.map((p) => String(p.bluesky_post_id)));
          const oldestBskyTimestamp = liveBskyPosts.length > 0
            ? Math.min(...liveBskyPosts.map((p) => new Date(p.posted_at).getTime()).filter(Boolean))
            : null;

          const deletedBskyDbIds = [];
          broadcasts = broadcasts.filter((b) => {
            if (!b.bluesky_post_id || String(b.id).startsWith('bsky_live_')) return true;
            const postTime = new Date(b.posted_at || b.created_at).getTime();
            const isWithinLiveWindow = oldestBskyTimestamp ? (postTime >= oldestBskyTimestamp - 60000) : true;
            if (isWithinLiveWindow && !liveUris.has(String(b.bluesky_post_id))) {
              const hasOtherLiveChannels = b.youtube_success || b.instagram_success || b.facebook_success || b.pinterest_success || b.linkedin_success || b.x_success || b.threads_success;
              if (!hasOtherLiveChannels) {
                deletedBskyDbIds.push(b.id);
                return false;
              } else {
                b.bluesky_success = false;
                b.bluesky_post_id = null;
                b.bluesky_url = null;
                supabase.from('broadcasts').update({ bluesky_success: false, bluesky_post_id: null, bluesky_url: null }).eq('id', b.id).then();
                return true;
              }
            }
            return true;
          });
          if (deletedBskyDbIds.length > 0) {
            supabase.from('broadcasts').delete().in('id', deletedBskyDbIds).then();
          }

          const existingBskyUris = new Set(broadcasts.map((b) => b.bluesky_post_id).filter(Boolean));
          const newBskyLive = liveBskyPosts.filter((p) => !existingBskyUris.has(p.bluesky_post_id));

          broadcasts = broadcasts.map((b) => {
            if (b.bluesky_post_id) {
              const match = liveBskyPosts.find((p) => p.bluesky_post_id === b.bluesky_post_id);
              if (match) {
                return {
                  ...b,
                  thumbnail_url: match.thumbnail_url || b.thumbnail_url,
                  caption: b.caption || match.caption,
                  bluesky_url: b.bluesky_url || match.bluesky_url,
                  metrics: { ...(b.metrics || {}), ...(match.metrics || {}) },
                  platform_data: {
                    ...(b.platform_data || {}),
                    bluesky: {
                      ...(b.platform_data?.bluesky || {}),
                      ...(match.platform_data?.bluesky || {}),
                    },
                  },
                };
              }
            }
            return b;
          });

          if (status !== 'scheduled') {
            broadcasts = [...newBskyLive, ...broadcasts];
          }
        } catch (bskyErr) {
          console.warn(`[BROADCASTS] Could not sync live Bluesky posts for account ${account.id}:`, bskyErr.message);
        }
      }
    } catch (bskySyncErr) {
      console.warn('[BROADCASTS] Live Bluesky sync error:', bskySyncErr.message);
    }

    // ── Strictly sort newest-first so freshly published posts are at the top ──
    broadcasts.sort((a, b) => {
      const timeA = new Date(a.posted_at || a.created_at || a.scheduled_for || 0).getTime();
      const timeB = new Date(b.posted_at || b.created_at || b.scheduled_for || 0).getTime();
      return timeB - timeA;
    });

    res.json({
      success: true,
      broadcasts,
      count: broadcasts.length,
    });
  } catch (error) {
    console.error('Get broadcasts error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch broadcast history' });
  }
});

/**
 * @route   GET /api/broadcasts/queue
 * @desc    Get all scheduled/processing/failed/cancelled posts for the queue page
 * @access  Protected
 */
router.get('/broadcasts/queue', authenticateUser, async (req, res) => {
  try {
    const userId = req.user.workspaceOwnerId || req.user.userId;
    const workspaceId = req.user.workspaceId || null;
    const [broadcasts, stats] = await Promise.all([
      getScheduledBroadcasts(userId, workspaceId),
      getScheduledStats(userId, workspaceId),
    ]);
    res.json({ success: true, broadcasts, stats });
  } catch (error) {
    console.error('Get queue error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch queue' });
  }
});

/**
 * @route   GET /api/broadcasts/stats
 * @desc    Get queue stats (pending count) for dashboard badge
 * @access  Protected
 */
router.get('/broadcasts/stats', authenticateUser, async (req, res) => {
  try {
    const userId = req.user.workspaceOwnerId || req.user.userId;
    const stats = await getScheduledStats(userId, req.user.workspaceId || null);
    res.json({ success: true, ...stats });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch stats' });
  }
});

/**
 * @route   GET /api/broadcasts/post-metrics
 * @desc    Fetch live engagement metrics and recent comments for a single published post
 * @access  Protected
 */
router.get('/broadcasts/post-metrics', authenticateUser, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const userId = req.user.workspaceOwnerId || req.user.userId;
    const workspaceId = req.user.workspaceId || null;
    const platform = String(req.query.platform || '').split(':')[0].toLowerCase();
    const postId = String(req.query.postId || '').replace(/^(ig_live_|fb_live_|yt_live_)/, '').trim();
    const accountId = req.query.accountId ? String(req.query.accountId).trim() : null;

    if (!platform || !postId) {
      return res.json({ success: true, metrics: {}, recentComments: [] });
    }

    if (platform === 'instagram') {
      const accessToken = await resolveInstagramAccessToken(userId, accountId, workspaceId);
      if (!accessToken) {
        return res.json({ success: true, metrics: {}, recentComments: [] });
      }
      const isDirectToken = accessToken.startsWith('IG') || accessToken.startsWith('IGA');
      const graphVersion = process.env.META_GRAPH_VERSION || 'v21.0';
      const graphBase = isDirectToken
        ? (process.env.IG_GRAPH_BASE_URL || 'https://graph.instagram.com/v24.0').replace(/\/+$/, '')
        : `https://graph.facebook.com/${graphVersion}`;

      const metrics = {};
      let recentComments = [];

      try {
        const mediaRes = await axios.get(`${graphBase}/${postId}`, {
          params: {
            access_token: accessToken,
            fields: 'id,like_count,comments_count',
          },
          timeout: 5000,
        });
        if (mediaRes.data?.like_count !== undefined) metrics.likes = Number(mediaRes.data.like_count) || 0;
        if (mediaRes.data?.comments_count !== undefined) metrics.comments = Number(mediaRes.data.comments_count) || 0;
      } catch (err) {
        console.warn(`[POST_METRICS] Instagram media fetch failed for ${postId}:`, err.response?.data?.error?.message || err.message);
      }

      const insightMetrics = await fetchInstagramMediaInsights(graphBase, postId, accessToken);
      Object.assign(metrics, insightMetrics);

      try {
        const commentsRes = await axios.get(`${graphBase}/${postId}/comments`, {
          params: {
            access_token: accessToken,
            fields: 'id,text,username,from{id,username},timestamp,like_count',
            limit: 10,
          },
          timeout: 5000,
        });
        const rawComments = commentsRes.data?.data || [];
        const contactById = new Map();
        const contactByUsername = new Map();
        if (rawComments.length > 0) {
          const [{ data: contactRows }, { data: igAccountRows }] = await Promise.all([
            supabase
              .from('contacts')
              .select('instagram_user_id, username, full_name, profile_picture_url')
              .eq('user_id', userId),
            supabase
              .from('instagram_accounts')
              .select('instagram_business_account_id, instagram_username, profile_picture_url')
              .eq('user_id', userId),
          ]);
          for (const row of contactRows || []) {
            if (row.instagram_user_id) contactById.set(String(row.instagram_user_id), row);
            if (row.username) contactByUsername.set(String(row.username).replace(/^@/, '').toLowerCase(), row);
          }
          for (const acc of igAccountRows || []) {
            const uname = String(acc.instagram_username || '').replace(/^@/, '').toLowerCase();
            if (acc.instagram_business_account_id && !contactById.has(String(acc.instagram_business_account_id))) {
              contactById.set(String(acc.instagram_business_account_id), {
                username: acc.instagram_username,
                profile_picture_url: acc.profile_picture_url,
              });
            }
            if (uname && !contactByUsername.has(uname)) {
              contactByUsername.set(uname, {
                username: acc.instagram_username,
                profile_picture_url: acc.profile_picture_url,
              });
            }
          }
        }

        recentComments = rawComments.map((c) => {
          const fromId = c.from?.id ? String(c.from.id) : null;
          const rawUsername = c.username || c.from?.username || c.from?.name || '';
          const normUsername = rawUsername.replace(/^@/, '').toLowerCase();
          const matched = (fromId && contactById.get(fromId)) || (normUsername && contactByUsername.get(normUsername)) || null;
          const author = rawUsername || matched?.username || matched?.full_name || 'Instagram user';
          return {
            id: c.id,
            author,
            fullName: matched?.full_name || null,
            avatar: matched?.profile_picture_url || null,
            text: c.text || '',
            createdAt: c.timestamp || null,
            likes: Number(c.like_count || 0),
          };
        });
      } catch {
        // Ignore comment thread fetch failure when scope is unavailable
      }

      return res.json({ success: true, metrics, recentComments });
    }

    if (platform === 'facebook') {
      let fbQuery = supabase
        .from('social_tokens')
        .select('access_token')
        .eq('provider', 'facebook')
        .order('updated_at', { ascending: false })
        .limit(1);
      fbQuery = workspaceId ? fbQuery.eq('workspace_id', workspaceId) : fbQuery.eq('user_id', userId);
      if (accountId) {
        const fbFilter = UUID_REGEX.test(accountId)
          ? `account_id.eq.${accountId},page_id.eq.${accountId},id.eq.${accountId}`
          : `account_id.eq.${accountId},page_id.eq.${accountId}`;
        fbQuery = fbQuery.or(fbFilter);
      }
      const { data: tokenRow } = await fbQuery.maybeSingle();
      const accessToken = safeDecryptBroadcastToken(tokenRow?.access_token) || process.env.FACEBOOK_ACCESS_TOKEN;
      if (!accessToken) {
        return res.json({ success: true, metrics: {}, recentComments: [] });
      }

      const metrics = {};
      let recentComments = [];

      try {
        let fbRes;
        try {
          fbRes = await axios.get(`https://graph.facebook.com/v19.0/${postId}`, {
            params: {
              access_token: accessToken,
              fields: 'id,reactions.summary(true),comments.summary(true),shares',
            },
            timeout: 5000,
          });
        } catch (fieldsErr) {
          const msg = String(fieldsErr.response?.data?.error?.message || '');
          if (fieldsErr.response?.data?.error?.code === 100 && /(shares|reactions)/i.test(msg)) {
            fbRes = await axios.get(`https://graph.facebook.com/v19.0/${postId}`, {
              params: {
                access_token: accessToken,
                fields: 'id,likes.summary(true),comments.summary(true)',
              },
              timeout: 5000,
            });
          } else {
            throw fieldsErr;
          }
        }
        if (fbRes.data?.reactions?.summary?.total_count !== undefined) {
          metrics.likes = Number(fbRes.data.reactions.summary.total_count) || 0;
        } else if (fbRes.data?.likes?.summary?.total_count !== undefined) {
          metrics.likes = Number(fbRes.data.likes.summary.total_count) || 0;
        }
        if (fbRes.data?.comments?.summary?.total_count !== undefined) {
          metrics.comments = Number(fbRes.data.comments.summary.total_count) || 0;
        }
        metrics.shares = Number(fbRes.data?.shares?.count || 0);
      } catch (err) {
        console.warn(`[POST_METRICS] Facebook post fetch failed for ${postId}:`, err.response?.data?.error?.message || err.message);
      }

      try {
        const commentsRes = await axios.get(`https://graph.facebook.com/v19.0/${postId}/comments`, {
          params: {
            access_token: accessToken,
            fields: 'id,message,from,created_time',
            limit: 10,
          },
          timeout: 5000,
        });
        recentComments = (commentsRes.data?.data || []).map((c) => ({
          id: c.id,
          author: c.from?.name || 'Facebook user',
          text: c.message || '',
          createdAt: c.created_time || null,
        }));
      } catch { }

      return res.json({ success: true, metrics, recentComments });
    }

    if (platform === 'youtube') {
      const { default: googleOAuth } = await import('../services/googleOAuth.js');
      const { google } = await import('googleapis');
      const accessToken = await googleOAuth.getValidAccessToken(userId, accountId, workspaceId);
      if (!accessToken) {
        return res.json({ success: true, metrics: {}, recentComments: [] });
      }

      const client = googleOAuth.createClient();
      client.setCredentials({ access_token: accessToken });
      const youtube = google.youtube({ version: 'v3', auth: client });

      const metrics = {};
      let recentComments = [];

      try {
        const videoRes = await youtube.videos.list({
          part: ['statistics'],
          id: [postId],
        });
        const stats = videoRes.data?.items?.[0]?.statistics;
        if (stats) {
          if (stats.viewCount !== undefined) metrics.views = Number(stats.viewCount) || 0;
          if (stats.likeCount !== undefined) metrics.likes = Number(stats.likeCount) || 0;
          if (stats.commentCount !== undefined) metrics.comments = Number(stats.commentCount) || 0;
        }
      } catch (err) {
        console.warn(`[POST_METRICS] YouTube video fetch failed for ${postId}:`, err.message);
      }

      try {
        const threadsRes = await youtube.commentThreads.list({
          part: ['snippet'],
          videoId: postId,
          maxResults: 10,
          order: 'time',
        });
        recentComments = (threadsRes.data?.items || []).map((item) => {
          const s = item.snippet?.topLevelComment?.snippet || {};
          return {
            id: item.id,
            author: s.authorDisplayName || 'YouTube user',
            text: s.textOriginal || s.textDisplay || '',
            createdAt: s.publishedAt || null,
            likes: Number(s.likeCount || 0),
          };
        });
      } catch { }

      return res.json({ success: true, metrics, recentComments });
    }

    return res.json({ success: true, metrics: {}, recentComments: [] });
  } catch (error) {
    console.warn('[POST_METRICS] Unexpected error:', error.message);
    return res.json({ success: true, metrics: {}, recentComments: [] });
  }
});

/**
 * @route   PATCH /api/broadcasts/:id
 * @desc    Edit a scheduled broadcast (caption, time, timezone, channels)
 * @access  Protected
 * @body    { caption?, scheduledFor?, userTimezone?, selectedChannels? }
 */
router.patch('/broadcasts/:id', authenticateUser, requireWorkspaceEditor, async (req, res) => {
  try {
    const userId = req.user.workspaceOwnerId || req.user.userId;
    const workspaceId = req.user.workspaceId || null;
    const { id } = req.params;
    const { caption, scheduledFor, userTimezone, selectedChannels } = req.body;

    if (!caption && !scheduledFor && !userTimezone && !selectedChannels) {
      return res.status(400).json({ success: false, error: 'No fields to update provided.' });
    }

    const updated = await updateScheduledBroadcast(id, userId, {
      caption,
      scheduledFor,
      userTimezone,
      selectedChannels,
    }, workspaceId);

    res.json({ success: true, broadcast: updated });
  } catch (error) {
    const isClientError = error.message?.includes('Cannot edit') || error.message?.includes('future');
    res.status(isClientError ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to update broadcast',
    });
  }
});

/**
 * @route   POST /api/broadcasts/:id/cancel
 * @desc    Cancel a scheduled or failed broadcast
 * @access  Protected
 */
router.post('/broadcasts/:id/cancel', authenticateUser, requireWorkspaceEditor, async (req, res) => {
  try {
    const { id } = req.params;
    const cancelled = await cancelBroadcast(id, req.user.workspaceOwnerId || req.user.userId, req.user.workspaceId || null);
    res.json({ success: true, broadcast: cancelled });
  } catch (error) {
    const isClientError = error.message?.includes('Cannot cancel') || error.message?.includes('not found');
    res.status(isClientError ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to cancel broadcast',
    });
  }
});

/**
 * @route   POST /api/broadcasts/:id/retry
 * @desc    Manually retry a failed broadcast
 * @access  Protected
 */
router.post('/broadcasts/:id/retry', authenticateUser, requireWorkspaceEditor, async (req, res) => {
  try {
    const { id } = req.params;
    const retried = await retryFailedBroadcast(id, req.user.workspaceOwnerId || req.user.userId, req.user.workspaceId || null);
    res.json({ success: true, broadcast: retried, message: 'Post queued for retry. It will publish within 30 seconds.' });
  } catch (error) {
    const isClientError = error.message?.includes('Cannot retry') || error.message?.includes('not found');
    res.status(isClientError ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to retry broadcast',
    });
  }
});

/**
 * @route   DELETE /api/broadcasts/:id
 * @desc    Delete a broadcast from history
 * @access  Protected
 */
router.delete('/broadcasts/:id', authenticateUser, requireWorkspaceEditor, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.workspaceOwnerId || req.user.userId;
    const workspaceId = req.user.workspaceId || null;
    const deleteFromPlatform = req.query.deleteFromPlatform !== 'false';

    // First get the broadcast to verify ownership
    const { getBroadcastById, deleteBroadcast } = await import('../services/broadcasts.js');
    const broadcast = await getBroadcastById(id);

    if (!broadcast) {
      return res.status(404).json({ success: false, error: 'Broadcast not found' });
    }

    const sameWorkspace = workspaceId && broadcast.workspace_id && String(broadcast.workspace_id) === String(workspaceId);
    if (!sameWorkspace && broadcast.user_id !== userId) {
      return res.status(403).json({ success: false, error: 'Unauthorized to delete this broadcast' });
    }

    const platformResults = {};

    // 1. YouTube Deletion
    const ytVideoId = broadcast.youtube_video_id ||
      broadcast.platform_data?.youtube?.videoId ||
      broadcast.platform_data?.results?.youtube?.videoId ||
      (broadcast.youtube_url ? broadcast.youtube_url.match(/(?:v=|\/shorts\/|\/embed\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1] : null);

    if (deleteFromPlatform && ytVideoId) {
      try {
        const { default: googleOAuth } = await import('../services/googleOAuth.js');
        const { deleteFromYouTube } = await import('../services/youtube.js');
        const ytAccessToken = await googleOAuth.getValidAccessToken(userId, null, workspaceId);
        if (ytAccessToken) {
          const ytResult = await deleteFromYouTube(ytVideoId, ytAccessToken);
          platformResults.youtube = ytResult;
        }
      } catch (ytErr) {
        console.warn(`⚠️ [DELETE_BROADCAST] Could not delete YouTube video ${ytVideoId}:`, ytErr.message);
        platformResults.youtube = { success: false, error: ytErr.message };
      }
    }

    // 2. Bluesky Deletion
    const bskyResult = broadcast.platform_data?.results?.bluesky || broadcast.platform_data?.bluesky;
    if (deleteFromPlatform && bskyResult?.did && bskyResult?.rkey) {
      try {
        const { deleteBlueskyPost } = await import('../services/bluesky.js');
        let bskyQuery = supabase
          .from('social_tokens')
          .select('access_token')
          .eq('provider', 'bluesky')
          .limit(1);
        bskyQuery = workspaceId ? bskyQuery.eq('workspace_id', workspaceId) : bskyQuery.eq('user_id', userId);
        const { data: bskyTokenRow } = await bskyQuery.maybeSingle();
        if (bskyTokenRow?.access_token) {
          await deleteBlueskyPost(bskyTokenRow.access_token, bskyResult.did, bskyResult.rkey);
          platformResults.bluesky = { success: true };
        }
      } catch (bskyErr) {
        console.warn(`⚠️ [DELETE_BROADCAST] Could not delete Bluesky post:`, bskyErr.message);
      }
    }

    await deleteBroadcast(id);
    const deletedTrendIds = await deleteSocialpilotPostsForBroadcasts(userId, [broadcast]);
    if (deletedTrendIds.length > 0) {
      await invalidateTrendFeedCache();
    }
    res.json({
      success: true,
      message: 'Post deleted successfully',
      platformResults
    });
  } catch (error) {
    console.error('Failed to delete broadcast:', error);
    res.status(500).json({ success: false, error: 'Failed to delete broadcast' });
  }
});

export default router;
