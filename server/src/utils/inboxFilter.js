/**
 * Helpers for filtering Social Inbox conversations so only currently
 * connected accounts/channels are returned and displayed.
 */

export function normalizeInboxPlatform(provider) {
  const key = String(provider || '').trim().toLowerCase();
  if (key === 'google') return 'youtube';
  if (key === 'googlebusiness') return 'googlebusiness';
  return key;
}

function addId(targetSet, value) {
  if (value !== undefined && value !== null && String(value).trim() !== '') {
    targetSet.add(String(value));
  }
}

/**
 * Builds a map of lowercased platform -> Set of active account identifiers
 * from connected instagram_accounts and social_tokens rows.
 *
 * @param {Array<Object>} activeIg
 * @param {Array<Object>} activeSocial
 * @returns {Map<string, Set<string>>}
 */
export function buildActiveAccountsByPlatform(activeIg = [], activeSocial = []) {
  const byPlatform = new Map();
  const ensureSet = (platform) => {
    const normalized = normalizeInboxPlatform(platform);
    if (!normalized) return null;
    if (!byPlatform.has(normalized)) byPlatform.set(normalized, new Set());
    return byPlatform.get(normalized);
  };

  for (const acc of activeIg || []) {
    const set = ensureSet('instagram');
    addId(set, acc.id);
    addId(set, acc.instagram_business_account_id);
    addId(set, acc.page_id);
    addId(set, acc.webhook_instagram_user_id);
  }

  for (const row of activeSocial || []) {
    const set = ensureSet(row.provider);
    if (!set) continue;
    addId(set, row.id);
    addId(set, row.account_id);
    addId(set, row.page_id);
    addId(set, row.instagram_business_id);
    addId(set, row.bluesky_did);
    addId(set, row.username);
  }

  return byPlatform;
}

/**
 * Returns the list of active account IDs allowed for a given platform filter.
 *
 * @param {Map<string, Set<string>>} byPlatform
 * @param {string} [platform='all']
 * @returns {string[]}
 */
export function getAllowedAccountIds(byPlatform, platform = 'all') {
  const normalized = normalizeInboxPlatform(platform);
  if (normalized && normalized !== 'all') {
    return Array.from(byPlatform.get(normalized) || []);
  }
  const all = new Set();
  for (const set of byPlatform.values()) {
    for (const id of set) all.add(id);
  }
  return Array.from(all);
}

/**
 * Checks whether an inbox_conversations row belongs to a currently connected account.
 *
 * @param {Object} row
 * @param {Map<string, Set<string>>} byPlatform
 * @returns {boolean}
 */
export function isConversationConnected(row, byPlatform) {
  if (!row?.platform || !row?.account_id) return false;
  const set = byPlatform.get(normalizeInboxPlatform(row.platform));
  return Boolean(set && set.has(String(row.account_id)));
}
