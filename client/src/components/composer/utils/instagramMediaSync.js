/**
 * Reconciles Instagram per-slide tags (userTags) and per-slide alt text (carouselAltTexts)
 * when carousel slides are reordered or deleted in MediaUploader.
 *
 * Returns null if no update is required, or a patch object to merge into platformData.instagram.
 */
export function reconcileInstagramMediaMetadata(igData = {}, mediaIds = []) {
  if (!Array.isArray(mediaIds) || mediaIds.length === 0) {
    return null;
  }

  const indexById = new Map();
  mediaIds.forEach((id, idx) => {
    if (id !== undefined && id !== null && id !== "") {
      indexById.set(String(id), idx);
    }
  });

  const patch = {};
  let changed = false;

  // 1. Reconcile userTags by stable mediaId (falling back to index clamping if legacy tag lacks mediaId)
  if (Array.isArray(igData.userTags) && igData.userTags.length > 0) {
    const nextTags = [];
    for (const tag of igData.userTags) {
      if (tag?.mediaId && indexById.size > 0) {
        const key = String(tag.mediaId);
        if (!indexById.has(key)) {
          // Slide was deleted — drop orphaned tag
          changed = true;
          continue;
        }
        const newIndex = indexById.get(key);
        if ((tag.mediaIndex || 0) !== newIndex) {
          changed = true;
          nextTags.push({ ...tag, mediaIndex: newIndex });
        } else {
          nextTags.push(tag);
        }
      } else {
        const idx = Number.isInteger(tag?.mediaIndex) ? tag.mediaIndex : 0;
        if (idx >= mediaIds.length) {
          changed = true;
          continue;
        }
        const boundId = mediaIds[idx] ? String(mediaIds[idx]) : undefined;
        if (boundId && tag?.mediaId !== boundId) {
          changed = true;
          nextTags.push({ ...tag, mediaIndex: idx, mediaId: boundId });
        } else {
          nextTags.push(tag);
        }
      }
    }
    if (changed) {
      patch.userTags = nextTags;
    }
  }

  // 2. Reconcile carouselAltTexts from carouselAltTextsById in current slide order
  const byId = igData.carouselAltTextsById;
  if (byId && typeof byId === "object" && Object.keys(byId).length > 0 && indexById.size > 0) {
    const prunedById = {};
    for (const [id, text] of Object.entries(byId)) {
      if (indexById.has(id)) {
        prunedById[id] = text;
      }
    }
    const nextArray = mediaIds.map((id) => String(prunedById[String(id)] || ""));
    const prevArray = Array.isArray(igData.carouselAltTexts) ? igData.carouselAltTexts : [];
    const arrayChanged =
      nextArray.length !== prevArray.length ||
      nextArray.some((val, i) => val !== String(prevArray[i] || ""));
    const mapChanged = Object.keys(prunedById).length !== Object.keys(byId).length;

    if (arrayChanged || mapChanged) {
      changed = true;
      patch.carouselAltTexts = nextArray;
      patch.carouselAltTextsById = prunedById;
      if (nextArray.length > 0 && (igData.altText || "") !== nextArray[0]) {
        patch.altText = nextArray[0];
      }
    }
  }

  return changed ? patch : null;
}
