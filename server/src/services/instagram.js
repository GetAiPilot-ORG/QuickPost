import axios from 'axios';

const FACEBOOK_GRAPH_API_URL = (process.env.FB_GRAPH_BASE_URL || 'https://graph.facebook.com/v24.0').replace(/\/+$/, '');
const INSTAGRAM_GRAPH_API_URL = (process.env.IG_GRAPH_BASE_URL || 'https://graph.instagram.com/v24.0').replace(/\/+$/, '');

const IG_USERNAME_REGEX = /^[a-zA-Z0-9._]{1,30}$/;
const IG_LOCATION_ID_REGEX = /^\d{5,30}$/;
const MAX_COLLABORATORS = 3;
const MAX_USER_TAGS_PER_MEDIA = 20;
const MAX_ALT_TEXT_LENGTH = 1000;
const MAX_AUDIO_NAME_LENGTH = 100;
const MAX_FIRST_COMMENT_LENGTH = 2200;
const VALID_TRIAL_STRATEGIES = new Set(['MANUAL', 'SS_PERFORMANCE']);

function getInstagramGraphBase(accessToken) {
  return accessToken?.startsWith('IGA') ? INSTAGRAM_GRAPH_API_URL : FACEBOOK_GRAPH_API_URL;
}

function getGraphErrorMessage(error) {
  const errObj = error.response?.data?.error;
  if (!errObj) return error.message;
  const userTitle = errObj.error_user_title ? `${errObj.error_user_title}: ` : '';
  const userMsg = errObj.error_user_msg;
  if (userMsg) return `${userTitle}${userMsg}`;
  return errObj.message || error.message;
}

function cleanInstagramHandle(raw) {
  return String(raw || '').trim().replace(/^@+/, '');
}

function clampCoord(value, fallback = 0.5) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(1, Math.max(0, num));
  return Math.round(clamped * 10000) / 10000;
}

/**
 * Normalize raw platformData.instagram options into a clean, canonical object.
 */
export function normalizeInstagramOptions(rawOptions = {}) {
  const opts = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};

  // Collaborators: array of up to 3 handles (or comma/space separated string)
  const rawCollaborators = Array.isArray(opts.collaborators)
    ? opts.collaborators
    : typeof opts.collaborators === 'string'
      ? opts.collaborators.split(/[\s,]+/)
      : [];
  const seenCollaborators = new Set();
  const collaborators = [];
  for (const item of rawCollaborators) {
    const handle = cleanInstagramHandle(item);
    if (!handle) continue;
    const key = handle.toLowerCase();
    if (seenCollaborators.has(key)) continue;
    seenCollaborators.add(key);
    collaborators.push(handle);
  }

  // User tags: array of { username, x?, y?, mediaIndex? }
  const rawUserTags = Array.isArray(opts.userTags)
    ? opts.userTags
    : Array.isArray(opts.user_tags)
      ? opts.user_tags
      : [];
  const seenTags = new Set();
  const userTags = [];
  for (const tag of rawUserTags) {
    const handle = cleanInstagramHandle(typeof tag === 'string' ? tag : tag?.username);
    if (!handle) continue;
    const mediaIndexRaw = typeof tag === 'object' && tag !== null ? Number(tag.mediaIndex) : 0;
    const mediaIndex = Number.isInteger(mediaIndexRaw) && mediaIndexRaw >= 0 ? mediaIndexRaw : 0;
    const dedupeKey = `${mediaIndex}:${handle.toLowerCase()}`;
    if (seenTags.has(dedupeKey)) continue;
    seenTags.add(dedupeKey);

    const hasCoords =
      typeof tag === 'object' &&
      tag !== null &&
      tag.x !== undefined &&
      tag.x !== null &&
      tag.x !== '' &&
      tag.y !== undefined &&
      tag.y !== null &&
      tag.y !== '';

    userTags.push({
      username: handle,
      mediaIndex,
      ...(hasCoords ? { x: clampCoord(tag.x, 0.5), y: clampCoord(tag.y, 0.5) } : {}),
    });
  }

  const locationId = String(opts.locationId ?? opts.location_id ?? '').trim();
  const locationName = String(opts.locationName ?? opts.location_name ?? '').trim();
  const altText = String(opts.altText ?? opts.alt_text ?? '').trim();
  const carouselAltTexts = Array.isArray(opts.carouselAltTexts)
    ? opts.carouselAltTexts.map((t) => String(t || '').trim())
    : [];

  const isAiGenerated = Boolean(opts.isAiGenerated ?? opts.is_ai_generated ?? false);
  const shareToFeed = opts.shareToFeed === undefined && opts.share_to_feed === undefined
    ? true
    : Boolean(opts.shareToFeed ?? opts.share_to_feed);
  const audioName = String(opts.audioName ?? opts.audio_name ?? '').trim();

  const rawThumbOffset = opts.thumbOffset ?? opts.thumb_offset;
  let thumbOffset = null;
  if (rawThumbOffset !== undefined && rawThumbOffset !== null && rawThumbOffset !== '') {
    const parsed = Math.round(Number(rawThumbOffset));
    if (Number.isFinite(parsed) && parsed >= 0) {
      thumbOffset = parsed;
    }
  }

  const trialReel = Boolean(opts.trialReel ?? opts.trial_reel ?? false);
  const rawStrategy = String(opts.trialGraduationStrategy ?? opts.trial_graduation_strategy ?? 'SS_PERFORMANCE')
    .trim()
    .toUpperCase();
  const trialGraduationStrategy = VALID_TRIAL_STRATEGIES.has(rawStrategy) ? rawStrategy : 'SS_PERFORMANCE';

  const firstComment = String(opts.firstComment ?? opts.first_comment ?? '').trim();

  return {
    collaborators,
    userTags,
    locationId,
    locationName,
    altText,
    carouselAltTexts,
    isAiGenerated,
    shareToFeed,
    audioName,
    thumbOffset,
    trialReel,
    trialGraduationStrategy,
    firstComment,
  };
}

/**
 * Validate Instagram post options before uploading/publishing so users get immediate feedback.
 */
export function validateInstagramOptions(rawOptions = {}, { postType = 'post', isCarousel = false, mediaCount = 1 } = {}) {
  const normalized = normalizeInstagramOptions(rawOptions);
  const errors = [];
  const isStory = postType === 'story';

  if (!isStory) {
    if (normalized.collaborators.length > MAX_COLLABORATORS) {
      errors.push(`Instagram allows at most ${MAX_COLLABORATORS} collaborators per post.`);
    }
    for (const handle of normalized.collaborators) {
      if (!IG_USERNAME_REGEX.test(handle)) {
        errors.push(`Invalid Instagram collaborator username: "@${handle}". Use letters, numbers, dots, or underscores (max 30 chars).`);
      }
    }

    const tagsBySlide = new Map();
    for (const tag of normalized.userTags) {
      if (!IG_USERNAME_REGEX.test(tag.username)) {
        errors.push(`Invalid Instagram tagged username: "@${tag.username}".`);
      }
      const slideIdx = isCarousel ? tag.mediaIndex : 0;
      if (isCarousel && slideIdx >= Math.max(1, mediaCount)) {
        continue;
      }
      tagsBySlide.set(slideIdx, (tagsBySlide.get(slideIdx) || 0) + 1);
    }
    for (const [slideIdx, count] of tagsBySlide.entries()) {
      if (count > MAX_USER_TAGS_PER_MEDIA) {
        errors.push(
          isCarousel
            ? `Instagram allows at most ${MAX_USER_TAGS_PER_MEDIA} tagged accounts on slide ${slideIdx + 1}.`
            : `Instagram allows at most ${MAX_USER_TAGS_PER_MEDIA} tagged accounts per post.`
        );
      }
    }

    if (normalized.locationId && !IG_LOCATION_ID_REGEX.test(normalized.locationId)) {
      errors.push('Instagram Location ID must be a numeric Facebook Location Page ID (5–30 digits).');
    }

    if (normalized.altText.length > MAX_ALT_TEXT_LENGTH) {
      errors.push(`Instagram Alt Text cannot exceed ${MAX_ALT_TEXT_LENGTH} characters.`);
    }
    for (const [idx, slideAlt] of normalized.carouselAltTexts.entries()) {
      if (slideAlt.length > MAX_ALT_TEXT_LENGTH) {
        errors.push(`Instagram Alt Text on slide ${idx + 1} cannot exceed ${MAX_ALT_TEXT_LENGTH} characters.`);
      }
    }

    if (normalized.audioName.length > MAX_AUDIO_NAME_LENGTH) {
      errors.push(`Instagram Reel audio name cannot exceed ${MAX_AUDIO_NAME_LENGTH} characters.`);
    }

    if (normalized.firstComment.length > MAX_FIRST_COMMENT_LENGTH) {
      errors.push(`Instagram first comment cannot exceed ${MAX_FIRST_COMMENT_LENGTH} characters.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized,
  };
}

function assertCanPublishToInstagram(mediaUrl, tokens) {
  if (!tokens || !tokens.accessToken || !tokens.businessId) {
    throw new Error('Missing Instagram credentials');
  }

  if (mediaUrl.includes('localhost') || mediaUrl.includes('127.0.0.1')) {
    throw new Error('Instagram requires a publicly accessible HTTPS URL. Localhost URLs are not supported. Please use ngrok, Cloudinary, or another public hosting service.');
  }
}

function isVideoMediaUrl(url) {
  const cleanUrl = String(url || '').split('?')[0].toLowerCase();
  return /\.(mp4|m4v|mov|webm)$/.test(cleanUrl) || cleanUrl.includes('/video/upload/');
}

function applyCloudinaryPadding(url, targetAspectRatio) {
  if (!targetAspectRatio || !url.includes('res.cloudinary.com') || !url.includes('/upload/')) {
    return url;
  }
  
  let targetArFloat = parseFloat(targetAspectRatio);
  if (isNaN(targetArFloat) || targetArFloat <= 0) return url;

  let w = 1080;
  let h = Math.round(w / targetArFloat);
  
  // Instagram requires video dimensions to be even numbers
  if (h % 2 !== 0) h += 1;

  return url.replace(/\/upload\//, `/upload/w_${w},h_${h},c_pad,b_black/`);
}

function formatImageUserTags(userTags = [], slideIndex = 0, filterBySlide = false) {
  const filtered = filterBySlide
    ? userTags.filter((t) => (t.mediaIndex || 0) === slideIndex)
    : userTags;
  return filtered.slice(0, MAX_USER_TAGS_PER_MEDIA).map((tag) => ({
    username: tag.username,
    x: clampCoord(tag.x, 0.5),
    y: clampCoord(tag.y, 0.5),
  }));
}

function formatVideoUserTags(userTags = [], slideIndex = 0, filterBySlide = false) {
  const filtered = filterBySlide
    ? userTags.filter((t) => (t.mediaIndex || 0) === slideIndex)
    : userTags;
  return filtered.slice(0, MAX_USER_TAGS_PER_MEDIA).map((tag) => ({
    username: tag.username,
  }));
}

export function buildInstagramImageContainerPayload(imageUrl, caption, accessToken, rawOptions = {}) {
  const opts = normalizeInstagramOptions(rawOptions);
  const payload = {
    image_url: imageUrl,
    caption: caption,
    access_token: accessToken,
  };

  if (opts.collaborators.length > 0) {
    payload.collaborators = opts.collaborators.slice(0, MAX_COLLABORATORS);
  }
  if (opts.userTags.length > 0) {
    payload.user_tags = formatImageUserTags(opts.userTags, 0, false);
  }
  if (opts.locationId && IG_LOCATION_ID_REGEX.test(opts.locationId)) {
    payload.location_id = opts.locationId;
  }
  if (opts.altText) {
    payload.alt_text = opts.altText.slice(0, MAX_ALT_TEXT_LENGTH);
  }
  if (opts.isAiGenerated) {
    payload.is_ai_generated = true;
  }

  return payload;
}

export function buildInstagramReelContainerPayload(videoUrl, caption, accessToken, rawOptions = {}, coverUrl = null) {
  const opts = normalizeInstagramOptions(rawOptions);
  const payload = {
    media_type: 'REELS',
    video_url: videoUrl,
    caption: caption,
    access_token: accessToken,
  };

  if (coverUrl) {
    payload.cover_url = coverUrl;
  } else if (opts.thumbOffset !== null) {
    payload.thumb_offset = opts.thumbOffset;
  }

  if (opts.shareToFeed === false) {
    payload.share_to_feed = false;
  }
  if (opts.audioName) {
    payload.audio_name = opts.audioName.slice(0, MAX_AUDIO_NAME_LENGTH);
  }
  if (opts.trialReel) {
    payload.trial_params = {
      graduation_strategy: opts.trialGraduationStrategy,
    };
  }
  if (opts.collaborators.length > 0) {
    payload.collaborators = opts.collaborators.slice(0, MAX_COLLABORATORS);
  }
  if (opts.userTags.length > 0) {
    payload.user_tags = formatVideoUserTags(opts.userTags, 0, false);
  }
  if (opts.locationId && IG_LOCATION_ID_REGEX.test(opts.locationId)) {
    payload.location_id = opts.locationId;
  }
  if (opts.isAiGenerated) {
    payload.is_ai_generated = true;
  }

  return payload;
}

export function buildInstagramStoryContainerPayload(mediaUrl, caption, mediaType = 'image', accessToken, rawOptions = {}) {
  const isVideo = mediaType === 'video';
  const opts = normalizeInstagramOptions(rawOptions);
  const payload = {
    media_type: 'STORIES',
    [isVideo ? 'video_url' : 'image_url']: mediaUrl,
    access_token: accessToken,
  };

  if (opts.isAiGenerated) {
    payload.is_ai_generated = true;
  }

  return payload;
}

export function buildInstagramCarouselItemContainerPayload(mediaUrl, isVideo, accessToken, rawOptions = {}, itemIndex = 0) {
  const opts = normalizeInstagramOptions(rawOptions);
  const payload = {
    media_type: isVideo ? 'VIDEO' : 'IMAGE',
    [isVideo ? 'video_url' : 'image_url']: mediaUrl,
    is_carousel_item: true,
    access_token: accessToken,
  };

  const slideTags = isVideo
    ? formatVideoUserTags(opts.userTags, itemIndex, true)
    : formatImageUserTags(opts.userTags, itemIndex, true);
  if (slideTags.length > 0) {
    payload.user_tags = slideTags;
  }

  if (!isVideo) {
    const slideAlt = opts.carouselAltTexts[itemIndex] || (itemIndex === 0 ? opts.altText : '');
    if (slideAlt) {
      payload.alt_text = slideAlt.slice(0, MAX_ALT_TEXT_LENGTH);
    }
  }

  return payload;
}

export function buildInstagramCarouselContainerPayload(childIds, caption, accessToken, rawOptions = {}) {
  const opts = normalizeInstagramOptions(rawOptions);
  const payload = {
    media_type: 'CAROUSEL',
    children: childIds,
    caption: caption,
    access_token: accessToken,
  };

  if (opts.collaborators.length > 0) {
    payload.collaborators = opts.collaborators.slice(0, MAX_COLLABORATORS);
  }
  if (opts.locationId && IG_LOCATION_ID_REGEX.test(opts.locationId)) {
    payload.location_id = opts.locationId;
  }
  if (opts.isAiGenerated) {
    payload.is_ai_generated = true;
  }

  return payload;
}

/**
 * Post a first comment on a freshly published Instagram media item (non-fatal helper).
 */
export async function postInstagramFirstComment(mediaId, message, tokens, http = axios) {
  const trimmed = String(message || '').trim();
  if (!mediaId || !trimmed) return null;
  if (!tokens?.accessToken) {
    return { success: false, error: 'Missing Instagram access token for first comment' };
  }

  const graphBaseUrl = getInstagramGraphBase(tokens.accessToken);
  try {
    const res = await http.post(
      `${graphBaseUrl}/${mediaId}/comments`,
      {
        message: trimmed.slice(0, MAX_FIRST_COMMENT_LENGTH),
        access_token: tokens.accessToken,
      }
    );
    return {
      success: true,
      commentId: res.data?.id || null,
    };
  } catch (error) {
    const errMsg = getGraphErrorMessage(error);
    console.warn(`⚠️ Instagram first comment failed on media ${mediaId}:`, errMsg);
    return {
      success: false,
      error: errMsg,
      errorCode: error.response?.data?.error?.code || null,
    };
  }
}

const PUBLISHING_LIMIT_CACHE_TTL_MS = 60 * 1000;
const PUBLISHING_LIMIT_CACHE_MAX_ENTRIES = 500;
const publishingLimitCache = new Map();

export function invalidateInstagramPublishingLimitCache(businessId = null) {
  if (!businessId) {
    publishingLimitCache.clear();
    return;
  }
  publishingLimitCache.delete(String(businessId));
}

/**
 * Fetch 24-hour Instagram content publishing quota for an account.
 */
export async function getInstagramPublishingLimit(tokens, http = axios) {
  if (!tokens?.accessToken || !tokens?.businessId) {
    throw new Error('Missing Instagram credentials');
  }
  const graphBaseUrl = getInstagramGraphBase(tokens.accessToken);
  const res = await http.get(
    `${graphBaseUrl}/${tokens.businessId}/content_publishing_limit`,
    {
      params: {
        fields: 'config,quota_usage',
        access_token: tokens.accessToken,
      },
    }
  );

  const entry = Array.isArray(res.data?.data) ? res.data.data[0] : res.data;
  const quotaUsage = Number(entry?.quota_usage ?? 0);
  const quotaTotal = Number(entry?.config?.quota_total ?? 50);
  const quotaDuration = Number(entry?.config?.quota_duration ?? 86400);

  return {
    quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : 0,
    quotaTotal: Number.isFinite(quotaTotal) && quotaTotal > 0 ? quotaTotal : 50,
    remaining: Math.max(0, (Number.isFinite(quotaTotal) && quotaTotal > 0 ? quotaTotal : 50) - (Number.isFinite(quotaUsage) ? quotaUsage : 0)),
    quotaDurationSeconds: Number.isFinite(quotaDuration) ? quotaDuration : 86400,
  };
}

/**
 * Cached 60-second wrapper around getInstagramPublishingLimit to protect Meta rate limits
 * for multi-account agencies opening/closing the composer repeatedly.
 */
export async function getCachedInstagramPublishingLimit(
  tokens,
  { forceRefresh = false, ttlMs = PUBLISHING_LIMIT_CACHE_TTL_MS, http = axios } = {}
) {
  const key = String(tokens?.businessId || '');
  const now = Date.now();
  if (!forceRefresh && key) {
    const cached = publishingLimitCache.get(key);
    if (cached && cached.expiresAt > now) {
      return { ...cached.data, cached: true };
    }
  }

  const fresh = await getInstagramPublishingLimit(tokens, http);
  if (key) {
    if (publishingLimitCache.size >= PUBLISHING_LIMIT_CACHE_MAX_ENTRIES) {
      const oldestKey = publishingLimitCache.keys().next().value;
      if (oldestKey !== undefined) publishingLimitCache.delete(oldestKey);
    }
    publishingLimitCache.set(key, {
      data: fresh,
      expiresAt: now + ttlMs,
    });
  }
  return { ...fresh, cached: false };
}

const SOFT_OPTIONAL_CONTAINER_KEYS = [
  'is_ai_generated',
  'trial_params',
  'alt_text',
  'audio_name',
];

const FIELD_LABELS = {
  is_ai_generated: 'AI info label',
  trial_params: 'Trial Reel mode',
  alt_text: 'Alt text',
  audio_name: 'Original audio name',
  collaborators: 'Collaborators',
  user_tags: 'Tag People',
};

function isMetaParameterRejection(error) {
  const errObj = error?.response?.data?.error;
  if (!errObj) return false;
  const code = Number(errObj.code);
  const fullText = `${errObj.message || ''} ${errObj.error_user_title || ''} ${errObj.error_user_msg || ''}`.toLowerCase();
  if (code === 100) return true;
  return /nonexisting field|invalid parameter|not supported|not eligible|trial_params|is_ai_generated|alt_text|audio_name|collaborators/.test(fullText);
}

/**
 * Create an Instagram media container with graceful fallback for optional metadata flags
 * that Meta may reject depending on account eligibility, post type, or Graph API token type.
 */
export async function createInstagramContainerWithFallback({
  graphBaseUrl,
  businessId,
  payload,
  extraFallbackKeys = [],
  http = axios,
}) {
  try {
    const res = await http.post(`${graphBaseUrl}/${businessId}/media`, payload);
    return { containerId: res.data.id, warnings: [] };
  } catch (error) {
    if (!isMetaParameterRejection(error)) {
      throw error;
    }

    const rawMsg = `${error?.response?.data?.error?.message || ''} ${error?.response?.data?.error?.error_user_msg || ''}`.toLowerCase();
    const candidateKeys = [...new Set([...SOFT_OPTIONAL_CONTAINER_KEYS, ...extraFallbackKeys])]
      .filter((key) => Object.prototype.hasOwnProperty.call(payload, key));

    if (candidateKeys.length === 0) {
      throw error;
    }

    // Prefer stripping only the specifically named offending keys first; otherwise strip all soft optional keys
    const explicitlyMentioned = candidateKeys.filter((key) => rawMsg.includes(key));
    const softPresent = SOFT_OPTIONAL_CONTAINER_KEYS.filter((key) =>
      Object.prototype.hasOwnProperty.call(payload, key)
    );
    const keysToDrop = explicitlyMentioned.length > 0
      ? explicitlyMentioned
      : softPresent.length > 0
        ? softPresent
        : candidateKeys;

    const retryPayload = { ...payload };
    for (const key of keysToDrop) {
      delete retryPayload[key];
    }

    const origMsg = getGraphErrorMessage(error);
    console.warn(
      `⚠️ Instagram container rejected optional field(s) [${keysToDrop.join(', ')}] (${origMsg}); retrying without them...`
    );

    try {
      const retryRes = await http.post(`${graphBaseUrl}/${businessId}/media`, retryPayload);
      const droppedLabels = keysToDrop.map((k) => FIELD_LABELS[k] || k);
      return {
        containerId: retryRes.data.id,
        warnings: [
          `Instagram did not accept ${droppedLabels.join(', ')} for this post (${origMsg}); published without ${droppedLabels.length === 1 ? 'it' : 'them'}.`,
        ],
      };
    } catch {
      // Retry also failed — surface the original error so real issues are never hidden
      throw error;
    }
  }
}

async function fetchMediaPermalink(graphBaseUrl, mediaId, accessToken, http = axios) {
  try {
    const mediaDetailsResponse = await http.get(
      `${graphBaseUrl}/${mediaId}`,
      {
        params: {
          fields: 'permalink',
          access_token: accessToken,
        },
      }
    );
    return mediaDetailsResponse.data?.permalink || null;
  } catch (error) {
    console.warn('Could not fetch permalink:', error.message);
    return null;
  }
}

async function waitForInstagramContainer(graphBaseUrl, containerId, accessToken, onProgress = null, http = axios) {
  let isReady = false;
  let attempts = 0;
  const maxAttempts = 60; // Wait up to 300 seconds (5 minutes)

  while (!isReady && attempts < maxAttempts) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    attempts++;

    if (onProgress) {
      onProgress(Math.floor(10 + (attempts / maxAttempts) * 85));
    }

    try {
      const statusRes = await http.get(
        `${graphBaseUrl}/${containerId}`,
        {
          params: {
            fields: 'status_code',
            access_token: accessToken
          }
        }
      );
      const statusCode = statusRes.data.status_code;
      console.log(`Polling attempt ${attempts}: Status is ${statusCode}`);

      if (statusCode === 'FINISHED') {
        isReady = true;
      } else if (statusCode === 'ERROR') {
        throw new Error('Instagram failed to process the video container. Check video format requirements.');
      }
    } catch (err) {
      if (err.message.includes('Instagram failed')) throw err;
      console.warn(`Polling error at attempt ${attempts}:`, err.message);
    }
  }

  if (!isReady) {
    throw new Error('Video processing timed out on Instagram side. Please try again later.');
  }
}

/**
 * Post image to Instagram Feed using the Container workflow
 * @param {string} imageUrl - Publicly accessible URL of the image
 * @param {string} caption - Post caption
 * @param {Object} tokens - Instagram tokens object
 * @param {string|null} targetAspectRatio - Desired format padding
 * @param {Object} options - Optional Instagram container metadata & firstComment
 * @param {Object} http - HTTP client (default axios)
 * @returns {Object} Result with media ID
 */
export async function postImageToInstagram(imageUrl, caption, tokens, targetAspectRatio = null, options = {}, http = axios) {
  try {
    assertCanPublishToInstagram(imageUrl, tokens);

    let safeUrl = imageUrl;
    safeUrl = applyCloudinaryPadding(safeUrl, targetAspectRatio);

    const { accessToken, businessId } = tokens;
    const graphBaseUrl = getInstagramGraphBase(accessToken);
    const normalizedOptions = normalizeInstagramOptions(options || tokens.instagramOptions);
    const warnings = [];

    console.log('📸 Starting Instagram Image Container workflow...');
    console.log('Image URL:', safeUrl);
    console.log('Business ID:', businessId);

    // Step 1: Create Media Container for Image
    console.log('Step 1: Creating image container...');
    const containerPayload = buildInstagramImageContainerPayload(safeUrl, caption, accessToken, normalizedOptions);
    const { containerId, warnings: containerWarnings } = await createInstagramContainerWithFallback({
      graphBaseUrl,
      businessId,
      payload: containerPayload,
      extraFallbackKeys: ['collaborators'],
      http,
    });
    warnings.push(...containerWarnings);
    console.log(`✓ Container created: ${containerId}`);

    // Step 2: Wait for Instagram to process the image
    console.log('Step 2: Waiting 3 seconds for image processing...');
    await new Promise(resolve => setTimeout(resolve, 3000));

    // Step 3: Publish the container
    console.log('Step 3: Publishing media...');
    const publishResponse = await http.post(
      `${graphBaseUrl}/${businessId}/media_publish`,
      {
        creation_id: containerId,
        access_token: accessToken
      }
    );

    const mediaId = publishResponse.data.id;
    invalidateInstagramPublishingLimitCache(businessId);
    console.log(`✓ Media published: ${mediaId}`);

    // Step 4: Fetch permalink & optionally post first comment
    const permalink = await fetchMediaPermalink(graphBaseUrl, mediaId, accessToken, http);
    if (permalink) console.log(`✓ Instagram URL: ${permalink}`);

    const firstCommentResult = normalizedOptions.firstComment
      ? await postInstagramFirstComment(mediaId, normalizedOptions.firstComment, tokens, http)
      : null;
    if (firstCommentResult && !firstCommentResult.success) {
      warnings.push(`Post published, but first comment could not be posted (${firstCommentResult.error}).`);
    }

    return {
      success: true,
      mediaId: mediaId,
      url: permalink,
      platform: 'Instagram',
      message: 'Successfully posted to Instagram Feed',
      ...(firstCommentResult ? { firstComment: firstCommentResult } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    };

  } catch (error) {
    console.error('❌ Instagram image posting failed:', error.message);

    // Extract detailed error from Instagram API
    const errorMessage = getGraphErrorMessage(error);
    const errorCode = error.response?.data?.error?.code;

    console.error('Full error details:', error.response?.data);

    return {
      success: false,
      platform: 'Instagram',
      error: errorMessage,
      errorCode: errorCode,
      details: error.response?.data
    };
  }
}

/**
 * Post video to Instagram Reels using the Container workflow
 * @param {string} videoUrl - Publicly accessible URL of the video
 * @param {string} caption - Post caption
 * @param {Object} tokens - Instagram tokens object
 * @param {Function|null} onProgress - Optional progress callback
 * @param {string|null} targetAspectRatio - Desired format padding
 * @param {Object} options - Optional Instagram Reel container metadata & firstComment
 * @param {Object} http - HTTP client (default axios)
 * @returns {Object} Result with media ID
 */
export async function postToInstagram(videoUrl, caption, tokens, onProgress = null, targetAspectRatio = null, options = {}, http = axios) {
  try {
    assertCanPublishToInstagram(videoUrl, tokens);

    let safeUrl = videoUrl;
    safeUrl = applyCloudinaryPadding(safeUrl, targetAspectRatio);

    const { accessToken, businessId } = tokens;
    const graphBaseUrl = getInstagramGraphBase(accessToken);
    const normalizedOptions = normalizeInstagramOptions(options || tokens.instagramOptions);
    const warnings = [];

    console.log('📸 Starting Instagram Reels Container workflow...');

    // Step 1: Create Media Container
    console.log('Step 1: Creating media container...');
    const containerPayload = buildInstagramReelContainerPayload(
      safeUrl,
      caption,
      accessToken,
      normalizedOptions,
      tokens.coverUrl || null
    );

    if (containerPayload.cover_url) {
      console.log('🖼️  Setting Instagram Reel cover_url:', containerPayload.cover_url);
    }

    const { containerId, warnings: containerWarnings } = await createInstagramContainerWithFallback({
      graphBaseUrl,
      businessId,
      payload: containerPayload,
      extraFallbackKeys: ['collaborators', 'user_tags'],
      http,
    });
    warnings.push(...containerWarnings);
    console.log(`✓ Container created: ${containerId}`);

    // Step 2: Poll for processing status
    console.log('Step 2: Polling for video processing status...');
    await waitForInstagramContainer(graphBaseUrl, containerId, accessToken, onProgress, http);

    // Step 3: Publish the container
    console.log('Step 3: Publishing media...');
    const publishResponse = await http.post(
      `${graphBaseUrl}/${businessId}/media_publish`,
      {
        creation_id: containerId,
        access_token: accessToken
      }
    );

    const mediaId = publishResponse.data.id;
    invalidateInstagramPublishingLimitCache(businessId);
    console.log(`✓ Media published: ${mediaId}`);

    // Step 4: Fetch permalink & optionally post first comment
    const permalink = await fetchMediaPermalink(graphBaseUrl, mediaId, accessToken, http);
    if (permalink) console.log(`✓ Instagram URL: ${permalink}`);

    const firstCommentResult = normalizedOptions.firstComment
      ? await postInstagramFirstComment(mediaId, normalizedOptions.firstComment, tokens, http)
      : null;
    if (firstCommentResult && !firstCommentResult.success) {
      warnings.push(`Reel published, but first comment could not be posted (${firstCommentResult.error}).`);
    }

    return {
      success: true,
      mediaId: mediaId,
      url: permalink,
      platform: 'Instagram',
      message: 'Successfully posted to Instagram Reels',
      ...(firstCommentResult ? { firstComment: firstCommentResult } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    };

  } catch (error) {
    console.error('❌ Instagram posting failed:', error.message);

    // Extract detailed error from Instagram API
    const errorMessage = getGraphErrorMessage(error);
    const errorCode = error.response?.data?.error?.code;

    return {
      success: false,
      platform: 'Instagram',
      error: errorMessage,
      errorCode: errorCode,
      details: error.response?.data
    };
  }
}

export async function postStoryToInstagram(mediaUrl, caption, tokens, mediaType = 'image', onProgress = null, targetAspectRatio = null, http = axios, options = {}) {
  try {
    assertCanPublishToInstagram(mediaUrl, tokens);

    let safeUrl = mediaUrl;
    safeUrl = applyCloudinaryPadding(safeUrl, targetAspectRatio);

    const { accessToken, businessId } = tokens;
    const graphBaseUrl = getInstagramGraphBase(accessToken);
    const isVideo = mediaType === 'video';
    const normalizedOptions = normalizeInstagramOptions(options || tokens.instagramOptions);

    console.log('Starting Instagram Story Container workflow...');

    const { containerId, warnings } = await createInstagramContainerWithFallback({
      graphBaseUrl,
      businessId,
      payload: buildInstagramStoryContainerPayload(safeUrl, caption, mediaType, accessToken, normalizedOptions),
      http,
    });
    console.log(`Story container created: ${containerId}`);

    if (isVideo) {
      await waitForInstagramContainer(graphBaseUrl, containerId, accessToken, onProgress, http);
    } else {
      console.log('Step 2: Waiting 3 seconds for image processing...');
      await new Promise(resolve => setTimeout(resolve, 3000));
    }

    const publishResponse = await http.post(
      `${graphBaseUrl}/${businessId}/media_publish`,
      {
        creation_id: containerId,
        access_token: accessToken
      }
    );

    const mediaId = publishResponse.data.id;
    invalidateInstagramPublishingLimitCache(businessId);

    return {
      success: true,
      mediaId,
      url: null,
      platform: 'Instagram',
      message: 'Successfully posted to Instagram Story',
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  } catch (error) {
    console.error('Instagram Story posting failed:', error.message);
    return {
      success: false,
      platform: 'Instagram',
      error: getGraphErrorMessage(error),
      errorCode: error.response?.data?.error?.code,
      details: error.response?.data
    };
  }
}

/**
 * Post a Carousel (multiple images/videos) to Instagram
 * @param {string[]} mediaUrls - Array of public URLs
 * @param {string} caption - Post caption
 * @param {Object} tokens - Instagram tokens
 * @param {string|null} targetAspectRatio - Desired format padding
 * @param {Object} http - HTTP client (default axios)
 * @param {Object} options - Optional Instagram Carousel container metadata & firstComment
 * @returns {Object} Result
 */
export async function postCarouselToInstagram(mediaUrls, caption, tokens, targetAspectRatio = null, http = axios, options = {}) {
  try {
    if (!tokens || !tokens.accessToken || !tokens.businessId) {
      throw new Error('Missing Instagram credentials');
    }

    for (const mediaUrl of mediaUrls) {
      assertCanPublishToInstagram(mediaUrl, tokens);
    }

    const { accessToken, businessId } = tokens;
    const graphBaseUrl = getInstagramGraphBase(accessToken);
    const normalizedOptions = normalizeInstagramOptions(options || tokens.instagramOptions);
    const warnings = [];
    console.log(`📸 Starting Instagram Carousel workflow with ${mediaUrls.length} items...`);

    // Step 1: Create individual media containers for each item
    const childIds = [];
    for (const [index, url] of mediaUrls.entries()) {
      console.log(`Step 1.${index + 1}: Creating container for item ${index + 1}...`);

      let safeUrl = url;
      safeUrl = applyCloudinaryPadding(safeUrl, targetAspectRatio);

      const isVideo = isVideoMediaUrl(safeUrl);
      const childPayload = buildInstagramCarouselItemContainerPayload(
        safeUrl,
        isVideo,
        accessToken,
        normalizedOptions,
        index
      );

      const { containerId: childId, warnings: childWarnings } = await createInstagramContainerWithFallback({
        graphBaseUrl,
        businessId,
        payload: childPayload,
        extraFallbackKeys: isVideo ? ['user_tags'] : [],
        http,
      });
      warnings.push(...childWarnings);
      childIds.push(childId);
      if (isVideo) {
        await waitForInstagramContainer(graphBaseUrl, childId, accessToken, null, http);
      }
      console.log(`✓ Child container created: ${childId}`);
    }

    // Step 2: Create the Carousel Container
    console.log('Step 2: Creating carousel container...');
    const carouselPayload = buildInstagramCarouselContainerPayload(childIds, caption, accessToken, normalizedOptions);
    const { containerId: creationId, warnings: parentWarnings } = await createInstagramContainerWithFallback({
      graphBaseUrl,
      businessId,
      payload: carouselPayload,
      extraFallbackKeys: ['collaborators'],
      http,
    });
    warnings.push(...parentWarnings);
    console.log(`✓ Carousel container created: ${creationId}`);

    // Step 3: Publish
    console.log('Step 3: Publishing carousel...');
    const publishRes = await http.post(
      `${graphBaseUrl}/${businessId}/media_publish`,
      {
        creation_id: creationId,
        access_token: accessToken
      }
    );

    const mediaId = publishRes.data.id;
    invalidateInstagramPublishingLimitCache(businessId);
    console.log(`✓ Carousel published: ${mediaId}`);

    // Step 4: Fetch permalink & optionally post first comment
    const permalink = await fetchMediaPermalink(graphBaseUrl, mediaId, accessToken, http);
    if (permalink) console.log(`✓ Instagram URL: ${permalink}`);

    const firstCommentResult = normalizedOptions.firstComment
      ? await postInstagramFirstComment(mediaId, normalizedOptions.firstComment, tokens, http)
      : null;
    if (firstCommentResult && !firstCommentResult.success) {
      warnings.push(`Carousel published, but first comment could not be posted (${firstCommentResult.error}).`);
    }

    return {
      success: true,
      mediaId: mediaId,
      url: permalink,
      platform: 'Instagram',
      message: 'Successfully posted Carousel to Instagram',
      ...(firstCommentResult ? { firstComment: firstCommentResult } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    };

  } catch (error) {
    console.error('❌ Instagram Carousel failed:', error.response?.data || error.message);
    const errorMessage = getGraphErrorMessage(error);
    return {
      success: false,
      platform: 'Instagram',
      error: errorMessage,
      errorCode: error.response?.data?.error?.code,
      details: error.response?.data
    };
  }
}

/**
 * Get Instagram media details
 * @param {string} mediaId - Instagram media ID
 * @param {string} accessToken - Access token
 * @returns {Object} Media details
 */
export async function getInstagramMediaDetails(mediaId, accessToken) {
  try {
    const graphBaseUrl = getInstagramGraphBase(accessToken);
    const response = await axios.get(
      `${graphBaseUrl}/${mediaId}`,
      {
        params: {
          fields: 'id,media_type,media_url,permalink,timestamp',
          access_token: accessToken
        }
      }
    );

    return response.data;
  } catch (error) {
    throw new Error(`Failed to fetch media details: ${error.message}`);
  }
}
