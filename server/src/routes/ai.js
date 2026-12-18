import express from 'express';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { authenticateUser } from '../middleware/authenticateUser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ENV_PATH = path.resolve(__dirname, '../../.env');

const router = express.Router();

const MAX_IMAGE_DATA_URL_LENGTH = 2 * 1024 * 1024; // 2MB cap for thumbnail data URLs
const IMAGE_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const AI_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const AI_RATE_LIMIT_MAX_REQUESTS = Math.max(5, Number(process.env.AI_SUGGEST_RPM) || 25);
const AI_RATE_LIMIT_MAX_USERS = 2000;
const aiRateLimitBuckets = new Map();

export function resetAiSuggestRateLimits() {
  aiRateLimitBuckets.clear();
}

export function checkAiSuggestRateLimit(
  userId,
  { maxRequests = AI_RATE_LIMIT_MAX_REQUESTS, windowMs = AI_RATE_LIMIT_WINDOW_MS, now = Date.now() } = {}
) {
  const key = String(userId || 'anonymous');
  const cutoff = now - windowMs;
  const existing = aiRateLimitBuckets.get(key) || [];
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    aiRateLimitBuckets.set(key, recent);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  if (aiRateLimitBuckets.size >= AI_RATE_LIMIT_MAX_USERS && !aiRateLimitBuckets.has(key)) {
    const firstKey = aiRateLimitBuckets.keys().next().value;
    if (firstKey !== undefined) aiRateLimitBuckets.delete(firstKey);
  }
  aiRateLimitBuckets.set(key, recent);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}

export function sanitizeImageDataUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) return null;
  if (!IMAGE_DATA_URL_REGEX.test(trimmed)) return null;
  return trimmed;
}

function normalizeStringList(items, limit = 15, maxLen = 220) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const clean = String(item || '').trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

function normalizeHashtagList(items, limit = 12) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const raw = String(item || '').trim().replace(/\s+/g, '');
    if (!raw) continue;
    const tag = raw.startsWith('#') ? raw : `#${raw}`;
    if (tag.length < 2 || tag.length > 60) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= limit) break;
  }
  return out;
}

export function buildAiSuggestRequest({
  text = '',
  type = 'all',
  platforms = [],
  postType = 'post',
  imageDataUrl = null,
  mediaSummary = null,
  existingIdeas = [],
  existingHashtags = [],
} = {}) {
  const cleanText = String(text || '').trim();
  const safeImage = sanitizeImageDataUrl(imageDataUrl);
  const cleanPlatforms = normalizeStringList(
    (Array.isArray(platforms) ? platforms : []).map((p) => String(p || '').split(':')[0]),
    8,
    30
  );
  const cleanPostType = ['post', 'reel', 'story', 'short', 'video'].includes(String(postType || '').toLowerCase())
    ? String(postType).toLowerCase()
    : 'post';
  const cleanExistingIdeas = normalizeStringList(existingIdeas, 12, 160);
  const cleanExistingHashtags = normalizeHashtagList(existingHashtags, 15);

  const mode = type === 'ideas' || type === 'hashtags' ? type : 'all';

  let systemPrompt;
  if (mode === 'ideas') {
    systemPrompt = `You are a sharp social media strategist and copywriter.
Generate 5 distinct, ready-to-use, scroll-stopping post caption ideas tailored to the provided media, topic, and target platform.
Rules:
- Vary the angles (hook/story, punchy short line, engaging question, value tip, bold CTA).
- Keep each idea concise (1–2 sentences) and natural, with at most 1–2 tasteful emojis.
- Never repeat or lightly rephrase any items listed under "Already suggested".
- Return ONLY a valid JSON object with exact key: { "ideas": ["...", "...", "...", "...", "..."] }`;
  } else if (mode === 'hashtags') {
    systemPrompt = `You are a social media growth expert.
Generate 7 high-relevance hashtags (mix of niche-specific and mid-volume discovery tags; avoid generic spam like #fyp or #viral).
Rules:
- Every item must start with # and contain no spaces.
- Never repeat any items listed under "Already suggested".
- Return ONLY a valid JSON object with exact key: { "hashtags": ["#tag1", ...] }`;
  } else {
    systemPrompt = `You are a sharp social media strategist and copywriter.
Analyze the provided media (if attached), caption draft, and target platform to generate:
1) "ideas": 5 distinct, ready-to-use, engaging caption/hook ideas (varied angles: hook, question, story, concise punchline, CTA; 1–2 tasteful emojis max).
2) "hashtags": 7 highly relevant niche and discovery hashtags (no spaces, starting with #, avoid generic spam).
Never repeat any items listed under "Already suggested".
Return ONLY a valid JSON object with exact keys: { "ideas": [...], "hashtags": [...] }`;
  }

  const contextLines = [];
  if (cleanPlatforms.length > 0) {
    contextLines.push(`Target platforms: ${cleanPlatforms.join(', ')}`);
  }
  contextLines.push(`Content format: ${cleanPostType}`);

  if (mediaSummary && typeof mediaSummary === 'object') {
    const count = Number(mediaSummary.count) || 0;
    const types = Array.isArray(mediaSummary.mediaTypes) ? mediaSummary.mediaTypes.filter(Boolean) : [];
    const filenames = Array.isArray(mediaSummary.filenames)
      ? mediaSummary.filenames.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 5)
      : [];
    if (count > 0) {
      contextLines.push(
        `Attached media: ${count} file(s)${types.length ? ` (${types.join(', ')})` : ''}${filenames.length ? ` — names: ${filenames.join(', ')}` : ''}`
      );
    }
  }

  if (cleanText) {
    contextLines.push(`User caption / topic: ${cleanText}`);
  } else if (safeImage) {
    contextLines.push('User has not written a caption yet. Base your suggestions directly on what you see in the attached visual.');
  } else {
    contextLines.push('User has not written a caption yet. Generate fresh, engaging creator post ideas suited for the target platform and format.');
  }

  if (mode !== 'hashtags' && cleanExistingIdeas.length > 0) {
    contextLines.push(`Already suggested ideas (do NOT repeat): ${cleanExistingIdeas.join(' | ')}`);
  }
  if (mode !== 'ideas' && cleanExistingHashtags.length > 0) {
    contextLines.push(`Already suggested hashtags (do NOT repeat): ${cleanExistingHashtags.join(', ')}`);
  }

  const promptText = contextLines.join('\n');
  const userContent = safeImage
    ? [
        { type: 'text', text: promptText },
        { type: 'image_url', image_url: { url: safeImage, detail: 'low' } },
      ]
    : promptText;

  return {
    model: process.env.OPENAI_AI_MODEL || process.env.INSTAPILOT_OPENAI_MODEL || 'gpt-4o-mini',
    response_format: { type: 'json_object' },
    temperature: 0.8,
    max_tokens: 450,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
  };
}

export function parseAiSuggestResponse(rawContent, type = 'all') {
  const cleaned = String(rawContent || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  const ideas = normalizeStringList(
    [...(Array.isArray(parsed.ideas) ? parsed.ideas : []), ...(Array.isArray(parsed.titles) ? parsed.titles : [])],
    8,
    240
  );
  const hashtags = normalizeHashtagList(parsed.hashtags, 10);

  if (type === 'ideas') {
    return { ideas };
  }
  if (type === 'hashtags') {
    return { hashtags };
  }
  return { ideas, hashtags };
}

export function mapOpenAiError(error) {
  const status = error?.response?.status;
  const apiErr = error?.response?.data?.error;
  const code = apiErr?.code || '';

  if (status === 401 || code === 'invalid_api_key' || code === 'token_invalidated') {
    return {
      httpStatus: 503,
      code: 'AI_KEY_INVALID',
      error: 'OpenAI API key is invalid or expired. Update OPENAI_API_KEY in server/.env to enable AI Quick Ideas.',
    };
  }
  if (status === 429 || code === 'insufficient_quota' || code === 'credit_balance_exhausted' || apiErr?.type === 'insufficient_quota' || code === 'rate_limit_exceeded') {
    const isQuota = code === 'insufficient_quota' || code === 'credit_balance_exhausted' || apiErr?.type === 'insufficient_quota';
    return {
      httpStatus: 429,
      code: isQuota ? 'AI_QUOTA_EXCEEDED' : 'AI_RATE_LIMITED',
      error:
        isQuota
          ? 'OpenAI billing quota is exhausted. Top up your OpenAI account to generate AI Quick Ideas.'
          : 'AI rate limit reached. Please wait a few seconds and try again.',
    };
  }
  return {
    httpStatus: 500,
    code: 'AI_REQUEST_FAILED',
    error: apiErr?.message || 'Failed to generate AI suggestions. Please try again.',
  };
}

router.post('/suggest', authenticateUser, async (req, res) => {
  try {
    const rate = checkAiSuggestRateLimit(req.user?.userId || req.ip);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        code: 'AI_USER_RATE_LIMITED',
        error: `Too many AI suggestion requests. Please wait ${rate.retryAfterSeconds}s and try again.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      });
    }

    const {
      text = '',
      type = 'all',
      platforms = [],
      postType = 'post',
      imageDataUrl = null,
      mediaSummary = null,
      existingIdeas = [],
      existingHashtags = [],
    } = req.body || {};

    // Reload server/.env in development so key rotations take effect without manual restart
    if (process.env.NODE_ENV !== 'production') {
      dotenv.config({ path: SERVER_ENV_PATH, override: true });
    }
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error('OPENAI_API_KEY is not configured');
      return res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error: 'AI Assistant is not configured on the server (missing OPENAI_API_KEY).',
      });
    }

    const requestBody = buildAiSuggestRequest({
      text,
      type,
      platforms,
      postType,
      imageDataUrl,
      mediaSummary,
      existingIdeas,
      existingHashtags,
    });

    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      requestBody,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 25000,
      }
    );

    const content = response.data?.choices?.[0]?.message?.content;
    let parsedData;
    try {
      parsedData = parseAiSuggestResponse(content, type);
    } catch (parseError) {
      console.error('Failed to parse AI suggest JSON:', content, parseError.message);
      return res.status(502).json({
        code: 'AI_PARSE_ERROR',
        error: 'AI returned an unexpected format. Please try again.',
      });
    }

    return res.json({
      ...parsedData,
      source: 'ai',
      model: requestBody.model,
    });
  } catch (error) {
    console.error('Error in AI Assistant route:', error?.response?.data || error.message);
    const mapped = mapOpenAiError(error);
    return res.status(mapped.httpStatus).json({
      code: mapped.code,
      error: mapped.error,
    });
  }
});

export default router;
