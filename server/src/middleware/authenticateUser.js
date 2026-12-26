import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import dns from 'dns';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import jwt from 'jsonwebtoken';
import { createOrUpdateUser } from '../services/supabase.js';
import { resolveWorkspaceContext } from '../services/workspaces.js';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes without setDefaultResultOrder
}

dotenv.config();
if (!process.env.SUPABASE_URL || !process.env.JWT_SECRET) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

let _supabaseAdmin = null;

function getSupabaseAdmin() {
  if (_supabaseAdmin) return _supabaseAdmin;

  const supabaseUrl = process.env.SUPABASE_URL || process.env.AUTODM_SUPABASE_URL;
  let supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.AUTODM_SUPABASE_SERVICE_KEY;

  if (!supabaseKey || supabaseKey.startsWith('ROTATE_ME')) {
    supabaseKey = process.env.SUPABASE_ANON_KEY;
  }

  if (supabaseUrl && supabaseKey) {
    _supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return _supabaseAdmin;
}

const userSyncCache = new Map();
const verifiedTokenCache = new Map();
const jwksCache = {
  keysByKid: new Map(),
  allKeys: [],
  fetchedAt: 0,
  lastAttemptAt: 0,
  inFlight: null,
};

const JWKS_TTL_MS = 60 * 60 * 1000;
const JWKS_RETRY_COOLDOWN_MS = 60 * 1000;
const TOKEN_CACHE_TTL_MS = 60 * 1000;
const ASYMMETRIC_ALGS = new Set(['ES256', 'ES384', 'ES512', 'RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'EdDSA']);
const SYMMETRIC_ALGS = new Set(['HS256', 'HS384', 'HS512']);

function isUsableBearerToken(token) {
  return (
    typeof token === 'string' &&
    token.trim() &&
    token !== 'null' &&
    token !== 'undefined' &&
    token.split('.').length === 3
  );
}

function getCandidateJwksUrls() {
  const baseUrls = [process.env.SUPABASE_URL, process.env.AUTODM_SUPABASE_URL]
    .map((u) => String(u || '').trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return Array.from(new Set(baseUrls)).map((base) => `${base}/auth/v1/.well-known/jwks.json`);
}

async function fetchJwksKeys(force = false) {
  const now = Date.now();
  if (!force && jwksCache.allKeys.length > 0 && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache;
  }
  if (force && now - jwksCache.lastAttemptAt < JWKS_RETRY_COOLDOWN_MS && jwksCache.allKeys.length > 0) {
    return jwksCache;
  }
  if (jwksCache.inFlight) {
    return jwksCache.inFlight;
  }

  jwksCache.lastAttemptAt = now;
  jwksCache.inFlight = (async () => {
    const urls = getCandidateJwksUrls();
    const nextByKid = new Map();
    const nextAll = [];

    for (const url of urls) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!res.ok) continue;

        const payload = await res.json();
        const keys = Array.isArray(payload?.keys) ? payload.keys : [];
        for (const jwk of keys) {
          try {
            const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
            const entry = { publicKey, alg: jwk.alg || null, kid: jwk.kid || null };
            nextAll.push(entry);
            if (jwk.kid) {
              nextByKid.set(jwk.kid, entry);
            }
          } catch {
            // Skip malformed JWK entry
          }
        }
      } catch {
        // Ignore single JWKS URL failure; try next candidate
      }
    }

    if (nextAll.length > 0) {
      jwksCache.keysByKid = nextByKid;
      jwksCache.allKeys = nextAll;
      jwksCache.fetchedAt = Date.now();
    }
    return jwksCache;
  })().finally(() => {
    jwksCache.inFlight = null;
  });

  return jwksCache.inFlight;
}

/**
 * Verify JWT token locally against Supabase JWKS (ES256/RS256/etc.) or symmetric HS* secrets.
 */
async function verifyTokenLocally(token) {
  const decodedComplete = jwt.decode(token, { complete: true });
  const header = decodedComplete?.header || {};
  const alg = header.alg;

  if (!alg || alg === 'none') {
    return { decoded: null, error: new Error('Invalid JWT header algorithm') };
  }

  // 1. Asymmetric Supabase tokens (ES256, RS256, etc.) verified via cached JWKS
  if (ASYMMETRIC_ALGS.has(alg)) {
    let cache = await fetchJwksKeys(false);
    let candidateEntries = header.kid && cache.keysByKid.has(header.kid)
      ? [cache.keysByKid.get(header.kid)]
      : [];

    if (candidateEntries.length === 0 && header.kid) {
      cache = await fetchJwksKeys(true);
      if (cache.keysByKid.has(header.kid)) {
        candidateEntries = [cache.keysByKid.get(header.kid)];
      }
    }

    if (candidateEntries.length === 0 && !header.kid) {
      candidateEntries = cache.allKeys;
    }

    if (candidateEntries.length === 0) {
      return {
        decoded: null,
        error: new Error(`No matching JWKS public key found for alg=${alg}${header.kid ? ` kid=${header.kid}` : ''}`),
      };
    }

    let caughtExpiredError = null;
    let caughtOtherError = null;
    for (const entry of candidateEntries) {
      try {
        const decoded = jwt.verify(token, entry.publicKey, { algorithms: [alg] });
        return { decoded, error: null };
      } catch (err) {
        if (err.name === 'TokenExpiredError') {
          caughtExpiredError = err;
        } else {
          caughtOtherError = err;
        }
      }
    }

    return { decoded: null, error: caughtExpiredError || caughtOtherError };
  }

  // 2. Symmetric tokens (HS256/HS384/HS512) verified against configured secrets
  if (!SYMMETRIC_ALGS.has(alg)) {
    return { decoded: null, error: new Error(`Unsupported JWT algorithm: ${alg}`) };
  }

  const candidateSecrets = [
    process.env.JWT_SECRET,
    process.env.AUTODM_SUPABASE_JWT_SECRET,
    process.env.SUPABASE_JWT_SECRET,
  ].filter(Boolean);

  let caughtExpiredError = null;
  let caughtOtherError = null;

  for (const secret of candidateSecrets) {
    // Try decoding as base64 Buffer (standard Supabase 64-byte secret)
    try {
      const buf = Buffer.from(secret, 'base64');
      if (buf.length >= 32) {
        const decoded = jwt.verify(token, buf, { algorithms: [alg] });
        return { decoded, error: null };
      }
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        caughtExpiredError = err;
      } else {
        caughtOtherError = err;
      }
    }

    // Try raw UTF-8 string
    try {
      const decoded = jwt.verify(token, secret, { algorithms: [alg] });
      return { decoded, error: null };
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        caughtExpiredError = err;
      } else {
        caughtOtherError = err;
      }
    }
  }

  return { decoded: null, error: caughtExpiredError || caughtOtherError };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getCachedVerifiedUser(tokenHash) {
  const entry = verifiedTokenCache.get(tokenHash);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    verifiedTokenCache.delete(tokenHash);
    return null;
  }
  return entry.user;
}

function setCachedVerifiedUser(tokenHash, user, tokenExpSeconds) {
  if (!user) return;
  const now = Date.now();
  let expiresAt = now + TOKEN_CACHE_TTL_MS;
  if (tokenExpSeconds && !Number.isNaN(tokenExpSeconds)) {
    expiresAt = Math.min(expiresAt, tokenExpSeconds * 1000);
  }
  if (expiresAt <= now) return;
  if (verifiedTokenCache.size >= 500) {
    const firstKey = verifiedTokenCache.keys().next().value;
    if (firstKey) verifiedTokenCache.delete(firstKey);
  }
  verifiedTokenCache.set(tokenHash, { user, expiresAt });
}

/**
 * Authentication middleware
 * Verifies Supabase JWT via supabaseAdmin.auth.getUser() or fallback local JWKS/JWT verification.
 */
export async function authenticateUser(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'No authentication token provided',
      });
    }

    const token = authHeader.substring(7).trim();
    if (!isUsableBearerToken(token)) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'No valid authentication token provided',
      });
    }

    // Check token expiration via unverified claims
    let tokenExpSeconds = null;
    let isTokenExpiredByClaim = false;
    try {
      const decodedUnverified = jwt.decode(token);
      if (decodedUnverified?.exp) {
        tokenExpSeconds = Number(decodedUnverified.exp);
        if (!Number.isNaN(tokenExpSeconds) && tokenExpSeconds * 1000 < Date.now()) {
          isTokenExpiredByClaim = true;
        }
      }
    } catch (decodeErr) {
      // Ignore unverified decode error
    }

    if (isTokenExpiredByClaim) {
      console.warn('❌ [AUTH] Token rejected: claims indicate token has expired');
      return res.status(401).json({
        success: false,
        error: 'TOKEN_EXPIRED',
        message: 'Authentication token is expired',
      });
    }

    const tokenHash = hashToken(token);
    let user = getCachedVerifiedUser(tokenHash);
    let authError = null;
    const admin = getSupabaseAdmin();

    // 1. Verify token via Supabase Admin API when not recently cached
    if (!user && admin) {
      try {
        const { data, error } = await admin.auth.getUser(token);
        if (!error && data?.user) {
          user = data.user;
          setCachedVerifiedUser(tokenHash, user, tokenExpSeconds);
        } else if (error) {
          authError = error;
        }
      } catch (sbErr) {
        authError = sbErr;
      }
    }

    // 2. Fallback to local verification (JWKS for ES256/RS256 Supabase tokens, or symmetric HS256 secrets)
    // Skip local fallback if Supabase explicitly reported that the session/user no longer exists
    const isExplicitSessionRevoked =
      authError?.code === 'session_not_found' ||
      authError?.code === 'user_not_found' ||
      /session.*not exist|user.*not exist/i.test(authError?.message || '');

    if (!user && !isExplicitSessionRevoked) {
      const localResult = await verifyTokenLocally(token);
      if (localResult.decoded) {
        const dec = localResult.decoded;
        user = {
          id: dec.sub || dec.userId || dec.id,
          email: dec.email,
          user_metadata: {
            full_name:
              dec.user_metadata?.full_name ||
              dec.name ||
              dec.full_name ||
              dec.email?.split('@')[0],
            avatar_url:
              dec.user_metadata?.avatar_url ||
              dec.picture ||
              dec.avatar_url ||
              null,
          },
        };
        setCachedVerifiedUser(tokenHash, user, dec.exp || tokenExpSeconds);
        authError = null;
      } else if (localResult.error && !authError) {
        authError = localResult.error;
      }
    }

    if (!user) {
      const isExpired =
        isTokenExpiredByClaim ||
        authError?.name === 'TokenExpiredError' ||
        /expired/i.test(authError?.message || '');

      console.warn(`❌ [AUTH] Token verification failed: ${authError?.message || (isExpired ? 'jwt expired' : 'invalid token')}`);
      return res.status(401).json({
        success: false,
        error: isExpired ? 'TOKEN_EXPIRED' : 'Invalid token',
        message: isExpired ? 'Authentication token is expired' : (authError?.message || 'Authentication token is invalid or expired'),
      });
    }

    // Build user info from Supabase or decoded user object
    const userInfo = {
      id: user.id,
      userId: user.id,
      authUserId: user.id,
      email: user.email,
      name: user.user_metadata?.full_name || user.email?.split('@')[0],
      profilePicture: user.user_metadata?.avatar_url || null,
    };

    // Cache for user DB sync (60 second TTL per user) to avoid excessive DB queries
    const now = Date.now();
    const cacheKey = user.id || user.email;
    let dbUser = userSyncCache.get(cacheKey);

    if (!dbUser || now - dbUser._cachedAt > 60000) {
      try {
        const synced = await createOrUpdateUser(
          userInfo.email,
          userInfo.name,
          userInfo.userId,
          userInfo.profilePicture
        );
        if (synced && synced.id) {
          synced._cachedAt = now;
          userSyncCache.set(cacheKey, synced);
          dbUser = synced;
        }
      } catch (syncError) {
        console.warn('⚠️ [AUTH] Failed to sync user to public.users:', syncError.message);
      }
    }

    if (dbUser && dbUser.id) {
      userInfo.userId = dbUser.id;
    }

    userInfo.id = userInfo.authUserId || userInfo.userId || user.id;

    const requestedWorkspaceId =
      req.headers['x-workspace-id'] || req.query?.workspaceId || null;
    const workspaceContext = await resolveWorkspaceContext(
      userInfo,
      requestedWorkspaceId
    );
    userInfo.workspaceId = workspaceContext.workspace?.id || null;
    userInfo.workspaceRole = workspaceContext.membership?.role || 'admin';
    userInfo.workspaceOwnerId =
      workspaceContext.workspace?.owner_user_id || userInfo.userId;
    userInfo.capabilities = workspaceContext.capabilities;

    req.workspace = workspaceContext;
    req.user = userInfo;
    req.token = token;
    next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    return res.status(500).json({
      success: false,
      error: 'Authentication error',
      message: 'An error occurred during authentication',
    });
  }
}

/**
 * Generate JWT token (Legacy support)
 */
export function generateToken(payload, expiresIn = '7d') {
  const secret = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
  try {
    const buf = Buffer.from(secret, 'base64');
    if (buf.length >= 32) {
      return jwt.sign(payload, buf, { expiresIn, algorithm: 'HS256' });
    }
  } catch (e) {}
  return jwt.sign(payload, secret, { expiresIn });
}
