const VIDEO_EXT_REGEX = /\.(mp4|m4v|mov|webm)(?:$|[?#])/i;
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif)(?:$|[?#])/i;

export function isDirectVideoUrl(url) {
  if (!url || typeof url !== "string") return false;
  const lower = url.toLowerCase();
  return (
    VIDEO_EXT_REGEX.test(lower) ||
    lower.includes("/video/upload/") ||
    lower.includes("videos.pexels.com") ||
    lower.includes("player.vimeo.com/progressive_redirect") ||
    lower.includes("video.twimg.com")
  );
}

export function getDirectVideoUrl(post) {
  if (!post || typeof post !== "object") return null;
  if (post.video_url && typeof post.video_url === "string") {
    return post.video_url;
  }
  if (Array.isArray(post.media_urls) && post.media_urls.length > 0) {
    const explicitVideo = post.media_urls.find((u) => isDirectVideoUrl(u));
    if (explicitVideo) return explicitVideo;
    if (String(post.media_type || "").toLowerCase() === "video" && typeof post.media_urls[0] === "string") {
      return post.media_urls[0];
    }
  }
  return null;
}

export function getBestTrendMediaUrls(post, youtubeVideoId = null) {
  if (!post || typeof post !== "object") return [];

  // 1. Direct video (Pexels, SocialPilot native video, etc.) takes top priority over poster thumbnails
  const directVideo = getDirectVideoUrl(post);
  if (directVideo) {
    return [directVideo];
  }

  // 2. Native multi-item media (e.g., SocialPilot / Bluesky image carousels)
  if (Array.isArray(post.media_urls) && post.media_urls.length > 0) {
    const valid = post.media_urls.filter((u) => typeof u === "string" && u.trim());
    if (valid.length > 0) return valid;
  }

  // 3. High-res image or platform thumbnail fallback (e.g., YouTube embed thumbnail / Pinterest)
  const ytThumb = youtubeVideoId
    ? `https://img.youtube.com/vi/${youtubeVideoId}/hqdefault.jpg`
    : null;
  const fallback = post.full_image_url || post.thumbnail_url || ytThumb || null;
  return fallback ? [fallback] : [];
}

export function inferTrendMediaMimeType({ blobType = "", headerType = "", url = "" } = {}) {
  const candidates = [blobType, headerType]
    .map((t) => String(t || "").split(";")[0].trim().toLowerCase())
    .filter((t) => t && t !== "application/octet-stream" && t !== "binary/octet-stream" && t !== "text/plain");

  const validCandidate = candidates.find((t) => t.startsWith("video/") || t.startsWith("image/"));
  if (validCandidate) return validCandidate;

  const lower = String(url || "").toLowerCase();
  if (lower.includes(".mov")) return "video/quicktime";
  if (lower.includes(".webm")) return "video/webm";
  if (isDirectVideoUrl(lower)) return "video/mp4";

  const imgMatch = lower.match(IMAGE_EXT_REGEX);
  if (imgMatch) {
    const ext = imgMatch[1].toLowerCase();
    return `image/${ext === "jpg" ? "jpeg" : ext}`;
  }

  return "image/jpeg";
}
