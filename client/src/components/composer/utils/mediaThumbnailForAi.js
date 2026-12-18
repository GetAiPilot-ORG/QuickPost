const MAX_DIMENSION = 512;
const JPEG_QUALITY = 0.72;

function drawScaledToJpegDataUrl(source, width, height) {
  if (!width || !height) return null;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

function extractImageThumbnail(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        resolve(drawScaledToJpegDataUrl(img, img.naturalWidth || img.width, img.naturalHeight || img.height));
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

function extractVideoFrameThumbnail(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), 3500);

    video.onloadeddata = () => {
      try {
        const seekTarget = Number.isFinite(video.duration) && video.duration > 1 ? Math.min(0.5, video.duration / 4) : 0;
        if (seekTarget > 0) {
          video.currentTime = seekTarget;
        } else {
          finish(drawScaledToJpegDataUrl(video, video.videoWidth, video.videoHeight));
        }
      } catch {
        finish(null);
      }
    };

    video.onseeked = () => {
      try {
        finish(drawScaledToJpegDataUrl(video, video.videoWidth, video.videoHeight));
      } catch {
        finish(null);
      }
    };

    video.onerror = () => finish(null);
    video.src = objectUrl;
  });
}

/**
 * Create a lightweight JPEG data URL from the first media file for AI vision analysis.
 */
export async function extractMediaThumbnailForAi(mediaItem) {
  const file = mediaItem?.file;
  if (!file || typeof file !== "object" || !(file instanceof Blob)) return null;
  const mime = String(file.type || "").toLowerCase();
  if (mime.startsWith("image/")) {
    return extractImageThumbnail(file);
  }
  if (mime.startsWith("video/")) {
    return extractVideoFrameThumbnail(file);
  }
  return null;
}

/**
 * Build a compact media summary object describing attached files for AI prompt context.
 */
export function buildMediaSummaryForAi(mediaFiles = []) {
  if (!Array.isArray(mediaFiles) || mediaFiles.length === 0) return null;
  const mediaTypes = new Set();
  const filenames = [];
  for (const item of mediaFiles) {
    const file = item?.file;
    const mime = String(file?.type || item?.type || "").toLowerCase();
    if (mime.startsWith("video/")) mediaTypes.add("video");
    else if (mime.startsWith("image/")) mediaTypes.add("image");
    if (file?.name) filenames.push(file.name);
  }
  return {
    count: mediaFiles.length,
    mediaTypes: [...mediaTypes],
    filenames: filenames.slice(0, 5),
  };
}
