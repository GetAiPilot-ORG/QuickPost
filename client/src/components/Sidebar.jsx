import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { CheckSquare, Settings, Plus, Check as CheckIcon } from "lucide-react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  DashboardSpeed01Icon,
  Analytics01Icon,
  Calendar03Icon,
  InstagramIcon,
  YoutubeIcon,
  FlameIcon,
  Message01Icon,
  WorkflowSquare01Icon,
  UserGroupIcon,
  UserIcon,
  Grid02Icon,
  CreditCardIcon,
  HelpCircleIcon,
  SparklesIcon,
  Logout01Icon,
  ChevronDownIcon,
  Add01Icon,
  LockKeyIcon,
} from "@hugeicons/core-free-icons";
import { useDialog } from "../context/DialogContext";
import logo from "/logo.png";
import InstagramBusinessSetupModal from "./InstagramBusinessSetupModal";
import BlueskyConnectModal from "./BlueskyConnectModal";
import PinterestConnectModal from "./PinterestConnectModal";
import LinkedInConnectModal from "./LinkedInConnectModal";
import MastodonConnectModal from "./MastodonConnectModal";
import FacebookSetupModal from "./FacebookSetupModal";
import apiClient, { buildOAuthUrl } from "../utils/apiClient";
import { startAutoDMInstagramOAuth } from "../services/autodm/supabaseClient";
import { countConnectedTargets } from "../utils/connectedAccounts";

// Helper to determine if the user is on the free plan
function isFree(plan) {
  if (!plan) return true;
  return plan.toLowerCase() === 'free';
}

const platformDetails = {
  facebook: {
    name: "Facebook",
    icon: (
      <img
        src="/icons/facebook-round-color-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  instagram: {
    name: "Instagram",
    icon: (
      <img
        src="/icons/ig-instagram-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  x: {
    name: "X",
    icon: (
      <img
        src="/icons/x-social-media-round-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  linkedin: {
    name: "LinkedIn",
    icon: (
      <img
        src="/icons/linkedin-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  youtube: {
    name: "YouTube",
    icon: (
      <img
        src="/icons/youtube-color-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  pinterest: {
    name: "Pinterest",
    icon: (
      <img
        src="/icons/pinterest-round-color-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  threads: {
    name: "Threads",
    icon: (
      <img
        src="/icons/threads-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  mastodon: {
    name: "Mastodon",
    icon: (
      <img
        src="/icons/mastodon-round-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  bluesky: {
    name: "Bluesky",
    icon: (
      <img
        src="/icons/bluesky-circle-color-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  googleBusiness: {
    name: "Google Business",
    icon: (
      <img
        src="/icons/google-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
  reddit: {
    name: "Reddit",
    icon: (
      <img
        src="/icons/reddit-icon.svg"
        style={{ width: 24, height: 24, display: "block" }}
        alt=""
      />
    ),
  },
};

const getPlatformId = (target) => {
  if (target.providerId) return target.providerId;
  if (target.id && target.id.startsWith("instagram")) return "instagram";
  return target.id;
};

/* ── tiny SVG orbital arc decoration ── */
const OrbitalArc = () => (
  <svg
    className="orbital-arc"
    style={{
      position: "absolute",
      top: 0,
      left: 0,
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      overflow: "visible",
    }}
    aria-hidden="true"
  >
    <path d="M 20 60 Q 120 20 220 80" />
  </svg>
);

function Sidebar({ onClose }) {
  const location = useLocation();
  const navigate = useNavigate();
  const selectedDashboardPlatform =
    location.pathname.startsWith("/dashboard")
      ? new URLSearchParams(location.search).get("platform")
      : null;

  const { user, connectedAccounts, refreshAccounts, logout, loading, profileLoading } = useAuth();
  const {
    workspaces,
    activeWorkspace,
    capabilities,
    ownerEntitlements,
    pendingReviewCount,
    switchWorkspace,
    createWorkspace,
  } = useWorkspace();
  const { confirm, alert } = useDialog();
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [newWorkspaceColor, setNewWorkspaceColor] = useState("#ff5600");
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [workspaceCreateError, setWorkspaceCreateError] = useState("");
  const [expandedPlatforms, setExpandedPlatforms] = useState({});
  const [showChannelsPopover, setShowChannelsPopover] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState({ top: 0, left: 0 });
  const plusButtonRef = React.useRef(null);
  const [showBusinessSetupModal, setShowBusinessSetupModal] = useState(false);
  const [showBlueskyModal, setShowBlueskyModal] = useState(false);
  const [showPinterestModal, setShowPinterestModal] = useState(false);
  const [showLinkedInModal, setShowLinkedInModal] = useState(false);
  const [showMastodonModal, setShowMastodonModal] = useState(false);
  const [showFacebookModal, setShowFacebookModal] = useState(false);
  const [connectingPlatform, setConnectingPlatform] = useState(null);
  const [disconnectingPlatform, setDisconnectingPlatform] = useState(null);
  const connectedOpen = true;
  const [autoDMOpen, setAutoDMOpen] = useState(
    location.pathname.startsWith("/dashboard/auto-dm"),
  );
  const [imgError, setImgError] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const handleLogout = async () => {
    const confirmed = await confirm("Logout", "Are you sure you want to log out?", {
      intent: "logout",
      confirmText: "Logout",
      cancelText: "Stay logged in",
    });
    if (!confirmed) return;
    logout();
    navigate("/login");
  };

  const handleConnectInstagram = () => setShowBusinessSetupModal(true);
  const handleOpenPopover = () => {
    if (plusButtonRef.current) {
      const rect = plusButtonRef.current.getBoundingClientRect();
      setPopoverCoords({
        top: rect.top - 10,
        left: rect.left + rect.width + 12,
      });
    }
    setShowChannelsPopover(true);
  };
  const handleProceedToConnect = async () => {
    setShowBusinessSetupModal(false);
    setConnectingPlatform("instagram");
    try {
      const redirectTo = await startAutoDMInstagramOAuth(window.location.origin);
      window.location.assign(redirectTo);
    } catch (error) {
      setConnectingPlatform(null);
      alert("Error", error?.message || "Failed to start Instagram login.", {
        intent: "danger",
      });
    }
  };
  const handleConnectFacebook = () => {
    const token = localStorage.getItem("quickpost_token");
    if (!token) {
      alert("Error", "Authentication token missing. Please log in again.", {
        intent: "danger",
      });
      return;
    }
    setShowFacebookModal(true);
  };
  const canConnectNewPlatform = async (platformId) => {
    const limit =
      ownerEntitlements?.limits?.social_accounts ??
      user?.entitlements?.limits?.social_accounts ??
      Infinity;
    const platformAccounts = connectedAccounts?.[`${platformId}Accounts`] || [];
    const alreadyConnected = Boolean(connectedAccounts?.[platformId]?.connected || platformAccounts.length);
    if (alreadyConnected || countConnectedTargets(connectedAccounts) < limit) return true;

    await alert(
      "Upgrade Required",
      `You have reached your limit of ${limit} social account${limit === 1 ? "" : "s"} on the ${ownerEntitlements?.plan?.name || user?.entitlements?.plan?.name || "Free"} plan. Please upgrade to connect more channels.`,
      { intent: "warning" },
    );
    return false;
  };
  const handleConnectThreads = () => {
    const token = localStorage.getItem("quickpost_token");
    if (!token) {
      alert("Error", "Authentication token missing. Please log in again.", {
        intent: "danger",
      });
      return;
    }
    canConnectNewPlatform("threads").then((allowed) => {
      if (!allowed) return;
      window.location.href = buildOAuthUrl("threads", token);
    });
  };
  const handleConnectX = () => {
    const token = localStorage.getItem("quickpost_token");
    if (!token) {
      alert("Error", "Authentication token missing. Please log in again.", {
        intent: "danger",
      });
      return;
    }
    canConnectNewPlatform("x").then((allowed) => {
      if (!allowed) return;
      setConnectingPlatform("x");
      window.location.href = buildOAuthUrl("x", token);
    });
  };
  const handleConnectReddit = () => {
    const token = localStorage.getItem("quickpost_token");
    if (!token) {
      alert("Error", "Authentication token missing. Please log in again.", {
        intent: "danger",
      });
      return;
    }
    setConnectingPlatform("reddit");
    window.location.href = buildOAuthUrl("reddit", token);
  };
  const handleConnectYouTube = () => {
    const token = localStorage.getItem("quickpost_token");
    if (!token) {
      alert("Error", "Authentication token missing. Please log in again.", {
        intent: "danger",
      });
      return;
    }
    window.location.href = buildOAuthUrl("youtube", token);
  };
  const handleConnectGoogleBusiness = () => {
    const token = localStorage.getItem("quickpost_token");
    if (!token) {
      alert("Error", "Authentication token missing. Please log in again.", {
        intent: "danger",
      });
      return;
    }
    window.location.href = buildOAuthUrl("googleBusiness", token);
  };

  const handleConnectPinterest = () => {
    const token = localStorage.getItem("quickpost_token");
    if (!token) {
      alert("Error", "Authentication token missing. Please log in again.", {
        intent: "danger",
      });
      return;
    }
    window.location.href = buildOAuthUrl("pinterest", token);
  };
  const handleDisconnect = async (platform) => {
    const message = platform === "instagram"
      ? `Are you sure you want to disconnect your ${platform} account? This will stop all scheduled posts and pause any active automations. Your automations will be restored when you reconnect.`
      : `Are you sure you want to disconnect your ${platform} account? This will stop all scheduled posts to this channel.`;
    const confirmed = await confirm(
      "Disconnect Account",
      message,
      {
        intent: "danger",
        confirmText: "Disconnect",
        cancelText: "Keep Connected",
      },
    );
    if (!confirmed) return;
    setDisconnectingPlatform(platform);
    try {
      const response = await apiClient.delete(
        `/api/auth/disconnect/${platform}`,
      );
      const data = response.data;
      if (data.success) {
        await refreshAccounts();
        alert("Success", `Successfully disconnected from ${platform}`, {
          intent: "primary",
        });
      } else {
        alert("Error", `Failed to disconnect: ${data.error}`, {
          intent: "danger",
        });
      }
    } catch (error) {
      alert("Error", "Failed to disconnect account. Please try again.", {
        intent: "danger",
      });
    } finally {
      setDisconnectingPlatform(null);
    }
  };

  const platforms = [
    {
      id: "facebook",
      name: "Facebook",
      connected: connectedAccounts.facebook?.connected,
      icon: (
        <img
          src="/icons/facebook-round-color-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: handleConnectFacebook,
      allowMultiple: true,
    },
    ...(connectedAccounts.instagramAccounts?.length > 0
      ? connectedAccounts.instagramAccounts.map(acc => ({
        id: `instagram:${acc.id}`,
        name: acc.username || "Instagram",
        connected: true,
        icon: acc.profilePicture ? (
          <img
            src={acc.profilePicture}
            style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover", display: "block" }}
            alt=""
          />
        ) : (
          <img
            src="/icons/ig-instagram-icon.svg"
            style={{ width: 22, height: 22, display: "block" }}
            alt=""
          />
        ),
        onConnect: handleConnectInstagram,
      }))
      : [
        {
          id: "instagram",
          name: "Instagram",
          connected: false,
          icon: (
            <img
              src="/icons/ig-instagram-icon.svg"
              style={{ width: 24, height: 24, display: "block" }}
              alt=""
            />
          ),
          onConnect: handleConnectInstagram,
        }
      ]),
    ...(connectedAccounts.instagramAccounts?.length > 0
      ? [
        {
          id: "instagram_connect",
          name: "Instagram",
          connected: false,
          icon: (
            <img
              src="/icons/ig-instagram-icon.svg"
              style={{ width: 24, height: 24, display: "block" }}
              alt=""
            />
          ),
          onConnect: handleConnectInstagram,
        }
      ]
      : []),
    {
      id: "x",
      name: "X",
      connected: connectedAccounts.x?.connected,
      icon: (
        <img
          src="/icons/x-social-media-round-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: () =>
        alert("Coming Soon", "X integration coming soon!", {
          intent: "warning",
        }),
      disabled: true,
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      connected: connectedAccounts.linkedin?.connected,
      icon: (
        <img
          src="/icons/linkedin-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: () => setShowLinkedInModal(true),
    },
    {
      id: "youtube",
      name: "YouTube",
      connected: connectedAccounts.youtube?.connected,
      icon: (
        <img
          src="/icons/youtube-color-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: handleConnectYouTube,
      allowMultiple: true,
    },
    {
      id: "pinterest",
      name: "Pinterest",
      connected: connectedAccounts.pinterest?.connected,
      icon: (
        <img
          src="/icons/pinterest-round-color-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: handleConnectPinterest,
    },
    {
      id: "threads",
      name: "Threads",
      connected: connectedAccounts.threads?.connected,
      icon: (
        <img
          src="/icons/threads-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: handleConnectThreads,
      allowMultiple: true,
    },
    {
      id: "mastodon",
      name: "Mastodon",
      connected: connectedAccounts.mastodon?.connected,
      icon: (
        <img
          src="/icons/mastodon-round-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: () => setShowMastodonModal(true),
    },
    {
      id: "bluesky",
      name: "Bluesky",
      connected: connectedAccounts.bluesky?.connected,
      icon: (
        <img
          src="/icons/bluesky-circle-color-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: () => setShowBlueskyModal(true),
      allowMultiple: true,
    },
    {
      id: "googleBusiness",
      name: "Google Business",
      connected: connectedAccounts.googleBusiness?.connected,
      icon: (
        <img
          src="/icons/google-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: () =>
        alert("Coming Soon", "Google Business integration coming soon!", {
          intent: "warning",
        }),
      disabled: true,
    },
    {
      id: "reddit",
      name: "Reddit",
      connected: connectedAccounts.reddit?.connected,
      icon: (
        <img
          src="/icons/reddit-icon.svg"
          style={{ width: 24, height: 24, display: "block" }}
          alt=""
        />
      ),
      onConnect: () =>
        alert("Coming Soon", "Reddit integration coming soon!", {
          intent: "warning",
        }),
      disabled: true,
    },
  ];

  const connectedTargets = platforms.flatMap((platform) => {
    if (platform.id === "instagram_connect" || !platform.connected) return [];
    const accounts = connectedAccounts[`${platform.id}Accounts`] || [];
    if (!accounts.length) return [platform];

    const platformIcon = platformDetails[platform.id]?.icon || platform.icon;

    return accounts.map((account) => ({
      ...platform,
      id: `${platform.id}:${account.id}`,
      providerId: platform.id,
      name: account.username || account.account_name || account.account_id || platform.name,
      icon: account.profilePicture ? (
        <img
          src={account.profilePicture}
          style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover", display: "block" }}
          alt=""
        />
      ) : (
        React.isValidElement(platformIcon) ? (
          React.cloneElement(platformIcon, {
            style: { width: 22, height: 22, display: "block" }
          })
        ) : (
          platformIcon
        )
      ),
    }));
  });

  const groupedConnected = React.useMemo(() => {
    const groups = {};
    connectedTargets.forEach((target) => {
      const pid = getPlatformId(target);
      if (!groups[pid]) {
        groups[pid] = [];
      }
      groups[pid].push(target);
    });
    return groups;
  }, [connectedTargets]);


  const isActive = (path) => {
    if (path === "/dashboard/auto-dm") {
      return location.pathname.startsWith("/dashboard/auto-dm");
    }
    if (path === "/dashboard") {
      return location.pathname === "/dashboard";
    }
    return location.pathname.startsWith(path);
  };

  const autoDMSubnav = [
    { to: "/dashboard/auto-dm/automations", label: "Automations", icon: <HugeiconsIcon icon={WorkflowSquare01Icon} size={14} strokeWidth={1.5} /> },
    { to: "/dashboard/auto-dm/contacts", label: "Contacts", icon: <HugeiconsIcon icon={UserGroupIcon} size={14} strokeWidth={1.5} /> },
    { to: "/dashboard/auto-dm/instagram-profile", label: "Profile", icon: <HugeiconsIcon icon={InstagramIcon} size={14} strokeWidth={1.5} /> },
  ];

  return (
    <aside
      className="qp-sidebar flex flex-col custom-scrollbar"
      style={{
        width: 240,
        height: "100%",
        background: "var(--canvas)",
        borderRight: "1px solid #d3cec6",
      }}
    >
      {/* ── Brand ── */}
      <div
        style={{
          height: 64,
          boxSizing: "border-box",
          padding: "0 20px",
          display: "flex",
          alignItems: "center",
          borderBottom: "1px solid #d3cec6",
        }}
      >
        <Link
          onClick={() => onClose && onClose()}
          to="/"
          className="flex items-center gap-3"
          style={{ textDecoration: "none" }}
        >
          <img
            src={logo}
            alt="GAP Social-pilot"
            style={{ height: 36, width: 36, objectFit: "contain" }}
          />
          <span
            style={{
              fontSize: 20,
              fontWeight: 400,
              color: "var(--ink)",
              fontFamily: "var(--font-logo)",
              letterSpacing: "normal",
              lineHeight: 0.9,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                fontFamily: "var(--font)",
                color: "var(--arc)",
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                marginBottom: 2,
              }}
            >
              GAP
            </span>
            <span
              style={{
                fontSize: 16,
                fontWeight: 600,
                fontFamily: "var(--font)",
                color: "var(--ink)",
                letterSpacing: "-0.02em",
                lineHeight: 1,
              }}
            >
              Social‑pilot
            </span>
          </span>
        </Link>
      </div>

      {/* ── Workspace Switcher ── */}
      {user && (
        <div style={{ padding: "8px 12px 6px", position: "relative" }}>
          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen((o) => !o)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "7px 10px",
              borderRadius: "var(--r-btn)",
              background: "var(--white)",
              border: "1px solid #d3cec6",
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                backgroundColor: activeWorkspace?.color || "#ff5600",
                flexShrink: 0,
              }}
            />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{
                  display: "block",
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: "var(--ink)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {activeWorkspace?.name || "Personal Workspace"}
              </span>
              {(workspaces || []).length > 1 || !activeWorkspace?.is_personal ? (
                <span
                  style={{
                    display: "block",
                    fontSize: 10,
                    color: "var(--slate)",
                    textTransform: "capitalize",
                  }}
                >
                  {capabilities?.role || "admin"} workspace
                </span>
              ) : null}
            </span>
            <HugeiconsIcon
              icon={ChevronDownIcon}
              size={14}
              strokeWidth={1.8}
              style={{
                color: "var(--slate)",
                transform: workspaceMenuOpen ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.15s",
                flexShrink: 0,
              }}
            />
          </button>

          {workspaceMenuOpen && (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 2px)",
                left: 12,
                right: 12,
                zIndex: 60,
                background: "#ffffff",
                border: "1px solid #d3cec6",
                borderRadius: 10,
                boxShadow: "0 12px 28px rgba(17,17,17,0.12)",
                padding: 6,
                display: "flex",
                flexDirection: "column",
                gap: 2,
                maxHeight: 260,
                overflowY: "auto",
              }}
            >
              {(workspaces || []).map((ws) => {
                const isSelected = ws.id === activeWorkspace?.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={async () => {
                      setWorkspaceMenuOpen(false);
                      if (!isSelected) {
                        await switchWorkspace(ws.id);
                      }
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      width: "100%",
                      padding: "7px 8px",
                      borderRadius: 7,
                      border: "none",
                      background: isSelected ? "#f5f1ec" : "transparent",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        backgroundColor: ws.color || "#ff5600",
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span
                        style={{
                          display: "block",
                          fontSize: 12,
                          fontWeight: isSelected ? 700 : 500,
                          color: "#111111",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {ws.name}
                      </span>
                      <span
                        style={{
                          display: "block",
                          fontSize: 10,
                          color: "#6f6960",
                          textTransform: "capitalize",
                        }}
                      >
                        {ws.role}
                      </span>
                    </span>
                    {isSelected && <CheckIcon size={13} color="#ff5600" />}
                  </button>
                );
              })}

              <div style={{ borderTop: "1px solid #ebe6de", marginTop: 4, paddingTop: 4, display: "flex", flexDirection: "column", gap: 2 }}>
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    navigate("/dashboard/settings");
                    if (onClose) onClose();
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    width: "100%",
                    padding: "6px 8px",
                    borderRadius: 7,
                    border: "none",
                    background: "transparent",
                    color: "#3b3732",
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <Settings size={13} />
                  <span>Workspace &amp; Team</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    setWorkspaceCreateError("");
                    setNewWorkspaceOpen(true);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    width: "100%",
                    padding: "6px 8px",
                    borderRadius: 7,
                    border: "none",
                    background: "transparent",
                    color: "#ff5600",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <Plus size={14} />
                  <span>New Workspace</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Scrollable body ── */}
      <div
        className="flex-1 overflow-y-auto custom-scrollbar"
        style={{ padding: "8px 12px 0" }}
      >
        {/* ── Primary nav ── */}
        <div style={{ marginBottom: 12 }}>
          {(capabilities?.review_only_access
            ? [
                {
                  to: "/dashboard/review",
                  label: "Review Inbox",
                  badge: pendingReviewCount > 0 ? pendingReviewCount : null,
                  icon: <CheckSquare size={18} strokeWidth={1.8} />,
                },
                {
                  to: "/dashboard/queue",
                  label: "Scheduled Queue",
                  icon: <HugeiconsIcon icon={Calendar03Icon} size={20} strokeWidth={1.8} />,
                },
              ]
            : [
                {
                  to: "/dashboard",
                  label: "Dashboard",
                  icon: <HugeiconsIcon icon={DashboardSpeed01Icon} size={20} strokeWidth={1.8} />,
                },
                {
                  to: "/dashboard/analytics",
                  label: "All Channels",
                  icon: <HugeiconsIcon icon={Analytics01Icon} size={20} strokeWidth={1.8} />,
                },
                {
                  to: "/dashboard/queue",
                  label: "Scheduled Queue",
                  badge: pendingReviewCount > 0 && activeWorkspace?.require_client_review ? pendingReviewCount : null,
                  icon: <HugeiconsIcon icon={Calendar03Icon} size={20} strokeWidth={1.8} />,
                },
                ...(capabilities?.role === "approver"
                  ? [
                      {
                        to: "/dashboard/review",
                        label: "Review Inbox",
                        badge: pendingReviewCount > 0 ? pendingReviewCount : null,
                        icon: <CheckSquare size={18} strokeWidth={1.8} />,
                      },
                    ]
                  : []),
                {
                  to: "/dashboard/instapilot",
                  label: "GAP InstaPilot",
                  icon: <HugeiconsIcon icon={InstagramIcon} size={20} strokeWidth={1.8} />,
                },
                {
                  to: "/dashboard/youtube",
                  label: "YouTube Studio",
                  icon: <HugeiconsIcon icon={YoutubeIcon} size={20} strokeWidth={1.8} />,
                },
                {
                  to: "/dashboard/trends",
                  label: "Trend Feed",
                  icon: <HugeiconsIcon icon={FlameIcon} size={20} strokeWidth={1.8} />,
                },
                {
                  to: "/dashboard/inbox",
                  label: "Social Inbox",
                  icon: <HugeiconsIcon icon={Message01Icon} size={20} strokeWidth={1.8} />,
                },
                {
                  to: "/dashboard/auto-dm",
                  label: "GAP AutoDM",
                  icon: <HugeiconsIcon icon={WorkflowSquare01Icon} size={20} strokeWidth={1.8} />,
                },
              ]
          ).map(({ to, label, icon, badge }) => {
            const active = isActive(to);
            const isLocked = false;
            const isAutoDM = to === "/dashboard/auto-dm";

            const content = (
              <>
                <span
                  style={{
                    width: 22,
                    height: 22,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    color: "currentColor",
                  }}
                >
                  {icon}
                </span>
                <span style={{ flex: 1 }}>{label}</span>
                {badge ? (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: "#ff5600",
                      color: "#ffffff",
                    }}
                  >
                    {badge}
                  </span>
                ) : null}
                {isLocked && <HugeiconsIcon icon={LockKeyIcon} size={14} strokeWidth={1.5} style={{ opacity: 0.5 }} />}
              </>
            );

            const style = {
              display: "flex",
              alignItems: "center",
              gap: 9,
              padding: "6px 10px",
              borderRadius: "var(--r-btn)",
              marginBottom: 1,
              background: active ? "var(--ink)" : "transparent",
              color: active
                ? "var(--canvas)"
                : isLocked
                  ? "var(--dust)"
                  : "var(--slate)",
              fontWeight: 500,
              fontSize: 14,
              textDecoration: "none",
              transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
              opacity: isLocked ? 0.6 : 1,
              cursor: isLocked ? "not-allowed" : "pointer",
            };

            if (isLocked) {
              return (
                <div
                  className={`qp-sidebar-nav-item${active ? " is-active" : ""}`}
                  key={to}
                  style={style}
                  onClick={() =>
                    alert("Please upgrade your plan to access this feature.")
                  }
                >
                  {content}
                </div>
              );
            }

            return (
              <React.Fragment key={to}>
                {isAutoDM ? (
                  <div
                    className={`qp-sidebar-nav-item${active ? " is-active" : ""}`}
                    style={{
                      ...style,
                      padding: 0,
                      overflow: "hidden",
                    }}
                  >
                    <Link
                      to={to}
                      onClick={() => {
                        setAutoDMOpen(true);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        minWidth: 0,
                        flex: 1,
                        padding: "6px 0 6px 10px",
                        color: "inherit",
                        textDecoration: "none",
                      }}
                    >
                      {content}
                    </Link>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setAutoDMOpen((open) => {
                          const nextOpen = !open;
                          return nextOpen;
                        });
                      }}
                      aria-label={autoDMOpen ? "Collapse GAP AutoDM menu" : "Expand GAP AutoDM menu"}
                      aria-expanded={autoDMOpen}
                      className="sidebar-parent-toggle"
                    >
                      <HugeiconsIcon
                        icon={ChevronDownIcon}
                        size={14}
                        strokeWidth={1.5}
                        style={{
                          transform: autoDMOpen ? "rotate(180deg)" : "rotate(0deg)",
                          transition: "transform 0.2s",
                        }}
                      />
                    </button>
                  </div>
                ) : (
                  <Link
                    onClick={() => {
                      if (onClose) onClose();
                      const mainEl = document.getElementById("main-content");
                      if (mainEl) {
                        mainEl.scrollTop = 0;
                        if (typeof mainEl.scrollTo === "function") {
                          try {
                            mainEl.scrollTo({ top: 0, left: 0, behavior: "instant" });
                          } catch (e) {
                            mainEl.scrollTop = 0;
                          }
                        }
                      }
                      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
                    }}
                    to={to}
                    className={`qp-sidebar-nav-item${active ? " is-active" : ""}`}
                    style={style}
                    onMouseEnter={(e) => {
                      if (!active) {
                        e.currentTarget.style.background = "rgba(20,20,19,0.05)";
                        e.currentTarget.style.color = "var(--ink)";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!active) {
                        e.currentTarget.style.background = "transparent";
                        e.currentTarget.style.color = "var(--slate)";
                      }
                    }}
                  >
                    {content}
                  </Link>
                )}

                {isAutoDM && autoDMOpen && (
                  <div className="sidebar-subnav">
                    {autoDMSubnav.map((item) => {
                      const itemActive = item.exact
                        ? location.pathname === item.to
                        : location.pathname.startsWith(item.to);

                      return (
                        <Link
                          onClick={() => onClose && onClose()}
                          key={item.to}
                          to={item.to}
                          className={`sidebar-subnav-link${itemActive ? " active" : ""}`}
                        >
                          {item.icon}
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* ── Connected platforms ── */}
        {!capabilities?.review_only_access && (
        <div style={{ marginTop: 8 }}>
          {(() => {
            const connectedPlatforms = connectedTargets;
            const visibleIcons = connectedPlatforms.slice(0, 3);
            const extraCount = Math.max(0, connectedPlatforms.length - 3);

            return (
              <div
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  padding: "8px 12px",
                  borderRadius: "var(--r-btn)",
                  background: "var(--side-surface)",
                  border: "1px solid var(--side-hairline)",
                  marginBottom: 8,
                }}
              >
                <span
                  style={{ fontSize: 13, fontWeight: 600, color: "var(--side-ink)", marginLeft: 4 }}
                >
                  Connected
                </span>
                <div
                  style={{
                    marginLeft: "auto",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  {capabilities?.can_connect && (
                  <button
                    ref={plusButtonRef}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenPopover();
                    }}
                    title="Connect channels"
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      background: "rgba(20, 20, 19, 0.05)",
                      border: "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      transition: "background 0.2s",
                      marginRight: 2,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "rgba(20, 20, 19, 0.12)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "rgba(20, 20, 19, 0.05)";
                    }}
                  >
                    <HugeiconsIcon icon={Add01Icon} size={12} strokeWidth={2} style={{ color: "var(--side-ink)" }} />
                  </button>
                  )}
                  {connectedPlatforms.length > 0 && (
                    <div
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: "50%",
                        background: "var(--side-fin)",
                        color: "white",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    >
                      {connectedPlatforms.length}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          <AnimatePresence>
            {connectedOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: "easeInOut" }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  overflow: "hidden",
                }}
              >
                {Object.entries(groupedConnected).map(([platformId, targets]) => {
                  const details = platformDetails[platformId] || {
                    name: platformId.charAt(0).toUpperCase() + platformId.slice(1),
                    icon: <Share2 size={16} />,
                  };
                  const isExpanded = expandedPlatforms[platformId] !== false; // default to expanded/true

                  // Check if any target in this platform is selected
                  const isAnySelected = targets.some((target) => {
                    const dashboardPlatform = target.id;
                    return (
                      (selectedDashboardPlatform === platformId ||
                        selectedDashboardPlatform === dashboardPlatform) &&
                      location.pathname.startsWith("/dashboard/analytics")
                    );
                  });

                  return (
                    <div key={platformId} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      {/* Parent platform item */}
                      <div
                        onClick={() => {
                          setExpandedPlatforms((prev) => ({
                            ...prev,
                            [platformId]: prev[platformId] === false ? true : false,
                          }));
                          navigate(`/dashboard/analytics?platform=${platformId}`);
                        }}
                        className={`qp-sidebar-connected-parent-item ${isAnySelected ? "qp-sidebar-connected-parent-item-active" : ""}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "6px 10px",
                          borderRadius: "var(--r-btn)",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <div
                          style={{
                            position: "relative",
                            flexShrink: 0,
                            width: 24,
                            height: 24,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {details.icon}
                        </div>

                        <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 6 }}>
                          <span
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: "var(--side-ink)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {details.name}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: "var(--side-muted)",
                              background: "var(--side-surface-2)",
                              padding: "1px 6px",
                              borderRadius: "10px",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {targets.length}
                          </span>
                        </div>

                        <HugeiconsIcon
                          icon={ChevronDownIcon}
                          size={14}
                          strokeWidth={1.5}
                          style={{
                            color: "var(--side-muted)",
                            transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                            transition: "transform 0.2s",
                          }}
                        />
                      </div>

                      {/* Children list */}
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2, ease: "easeInOut" }}
                            className="qp-sidebar-connected-children"
                          >
                            {targets.map((target) => {
                              const dashboardPlatform = target.id;
                              const isSelected =
                                selectedDashboardPlatform === dashboardPlatform &&
                                location.pathname.startsWith("/dashboard/analytics");
                              return (
                                <div
                                  key={target.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(`/dashboard/analytics?platform=${dashboardPlatform}`);
                                  }}
                                  className="qp-sidebar-connected-item group"
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 8,
                                    padding: "6px 8px",
                                    borderRadius: "8px",
                                    cursor: "pointer",
                                    transition: "background 0.15s",
                                    background: isSelected
                                      ? "var(--side-surface-2)"
                                      : "transparent",
                                  }}
                                >
                                  <div
                                    style={{
                                      position: "relative",
                                      flexShrink: 0,
                                      width: 22,
                                      height: 22,
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: 22,
                                        height: 22,
                                        borderRadius: "50%",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        overflow: "hidden",
                                      }}
                                    >
                                      {target.icon}
                                    </div>
                                    <span
                                      style={{
                                        position: "absolute",
                                        bottom: -1,
                                        right: -1,
                                        width: 7,
                                        height: 7,
                                        background: "#22c55e",
                                        borderRadius: "50%",
                                        border: "1.5px solid var(--canvas, #f5f1ec)",
                                      }}
                                    />
                                  </div>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div
                                      style={{
                                        fontSize: 12,
                                        fontWeight: 500,
                                        color: "var(--side-ink)",
                                        lineHeight: 1.2,
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {connectedAccounts[target.id]?.username ||
                                        target.name}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 9,
                                        color: "var(--side-muted)",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      Active
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        )}
      </div>

      {/* ── Footer ── */}
      <div
        className="qp-sidebar-footer"
        style={{
          padding: "10px",
          borderTop: "1px solid rgba(20,20,19,0.08)",
        }}
      >
        {loading || profileLoading ? (
          <div className="qp-sidebar-account-details-skeleton">
            <div className="qp-sidebar-skeleton-avatar qp-shimmer-loading" />
            <div className="qp-sidebar-skeleton-text-group">
              <div className="qp-sidebar-skeleton-line name qp-shimmer-loading" />
              <div className="qp-sidebar-skeleton-line sub qp-shimmer-loading" />
            </div>
            <div className="qp-sidebar-skeleton-pill qp-shimmer-loading" />
          </div>
        ) : user ? (
          <div className={`qp-sidebar-account-details ${accountMenuOpen ? "is-open" : ""}`}>
            <button
              type="button"
              className="qp-sidebar-account-summary"
              aria-expanded={accountMenuOpen}
              onClick={() => setAccountMenuOpen((open) => !open)}
            >
              <div
                className="qp-sidebar-account-avatar"
                style={{
                  background:
                    user.picture && !imgError ? "transparent" : "var(--ink)",
                  color: "var(--canvas)",
                }}
              >
                {user.picture && !imgError ? (
                  <img
                    src={user.picture}
                    alt=""
                    onError={() => setImgError(true)}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  (user.name || user.email || "U")[0].toUpperCase()
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {(() => {
                  const effectivePlanId = ownerEntitlements?.plan?.id || user.plan || "free";
                  const effectivePlanLabel = ownerEntitlements?.plan?.name || user.plan || "Free";
                  return (
                    <>
                      <div className="qp-sidebar-account-name" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {activeWorkspace && !activeWorkspace.is_personal
                            ? user.name || user.email || "Team Member"
                            : user.organization_name || user.name || "My Organization"}
                        </span>
                        <span className={`qp-sidebar-plan-pill ${isFree(effectivePlanId) ? "is-free" : "is-pro"}`}>
                          {effectivePlanLabel}
                        </span>
                      </div>
                      <div className="qp-sidebar-account-subtitle" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {capabilities?.review_only_access
                          ? `${capabilities.role} access`
                          : `${effectivePlanLabel} plan - ${countConnectedTargets(connectedAccounts)} channels`}
                      </div>
                    </>
                  );
                })()}
              </div>
              <HugeiconsIcon icon={ChevronDownIcon} size={14} strokeWidth={1.5} className="qp-sidebar-account-chevron" />
            </button>
            <div className="qp-sidebar-account-panel">
              <div className="qp-sidebar-account-menu">
                {[
                  { to: "/dashboard/profile", label: "Profile", icon: <HugeiconsIcon icon={UserIcon} size={15} strokeWidth={1.5} /> },
                  ...(capabilities?.can_manage_workspace
                    ? [{ to: "/dashboard/settings", label: "Workspace & Team", icon: <Settings size={15} strokeWidth={1.6} /> }]
                    : []),
                  ...(capabilities?.can_connect
                    ? [{ to: "/dashboard", label: "Channels", icon: <HugeiconsIcon icon={Grid02Icon} size={15} strokeWidth={1.5} /> }]
                    : []),
                  ...(capabilities?.can_manage_workspace
                    ? [{ to: "/dashboard/billing", label: "Plans and Billing", icon: <HugeiconsIcon icon={CreditCardIcon} size={15} strokeWidth={1.5} /> }]
                    : []),
                ].map((item) => (
                  <Link
                    onClick={() => onClose && onClose()}
                    key={item.to}
                    to={item.to}
                    className="qp-sidebar-account-link"
                  >
                    {item.icon}
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</span>
                  </Link>
                ))}
                <a
                  href="mailto:support@gapsocialpilot.com"
                  className="qp-sidebar-account-link"
                >
                  <HugeiconsIcon icon={HelpCircleIcon} size={15} strokeWidth={1.5} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Help & Support</span>
                </a>
                {capabilities?.can_manage_workspace && isFree(ownerEntitlements?.plan?.id || user?.plan) && (
                  <button
                    type="button"
                    onClick={() => { navigate("/dashboard/billing"); onClose && onClose(); }}
                    className="qp-sidebar-account-upgrade"
                  >
                    <HugeiconsIcon icon={SparklesIcon} size={15} strokeWidth={1.5} />
                    Upgrade plan
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="qp-sidebar-account-link qp-sidebar-account-logout"
                >
                  <HugeiconsIcon icon={Logout01Icon} size={15} strokeWidth={1.5} />
                  Log out
                </button>
              </div>
            </div>
          </div>
        ) : null}

      </div>

      {/* ── Connection Modals ── */}
      {createPortal(
        <>
          <InstagramBusinessSetupModal
            isOpen={showBusinessSetupModal}
            onClose={() => setShowBusinessSetupModal(false)}
            onProceed={handleProceedToConnect}
          />
          <BlueskyConnectModal
            isOpen={showBlueskyModal}
            onClose={() => setShowBlueskyModal(false)}
            onSuccess={refreshAccounts}
          />
          <PinterestConnectModal
            isOpen={showPinterestModal}
            onClose={() => setShowPinterestModal(false)}
            onSuccess={refreshAccounts}
          />
          <LinkedInConnectModal
            isOpen={showLinkedInModal}
            onClose={() => setShowLinkedInModal(false)}
            onSuccess={refreshAccounts}
          />
          <MastodonConnectModal
            isOpen={showMastodonModal}
            onClose={() => setShowMastodonModal(false)}
            onSuccess={refreshAccounts}
          />
          <FacebookSetupModal
            isOpen={showFacebookModal}
            onClose={() => setShowFacebookModal(false)}
            onProceed={() => {
              setShowFacebookModal(false);
              const token = localStorage.getItem("quickpost_token");
              if (!token) return;
              window.location.href = buildOAuthUrl("facebook", token);
            }}
          />

          {newWorkspaceOpen && (
            <div
              onClick={() => !creatingWorkspace && setNewWorkspaceOpen(false)}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 9999,
                background: "rgba(17,17,17,0.5)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 16,
              }}
            >
              <form
                onClick={(e) => e.stopPropagation()}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newWorkspaceName.trim()) return;
                  setCreatingWorkspace(true);
                  setWorkspaceCreateError("");
                  try {
                    await createWorkspace({
                      name: newWorkspaceName.trim(),
                      color: newWorkspaceColor,
                      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
                    });
                    setNewWorkspaceName("");
                    setNewWorkspaceOpen(false);
                  } catch (err) {
                    setWorkspaceCreateError(
                      err?.response?.data?.message ||
                        err?.response?.data?.error ||
                        "Could not create workspace"
                    );
                  } finally {
                    setCreatingWorkspace(false);
                  }
                }}
                style={{
                  width: "100%",
                  maxWidth: 400,
                  background: "#ffffff",
                  borderRadius: 16,
                  border: "1px solid #d3cec6",
                  padding: 24,
                  boxShadow: "0 20px 50px rgba(0,0,0,0.18)",
                }}
              >
                <h3 style={{ fontSize: 16, fontWeight: 700, color: "#111111", margin: 0 }}>
                  Create Client Workspace
                </h3>
                <p style={{ fontSize: 12, color: "#6f6960", margin: "4px 0 16px" }}>
                  Isolate channels, schedule queue, analytics, inbox, and team roles per brand.
                </p>

                {workspaceCreateError && (
                  <div style={{ marginBottom: 12, padding: "8px 10px", borderRadius: 8, background: "#fef2f2", color: "#b91c1c", fontSize: 12 }}>
                    {workspaceCreateError}
                  </div>
                )}

                <label style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Workspace Name
                </label>
                <input
                  type="text"
                  required
                  value={newWorkspaceName}
                  onChange={(e) => setNewWorkspaceName(e.target.value)}
                  placeholder="Acme Client Brand"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: "1px solid #d3cec6",
                    fontSize: 13,
                    marginBottom: 14,
                  }}
                />

                <label style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Accent Color
                </label>
                <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
                  {["#ff5600", "#111111", "#2563eb", "#059669", "#7c3aed", "#db2777"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewWorkspaceColor(c)}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        backgroundColor: c,
                        border: newWorkspaceColor === c ? "2px solid #111111" : "2px solid transparent",
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    type="button"
                    disabled={creatingWorkspace}
                    onClick={() => setNewWorkspaceOpen(false)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 10,
                      border: "1px solid #d3cec6",
                      background: "#ffffff",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingWorkspace}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 10,
                      border: "none",
                      background: "#111111",
                      color: "#ffffff",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {creatingWorkspace ? "Creating..." : "Create Workspace"}
                  </button>
                </div>
              </form>
            </div>
          )}

          <AnimatePresence>
            {showChannelsPopover && (
              <>
                {/* Popover overlay background click handler */}
                <div
                  onClick={() => setShowChannelsPopover(false)}
                  style={{
                    position: "fixed",
                    top: 0,
                    left: 0,
                    width: "100vw",
                    height: "100vh",
                    zIndex: 9998,
                    background: "transparent",
                  }}
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, x: -10 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.95, x: -10 }}
                  transition={{ duration: 0.15, ease: "easeOut" }}
                  style={{
                    position: "fixed",
                    top: popoverCoords.top,
                    left: popoverCoords.left,
                    zIndex: 9999,
                    width: 260,
                    background: "rgba(255, 255, 255, 0.85)",
                    backdropFilter: "blur(16px)",
                    WebkitBackdropFilter: "blur(16px)",
                    border: "1px solid var(--side-hairline)",
                    borderRadius: "12px",
                    padding: "16px",
                    boxShadow: "0 10px 30px -5px rgba(0, 0, 0, 0.08), 0 8px 12px -6px rgba(0, 0, 0, 0.04)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--side-ink)" }}>
                      Connect Channels
                    </div>
                    <div style={{ fontSize: 11, color: "var(--side-muted)", marginTop: 2 }}>
                      Select a platform to link your account.
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(4, 1fr)",
                      gap: 8,
                    }}
                  >
                    {platforms
                      .filter((p) => !p.connected || p.allowMultiple)
                      .map((platform) => (
                        <button
                          className="qp-sidebar-channel-button"
                          key={platform.id}
                          onClick={(e) => {
                            setShowChannelsPopover(false);
                            const limit = user?.entitlements?.limits?.social_accounts || 1;
                            const connectedCount = countConnectedTargets(connectedAccounts);
                            if (connectedCount >= limit) {
                              e.preventDefault();
                              alert("Upgrade Required", `You have reached your limit of ${limit} social account${limit === 1 ? '' : 's'} on the ${user?.entitlements?.plan?.name || 'Free'} plan. Please upgrade to connect more channels.`, { intent: "warning" });
                              return;
                            }
                            platform.onConnect();
                          }}
                          title={`Connect ${platform.name}`}
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: "var(--r-btn)",
                            background: "var(--side-surface)",
                            border: "1px dashed rgba(20,20,19,0.2)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            transition: "all 0.2s",
                            opacity: platform.disabled ? 0.4 : 1,
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = "var(--side-ink)";
                            e.currentTarget.style.background = "var(--side-surface-2)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = "rgba(20,20,19,0.2)";
                            e.currentTarget.style.background = "var(--side-surface)";
                          }}
                        >
                          <div
                            style={{
                              transition: "all 0.2s",
                              transform: "scale(1)",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.transform = "scale(1.1)";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.transform = "scale(1)";
                            }}
                          >
                            {platform.icon}
                          </div>
                        </button>
                      ))}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </>,
        document.body,
      )}
    </aside>
  );
}

export default Sidebar;
