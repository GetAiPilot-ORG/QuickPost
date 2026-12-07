function normalizeHandle(value) {
  return String(value || "").trim().replace(/^@/, "").toLowerCase();
}

function normalizeCaption(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function extractTagValue(nicheTags = [], prefix) {
  for (const tag of nicheTags || []) {
    if (typeof tag === "string" && tag.startsWith(prefix)) {
      return tag.slice(prefix.length);
    }
  }
  return null;
}

/**
 * Determines whether a SocialPilot community post in `posts` belongs to an Instagram
 * account owned by `userId` and is therefore eligible for external IG deletion sync.
 */
export function isUserInstagramTrendPost(row, userId, connectedIgUsernames = []) {
  if (!row || row.source_platform !== "socialpilot") return false;
  const tags = Array.isArray(row.niche_tags) ? row.niche_tags : [];
  const platformTag = extractTagValue(tags, "platform:");
  const isIgPost = platformTag === "instagram" || (!platformTag && String(row.creator || "").startsWith("@"));
  if (!isIgPost) return false;

  const authorTag = extractTagValue(tags, "author:");
  if (authorTag) {
    return String(authorTag) === String(userId);
  }

  // Legacy rows created before `author:` tag was added: match by connected IG @username
  const creatorHandle = normalizeHandle(row.creator);
  const tagHandle = normalizeHandle(extractTagValue(tags, "user:"));
  const usernameSet = new Set((connectedIgUsernames || []).map(normalizeHandle).filter(Boolean));
  return Boolean((creatorHandle && usernameSet.has(creatorHandle)) || (tagHandle && usernameSet.has(tagHandle)));
}

/**
 * Identifies `posts` rows (created via SocialPilot) that should be deleted because
 * their corresponding Instagram post was deleted externally on Instagram.
 *
 * @param {Array<Object>} candidateRows - SocialPilot rows in `posts`
 * @param {string} userId
 * @param {Array<Object>} connectedAccounts - [{ username, mediaItems, totalFetched }]
 * @returns {string[]} IDs of `posts` rows to delete
 */
export function findDeletedInstagramTrendPostIds(candidateRows = [], userId, accountSnapshots = []) {
  if (!Array.isArray(candidateRows) || candidateRows.length === 0) return [];
  if (!Array.isArray(accountSnapshots) || accountSnapshots.length === 0) return [];

  const connectedUsernames = accountSnapshots.map((a) => a.username).filter(Boolean);
  const byUsername = new Map();
  for (const snap of accountSnapshots) {
    const handle = normalizeHandle(snap.username);
    if (!handle || !Array.isArray(snap.mediaItems)) continue;
    const liveIds = new Set(snap.mediaItems.map((m) => String(m.id)).filter(Boolean));
    const livePermalinks = new Set(snap.mediaItems.map((m) => String(m.permalink || "").replace(/\/+$/, "")).filter(Boolean));
    const liveCaptions = new Set(snap.mediaItems.map((m) => normalizeCaption(m.caption)).filter(Boolean));
    const timestamps = snap.mediaItems.map((m) => Date.parse(m.timestamp)).filter(Number.isFinite);
    const oldestTimestamp = timestamps.length > 0 ? Math.min(...timestamps) : null;
    const isCompleteHistory = snap.mediaItems.length < (snap.limit || 50);

    byUsername.set(handle, {
      liveIds,
      livePermalinks,
      liveCaptions,
      oldestTimestamp,
      isCompleteHistory,
    });
  }

  const allSnapshots = Array.from(byUsername.values());
  if (allSnapshots.length === 0) return [];

  const idsToDelete = [];

  for (const row of candidateRows) {
    if (!isUserInstagramTrendPost(row, userId, connectedUsernames)) continue;

    const tags = Array.isArray(row.niche_tags) ? row.niche_tags : [];
    const creatorHandle = normalizeHandle(row.creator) || normalizeHandle(extractTagValue(tags, "user:"));
    const snapshot = (creatorHandle && byUsername.get(creatorHandle)) || (allSnapshots.length === 1 ? allSnapshots[0] : null);
    if (!snapshot) continue;

    const publishedMs = Date.parse(row.published_at || row.ingested_at || "");
    const withinWindow =
      snapshot.isCompleteHistory ||
      (Number.isFinite(publishedMs) && snapshot.oldestTimestamp !== null && publishedMs >= snapshot.oldestTimestamp - 60000);
    if (!withinWindow) continue;

    const igMediaId = extractTagValue(tags, "ig_media_id:");
    if (igMediaId) {
      if (!snapshot.liveIds.has(String(igMediaId))) {
        idsToDelete.push(row.id);
      }
      continue;
    }

    const igPermalink = extractTagValue(tags, "ig_permalink:");
    if (igPermalink && snapshot.livePermalinks.has(String(igPermalink).replace(/\/+$/, ""))) {
      continue;
    }

    const rowCaption = normalizeCaption(row.caption);
    if (rowCaption && snapshot.liveCaptions.has(rowCaption)) {
      continue;
    }

    // Legacy row with no matching live media ID, permalink, or caption
    idsToDelete.push(row.id);
  }

  return idsToDelete;
}
