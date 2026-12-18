import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Crop,
  RefreshCw,
  Users,
  UserPlus,
  MapPin,
  Sparkles,
  Image as ImageIcon,
  Music,
  MessageSquare,
  X,
  Plus,
  Bookmark,
  FlaskConical,
  Clock,
  Info,
} from "lucide-react";
import ImageCropperModal from "./ImageCropperModal";
import apiClient from "../../../utils/apiClient";
import { reconcileInstagramMediaMetadata } from "../utils/instagramMediaSync";

const IG_HANDLE_REGEX = /^[a-zA-Z0-9._]{1,30}$/;
const LOCATION_ID_REGEX = /^\d{5,30}$/;
const SAVED_LOCATIONS_KEY = "qp_ig_saved_locations_v1";

function cleanHandle(raw) {
  return String(raw || "").trim().replace(/^@+/, "");
}

function loadSavedLocations() {
  try {
    const raw = localStorage.getItem(SAVED_LOCATIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedLocations(list) {
  try {
    localStorage.setItem(SAVED_LOCATIONS_KEY, JSON.stringify(list.slice(0, 15)));
  } catch {
    // Ignore storage quota errors
  }
}

export default function InstagramOptionsPanel({
  selectedChannels = [],
  igData = {},
  postType = "post",
  mediaFiles = [],
  instagramCover = null,
  igCoverPreviewUrl = "",
  onInstagramCoverChange,
  onHandleIgCoverChange,
  onFieldChange,
  onBatchChange,
}) {
  const [isIgCropOpen, setIsIgCropOpen] = useState(false);

  // Publishing quota state
  const [quotaLimits, setQuotaLimits] = useState([]);
  const [loadingQuota, setLoadingQuota] = useState(false);

  // Collaborator input
  const [collabInput, setCollabInput] = useState("");
  const [collabError, setCollabError] = useState("");

  // Tag People state
  const [activeSlide, setActiveSlide] = useState(0);
  const [tagInput, setTagInput] = useState("");
  const [tagError, setTagError] = useState("");
  const [pendingPin, setPendingPin] = useState(null); // { x, y }
  const [pendingPinUsername, setPendingPinUsername] = useState("");

  // Saved locations
  const [savedLocations, setSavedLocations] = useState(() => loadSavedLocations());
  const [showLocationHint, setShowLocationHint] = useState(false);

  const effectiveType = igData?.type || postType || "post";
  const isStory = effectiveType === "story";
  const isReel = effectiveType === "reel";
  const isCarousel = !isStory && mediaFiles.length > 1;

  // Build preview entries for mediaFiles inside useEffect so React 18 StrictMode
  // never reuses an already-revoked blob: URL.
  const [mediaPreviews, setMediaPreviews] = useState([]);

  useEffect(() => {
    const createdUrls = [];
    const nextPreviews = (mediaFiles || []).map((item, idx) => {
      const file = item?.file || item;
      const isFileObj = typeof File !== "undefined" && file instanceof File;
      const isBlobObj = typeof Blob !== "undefined" && file instanceof Blob;
      let url = "";
      let isVideo = false;
      if (isFileObj || isBlobObj) {
        url = URL.createObjectURL(file);
        createdUrls.push(url);
        isVideo = Boolean(file.type?.startsWith("video/"));
      } else if (typeof item?.preview === "string") {
        url = item.preview;
        isVideo = Boolean(item?.type?.startsWith?.("video/") || /\.(mp4|mov|webm)$/i.test(url));
      } else if (typeof file === "string") {
        url = file;
        isVideo = /\.(mp4|mov|webm)$/i.test(url);
      }
      return { index: idx, url, isVideo };
    });

    setMediaPreviews(nextPreviews);

    return () => {
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [mediaFiles]);

  // Reconcile per-slide userTags & carouselAltTexts whenever slides are reordered or removed
  const mediaIdsKey = useMemo(
    () => (mediaFiles || []).map((item, idx) => String(item?.id ?? idx)).join("|"),
    [mediaFiles]
  );

  useEffect(() => {
    if (!mediaFiles || mediaFiles.length === 0) return;
    const ids = mediaFiles.map((item, idx) => String(item?.id ?? idx));
    const patch = reconcileInstagramMediaMetadata(igData, ids);
    if (patch) {
      onBatchChange(patch);
    }
  }, [mediaIdsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clamp activeSlide if media count shrinks
  useEffect(() => {
    if (activeSlide >= mediaPreviews.length && mediaPreviews.length > 0) {
      setActiveSlide(0);
    }
    setPendingPin(null);
  }, [mediaPreviews.length, activeSlide]);

  // Selected Instagram account IDs (for filtering quota pills)
  const selectedIgAccountIds = useMemo(() => {
    return (selectedChannels || [])
      .filter((ch) => String(ch).startsWith("instagram:"))
      .map((ch) => String(ch).split(":")[1]);
  }, [selectedChannels]);

  const fetchQuota = useCallback(async (forceRefresh = false) => {
    setLoadingQuota(true);
    try {
      const url = forceRefresh
        ? "/api/instagram/publishing-limit?refresh=true"
        : "/api/instagram/publishing-limit";
      const res = await apiClient.get(url);
      if (res.data?.success && Array.isArray(res.data.limits)) {
        setQuotaLimits(res.data.limits);
      }
    } catch (err) {
      console.warn("Could not fetch Instagram publishing limit:", err?.message);
    } finally {
      setLoadingQuota(false);
    }
  }, []);

  useEffect(() => {
    fetchQuota(false);
  }, [fetchQuota]);

  const visibleQuotas = useMemo(() => {
    const valid = quotaLimits.filter((q) => q && q.quotaTotal !== null && !q.error);
    if (selectedIgAccountIds.length === 0) return valid;
    const matched = valid.filter(
      (q) =>
        selectedIgAccountIds.includes(String(q.accountId)) ||
        selectedIgAccountIds.includes(String(q.businessId))
    );
    return matched.length > 0 ? matched : valid;
  }, [quotaLimits, selectedIgAccountIds]);

  const collaborators = Array.isArray(igData?.collaborators) ? igData.collaborators : [];
  const userTags = Array.isArray(igData?.userTags) ? igData.userTags : [];
  const carouselAltTexts = Array.isArray(igData?.carouselAltTexts) ? igData.carouselAltTexts : [];
  const shareToFeed = igData?.shareToFeed !== undefined ? Boolean(igData.shareToFeed) : true;
  const isAiGenerated = Boolean(igData?.isAiGenerated);
  const trialReel = Boolean(igData?.trialReel);
  const trialGraduationStrategy = igData?.trialGraduationStrategy || "SS_PERFORMANCE";
  const locationId = igData?.locationId || "";
  const locationName = igData?.locationName || "";
  const locationIdInvalid = Boolean(locationId.trim()) && !LOCATION_ID_REGEX.test(locationId.trim());

  // ── Collaborators handlers ──
  const handleAddCollaborator = () => {
    const rawParts = collabInput.split(/[\s,]+/).map(cleanHandle).filter(Boolean);
    if (!rawParts.length) return;
    const next = [...collaborators];
    for (const handle of rawParts) {
      if (!IG_HANDLE_REGEX.test(handle)) {
        setCollabError(`"@${handle}" is not a valid Instagram username.`);
        return;
      }
      if (next.some((h) => h.toLowerCase() === handle.toLowerCase())) continue;
      if (next.length >= 3) {
        setCollabError("Instagram allows up to 3 collaborators per post.");
        return;
      }
      next.push(handle);
    }
    setCollabError("");
    setCollabInput("");
    onFieldChange("collaborators", next);
  };

  const handleRemoveCollaborator = (handle) => {
    onFieldChange(
      "collaborators",
      collaborators.filter((h) => h.toLowerCase() !== handle.toLowerCase())
    );
  };

  // ── Tag People handlers ──
  const currentSlideMedia = mediaPreviews[activeSlide] || null;
  const canPinOnImage = Boolean(!isReel && currentSlideMedia && !currentSlideMedia.isVideo && currentSlideMedia.url);
  const slideTags = userTags.filter((t) => (isCarousel ? (t.mediaIndex || 0) === activeSlide : true));

  const addUserTag = (rawHandle, coords = null) => {
    const handle = cleanHandle(rawHandle);
    if (!handle) return false;
    if (!IG_HANDLE_REGEX.test(handle)) {
      setTagError(`"@${handle}" is not a valid Instagram username.`);
      return false;
    }
    const targetSlide = isCarousel ? activeSlide : 0;
    const targetMediaId = mediaFiles[targetSlide]?.id ? String(mediaFiles[targetSlide].id) : undefined;
    const tagsOnSlide = userTags.filter((t) => (t.mediaIndex || 0) === targetSlide);
    if (tagsOnSlide.some((t) => t.username.toLowerCase() === handle.toLowerCase())) {
      setTagError(`@${handle} is already tagged on this ${isCarousel ? "slide" : "post"}.`);
      return false;
    }
    if (tagsOnSlide.length >= 20) {
      setTagError("Instagram allows up to 20 tagged accounts per media item.");
      return false;
    }
    const newTag = {
      username: handle,
      mediaIndex: targetSlide,
      ...(targetMediaId ? { mediaId: targetMediaId } : {}),
      ...(coords ? { x: coords.x, y: coords.y } : {}),
    };
    setTagError("");
    onFieldChange("userTags", [...userTags, newTag]);
    return true;
  };

  const handleRemoveTag = (username, mediaIndex) => {
    onFieldChange(
      "userTags",
      userTags.filter(
        (t) => !(t.username.toLowerCase() === username.toLowerCase() && (t.mediaIndex || 0) === (mediaIndex || 0))
      )
    );
  };

  const handleImageClickForTag = (e) => {
    if (!canPinOnImage) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.round(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * 10000) / 10000;
    const y = Math.round(Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)) * 10000) / 10000;
    setPendingPin({ x, y });
    setPendingPinUsername("");
    setTagError("");
  };

  const handleConfirmPinTag = () => {
    if (!pendingPin) return;
    if (addUserTag(pendingPinUsername, pendingPin)) {
      setPendingPin(null);
      setPendingPinUsername("");
    }
  };

  // ── Saved Location handlers ──
  const handleSaveCurrentLocation = () => {
    const id = locationId.trim();
    if (!LOCATION_ID_REGEX.test(id)) return;
    const label = locationName.trim() || `Location #${id}`;
    const updated = [
      { id, name: label },
      ...savedLocations.filter((loc) => loc.id !== id),
    ].slice(0, 15);
    setSavedLocations(updated);
    persistSavedLocations(updated);
  };

  const handleSelectSavedLocation = (loc) => {
    onBatchChange({ locationId: loc.id, locationName: loc.name });
  };

  const handleDeleteSavedLocation = (id) => {
    const updated = savedLocations.filter((loc) => loc.id !== id);
    setSavedLocations(updated);
    persistSavedLocations(updated);
  };

  // ── Alt text helpers ──
  const hasAnyImageSlide = !isReel && !isStory && (
    mediaPreviews.length === 0 || mediaPreviews.some((p) => !p.isVideo)
  );
  const currentAltText = isCarousel
    ? (carouselAltTexts[activeSlide] ?? (activeSlide === 0 ? (igData?.altText || "") : ""))
    : (igData?.altText || "");

  const handleAltTextChange = (val) => {
    const activeMediaId = mediaFiles[activeSlide]?.id ? String(mediaFiles[activeSlide].id) : null;
    if (isCarousel) {
      const next = [...carouselAltTexts];
      while (next.length <= activeSlide) next.push("");
      next[activeSlide] = val;
      const nextById = {
        ...(igData?.carouselAltTextsById && typeof igData.carouselAltTextsById === "object"
          ? igData.carouselAltTextsById
          : {}),
        ...(activeMediaId ? { [activeMediaId]: val } : {}),
      };
      onBatchChange({
        carouselAltTexts: next,
        carouselAltTextsById: nextById,
        ...(activeSlide === 0 ? { altText: val } : {}),
      });
    } else {
      const nextById = activeMediaId ? { [activeMediaId]: val } : undefined;
      onBatchChange({
        altText: val,
        ...(nextById ? { carouselAltTextsById: nextById, carouselAltTexts: [val] } : {}),
      });
    }
  };

  // Cover frame offset in seconds for UX (stored in ms as thumbOffset)
  const thumbOffsetSeconds =
    igData?.thumbOffset !== undefined && igData?.thumbOffset !== null && igData?.thumbOffset !== ""
      ? String(Math.round((Number(igData.thumbOffset) / 1000) * 10) / 10)
      : "";

  return (
    <div className="platform-card space-y-5">
      {/* Header + Live 24h Publishing Quota */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <img src="/icons/ig-instagram-icon.svg" className="w-5 h-5" alt="Instagram" />
          <h4 className="font-semibold text-gray-900">Instagram</h4>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {visibleQuotas.map((q) => {
            const low = q.remaining <= 3;
            return (
              <span
                key={q.accountId || q.businessId}
                title={`24-hour Meta API publishing quota for ${q.username ? `@${q.username}` : "Instagram"}`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                  low
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-gray-50 text-gray-600 border-gray-200"
                }`}
              >
                {visibleQuotas.length > 1 && q.username ? `@${q.username}: ` : ""}
                {q.remaining}/{q.quotaTotal} posts left (24h)
              </span>
            );
          })}
          <button
            type="button"
            onClick={() => fetchQuota(true)}
            disabled={loadingQuota}
            title="Refresh Instagram 24h publishing quota"
            className="p-1 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
          >
            <RefreshCw size={12} className={loadingQuota ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Post Type */}
      <div className="flex flex-wrap items-center gap-4">
        {[
          ["post", "Feed Post"],
          ["story", "Story"],
          ["reel", "Reel"],
        ].map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 cursor-pointer group">
            <input
              type="radio"
              name="ig-type"
              checked={effectiveType === value}
              onChange={() => onFieldChange("type", value)}
              className="w-4 h-4 text-indigo-600 border-gray-300 focus:ring-indigo-500"
            />
            <span className="text-sm font-medium text-gray-700 group-hover:text-gray-900 transition-colors">
              {label}
            </span>
          </label>
        ))}
      </div>

      {/* Reel-Specific Options */}
      {isReel && (
        <div className="space-y-4 pt-2 border-t border-gray-100">
          {/* Reel Cover Image */}
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <label className="block text-sm font-medium text-gray-700">
                Reel Cover Image
              </label>
              <span className="text-[11px] text-gray-400 font-medium">9:16 Vertical</span>
            </div>

            {instagramCover ? (
              <div className="relative w-full max-w-[200px] aspect-[9/16] rounded-xl overflow-hidden border border-black/10 group bg-black shadow-sm">
                <img
                  src={igCoverPreviewUrl}
                  alt="Reel Cover Preview"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsIgCropOpen(true)}
                    className="px-2.5 py-1.5 bg-white text-gray-900 text-xs font-bold rounded-lg hover:bg-gray-50 transition-colors shadow-lg flex items-center gap-1.5"
                  >
                    <Crop size={12} className="text-pink-600" />
                    Crop
                  </button>
                  <label className="px-2.5 py-1.5 bg-white text-gray-900 text-xs font-bold rounded-lg hover:bg-gray-50 transition-colors shadow-lg cursor-pointer">
                    Change
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      onChange={onHandleIgCoverChange}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => onInstagramCoverChange(null)}
                    className="px-2.5 py-1.5 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 transition-colors shadow-lg"
                  >
                    Remove
                  </button>
                </div>

                {isIgCropOpen && (
                  <ImageCropperModal
                    isOpen={isIgCropOpen}
                    onClose={() => setIsIgCropOpen(false)}
                    file={igCoverPreviewUrl}
                    lockedAspectRatio="0.5625"
                    onSave={(croppedFile) => {
                      onInstagramCoverChange(croppedFile);
                      setIsIgCropOpen(false);
                    }}
                  />
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-start gap-4">
                <label className="flex aspect-[9/16] w-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-black/20 bg-white hover:border-pink-500/50 hover:bg-pink-50/20 transition-all cursor-pointer group">
                  <div className="flex flex-col items-center justify-center p-3 text-center">
                    <div className="w-8 h-8 rounded-full bg-pink-50 text-pink-600 flex items-center justify-center mb-1.5 group-hover:scale-105 transition-transform">
                      <ImageIcon size={15} />
                    </div>
                    <p className="text-[10px] font-bold text-gray-700 uppercase tracking-wider group-hover:text-pink-600">
                      Set Cover
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">PNG, JPG</p>
                  </div>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={onHandleIgCoverChange}
                  />
                </label>

                <div className="flex-1 min-w-[180px] space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700">
                    <Clock size={13} className="text-gray-400" />
                    Or pick cover frame (seconds)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={thumbOffsetSeconds}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "") {
                        onFieldChange("thumbOffset", null);
                      } else {
                        const sec = Math.max(0, Number(val));
                        onFieldChange("thumbOffset", Number.isFinite(sec) ? Math.round(sec * 1000) : null);
                      }
                    }}
                    placeholder="e.g. 2.5"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <p className="text-[11px] text-gray-400">
                    Used when no custom cover image is uploaded.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Share to Feed + Original Audio Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-gray-200 bg-gray-50/50 cursor-pointer">
              <div>
                <span className="block text-sm font-medium text-gray-800">Share to Main Feed</span>
                <span className="block text-[11px] text-gray-500">Show Reel on profile grid &amp; feed</span>
              </div>
              <input
                type="checkbox"
                checked={shareToFeed}
                onChange={(e) => onFieldChange("shareToFeed", e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
            </label>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 mb-1">
                <Music size={13} className="text-gray-400" />
                Original Audio Name (optional)
              </label>
              <input
                type="text"
                value={igData?.audioName || ""}
                onChange={(e) => onFieldChange("audioName", e.target.value)}
                maxLength={100}
                placeholder="e.g. Behind the scenes audio"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Trial Reel */}
          <div className="px-3 py-2.5 rounded-lg border border-gray-200 bg-gray-50/50 space-y-2.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-start gap-2">
                <FlaskConical size={15} className="text-pink-600 mt-0.5 shrink-0" />
                <div>
                  <span className="block text-sm font-medium text-gray-800">Publish as Trial Reel</span>
                  <span className="block text-[11px] text-gray-500">
                    Test with non-followers first before sharing to your main audience.
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={trialReel}
                onChange={(e) => onFieldChange("trialReel", e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
            </label>

            {trialReel && (
              <div className="pt-2 border-t border-gray-200/70 flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-gray-600">Graduation:</span>
                {[
                  ["SS_PERFORMANCE", "Auto (if performing well)"],
                  ["MANUAL", "Manual"],
                ].map(([val, label]) => (
                  <label key={val} className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                    <input
                      type="radio"
                      name="ig-trial-strategy"
                      checked={trialGraduationStrategy === val}
                      onChange={() => onFieldChange("trialGraduationStrategy", val)}
                      className="w-3.5 h-3.5 text-indigo-600"
                    />
                    {label}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collaborators (Feed Post, Carousel & Reel — not Story) */}
      {!isStory && (
        <div className="pt-2 border-t border-gray-100">
          <div className="flex items-center justify-between mb-1.5">
            <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <Users size={14} className="text-gray-500" />
              Collaborators
            </label>
            <span className="text-[11px] text-gray-400">{collaborators.length}/3</span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={collabInput}
              onChange={(e) => {
                setCollabInput(e.target.value);
                if (collabError) setCollabError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  handleAddCollaborator();
                }
              }}
              disabled={collaborators.length >= 3}
              placeholder="Enter public @username and press Enter"
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:bg-gray-50"
            />
            <button
              type="button"
              onClick={handleAddCollaborator}
              disabled={collaborators.length >= 3 || !collabInput.trim()}
              className="px-3 py-2 bg-gray-900 text-white text-xs font-semibold rounded-lg hover:bg-gray-800 disabled:opacity-40 transition-colors flex items-center gap-1"
            >
              <Plus size={13} />
              Invite
            </button>
          </div>

          {collabError && (
            <p className="text-xs text-red-600 mt-1">{collabError}</p>
          )}

          {collaborators.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {collaborators.map((handle) => (
                <span
                  key={handle}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-pink-50 text-pink-700 border border-pink-200 text-xs font-medium"
                >
                  @{handle}
                  <button
                    type="button"
                    onClick={() => handleRemoveCollaborator(handle)}
                    className="hover:text-pink-900"
                    aria-label={`Remove collaborator ${handle}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <p className="text-[11px] text-gray-400 mt-1.5">
            Invited accounts must be public and accept the collab invite inside Instagram.
          </p>
        </div>
      )}

      {/* Tag People (Feed Post, Carousel & Reel — not Story) */}
      {!isStory && (
        <div className="pt-2 border-t border-gray-100 space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <UserPlus size={14} className="text-gray-500" />
              Tag People
            </label>
            <span className="text-[11px] text-gray-400">
              {slideTags.length}/20 {isCarousel ? `on Slide ${activeSlide + 1}` : ""}
            </span>
          </div>

          {/* Slide switcher for carousels */}
          {isCarousel && (
            <div className="flex flex-wrap gap-1.5">
              {mediaPreviews.map((p) => {
                const count = userTags.filter((t) => (t.mediaIndex || 0) === p.index).length;
                return (
                  <button
                    key={p.index}
                    type="button"
                    onClick={() => {
                      setActiveSlide(p.index);
                      setPendingPin(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                      activeSlide === p.index
                        ? "bg-gray-900 text-white border-gray-900"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    Slide {p.index + 1}
                    {count > 0 ? ` (${count})` : ""}
                  </button>
                );
              })}
            </div>
          )}

          {/* Interactive Click-to-Tag Image Preview */}
          {canPinOnImage && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-gray-500">
                Click anywhere on the image to drop a tag pin at exact coordinates.
              </p>
              <div
                onClick={handleImageClickForTag}
                className="relative w-full max-w-[320px] rounded-xl overflow-hidden border border-gray-200 bg-gray-100 cursor-crosshair select-none"
              >
                <img
                  src={currentSlideMedia.url}
                  alt="Click to tag people"
                  className="w-full max-h-[260px] object-contain block mx-auto"
                  draggable={false}
                />

                {/* Existing tag pins */}
                {slideTags.map((tag) => {
                  const leftPct = `${Math.round(((tag.x ?? 0.5) * 100))}%`;
                  const topPct = `${Math.round(((tag.y ?? 0.5) * 100))}%`;
                  return (
                    <div
                      key={`${tag.mediaIndex || 0}-${tag.username}`}
                      onClick={(e) => e.stopPropagation()}
                      style={{ left: leftPct, top: topPct }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/80 text-white text-[11px] font-medium shadow-md whitespace-nowrap"
                    >
                      <span>@{tag.username}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag.username, tag.mediaIndex || 0)}
                        className="hover:text-red-300"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  );
                })}

                {/* Pending pin marker */}
                {pendingPin && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      left: `${Math.round(pendingPin.x * 100)}%`,
                      top: `${Math.round(pendingPin.y * 100)}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-pink-500 ring-4 ring-white/80 shadow"
                  />
                )}
              </div>

              {pendingPin && (
                <div className="flex items-center gap-2 max-w-[320px] p-2 rounded-lg border border-pink-200 bg-pink-50/60">
                  <input
                    type="text"
                    autoFocus
                    value={pendingPinUsername}
                    onChange={(e) => setPendingPinUsername(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleConfirmPinTag();
                      } else if (e.key === "Escape") {
                        setPendingPin(null);
                      }
                    }}
                    placeholder="@username for this pin"
                    className="flex-1 px-2.5 py-1.5 bg-white border border-gray-200 rounded-md text-xs focus:outline-none focus:border-pink-500"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmPinTag}
                    className="px-2.5 py-1.5 bg-pink-600 text-white text-xs font-semibold rounded-md hover:bg-pink-700"
                  >
                    Tag
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingPin(null)}
                    className="p-1 text-gray-500 hover:text-gray-800"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Quick handle input (works for Reels, videos, or center-tagging images) */}
          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => {
                setTagInput(e.target.value);
                if (tagError) setTagError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  if (addUserTag(tagInput, canPinOnImage ? { x: 0.5, y: 0.5 } : null)) {
                    setTagInput("");
                  }
                }
              }}
              placeholder={
                canPinOnImage
                  ? "Or type @username to tag at center"
                  : "Enter public @username to tag and press Enter"
              }
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => {
                if (addUserTag(tagInput, canPinOnImage ? { x: 0.5, y: 0.5 } : null)) {
                  setTagInput("");
                }
              }}
              disabled={!tagInput.trim()}
              className="px-3 py-2 bg-gray-900 text-white text-xs font-semibold rounded-lg hover:bg-gray-800 disabled:opacity-40 transition-colors flex items-center gap-1"
            >
              <Plus size={13} />
              Tag
            </button>
          </div>

          {tagError && <p className="text-xs text-red-600">{tagError}</p>}

          {slideTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {slideTags.map((tag) => (
                <span
                  key={`${tag.mediaIndex || 0}-${tag.username}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-medium"
                >
                  @{tag.username}
                  {typeof tag.x === "number" && typeof tag.y === "number" && (
                    <span className="text-[10px] text-indigo-400">
                      ({Math.round(tag.x * 100)}%, {Math.round(tag.y * 100)}%)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag.username, tag.mediaIndex || 0)}
                    className="hover:text-indigo-900"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Location (Feed Post, Carousel & Reel — not Story) */}
      {!isStory && (
        <div className="pt-2 border-t border-gray-100 space-y-2">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <MapPin size={14} className="text-gray-500" />
              Location Tag
            </label>
            <button
              type="button"
              onClick={() => setShowLocationHint((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:text-indigo-700 font-medium"
            >
              <Info size={12} />
              How to get Location ID
            </button>
          </div>

          {showLocationHint && (
            <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-100 text-[11px] text-indigo-900 leading-relaxed">
              Meta&apos;s Instagram API requires a numeric <strong>Facebook Page ID</strong> of a place that has latitude/longitude coordinates. Open the place&apos;s Facebook Page → <em>About → Page transparency</em> to copy its Page ID, then click <strong>Save</strong> to reuse it in one click.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={locationName}
              onChange={(e) => onFieldChange("locationName", e.target.value)}
              placeholder="Label (e.g. Mumbai Studio)"
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={locationId}
                onChange={(e) => onFieldChange("locationId", e.target.value.replace(/[^\d]/g, ""))}
                placeholder="Facebook Location Page ID"
                className={`flex-1 px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 ${
                  locationIdInvalid ? "border-red-400 focus:border-red-500" : "border-gray-200 focus:border-indigo-500"
                }`}
              />
              <button
                type="button"
                onClick={handleSaveCurrentLocation}
                disabled={!LOCATION_ID_REGEX.test(locationId.trim())}
                title="Save this location for 1-click reuse"
                className="px-2.5 py-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 text-xs font-medium flex items-center gap-1"
              >
                <Bookmark size={13} />
                Save
              </button>
            </div>
          </div>

          {locationIdInvalid && (
            <p className="text-xs text-red-600">
              Location ID must be a 5–30 digit numeric Facebook Page ID.
            </p>
          )}

          {savedLocations.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-gray-400 mr-1">Saved:</span>
              {savedLocations.map((loc) => {
                const selected = locationId === loc.id;
                return (
                  <span
                    key={loc.id}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                      selected
                        ? "bg-gray-900 text-white border-gray-900"
                        : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSavedLocation(loc)}
                      className="font-medium"
                    >
                      {loc.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedLocation(loc.id)}
                      className="opacity-60 hover:opacity-100"
                      aria-label={`Delete saved location ${loc.name}`}
                    >
                      <X size={10} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Alt Text (Feed Image & Carousel image slides) */}
      {hasAnyImageSlide && (!currentSlideMedia || !currentSlideMedia.isVideo) && (
        <div className="pt-2 border-t border-gray-100">
          <div className="flex items-center justify-between mb-1">
            <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <ImageIcon size={14} className="text-gray-500" />
              Alt Text {isCarousel ? `(Slide ${activeSlide + 1})` : ""}
            </label>
            <span className="text-[11px] text-gray-400">{currentAltText.length}/1000</span>
          </div>
          <input
            type="text"
            value={currentAltText}
            onChange={(e) => handleAltTextChange(e.target.value)}
            maxLength={1000}
            placeholder="Describe your image for accessibility & Instagram search..."
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
      )}

      {/* AI Info Label ("Made with AI") — All post types */}
      <div className="pt-2 border-t border-gray-100">
        <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-gray-200 bg-gray-50/50 cursor-pointer">
          <div className="flex items-start gap-2">
            <Sparkles size={15} className="text-indigo-600 mt-0.5 shrink-0" />
            <div>
              <span className="block text-sm font-medium text-gray-800">
                Add AI Info Label (&quot;Made with AI&quot;)
              </span>
              <span className="block text-[11px] text-gray-500">
                Discloses AI-generated media via Meta&apos;s official label. Cannot be edited after publish.
              </span>
            </div>
          </div>
          <input
            type="checkbox"
            checked={isAiGenerated}
            onChange={(e) => onFieldChange("isAiGenerated", e.target.checked)}
            className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
          />
        </label>
      </div>

      {/* First Comment (Feed Post, Carousel & Reel — not Story) */}
      {!isStory && (
        <div className="pt-2 border-t border-gray-100">
          <div className="flex items-center justify-between mb-1">
            <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <MessageSquare size={14} className="text-gray-500" />
              First Comment (for hashtags)
            </label>
            <span className="text-[11px] text-emerald-600 font-medium">
              Auto-posted after publish
            </span>
          </div>
          <textarea
            value={igData?.firstComment || ""}
            onChange={(e) => onFieldChange("firstComment", e.target.value)}
            placeholder="Add hashtags or CTA as a first comment to keep your caption clean..."
            className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm resize-none placeholder:text-gray-400 transition-all"
            rows={3}
            maxLength={2200}
          />
        </div>
      )}
    </div>
  );
}
