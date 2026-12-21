/**
 * MediaUploader.jsx
 * ─────────────────────────────────────────────────────────────────
 * Handles all media upload UX:
 *  • Drag & drop with animated feedback
 *  • File grid with reorder (Framer Motion Reorder)
 *  • Cover badge on first item
 *  • Remove on hover
 *  • Video vs image differentiation
 *
 * Props:
 *   mediaFiles:      [{ id, file }]
 *   setMediaFiles:   fn
 *   onError:         fn(message)
 *   isMobile:        boolean
 */

import React, { useRef, useCallback, useState, useEffect, memo } from "react";
import { createPortal } from "react-dom";
import { Reorder, motion, AnimatePresence } from "framer-motion";
import {
  Upload,
  X,
  Film,
  GripVertical,
  Image as ImageIcon,
  Crop,
  Play,
  Pause,
  Volume2,
  VolumeX,
} from "lucide-react";
import ImageCropperModal from "./ImageCropperModal";

const MAX_FILES = 10;

function isVideoFile(file) {
  if (!file) return false;
  if (file.type && String(file.type).toLowerCase().startsWith("video/")) return true;
  if (file.name && /\.(mp4|m4v|mov|webm|mkv|avi)$/i.test(file.name)) return true;
  return false;
}

function isImageFile(file) {
  if (!file) return false;
  if (file.type && String(file.type).toLowerCase().startsWith("image/")) return true;
  if (file.name && /\.(jpe?g|png|webp|gif)$/i.test(file.name)) return true;
  return false;
}

function formatVideoTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/* ── Video preview lightbox (plays with sound ON by default on user click) ── */
function VideoPreviewModal({ isOpen, file, onClose }) {
  const videoRef = useRef(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    if (!isOpen || !file) {
      setVideoUrl("");
      return;
    }
    if (typeof file === "string") {
      setVideoUrl(file);
      return;
    }
    let created = "";
    try {
      created = URL.createObjectURL(file);
      setVideoUrl(created);
    } catch {
      setVideoUrl("");
    }
    return () => {
      if (created) URL.revokeObjectURL(created);
    };
  }, [isOpen, file]);

  useEffect(() => {
    if (!isOpen) return;
    setIsMuted(false);
    setCurrentTime(0);
    setVideoError(false);
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const video = videoRef.current;
    if (!isOpen || !videoUrl || !video) return;
    video.muted = false;
    video.play().then(() => setIsPlaying(true)).catch(() => {
      // If browser still restricts unmuted autoplay, play muted so user can tap unmute
      video.muted = true;
      setIsMuted(true);
      video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    });
  }, [isOpen, videoUrl]);

  if (!isOpen || !videoUrl || typeof document === "undefined") return null;

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (video) {
      video.muted = nextMuted;
    }
  };

  const handleSeek = (e) => {
    const val = Number(e.target.value);
    const video = videoRef.current;
    if (video && Number.isFinite(val)) {
      video.currentTime = val;
      setCurrentTime(val);
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "rgba(0,0,0,0.82)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 520,
          background: "#0f0f10",
          borderRadius: 16,
          overflow: "hidden",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 24px 60px rgba(0,0,0,0.6)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 14px",
            borderBottom: "1px solid rgba(255,255,255,0.08)",
            color: "white",
          }}
        >
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              paddingRight: 12,
            }}
          >
            {file?.name || "Video Preview"}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video preview"
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              border: "none",
              background: "rgba(255,255,255,0.1)",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={14} />
          </button>
        </div>

        <div style={{ background: "#000", display: "flex", justifyContent: "center" }}>
          {videoError ? (
            <div style={{ padding: "40px 24px", textAlign: "center", color: "#e5e7eb", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <Film size={30} style={{ color: "#9ca3af" }} />
              <div style={{ fontSize: 13, fontWeight: 600 }}>
                Browser preview doesn&apos;t support this video or audio codec
              </div>
              <div style={{ fontSize: 12, color: "#a1a1aa", maxWidth: 360, lineHeight: 1.5 }}>
                Your file is attached and will be transcoded to H.264/AAC automatically when published.
              </div>
            </div>
          ) : (
            <video
              ref={videoRef}
              src={videoUrl}
              muted={isMuted}
              playsInline
              loop
              onClick={togglePlay}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() => setVideoError(true)}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              style={{
                width: "100%",
                maxHeight: "65vh",
                objectFit: "contain",
                display: "block",
                cursor: "pointer",
              }}
            />
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            background: "#161618",
            color: "white",
          }}
        >
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause video" : "Play video"}
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "none",
              background: "white",
              color: "#111",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} style={{ marginLeft: 1 }} />}
          </button>

          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={handleSeek}
            style={{ flex: 1, accentColor: "#fff", cursor: "pointer" }}
          />

          <span style={{ fontSize: 11, fontVariantNumeric: "tabular-nums", color: "#a1a1aa", flexShrink: 0 }}>
            {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
          </span>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? "Unmute video" : "Mute video"}
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.18)",
              background: isMuted ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.92)",
              color: isMuted ? "white" : "#111",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ── Single draggable media thumbnail ── */
const MediaThumb = memo(function MediaThumb({ item, index, onRemove, onCrop, onPreviewVideo }) {
  const [hovered, setHovered] = useState(false);
  const [imgError, setImgError] = useState(false);
  const isVideo = isVideoFile(item.file);

  // Create a stable object URL — revoked on unmount or file change
  const [objectUrl, setObjectUrl] = useState(null);
  React.useEffect(() => {
    if (!item.file) return;
    const url = URL.createObjectURL(item.file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [item.file]);

  return (
    <Reorder.Item
      value={item}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      whileHover={{ scale: 1.05 }}
      whileDrag={{
        scale: 1.08,
        zIndex: 50,
        boxShadow: "0 12px 30px rgba(0,0,0,0.2)",
      }}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      style={{
        position: "relative",
        aspectRatio: "1",
        borderRadius: 10,
        overflow: "hidden",
        border: "1.5px solid rgba(20,20,19,0.1)",
        cursor: "grab",
        background: "#f5f5f4",
        flexShrink: 0,
      }}
    >
      {/* Cover badge */}
      {index === 0 && (
        <div
          style={{
            position: "absolute",
            top: 4,
            left: 4,
            zIndex: 3,
            fontSize: 9,
            fontWeight: 700,
            padding: "2px 6px",
            borderRadius: 4,
            background: "var(--ink, #111111)",
            color: "white",
          }}
        >
          Cover
        </div>
      )}

      {/* Media content */}
      {isVideo ? (
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            background: "#111",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {objectUrl ? (
            <video
              src={objectUrl}
              muted
              playsInline
              preload="metadata"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
              }}
            />
          ) : (
            <Film size={20} style={{ color: "rgba(255,255,255,0.35)" }} />
          )}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onPreviewVideo?.(index);
            }}
            title="Play video with sound"
            aria-label="Play video with sound"
            style={{
              position: "absolute",
              width: 30,
              height: 30,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.35)",
              background: "rgba(0,0,0,0.65)",
              backdropFilter: "blur(4px)",
              WebkitBackdropFilter: "blur(4px)",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              zIndex: 3,
              padding: 0,
            }}
          >
            <Play size={13} style={{ marginLeft: 1 }} />
          </button>
        </div>
      ) : imgError || !objectUrl ? (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#fafaf9",
            color: "#ccc",
          }}
        >
          <ImageIcon size={20} strokeWidth={1.5} />
        </div>
      ) : (
        <img
          src={objectUrl}
          alt={`Media ${index + 1}`}
          onError={() => setImgError(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      )}

      {/* Action buttons overlay (permanently visible) */}
      <div
        style={{
          position: "absolute",
          top: 4,
          right: 4,
          zIndex: 4,
          display: "flex",
          gap: 4,
        }}
      >
        {!isVideo && (
          <motion.button
            whileHover={{ scale: 1.1, background: "var(--arc, #ff5600)" }}
            whileTap={{ scale: 0.9 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onCrop(index);
            }}
            style={{
              width: 24,
              height: 24,
              borderRadius: "50%",
              background: "rgba(20,20,19,0.75)",
              border: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "white",
              boxShadow: "0 2px 4px rgba(0,0,0,0.15)",
            }}
            title="Crop image"
          >
            <Crop size={12} />
          </motion.button>
        )}
        <motion.button
          whileHover={{ scale: 1.1, background: "#dc2626" }}
          whileTap={{ scale: 0.9 }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(index);
          }}
          style={{
            width: 24,
            height: 24,
            borderRadius: "50%",
            background: "rgba(20,20,19,0.75)",
            border: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            color: "white",
            boxShadow: "0 2px 4px rgba(0,0,0,0.15)",
          }}
          title="Remove file"
        >
          <X size={12} />
        </motion.button>
      </div>

      {/* Drag handle hint */}
      <div
        style={{
          position: "absolute",
          bottom: 4,
          right: 4,
          zIndex: 3,
          opacity: 0.3,
          color: "white",
          mixBlendMode: "difference",
        }}
      >
        <GripVertical size={10} />
      </div>
    </Reorder.Item>
  );
});

/* ── Main uploader ── */
const MediaUploader = memo(function MediaUploader({
  mediaFiles,
  setMediaFiles,
  onError,
  isMobile = false,
}) {
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [dropSuccess, setDropSuccess] = useState(false);
  const [croppingIndex, setCroppingIndex] = useState(null);
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [previewVideoIndex, setPreviewVideoIndex] = useState(null);

  const handleSaveCrop = useCallback(async (croppedFile) => {
    if (croppingIndex === null) return;

    const getDimensions = (file) => {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          resolve({ width: img.width, height: img.height, ratio: img.width / img.height });
          URL.revokeObjectURL(img.src);
        };
        img.src = URL.createObjectURL(file);
      });
    };

    const dimensions = await getDimensions(croppedFile);

    setMediaFiles((prev) => {
      const copy = [...prev];
      if (copy[croppingIndex]) {
        copy[croppingIndex] = {
          ...copy[croppingIndex],
          file: croppedFile,
          dimensions,
        };
      }
      return copy;
    });
  }, [croppingIndex, setMediaFiles]);

  /* Add validated files */
  const addFiles = useCallback(
    async (rawFiles) => {
      const valid = Array.from(rawFiles).filter(
        (f) => isImageFile(f) || isVideoFile(f),
      );
      if (!valid.length) {
        onError?.("Only image and video files are supported.");
        return;
      }

      const getDimensions = (file) => {
        return new Promise((resolve) => {
          let settled = false;
          const done = (val, urlToRevoke) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
            resolve(val);
          };
          const timer = setTimeout(() => done(null), 4000);

          try {
            if (isImageFile(file)) {
              const img = new Image();
              const url = URL.createObjectURL(file);
              img.onload = () => done({ width: img.width, height: img.height, ratio: img.width / img.height }, url);
              img.onerror = () => done(null, url);
              img.src = url;
            } else if (isVideoFile(file)) {
              const video = document.createElement("video");
              video.preload = "metadata";
              video.muted = true;
              const url = URL.createObjectURL(file);
              video.onloadedmetadata = () =>
                done({ width: video.videoWidth, height: video.videoHeight, ratio: video.videoWidth / (video.videoHeight || 1) }, url);
              video.onerror = () => done(null, url);
              video.src = url;
            } else {
              done(null);
            }
          } catch {
            done(null);
          }
        });
      };

      const newItems = await Promise.all(
        valid.map(async (file) => ({
          id: `${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          file,
          dimensions: await getDimensions(file),
        }))
      );

      setMediaFiles((prev) => [...prev, ...newItems].slice(0, MAX_FILES));

      // Brief success pulse
      setDropSuccess(true);
      setTimeout(() => setDropSuccess(false), 600);
    },
    [setMediaFiles, onError],
  );

  const removeFile = useCallback(
    (index) => {
      setPreviewVideoIndex((prev) => (prev === index ? null : prev !== null && prev > index ? prev - 1 : prev));
      setMediaFiles((prev) => prev.filter((_, i) => i !== index));
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [setMediaFiles],
  );

  /* Drag events */
  const handleDragEnter = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  }, []);
  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  }, []);
  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);
  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
    },
    [addFiles],
  );

  const handleFileInput = useCallback(
    (e) => {
      if (e.target.files?.length) addFiles(e.target.files);
    },
    [addFiles],
  );

  const remaining = MAX_FILES - mediaFiles.length;

  return (
    <div>
      {/* ── Drop zone ── */}
      <motion.div
        animate={{
          borderColor: dragActive
            ? "var(--ink, #111111)"
            : dropSuccess
              ? "#059669"
              : "rgba(20,20,19,0.18)",
          backgroundColor: dragActive
            ? "rgba(20,20,19,0.04)"
            : dropSuccess
              ? "rgba(16,185,129,0.04)"
              : "transparent",
          scale: dragActive ? 1.01 : 1,
        }}
        transition={{ duration: 0.15 }}
        style={{
          border: "2px dashed",
          borderRadius: 14,
          padding: "20px 16px",
          textAlign: "center",
          cursor: "pointer",
          overflow: "hidden",
        }}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <motion.div
          animate={{ y: dragActive ? -5 : 0 }}
          transition={{ type: "spring", stiffness: 500, damping: 30 }}
        >
          {dropSuccess ? (
            <motion.div
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              style={{ color: "#059669" }}
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="mx-auto mb-2"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </motion.div>
          ) : (
            <Upload
              style={{ color: "var(--slate, #8a8a82)", margin: "0 auto 8px" }}
              strokeWidth={1.5}
              size={26}
            />
          )}

          <p
            style={{
              fontSize: 13,
              color: "var(--slate, #8a8a82)",
              fontWeight: 500,
              margin: 0,
            }}
          >
            {dragActive ? (
              <span style={{ color: "var(--ink, #111111)", fontWeight: 700 }}>
                Drop it! 🎯
              </span>
            ) : (
              <>
                Drag & drop or{" "}
                <span style={{ color: "var(--arc, #ff5600)", fontWeight: 700 }}>
                  browse
                </span>
              </>
            )}
          </p>
          <p
            style={{
              fontSize: 10.5,
              color: "var(--slate, #8a8a82)",
              opacity: 0.6,
              marginTop: 4,
              fontWeight: 500,
            }}
          >
            Images · Videos · {remaining} file{remaining !== 1 ? "s" : ""}{" "}
            remaining
          </p>
        </motion.div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*"
          onChange={handleFileInput}
          style={{ display: "none" }}
        />
      </motion.div>

      {/* ── Media grid ── */}
      <AnimatePresence>
        {mediaFiles.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
            style={{ marginTop: 12, overflow: "hidden" }}
          >
            <Reorder.Group
              axis="x"
              values={mediaFiles}
              onReorder={setMediaFiles}
              style={{
                display: "grid",
                gridTemplateColumns: isMobile
                  ? "repeat(3, 1fr)"
                  : "repeat(5, 1fr)",
                gap: 8,
                listStyle: "none",
                margin: 0,
                padding: 0,
              }}
            >
              <AnimatePresence>
                {mediaFiles.map((item, idx) => (
                  <MediaThumb
                    key={item.id}
                    item={item}
                    index={idx}
                    onRemove={removeFile}
                    onCrop={(i) => {
                      setCroppingIndex(i);
                      setIsCropOpen(true);
                    }}
                    onPreviewVideo={(i) => setPreviewVideoIndex(i)}
                  />
                ))}
              </AnimatePresence>
            </Reorder.Group>

            <p
              style={{
                fontSize: 10,
                color: "var(--slate, #8a8a82)",
                marginTop: 6,
                opacity: 0.55,
              }}
            >
              💡 Drag to reorder · First = Cover
            </p>
          </motion.div>
        )}
      </AnimatePresence>
      <ImageCropperModal
        isOpen={isCropOpen}
        onClose={() => {
          setIsCropOpen(false);
          setCroppingIndex(null);
        }}
        file={croppingIndex !== null ? mediaFiles[croppingIndex]?.file : null}
        onSave={handleSaveCrop}
      />
      <VideoPreviewModal
        isOpen={previewVideoIndex !== null && Boolean(mediaFiles[previewVideoIndex]?.file)}
        file={previewVideoIndex !== null ? mediaFiles[previewVideoIndex]?.file : null}
        onClose={() => setPreviewVideoIndex(null)}
      />
    </div>
  );
});

export default MediaUploader;
