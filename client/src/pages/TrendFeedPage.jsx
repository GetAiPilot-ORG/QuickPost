import { useSearchParams } from "react-router-dom";
import { ScheduledMediaGallery } from "../components/ScheduledMedia";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Flame,
  Search,
  RefreshCw,
  Trash2,
  Bookmark,
  BookmarkCheck,
  Send,
  SlidersHorizontal,
  ExternalLink,
  Play,
  Video,
  Newspaper,
  TrendingUp,
  Image as ImageIcon,
  MessageSquare,
  Copy,
  Check,
  CheckCircle2,
  X,
  Globe,
  Layers,
  FileText,
  ListOrdered,
  Lightbulb,
  Volume2,
  VolumeX,
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  Eye,
  Heart,
  Share2,
  Zap,
  Sparkles,
  Repeat2,
  History,
  Bot,
  Code2,
  Rocket,
  Cpu,
  ShieldCheck,
  Command,
  Coins,
  Building2,
  LineChart,
  Home,
  ShoppingBag,
  Users,
  Briefcase,
  BarChart3,
  Clapperboard,
  Palette,
  Camera,
  Compass,
  Type,
  Film,
  Dumbbell,
  Activity,
  HeartHandshake,
  Utensils,
  Dna,
  CheckSquare,
  Brain,
  BookOpen,
  Droplets,
  Plane,
  Palmtree,
  ChefHat,
  Coffee,
  Shirt,
  Leaf,
  Hammer,
  Gamepad2,
  Gamepad,
  Tv2,
  Laugh,
  Music,
  Headphones,
  Mic,
  Car,
  Bike,
  Scroll,
  PawPrint,
  Trees,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import apiClient from "../utils/apiClient";
import ComposerModal from "../components/ComposerModal";
import { getDirectVideoUrl, getBestTrendMediaUrls } from "../utils/trendMedia";
import {
  STARTER_TOPIC_IDS,
  TOPIC_META,
  insertRelatedTopicsInGrid,
  buildInitialVisibleTopicIds,
} from "../utils/trendTopicSuggestions";

const PAGE_SIZE = 24;
const MAX_SEEN_IDS = 180;

const SKELETON_HEIGHTS = [
  "h-64 sm:h-72",
  "h-76 sm:h-84",
  "h-56 sm:h-64",
  "h-80 sm:h-92",
  "h-68 sm:h-76",
  "h-60 sm:h-68",
];

function useFeedColumns() {
  const [colCount, setColCount] = useState(() => {
    if (typeof window === "undefined") return 3;
    const w = window.innerWidth;
    if (w < 640) return 1;
    if (w < 1024) return 2;
    if (w < 1440) return 3;
    return 4;
  });

  useEffect(() => {
    const onResize = () => {
      const w = window.innerWidth;
      const next = w < 640 ? 1 : w < 1024 ? 2 : w < 1440 ? 3 : 4;
      setColCount(next);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return colCount;
}

const FORMAT_TABS = [
  { id: "all", label: "All Trends" },
  { id: "shorts", label: "YouTube Shorts", iconSvg: "/icons/youtube-color-icon.svg" },
  { id: "pinterest", label: "Pinterest", iconSvg: "/icons/pinterest-round-color-icon.svg" },
  { id: "videos", label: "Reels & Videos", icon: Video },
  { id: "visuals", label: "Visuals & Photos", icon: ImageIcon },
  { id: "news", label: "News & Stories", icon: Newspaper },
  { id: "searches", label: "Search Trends", icon: TrendingUp },
];

const NICHE_PILLS = [
  { id: "all", label: "All Topics", emoji: "✨" },
  { id: "tech_ai", label: "AI & Tech", emoji: "🤖" },
  { id: "business_finance", label: "Business & Wealth", emoji: "📈" },
  { id: "marketing_creators", label: "Creator Economy", emoji: "📱" },
  { id: "entertainment", label: "Entertainment", emoji: "🍿" },
  { id: "health_fitness", label: "Health & Fitness", emoji: "🏋️" },
  { id: "design_art", label: "Design & Art", emoji: "🎨" },
  { id: "gaming", label: "Gaming", emoji: "🎮" },
  { id: "science_space", label: "Science & Space", emoji: "🚀" },
];

const REGION_OPTIONS = [
  { code: "IN", label: "India", flag: "🇮🇳" },
  { code: "US", label: "United States", flag: "🇺🇸" },
  { code: "GLOBAL", label: "Global", flag: "🌐" },
  { code: "GB", label: "United Kingdom", flag: "🇬🇧" },
  { code: "CA", label: "Canada", flag: "🇨🇦" },
  { code: "AU", label: "Australia", flag: "🇦🇺" },
];

const TREND_INTEREST_TOPICS = [
  // 1. Tech & AI
  { id: "ai_chatgpt", label: "AI & ChatGPT", icon: Bot, emoji: "🤖", category: "Tech & AI", keywords: "ai, chatgpt, llm, artificial intelligence, claude, midjourney, prompt, openai, generative ai" },
  { id: "tech_gadgets", label: "Tech & Gadgets", icon: Zap, emoji: "⚡", category: "Tech & AI", keywords: "tech, gadgets, apple, smartphone, setup, hardware, devices, desk setup" },
  { id: "coding_dev", label: "Coding & Dev", icon: Code2, emoji: "💻", category: "Tech & AI", keywords: "coding, programmer, developer, software, web development, python, javascript, code, github" },
  { id: "science_space", label: "Future & Space", icon: Rocket, emoji: "🚀", category: "Tech & AI", keywords: "science, future, space, astrophysics, robotics, astronomy, nasa, spacex" },
  { id: "robotics_hardware", label: "Robotics & Hardware", icon: Cpu, emoji: "🦾", category: "Tech & AI", keywords: "robotics, hardware, engineering, arduino, raspberry pi, drones, automation, sensors" },
  { id: "cybersecurity_privacy", label: "Cyber & Security", icon: ShieldCheck, emoji: "🛡️", category: "Tech & AI", keywords: "cybersecurity, hacking, security, privacy, encryption, infosec, ethical hacking, malware" },
  { id: "apple_ecosystem", label: "Apple Ecosystem", icon: Command, emoji: "🍎", category: "Tech & AI", keywords: "apple, iphone, macbook, ios, ipad, apple watch, macos, airpods, tim cook" },
  { id: "crypto_bitcoin", label: "Crypto & Bitcoin", icon: Coins, emoji: "🪙", category: "Tech & AI", keywords: "crypto, bitcoin, ethereum, blockchain, web3, solana, crypto news, defi" },

  // 2. Business & Wealth
  { id: "startups_saas", label: "Startups & SaaS", icon: Building2, emoji: "🏢", category: "Business & Wealth", keywords: "startups, saas, founder, indie hacker, entrepreneurship, building in public, business" },
  { id: "marketing_growth", label: "Marketing & Growth", icon: TrendingUp, emoji: "📈", category: "Business & Wealth", keywords: "marketing, growth, seo, copywriting, sales, advertising, branding, funnel, viral growth" },
  { id: "finance_stocks", label: "Investing & Stocks", icon: LineChart, emoji: "💵", category: "Business & Wealth", keywords: "investing, stocks, wealth, portfolio, passive income, market, etf, finance, dividends" },
  { id: "real_estate", label: "Real Estate & Homes", icon: Home, emoji: "🏠", category: "Business & Wealth", keywords: "real estate, property, housing, architecture, rental properties, real estate investing, mortgage" },
  { id: "ecommerce_dropship", label: "E-Commerce & Brands", icon: ShoppingBag, emoji: "🛍️", category: "Business & Wealth", keywords: "ecommerce, shopify, amazon fba, dropshipping, direct to consumer, retail, store" },
  { id: "creator_economy", label: "Creator Economy", icon: Users, emoji: "📱", category: "Business & Wealth", keywords: "creator, monetization, youtube growth, hooks, editing, viral, content creator, sponsorships" },
  { id: "side_hustles", label: "Side Hustles & Wealth", icon: Briefcase, emoji: "💼", category: "Business & Wealth", keywords: "side hustle, passive income, make money online, freelancing, solopreneur, work from home" },
  { id: "business_strategy", label: "Business Strategy", icon: BarChart3, emoji: "📊", category: "Business & Wealth", keywords: "business strategy, economics, case studies, corporate, management, venture capital, market analysis" },

  // 3. Creative & Media
  { id: "reels_video", label: "Reels & Short Video", icon: Video, emoji: "🎥", category: "Creative & Media", keywords: "video editing, reels, tiktok, capcut, cinematography, shortform, broll, viral video" },
  { id: "video_editing_vfx", label: "Video Editing & VFX", icon: Clapperboard, emoji: "🎬", category: "Creative & Media", keywords: "premiere pro, after effects, davinci resolve, vfx, color grading, sound design, transitions" },
  { id: "design_3d", label: "Design & 3D Art", icon: Palette, emoji: "🎨", category: "Creative & Media", keywords: "design, ui, ux, 3d, blender, graphic design, animation, typography, aesthetic, figma" },
  { id: "photography_gear", label: "Photo & Cameras", icon: Camera, emoji: "📸", category: "Creative & Media", keywords: "photography, camera, lighting, portraits, aesthetic, photo, cinematic photo, sony, canon" },
  { id: "architecture_interiors", label: "Interior & Architecture", icon: Compass, emoji: "🏛️", category: "Creative & Media", keywords: "architecture, interior design, home decor, modern home, minimal living, aesthetic room" },
  { id: "typography_branding", label: "Branding & Logos", icon: Type, emoji: "✒️", category: "Creative & Media", keywords: "branding, logos, typography, visual identity, poster design, aesthetic fonts, creative director" },
  { id: "animation_motion", label: "Motion & Animation", icon: Sparkles, emoji: "✨", category: "Creative & Media", keywords: "animation, motion graphics, 2d animation, stop motion, anime aesthetic, cgi, motion design" },
  { id: "filmmaking_cinema", label: "Filmmaking & Directing", icon: Film, emoji: "🎞️", category: "Creative & Media", keywords: "filmmaking, director, cinematography, indie film, screenwriting, camera gear, movie scenes" },

  // 4. Lifestyle & Health
  { id: "fitness_gym", label: "Fitness & Gym", icon: Dumbbell, emoji: "🏋️", category: "Lifestyle & Health", keywords: "fitness, gym, workout, muscle, bodybuilding, health, training, nutrition, lifting" },
  { id: "running_cardio", label: "Running & Cardio", icon: Activity, emoji: "🏃", category: "Lifestyle & Health", keywords: "running, marathon, sprint, cardio, endurance, trail running, athletics, runner" },
  { id: "yoga_mindfulness", label: "Yoga & Mindfulness", icon: HeartHandshake, emoji: "🧘", category: "Lifestyle & Health", keywords: "yoga, meditation, mindfulness, breathing, flexibility, calm, mental health, zen" },
  { id: "nutrition_mealprep", label: "Nutrition & Diet", icon: Utensils, emoji: "🥗", category: "Lifestyle & Health", keywords: "nutrition, healthy food, meal prep, high protein, clean eating, diet, macros, vitamins" },
  { id: "biohacking_sleep", label: "Biohacking & Sleep", icon: Dna, emoji: "🧬", category: "Lifestyle & Health", keywords: "biohacking, sleep optimization, longevity, recovery, cold plunge, sauna, circadian rhythm" },
  { id: "productivity_habits", label: "Productivity & Focus", icon: CheckSquare, emoji: "💡", category: "Lifestyle & Health", keywords: "productivity, habits, focus, notion, daily routine, systems, deep work, time management" },
  { id: "mindset_selfhelp", label: "Mindset & Motivation", icon: Brain, emoji: "🧠", category: "Lifestyle & Health", keywords: "motivation, discipline, psychology, mindset, self improvement, stoicism, mental toughness" },
  { id: "books_learning", label: "Books & Knowledge", icon: BookOpen, emoji: "📚", category: "Lifestyle & Health", keywords: "books, reading, non fiction, book recommendations, learning, philosophy, summary" },
  { id: "skincare_beauty", label: "Skincare & Self-Care", icon: Droplets, emoji: "✨", category: "Lifestyle & Health", keywords: "skincare, beauty, grooming, morning routine, dermatologists, glow, self care" },

  // 5. Travel, Food & Style
  { id: "travel_nomad", label: "Travel & Nomad", icon: Plane, emoji: "✈️", category: "Travel & Culture", keywords: "travel, nomad, adventure, explore, destinations, vacation, digital nomad, wanderlust" },
  { id: "luxury_hiddenplaces", label: "Luxury Escapes", icon: Palmtree, emoji: "🏝️", category: "Travel & Culture", keywords: "luxury travel, hidden gems, resorts, islands, hotels, first class, scenic views" },
  { id: "food_cooking", label: "Food & Recipes", icon: ChefHat, emoji: "🍔", category: "Travel & Culture", keywords: "food, cooking, recipes, street food, baking, chef, restaurant, meal prep, gourmet" },
  { id: "coffee_drinks", label: "Specialty Coffee", icon: Coffee, emoji: "☕", category: "Travel & Culture", keywords: "coffee, espresso, latte art, cafe, barista, pour over, cocktails, matchalatte" },
  { id: "fashion_style", label: "Fashion & Streetwear", icon: Shirt, emoji: "👟", category: "Travel & Culture", keywords: "fashion, streetwear, outfits, styling, sneakers, luxury, drip, lookbook" },
  { id: "sneakerhead_drops", label: "Sneakers & Kicks", icon: Flame, emoji: "🔥", category: "Travel & Culture", keywords: "sneakers, sneakerhead, jordan, nike, yeezy, kicks, unboxing, sneaker collection" },
  { id: "gardening_plants", label: "Plants & Gardening", icon: Leaf, emoji: "🌿", category: "Travel & Culture", keywords: "gardening, house plants, urban garden, botany, nature, plant care, balcony garden" },
  { id: "diy_crafting", label: "DIY & Woodworking", icon: Hammer, emoji: "🔨", category: "Travel & Culture", keywords: "diy, woodworking, carpentry, crafting, handmade, restoration, maker, workshop" },

  // 6. Entertainment & Pop
  { id: "gaming_stream", label: "Gaming & Esports", icon: Gamepad2, emoji: "🎮", category: "Entertainment", keywords: "gaming, gta, playstation, twitch, steam, esports, xbox, pc gaming, gameplay" },
  { id: "retro_nintendo", label: "Retro & Nintendo", icon: Gamepad, emoji: "👾", category: "Entertainment", keywords: "retro gaming, nintendo, zelda, pokemon, mario, game boy, arcade, nostalgic gaming" },
  { id: "cinema_movies", label: "Cinema & TV Shows", icon: Film, emoji: "🍿", category: "Entertainment", keywords: "movies, cinema, trailer, series, netflix, hollywood, film, box office, actors" },
  { id: "anime_manga", label: "Anime & Manga", icon: Tv2, emoji: "⛩️", category: "Entertainment", keywords: "anime, manga, animation, japan, otaku, cosplay, shonen, studio ghibli" },
  { id: "comedy_memes", label: "Comedy & Memes", icon: Laugh, emoji: "😂", category: "Entertainment", keywords: "comedy, memes, jokes, funny, skits, relatable, humor, viral jokes, laugh" },
  { id: "music_audio", label: "Music & Viral Audio", icon: Music, emoji: "🎵", category: "Entertainment", keywords: "music, beats, trending audio, sound, artists, live music, new album, concert" },
  { id: "hiphop_beats", label: "Hip Hop & Beatmaking", icon: Headphones, emoji: "🎧", category: "Entertainment", keywords: "hip hop, rap, beatmaker, fl studio, producer, instrumentals, trap, sampling" },
  { id: "podcasts_talks", label: "Podcasts & Interviews", icon: Mic, emoji: "🎙️", category: "Entertainment", keywords: "podcasts, interview, conversation, longform, creator talks, speech, discussion" },
  { id: "cars_supercars", label: "Supercars & Racing", icon: Car, emoji: "🏎️", category: "Entertainment", keywords: "cars, supercars, automotive, racing, f1, vehicles, tuning, ferrari, porsche" },
  { id: "motorcycles_biker", label: "Motorcycles & Moto", icon: Bike, emoji: "🏍️", category: "Entertainment", keywords: "motorcycles, biker, moto, cafe racer, harley, ducati, superbike, riding" },
  { id: "history_lore", label: "History & Lore", icon: Scroll, emoji: "📜", category: "Entertainment", keywords: "history, ancient history, mythology, warfare, historical facts, deep lore, empires" },
  { id: "pets_cuteanimals", label: "Cute Pets & Animals", icon: PawPrint, emoji: "🐾", category: "Entertainment", keywords: "pets, dogs, cats, puppies, kittens, cute animals, wildlife, pet memes" },
  { id: "nature_exploration", label: "Nature & Wildlife", icon: Trees, emoji: "🌲", category: "Entertainment", keywords: "nature, wildlife, ocean, deep sea, national parks, animals, documentary, planet" },
];

function emptyProfile() {
  return { work: "", interests: "", goal: "" };
}

function detectFormatFromGoal(goal) {
  if (!goal) return null;
  const lower = String(goal).toLowerCase().trim();
  if (lower.includes("short") || lower.includes("reel") || lower.includes("tiktok") || lower.includes("clip")) {
    return "shorts";
  }
  if (lower.includes("video") || lower.includes("youtube") || lower.includes("film")) {
    return "videos";
  }
  if (
    lower.includes("photo") ||
    lower.includes("visual") ||
    lower.includes("image") ||
    lower.includes("carousel") ||
    lower.includes("picture") ||
    lower.includes("pin")
  ) {
    return "visuals";
  }
  if (lower.includes("news") || lower.includes("story") || lower.includes("article") || lower.includes("thread")) {
    return "news";
  }
  return null;
}

function sanitizeRecentSearches(searches) {
  if (!Array.isArray(searches)) return [];
  const cleaned = searches
    .map((s) => String(s || "").trim().replace(/^#/, ""))
    .filter((s) => s.length >= 2);

  const result = [];
  for (const term of cleaned) {
    const lower = term.toLowerCase();
    // Drop if another term in the list is a fuller version of this term (e.g. totalga when total gaming exists)
    const isFragment = cleaned.some((other) => {
      const otherLower = other.toLowerCase();
      if (otherLower === lower) return false;
      const lowerNorm = lower.replace(/[^a-z0-9]/g, "");
      const otherNorm = otherLower.replace(/[^a-z0-9]/g, "");
      if (otherNorm.length > lowerNorm.length && otherNorm.startsWith(lowerNorm)) return true;
      if (otherLower.length > lower.length && otherLower.startsWith(lower)) return true;
      if (otherLower.length > lower.length && otherLower.includes(lower) && lower.length <= 4) return true;
      if (
        otherLower.length > lower.length &&
        lower.length >= 4 &&
        otherLower.startsWith(lower.slice(0, 4)) &&
        otherLower.length - lower.length <= 4
      ) {
        return true;
      }
      return false;
    });

    if (!isFragment && !result.some((x) => x.toLowerCase() === lower)) {
      result.push(term);
    }
  }
  return result.slice(0, 10);
}

function sanitizeSavedInterests(str) {
  if (!str || typeof str !== "string") return "";
  return str.trim();
}

function addTermToInterestsString(existingInterestsStr, newTerm) {
  const cleanTerm = String(newTerm || "").trim().replace(/^#/, "");
  if (!cleanTerm || cleanTerm.length < 2) return existingInterestsStr || "";

  const cleanLower = cleanTerm.toLowerCase();
  const list = typeof existingInterestsStr === "string"
    ? existingInterestsStr.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  // Remove duplicate or prefix fragments of the same term (e.g. "spiderma", "sp", "spidrm" when "spiderman" is added)
  const filtered = list.filter((item) => {
    const itemLower = item.toLowerCase();
    if (itemLower === cleanLower) return false;
    if (cleanLower.startsWith(itemLower)) return false;
    if (cleanLower.length > itemLower.length && cleanLower.includes(itemLower) && itemLower.length <= 4) return false;
    if (
      cleanLower.length > itemLower.length &&
      itemLower.length >= 4 &&
      cleanLower.startsWith(itemLower.slice(0, 4)) &&
      cleanLower.length - itemLower.length <= 3
    ) {
      return false;
    }
    return true;
  });

  return [cleanTerm, ...filtered].join(", ");
}

export function getClientPostKey(post) {
  if (!post) return "";
  if (post.video_id) {
    return `yt_${post.video_id}`;
  }
  const ytMatch = String(post.source_url || post.embed_html || "").match(
    /(?:shorts\/|v=|embed\/|youtu\.be\/)([\w-]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    return `yt_${ytMatch[1]}`;
  }
  const pinMatch = String(post.source_url || "").match(/pin\/([\w-]+)/i);
  if (pinMatch && pinMatch[1]) {
    return `pin_${pinMatch[1]}`;
  }
  const pxMatch = String(post.source_url || "").match(/video[s]?\/(\d+)/i);
  if (pxMatch && pxMatch[1]) {
    return `px_${pxMatch[1]}`;
  }
  if (post.source_url) {
    const cleanUrl = post.source_url.split("?")[0].replace(/\/+$/, "").toLowerCase();
    if (cleanUrl.length > 10) return cleanUrl;
  }
  if (post.title) {
    const cleanTitle = post.title.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    if (cleanTitle.length > 6) {
      return `${post.source_platform || "p"}_${cleanTitle.slice(0, 40)}`;
    }
  }
  return String(post.id || "");
}

export function dedupeClientPosts(posts) {
  if (!Array.isArray(posts)) return [];
  const seenIds = new Set();
  const seenKeys = new Set();
  const result = [];
  for (const post of posts) {
    if (!post) continue;
    const id = post.id ? String(post.id) : null;
    const cKey = getClientPostKey(post);
    if (id && seenIds.has(id)) continue;
    if (cKey && seenKeys.has(cKey)) continue;
    if (id) seenIds.add(id);
    if (cKey) seenKeys.add(cKey);
    result.push(post);
  }
  return result;
}

function getHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "source";
  }
}

function formatCompactNumber(num) {
  if (num === null || num === undefined || num === "") return null;
  const n = typeof num === "string" ? parseFloat(num.replace(/[^0-9.]/g, "")) : Number(num);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return n.toLocaleString();
}

function formatTimeAgo(value) {
  if (!value) return "Live";
  try {
    const date = new Date(value);
    const now = new Date();
    const diffHours = Math.round((now - date) / (1000 * 60 * 60));
    if (diffHours < 1) return "Just now";
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.round(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  } catch {
    return "Trending";
  }
}

function getYouTubeVideoId(post) {
  if (!post) return null;
  if ((post.source_platform === "youtube" || post.target_platform === "youtube") && post.video_id && post.video_id.length === 11) {
    return post.video_id;
  }
  const candidates = [post.video_id, post.source_url, post.embed_html, post.id];
  for (const value of candidates) {
    if (!value || typeof value !== "string") continue;
    try {
      const match = value.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/i);
      if (match?.[1]) return match[1];
    } catch {
      // ignore
    }
  }
  return null;
}

function getBestMediaUrl(post) {
  if (!post) return null;
  const videoId = getYouTubeVideoId(post);
  const urls = getBestTrendMediaUrls(post, videoId);
  return urls[0] || null;
}

function getBestMediaUrls(post) {
  if (!post) return [];
  const videoId = getYouTubeVideoId(post);
  return getBestTrendMediaUrls(post, videoId);
}

function getPlatformMeta(platform) {
  const p = String(platform || "").toLowerCase();
  switch (p) {
    case "youtube":
      return {
        name: "YouTube",
        iconSvg: "/icons/youtube-color-icon.svg",
        color: "text-red-600",
      };
    case "pinterest":
      return {
        name: "Pinterest",
        iconSvg: "/icons/pinterest-round-color-icon.svg",
        color: "text-rose-600",
      };
    case "instagram":
      return {
        name: "Instagram",
        iconSvg: "/icons/ig-instagram-icon.svg",
        color: "text-pink-600",
      };
    case "reddit":
      return {
        name: "Reddit",
        iconSvg: "/icons/reddit-icon.svg",
        color: "text-orange-600",
      };
    case "google_trends":
      return {
        name: "Google Trends",
        iconSvg: "/icons/google-icon.svg",
        color: "text-blue-600",
      };
    case "pexels":
      return {
        name: "Pexels",
        iconSvg: null,
        fallbackIcon: Video,
        color: "text-emerald-600",
      };
    case "unsplash":
      return {
        name: "Unsplash",
        iconSvg: null,
        fallbackIcon: ImageIcon,
        color: "text-neutral-900 dark:text-neutral-100",
      };
    case "news":
      return {
        name: "News",
        iconSvg: null,
        fallbackIcon: Newspaper,
        color: "text-amber-600",
      };
    case "socialpilot":
      return {
        name: "GAP Social-pilot",
        iconSvg: "/logo.png",
        fallbackIcon: Flame,
        color: "text-amber-500",
      };
    default:
      return {
        name: platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : "Trend",
        iconSvg: null,
        fallbackIcon: Flame,
        color: "text-neutral-700",
      };
  }
}

// -----------------------------------------------------------------------------
// REDESIGNED TREND CARD (Pinterest Style: Image-First, Exact Natural Proportions, Zero Cropping)
// -----------------------------------------------------------------------------
let youtubePreconnectInjected = false;
function ensureYouTubePreconnect() {
  if (youtubePreconnectInjected || typeof document === "undefined") return;
  youtubePreconnectInjected = true;
  ["https://www.youtube.com", "https://i.ytimg.com", "https://www.google.com"].forEach((href) => {
    if (!document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
      const link = document.createElement("link");
      link.rel = "preconnect";
      link.href = href;
      document.head.appendChild(link);
    }
  });
}

function TrendCard({ post, onUseIdea, onRemix, onCompose, onSave, isSaved, onOpenDetails }) {
  const [isHovered, setIsHovered] = useState(false);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [ytPlaying, setYtPlaying] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [mediaBoxSize, setMediaBoxSize] = useState({ w: 260, h: 450 });
  const cardRef = useRef(null);
  const mediaBoxRef = useRef(null);
  const videoRef = useRef(null);
  const iframeRef = useRef(null);
  const isHoveredRef = useRef(false);
  const ytFallbackTimerRef = useRef(null);
  const ytCleanTimerRef = useRef(null);
  const ytCleanRef = useRef(false);
  const ytHasPlayedRef = useRef(false);
  const ytLoopLockRef = useRef(0);

  const videoId = (post.source_platform === "youtube" || post.target_platform === "youtube") ? getYouTubeVideoId(post) : null;
  const isPexels = post.source_platform === "pexels" && Boolean(post.video_url);
  const directVideoUrl = post.video_url || (post.media_type === "video" ? post.media_urls?.[0] : null);
  const hasDirectVideo = Boolean(directVideoUrl);
  const isVideo = isPexels || hasDirectVideo || Boolean(videoId);
  const isYouTubeShort = (post.source_platform === "youtube" || post.target_platform === "youtube") && (post.content_type === "short" || post.source_url?.includes("/shorts/") || post.is_short);
  const isReel = isYouTubeShort || post.content_type === "short" || post.source_url?.includes("/shorts/") || post.media_type === "video" || isPexels;
  const effectivePlatform = post.target_platform || (post.source_platform === "socialpilot"
    ? (post.creator?.startsWith("@") ? "instagram" : "socialpilot")
    : post.source_platform);
  const platformMeta = getPlatformMeta(effectivePlatform);

  // Engagement stats
  const views = formatCompactNumber(post.metrics?.viewCount ?? post.metrics?.views);
  const likes = formatCompactNumber(post.metrics?.likeCount ?? post.metrics?.likes);
  const comments = formatCompactNumber(post.metrics?.commentCount ?? post.metrics?.comments ?? post.metrics?.replies);
  const saves = formatCompactNumber(post.metrics?.saveCount ?? post.metrics?.saves);
  const reposts = formatCompactNumber(post.metrics?.repostCount ?? post.metrics?.reposts);
  const searchVolume = post.metrics?.searchVolume || post.metrics?.formattedTraffic;
  const rank = post.metrics?.rank;

  const sendYouTubeCommand = useCallback((func, args = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: "command", func, args }), "*");
    } catch { }
  }, []);

  // Pre-warm nearby video cards well before hover so YouTube's initial HUD fades out cleanly before display
  useEffect(() => {
    if (!isVideo) return;
    ensureYouTubePreconnect();
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsNearViewport(entry.isIntersecting);
        if (entry.isIntersecting && mediaBoxRef.current) {
          const rect = mediaBoxRef.current.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            setMediaBoxSize({ w: rect.width, h: rect.height });
          }
        }
        if (!entry.isIntersecting && !isHoveredRef.current) {
          if (ytFallbackTimerRef.current) {
            clearTimeout(ytFallbackTimerRef.current);
            ytFallbackTimerRef.current = null;
          }
          if (ytCleanTimerRef.current) {
            clearTimeout(ytCleanTimerRef.current);
            ytCleanTimerRef.current = null;
          }
          ytCleanRef.current = false;
          ytHasPlayedRef.current = false;
          setYtPlaying(false);
        }
      },
      { rootMargin: "1000px 0px", threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isVideo]);

  // Keep player hidden behind thumbnail until YouTube's ~5s startup || HUD finishes fading, and loop via seekTo-only before end
  useEffect(() => {
    if (!videoId || (!isNearViewport && !isHovered)) return;
    const onMessage = (event) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        const info = data?.info;
        if (
          typeof info?.duration === "number" &&
          typeof info?.currentTime === "number" &&
          info.duration > 2 &&
          info.currentTime >= info.duration - 0.45 &&
          Date.now() - ytLoopLockRef.current > 1500
        ) {
          ytLoopLockRef.current = Date.now();
          sendYouTubeCommand("seekTo", [0, true]);
        }

        const playerState =
          data?.event === "onStateChange"
            ? data.info
            : info?.playerState;
        if (typeof playerState === "number") {
          if (playerState === 1) {
            ytHasPlayedRef.current = true;
            if (ytFallbackTimerRef.current) {
              clearTimeout(ytFallbackTimerRef.current);
              ytFallbackTimerRef.current = null;
            }
            if (ytCleanRef.current) {
              setYtPlaying(true);
            } else if (!ytCleanTimerRef.current) {
              ytCleanTimerRef.current = setTimeout(() => {
                ytCleanTimerRef.current = null;
                ytCleanRef.current = true;
                setYtPlaying(true);
              }, 5000);
            }
          } else if (playerState === 0) {
            if (ytCleanTimerRef.current) {
              clearTimeout(ytCleanTimerRef.current);
              ytCleanTimerRef.current = null;
            }
            ytCleanRef.current = false;
            setYtPlaying(false);
            sendYouTubeCommand("seekTo", [0, true]);
            sendYouTubeCommand("playVideo");
          } else if (playerState === 2 || playerState === -1) {
            if (ytCleanTimerRef.current) {
              clearTimeout(ytCleanTimerRef.current);
              ytCleanTimerRef.current = null;
            }
            ytCleanRef.current = false;
            setYtPlaying(false);
          }
        }
      } catch { }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [videoId, isNearViewport, isHovered, sendYouTubeCommand]);

  useEffect(() => () => {
    if (ytFallbackTimerRef.current) clearTimeout(ytFallbackTimerRef.current);
    if (ytCleanTimerRef.current) clearTimeout(ytCleanTimerRef.current);
  }, []);

  const handleCardMouseEnter = () => {
    isHoveredRef.current = true;
    setIsHovered(true);
    if (mediaBoxRef.current) {
      const r = mediaBoxRef.current.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setMediaBoxSize((prev) =>
          Math.abs(prev.w - r.width) > 2 || Math.abs(prev.h - r.height) > 2
            ? { w: r.width, h: r.height }
            : prev
        );
      }
    }
    if ((isPexels || hasDirectVideo) && videoRef.current) {
      videoRef.current.muted = true;
      videoRef.current.play().catch(() => { });
    }
  };

  const handleCardMouseLeave = () => {
    isHoveredRef.current = false;
    setIsHovered(false);
    if ((isPexels || hasDirectVideo) && videoRef.current) {
      videoRef.current.pause();
      videoRef.current.muted = true;
    }
  };

  // Keep HTML5 video state synced if mounted/updated after hover
  useEffect(() => {
    if ((!isPexels && !hasDirectVideo) || !videoRef.current) return;
    if (isHovered) {
      videoRef.current.muted = true;
      videoRef.current.play().catch(() => { });
    } else {
      videoRef.current.pause();
      videoRef.current.muted = true;
    }
  }, [isHovered, isPexels, hasDirectVideo]);

  const handleShare = (e) => {
    e.stopPropagation();
    const url = post.source_url || window.location.href;
    if (navigator.share) {
      navigator.share({ title: post.title, url }).catch(() => { });
    } else {
      navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard!");
    }
  };

  const handleOpenSource = (e) => {
    e.stopPropagation();
    if (post.source_url) {
      window.open(post.source_url, "_blank", "noopener,noreferrer");
    }
  };

  const ytThumb = videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null;
  const isVideoMedia = post.media_type === "video" || hasDirectVideo || (typeof post.media_urls?.[0] === "string" && (post.media_urls[0].includes("/video/upload/") || post.media_urls[0].endsWith(".mp4")));
  const autoVideoThumb = isVideoMedia && typeof post.media_urls?.[0] === "string" ? post.media_urls[0].replace(/\.[^/.]+$/, ".jpg") : null;
  const initialMedia = post.thumbnail_url || ytThumb || autoVideoThumb || post.full_image_url;
  const [imgSrc, setImgSrc] = useState(initialMedia);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImgSrc(post.thumbnail_url || ytThumb || autoVideoThumb || post.full_image_url);
    setImageFailed(false);
  }, [post.thumbnail_url, ytThumb, autoVideoThumb, post.full_image_url]);

  const handleImageError = () => {
    // If highRes 736x failed, try fallback to 564x or 236x or post.thumbnail_url
    if (imgSrc && imgSrc.includes("/736x/")) {
      setImgSrc(imgSrc.replace(/\/736x\//, "/564x/"));
      return;
    }
    if (imgSrc && imgSrc.includes("/564x/")) {
      setImgSrc(imgSrc.replace(/\/564x\//, "/236x/"));
      return;
    }
    if (post.thumbnail_url && imgSrc !== post.thumbnail_url) {
      setImgSrc(post.thumbnail_url);
      return;
    }
    setImageFailed(true);
  };

  const hasMedia = Boolean(imgSrc || isPexels || hasDirectVideo || videoId);
  const ytScale = 0.56;
  const ytHeightPx = Math.max(Math.round(mediaBoxSize.h / 0.5), mediaBoxSize.h > mediaBoxSize.w ? 920 : 360);
  // True 16:9 desktop embed width prevents YouTube from switching to narrow/Shorts touch overlay
  const ytWidthPx = Math.max(Math.round(mediaBoxSize.w / 0.5), Math.round(ytHeightPx * 1.78));

  return (
    <article
      ref={cardRef}
      className="group relative flex flex-col w-full rounded-2xl bg-white dark:bg-[#161B22] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:shadow-[0_12px_28px_rgba(0,0,0,0.08)] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.4)] transition-all duration-200 overflow-hidden"
      onMouseEnter={handleCardMouseEnter}
      onMouseLeave={handleCardMouseLeave}
    >
      {/* 1. MEDIA PREVIEW (Pinterest style: Top of card, Exact Natural Size, Zero Cropping) */}
      {hasMedia ? (
        <div
          ref={mediaBoxRef}
          className="relative w-full bg-neutral-100 dark:bg-neutral-900 cursor-pointer overflow-hidden"
          onClick={() => onOpenDetails(post)}
        >
          {isPexels || hasDirectVideo ? (
            <video
              ref={videoRef}
              src={isPexels ? post.video_url : directVideoUrl}
              poster={imgSrc}
              muted
              playsInline
              loop
              preload={isNearViewport || isHovered ? "auto" : "metadata"}
              className="w-full h-auto block max-h-[750px] object-cover transition-transform duration-300 group-hover:scale-[1.01]"
            />
          ) : !imageFailed && imgSrc ? (
            <img
              src={imgSrc}
              alt={post.title || ""}
              loading="lazy"
              onLoad={() => {
                const r = mediaBoxRef.current?.getBoundingClientRect();
                if (r && r.width > 0 && r.height > 0) {
                  setMediaBoxSize((prev) =>
                    Math.abs(prev.w - r.width) > 2 || Math.abs(prev.h - r.height) > 2
                      ? { w: r.width, h: r.height }
                      : prev
                  );
                }
              }}
              onError={handleImageError}
              className="w-full h-auto max-h-[650px] object-cover block transition-transform duration-300 group-hover:scale-[1.01]"
            />
          ) : (
            /* Elegant Pinterest-style media placeholder if image URL is unreachable */
            <div className="w-full min-h-[200px] flex flex-col items-center justify-center p-6 bg-gradient-to-br from-neutral-100 to-neutral-200/70 dark:from-neutral-900 dark:to-neutral-800 text-neutral-400">
              {platformMeta.iconSvg ? (
                <img src={platformMeta.iconSvg} alt="" className="w-8 h-8 object-contain mb-2 opacity-50" />
              ) : (
                <Sparkles size={24} className="mb-2 opacity-50 text-amber-500" />
              )}
              <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                {platformMeta.name} Inspiration
              </span>
            </div>
          )}

          {/* Pre-warmed muted YouTube / YouTube Shorts player (auto-plays silently in viewport; reveals only after YouTube's startup || HUD fades) */}
          {videoId && (isNearViewport || isHovered) && !isPexels && !hasDirectVideo && (
            <iframe
              ref={iframeRef}
              src={`https://www.youtube.com/embed/${videoId}?enablejsapi=1&autoplay=1&mute=1&controls=0&fs=0&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3&cc_load_policy=0&disablekb=1${
                typeof window !== "undefined" && window.location?.origin
                  ? `&origin=${encodeURIComponent(window.location.origin)}`
                  : ""
              }`}
              title={post.title || "Video preview"}
              allow="autoplay; encrypted-media; picture-in-picture"
              onLoad={() => {
                try {
                  iframeRef.current?.contentWindow?.postMessage(
                    JSON.stringify({ event: "listening", id: videoId }),
                    "*"
                  );
                } catch { }
                if (ytFallbackTimerRef.current) clearTimeout(ytFallbackTimerRef.current);
                ytFallbackTimerRef.current = setTimeout(() => {
                  if (!ytHasPlayedRef.current) {
                    ytCleanRef.current = true;
                    setYtPlaying(true);
                  }
                }, 6500);
              }}
              style={{
                width: `${ytWidthPx}px`,
                height: `${ytHeightPx}px`,
                top: "50%",
                left: "50%",
                transform: `translate(-50%, -50%) scale(${ytScale})`,
                transformOrigin: "center center",
              }}
              className={`absolute border-0 pointer-events-none transition-opacity duration-150 ${
                isHovered && ytPlaying ? "opacity-100" : "opacity-0"
              }`}
            />
          )}

          {/* Hide all overlays/icons/controls when hovering a video card so only clean video plays */}
          {!isVideo && (
            <>
              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none" />

              {/* Top-Right: Quick Save / Bookmark Button */}
              <div className="absolute top-2.5 right-2.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSave(post);
                  }}
                  className={`h-8 px-3 rounded-full text-xs font-bold shadow-md backdrop-blur-md transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer ${isSaved
                    ? "bg-amber-500 text-white hover:bg-amber-600"
                    : "bg-white/95 hover:bg-white text-neutral-900 hover:text-black dark:bg-neutral-900/90 dark:hover:bg-neutral-900 dark:text-white"
                    }`}
                  title={isSaved ? "Saved to Inspiration Board" : "Bookmark idea"}
                >
                  {isSaved ? (
                    <>
                      <BookmarkCheck size={13} className="fill-current text-white" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Bookmark size={13} />
                      <span>Save</span>
                    </>
                  )}
                </button>
              </div>

              {/* Top-Left: Platform Tag (Discrete Pill on Hover) */}
              <div className="absolute top-2.5 left-2.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                <div className="h-7 px-2.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[11px] font-medium flex items-center gap-1.5 shadow-sm pointer-events-none">
                  {platformMeta.iconSvg ? (
                    <img src={platformMeta.iconSvg} alt="" className="w-3.5 h-3.5 object-contain" />
                  ) : null}
                  <span>{platformMeta.name}</span>
                </div>
              </div>

              {/* Bottom-Right: External Link Button */}
              {post.source_url && (
                <div className="absolute bottom-2.5 right-2.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                  <button
                    type="button"
                    onClick={handleOpenSource}
                    className="p-2 rounded-full bg-white/95 hover:bg-white text-neutral-900 dark:bg-neutral-900/90 dark:hover:bg-neutral-900 dark:text-white shadow-md backdrop-blur-md transition-all active:scale-95 cursor-pointer"
                    title={`Open on ${getHost(post.source_url)}`}
                  >
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              )}
            </>
          )}

          {/* Static Video Type Chip (hidden on hover so only clean video plays) */}
          {!isHovered && (isYouTubeShort ? (
            <div className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-red-600/90 backdrop-blur-md text-white text-[10px] font-semibold flex items-center gap-1 shadow-sm pointer-events-none">
              <img src="/icons/youtube-color-icon.svg" alt="" className="w-3 h-3 object-contain" />
              <span>YouTube Short</span>
            </div>
          ) : isVideo && (
            <div className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-white text-[10px] font-medium flex items-center gap-1 shadow-sm pointer-events-none">
              <Play size={9} className="fill-current text-white" />
              <span>{isReel ? "Short / Reel" : "Video"}</span>
            </div>
          ))}
        </div>
      ) : post.source_platform === "google_trends" ? (
        /* Google Trends Search Surge */
        <div
          onClick={() => onOpenDetails(post)}
          className="w-full p-4 sm:p-5 bg-gradient-to-br from-neutral-900 via-neutral-950 to-neutral-900 text-white flex flex-col justify-between min-h-[160px] cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-neutral-200">
              <Flame size={12} className="text-amber-400 fill-current" />
              <span>Search Surge</span>
            </span>
            {rank && (
              <span className="text-[11px] font-bold text-neutral-400">
                #{rank} Rising
              </span>
            )}
          </div>
          <div className="my-auto py-2">
            <h3 className="text-base sm:text-lg font-bold leading-snug text-white line-clamp-2">
              {post.title}
            </h3>
            {searchVolume && (
              <p className="text-xs text-amber-300 font-semibold mt-1">
                {searchVolume} searches
              </p>
            )}
          </div>
          {post.related_queries?.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-hidden">
              {post.related_queries.slice(0, 3).map((q, i) => (
                <span
                  key={i}
                  className="text-[10px] px-2 py-0.5 rounded-md bg-white/10 text-neutral-300 truncate"
                >
                  #{q}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* 2. CARD BODY: Compact Title, Creator Info, Stats & Actions */}
      <div className="px-2.5 py-2 sm:px-3 sm:py-2.5 flex flex-col gap-1.5">
        <div>
          {post.matched_topic && post.matched_topic !== "Community Spark" && (
            <div className="flex items-center gap-1 mb-0.5 text-[10px] sm:text-[11px] font-semibold text-sky-600 dark:text-sky-400 leading-none">
              <span className="text-[11px]">{post.topic_emoji || "✨"}</span>
              <span className="truncate">{post.matched_topic}</span>
            </div>
          )}
          <h3
            onClick={() => onOpenDetails(post)}
            className="text-xs sm:text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 leading-snug line-clamp-2 cursor-pointer hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
          >
            {post.title || post.caption || "Trending post"}
          </h3>
        </div>

        {/* Creator Info & Minimal Metrics */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="w-4 h-4 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 overflow-hidden">
              {platformMeta.iconSvg ? (
                <img src={platformMeta.iconSvg} alt={platformMeta.name} className="w-3 h-3 object-contain" />
              ) : platformMeta.fallbackIcon ? (
                <platformMeta.fallbackIcon size={11} className={platformMeta.color} />
              ) : (
                <span className="text-[8px] font-bold text-neutral-600 dark:text-neutral-400">
                  {(post.creator || post.source_platform)?.[0]?.toUpperCase()}
                </span>
              )}
            </div>

            <span className="text-[10px] sm:text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate max-w-[130px]">
              {post.creator || platformMeta.name}
            </span>
          </div>

          {/* Minimal Engagement Metrics */}
          <div className="flex items-center gap-2 text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 flex-shrink-0">
            {views && (
              <span className="inline-flex items-center gap-0.5 text-neutral-700 dark:text-neutral-200" title={`${views} views`}>
                <Eye size={11} className="text-neutral-400" />
                <span>{views}</span>
              </span>
            )}
            {likes && (
              <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-bold" title={`${likes} likes`}>
                <Heart size={10} className="fill-current text-rose-500" />
                <span>{likes}</span>
              </span>
            )}
            {saves && !likes && (
              <span className="inline-flex items-center gap-0.5 text-rose-500 font-semibold" title={`${saves} saves`}>
                <Bookmark size={10} className="fill-current" />
                <span>{saves}</span>
              </span>
            )}
          </div>
        </div>

        {/* 3. ACTIONS ROW: Compact "Use Idea" & Quick Utilities */}
        <div className="pt-1.5 mt-0.5 border-t border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => onUseIdea(post)}
            className="flex-1 h-7 px-2 rounded-md bg-neutral-950 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100 text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
          >
            <Zap size={11} className="text-amber-400 fill-amber-400" />
            <span>Use Idea</span>
          </button>

          {/* Quick AI Remix */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemix(post);
            }}
            className="w-7 h-7 rounded-md border border-black/[0.07] dark:border-white/[0.08] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 inline-flex items-center justify-center transition-colors cursor-pointer"
            title="Remix with AI"
          >
            <Lightbulb size={12} />
          </button>

          {/* Quick Compose */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCompose(post);
            }}
            className="w-7 h-7 rounded-md border border-black/[0.07] dark:border-white/[0.08] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 inline-flex items-center justify-center transition-colors cursor-pointer"
            title="Open in Composer"
          >
            <Send size={12} />
          </button>

          {/* Mobile Bookmark fallback (when hover not available) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSave(post);
            }}
            className={`sm:hidden w-7 h-7 rounded-md border border-black/[0.07] dark:border-white/[0.08] inline-flex items-center justify-center transition-colors cursor-pointer ${isSaved
              ? "text-amber-500 bg-amber-500/10 border-amber-500/30"
              : "text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
            title={isSaved ? "Saved" : "Save"}
          >
            {isSaved ? <BookmarkCheck size={12} className="fill-current text-amber-500" /> : <Bookmark size={12} />}
          </button>
        </div>
      </div>
    </article>
  );
}

// -----------------------------------------------------------------------------
// REFINED TREND-DETAILS BOTTOM SHEET (Mobile-First Sheet / Desktop Modal)
// -----------------------------------------------------------------------------
function TrendDetailsBottomSheet({ isOpen, onClose, post, onRemix, onCompose, onSave, isSaved }) {
  if (!isOpen || !post) return null;

  const isYouTubeShort =
    (post.source_platform === "youtube" || post.target_platform === "youtube") &&
    (post.content_type === "short" || post.source_url?.includes("/shorts/") || post.is_short);
  const videoId =
    post.source_platform === "youtube" || post.target_platform === "youtube"
      ? getYouTubeVideoId(post)
      : null;
  const directVideoUrl = getDirectVideoUrl(post);
  const mediaUrl = directVideoUrl || post.full_image_url || post.thumbnail_url;
  const isSilentPexelsVideo = post.source_platform === "pexels" && Boolean(directVideoUrl);
  const effectivePlatform = post.source_platform === "socialpilot"
    ? (post.target_platform || (post.creator?.startsWith("@") ? "instagram" : "socialpilot"))
    : post.source_platform;
  const platformMeta = getPlatformMeta(effectivePlatform);
  const views = formatCompactNumber(post.metrics?.viewCount ?? post.metrics?.views);
  const likes = formatCompactNumber(post.metrics?.likeCount ?? post.metrics?.likes);
  const comments = formatCompactNumber(post.metrics?.commentCount ?? post.metrics?.comments ?? post.metrics?.replies);
  const saves = formatCompactNumber(post.metrics?.saveCount ?? post.metrics?.saves);
  const reposts = formatCompactNumber(post.metrics?.repostCount ?? post.metrics?.reposts);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        {/* Bottom Sheet on Mobile / Modal on Desktop */}
        <motion.div
          initial={{ y: "100%", opacity: 0.8 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "100%", opacity: 0 }}
          transition={{ type: "spring", damping: 28, stiffness: 280 }}
          className="relative w-full sm:max-w-3xl max-h-[92vh] sm:max-h-[85vh] bg-white dark:bg-[#161B22] rounded-t-3xl sm:rounded-2xl border border-black/[0.08] dark:border-white/[0.08] shadow-2xl flex flex-col z-10 overflow-hidden text-neutral-900 dark:text-neutral-100"
        >
          {/* Mobile Drag Handle */}
          <div className="sm:hidden w-full pt-3 pb-1 flex justify-center cursor-grab">
            <div className="w-10 h-1 rounded-full bg-neutral-300 dark:bg-neutral-700" />
          </div>

          {/* Header */}
          <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center overflow-hidden">
                {platformMeta.iconSvg ? (
                  <img src={platformMeta.iconSvg} alt="" className="w-4 h-4 object-contain" />
                ) : (
                  <Flame size={13} className="text-amber-500" />
                )}
              </div>
              <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                {post.creator || platformMeta.name}
              </span>
              <span className="text-neutral-300 dark:text-neutral-600">•</span>
              <span className="text-xs text-neutral-400 dark:text-neutral-500">
                {formatTimeAgo(post.published_at || post.ingested_at)}
              </span>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
            {/* Player / Preview (Clean, Hugging Image with Zero Dark Letterboxing) */}
            {isYouTubeShort && videoId ? (
              <div className="w-full flex flex-col items-center justify-center py-1">
                <div className="w-full max-w-[340px] aspect-[9/16] rounded-2xl overflow-hidden bg-black shadow-2xl relative border border-white/10">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&loop=1&playlist=${videoId}&rel=0&modestbranding=1`}
                    title={post.title || "YouTube Short Preview"}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <a
                    href={post.source_url || `https://www.youtube.com/shorts/${videoId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-all shadow-md active:scale-95"
                  >
                    <Play size={12} className="fill-current text-white" />
                    <span>Watch on YouTube Shorts ↗</span>
                  </a>
                </div>
              </div>
            ) : videoId ? (
              <div className="w-full rounded-2xl overflow-hidden bg-neutral-950 aspect-video shadow-sm">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1`}
                  title={post.title || "YouTube Preview"}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : directVideoUrl ? (
              <div className="flex flex-col items-center justify-center w-full py-1 gap-2">
                <div className="relative inline-block max-w-full rounded-2xl overflow-hidden shadow-sm bg-neutral-950">
                  <video
                    src={directVideoUrl}
                    poster={post.thumbnail_url || undefined}
                    autoPlay
                    loop
                    controls
                    playsInline
                    className="max-h-[58vh] w-auto max-w-full h-auto object-contain block mx-auto rounded-2xl"
                  />
                </div>
                {isSilentPexelsVideo && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Stock B-roll video from Pexels (silent by default — add your own audio/voiceover in editing or Instagram Reels).
                  </p>
                )}
              </div>
            ) : mediaUrl ? (
              <div className="flex items-center justify-center w-full py-1">
                <div className="relative inline-block max-w-full rounded-2xl overflow-hidden shadow-md bg-neutral-100 dark:bg-neutral-900 border border-black/[0.06] dark:border-white/[0.08]">
                  <img
                    src={mediaUrl}
                    alt={post.title || ""}
                    className="max-h-[58vh] w-auto max-w-full h-auto object-contain block mx-auto rounded-2xl"
                  />
                  {isYouTubeShort && (
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600/90 text-white text-[11px] font-bold tracking-wider backdrop-blur-md shadow-md pointer-events-none">
                      <img src="/icons/youtube-color-icon.svg" alt="" className="w-3.5 h-3.5 object-contain" />
                      <span>YouTube Short</span>
                    </div>
                  )}
                  {post.source_platform === "pinterest" && (
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600/90 text-white text-[11px] font-bold uppercase tracking-wider backdrop-blur-md shadow-md pointer-events-none">
                      <img src="/icons/pinterest-round-color-icon.svg" alt="" className="w-3.5 h-3.5 object-contain" />
                      <span>Pinterest Pin</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-white bg-neutral-900 rounded-2xl">
                <Flame size={40} className="mx-auto text-amber-500 mb-2" />
                <h4 className="text-base font-bold">{post.title}</h4>
              </div>
            )}

            {/* Title & Description */}
            <div>
              <h2 className="text-lg sm:text-xl font-bold leading-snug text-neutral-900 dark:text-neutral-100 mb-2">
                {post.title || post.caption}
              </h2>

              {/* Engagement Pills */}
              <div className="flex items-center gap-2.5 py-1 text-xs text-neutral-500 dark:text-neutral-400 font-medium flex-wrap">
                {views && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-white font-bold">
                    <Eye size={13} className="text-neutral-500" />
                    <span>{views} views</span>
                  </span>
                )}
                {likes && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold">
                    <Heart size={13} className="fill-current text-rose-500" />
                    <span>{likes} likes</span>
                  </span>
                )}
                {saves && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                    <Bookmark size={13} className="fill-current text-amber-500" />
                    <span>{saves} saves</span>
                  </span>
                )}
                {reposts && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-500 font-semibold">
                    <Repeat2 size={13} />
                    <span>{reposts} reposts</span>
                  </span>
                )}
                {comments && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-neutral-100 dark:bg-neutral-800">
                    <MessageSquare size={13} />
                    <span>{comments} comments</span>
                  </span>
                )}
              </div>

              {post.caption && (
                <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed mt-3 whitespace-pre-wrap">
                  {post.caption}
                </p>
              )}

              {/* Keywords */}
              {post.related_queries?.length > 0 && (
                <div className="mt-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block mb-2">
                    Rising Keywords
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {post.related_queries.map((q, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-medium"
                      >
                        #{q}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div className="p-4 border-t border-black/[0.06] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-neutral-900/40 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onRemix(post);
              }}
              className="flex-1 h-10 px-4 rounded-xl bg-neutral-950 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100 font-semibold text-xs inline-flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <Zap size={14} className="text-amber-400 fill-current" />
              <span>Remix Idea with AI (Hooks & Script)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onCompose(post);
              }}
              className="h-10 px-4 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-900 dark:text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-all"
            >
              <Send size={13} />
              <span>Use in Post Composer</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSave(post)}
                className={`h-10 px-3 rounded-xl border transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium ${isSaved
                  ? "bg-amber-500 text-white border-amber-600"
                  : "border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
                  }`}
                title="Save idea"
              >
                {isSaved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
                <span>{isSaved ? "Saved" : "Save"}</span>
              </button>

              {post.source_url && (
                <a
                  href={post.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="h-10 px-3 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 inline-flex items-center justify-center gap-1 text-xs font-medium"
                >
                  <span>Source</span>
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

// -----------------------------------------------------------------------------
// AI CREATIVE REMIX STUDIO DRAWER
// -----------------------------------------------------------------------------
function TrendRemixDrawer({ isOpen, onClose, trendPost, onSendToComposer }) {
  const [loading, setLoading] = useState(false);
  const [remixData, setRemixData] = useState(null);
  const [activeTab, setActiveTab] = useState("hooks");
  const [copiedKey, setCopiedKey] = useState(null);

  const fetchRemix = useCallback(async (post) => {
    if (!post) return;
    setLoading(true);
    setRemixData(null);
    try {
      const { data } = await apiClient.post("/api/trends/remix", {
        title: post.title || post.caption || "Trend Inspiration",
        caption: post.caption || "",
        source_platform: post.source_platform || "trend",
        source_url: post.source_url || "",
        niche: (post.niche_tags || []).join(", ") || "creator",
      });
      if (data.success && data.remix) {
        setRemixData(data.remix);
      }
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || "Failed to generate AI remix.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && trendPost) {
      fetchRemix(trendPost);
    }
  }, [isOpen, trendPost, fetchRemix]);

  const copyToClipboard = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success("Copied to clipboard!");
    setTimeout(() => setCopiedKey(null), 2000);
  };

  if (!isOpen || !trendPost) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex justify-end">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        <motion.div
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ type: "spring", damping: 26, stiffness: 240 }}
          className="relative w-full max-w-xl h-full bg-white dark:bg-[#161B22] border-l border-black/[0.08] dark:border-white/[0.08] shadow-2xl flex flex-col z-10 text-neutral-900 dark:text-neutral-100"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center">
                <Zap size={16} className="text-amber-400 fill-current" />
              </div>
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 leading-tight">
                  AI Trend Remix Studio
                </h2>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">
                  Hooks, reel scripts, carousel blueprints & captions
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X size={18} />
            </button>
          </div>

          {/* Context Snippet */}
          <div className="px-4 py-3 bg-neutral-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.08] flex items-center gap-3">
            {trendPost.thumbnail_url && (
              <img
                src={trendPost.thumbnail_url}
                alt=""
                className="w-12 h-10 object-cover rounded-lg border border-black/[0.08] dark:border-white/[0.08] flex-shrink-0"
              />
            )}
            <div className="flex-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Source: {trendPost.source_platform}
              </span>
              <h4 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                {trendPost.title || trendPost.caption}
              </h4>
            </div>
            <button
              onClick={() => fetchRemix(trendPost)}
              disabled={loading}
              className="h-7 px-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-neutral-50"
            >
              <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
              <span>Regenerate</span>
            </button>
          </div>

          {/* Tabs */}
          <div className="px-4 pt-2.5 border-b border-black/[0.06] dark:border-white/[0.08] flex gap-2 overflow-x-auto no-scrollbar">
            {[
              { id: "hooks", label: "Hooks (3)", icon: Lightbulb },
              { id: "script", label: "Reel Script", icon: Video },
              { id: "thread", label: "Thread", icon: ListOrdered },
              { id: "carousel", label: "Carousel", icon: Layers },
              { id: "caption", label: "Caption", icon: FileText },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-2.5 px-2.5 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${active
                    ? "border-neutral-900 dark:border-white text-neutral-900 dark:text-white"
                    : "border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300"
                    }`}
                >
                  <Icon size={13} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 custom-scrollbar">
            {loading ? (
              <div className="h-64 flex flex-col items-center justify-center gap-2.5 text-center">
                <RefreshCw size={24} className="animate-spin text-neutral-900 dark:text-white" />
                <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Synthesizing viral remix angles...
                </h4>
                <p className="text-xs text-neutral-400 max-w-xs">
                  Extracting hooks, scripts, and pacing models.
                </p>
              </div>
            ) : !remixData ? (
              <div className="text-center py-16 text-neutral-400 text-xs">
                No remix data. Click Regenerate.
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* 1. VIRAL HOOKS */}
                {activeTab === "hooks" && (
                  <div className="space-y-3">
                    <p className="text-xs text-neutral-500 font-medium">
                      Proven scroll-stopping hooks based on this trend:
                    </p>
                    {remixData.viral_hooks?.map((hookItem, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 bg-neutral-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.08] rounded-xl"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                            {hookItem.style}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => copyToClipboard(hookItem.hook, `hook_${idx}`)}
                              className="p-1 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                              title="Copy hook"
                            >
                              {copiedKey === `hook_${idx}` ? <Check size={14} /> : <Copy size={14} />}
                            </button>
                            <button
                              onClick={() =>
                                onSendToComposer({
                                  caption: `${hookItem.hook}\n\n${trendPost.caption || ""}\n\nSource: ${trendPost.source_url}`,
                                  mediaUrl: getBestMediaUrl(trendPost),
                                })
                              }
                              className="px-2 py-0.5 rounded-md bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-[11px] font-semibold inline-flex items-center gap-1 shadow-sm"
                            >
                              <Send size={10} />
                              <span>Use</span>
                            </button>
                          </div>
                        </div>
                        <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 leading-relaxed">
                          "{hookItem.hook}"
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* 2. REEL / SHORT SCRIPT */}
                {activeTab === "script" && remixData.reel_script && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] pb-2">
                      <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {remixData.reel_script.title}
                      </h3>
                      <span className="text-xs text-neutral-500 font-semibold">
                        ⏱️ {remixData.reel_script.estimated_duration}
                      </span>
                    </div>

                    <div className="p-3 bg-neutral-50 dark:bg-white/[0.03] rounded-xl border border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 block mb-1">
                        Visual Hook (0–3s)
                      </span>
                      <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                        {remixData.reel_script.hook}
                      </p>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block mb-1.5">
                        Key Points
                      </span>
                      <ul className="space-y-1.5">
                        {remixData.reel_script.body_points?.map((pt, idx) => (
                          <li
                            key={idx}
                            className="text-xs text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-white/[0.02] p-2.5 rounded-lg border border-black/[0.04] dark:border-white/[0.06] flex items-start gap-2"
                          >
                            <span className="font-bold text-neutral-900 dark:text-neutral-100">{idx + 1}.</span>
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-3 bg-neutral-50 dark:bg-white/[0.03] rounded-xl border border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                        Call to Action
                      </span>
                      <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                        {remixData.reel_script.call_to_action}
                      </p>
                    </div>

                    <button
                      onClick={() =>
                        onSendToComposer({
                          caption: `🎬 REEL SCRIPT: ${remixData.reel_script.title}\n\n[HOOK]: ${remixData.reel_script.hook}\n\n[BODY POINTS]:\n${remixData.reel_script.body_points?.join("\n")}\n\n[CTA]: ${remixData.reel_script.call_to_action}`,
                          mediaUrl: getBestMediaUrl(trendPost),
                        })
                      }
                      className="w-full h-9 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <Send size={12} />
                      <span>Use Script in Post Composer</span>
                    </button>
                  </div>
                )}

                {/* 3. THREAD BREAKDOWN */}
                {activeTab === "thread" && remixData.thread_angle && (
                  <div className="space-y-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Opening Post
                      </span>
                      <p className="text-xs font-medium text-neutral-900 dark:text-neutral-100 mt-1 p-3 bg-neutral-50 dark:bg-white/[0.03] rounded-xl border border-black/[0.06] dark:border-white/[0.08]">
                        {remixData.thread_angle.opening_post}
                      </p>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Insights
                      </span>
                      <div className="space-y-1.5 mt-1">
                        {remixData.thread_angle.key_insights?.map((insight, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 bg-neutral-50 dark:bg-white/[0.02] rounded-lg border border-black/[0.04] dark:border-white/[0.06] text-xs text-neutral-700 dark:text-neutral-300"
                          >
                            <span className="font-bold text-neutral-900 dark:text-neutral-100 mr-1.5">#{idx + 1}</span>
                            {insight}
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      onClick={() =>
                        onSendToComposer({
                          caption: `${remixData.thread_angle.opening_post}\n\n${remixData.thread_angle.key_insights?.map((i, idx) => `${idx + 1}/ ${i}`).join("\n\n")}\n\n${remixData.thread_angle.closing_post}`,
                          mediaUrl: getBestMediaUrl(trendPost),
                        })
                      }
                      className="w-full h-9 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <Send size={12} />
                      <span>Use Thread in Post Composer</span>
                    </button>
                  </div>
                )}

                {/* 4. CAROUSEL CONCEPT */}
                {activeTab === "carousel" && remixData.carousel_concept && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                        {remixData.carousel_concept.topic}
                      </h4>
                      <span className="text-[10px] font-semibold text-neutral-500">
                        5 Slides
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {remixData.carousel_concept.slides?.map((slide) => (
                        <div
                          key={slide.slide}
                          className="p-2.5 bg-neutral-50 dark:bg-white/[0.02] rounded-lg border border-black/[0.04] dark:border-white/[0.06] flex items-start gap-2"
                        >
                          <span className="w-5 h-5 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                            {slide.slide}
                          </span>
                          <div>
                            <span className="text-xs font-bold text-neutral-900 dark:text-neutral-100 block">
                              {slide.heading}
                            </span>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">{slide.text}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      onClick={() =>
                        onSendToComposer({
                          caption: `📊 CAROUSEL: ${remixData.carousel_concept.topic}\n\n${remixData.carousel_concept.slides?.map((s) => `[Slide ${s.slide}: ${s.heading}]\n${s.text}`).join("\n\n")}`,
                          mediaUrl: getBestMediaUrl(trendPost),
                        })
                      }
                      className="w-full h-9 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <Send size={12} />
                      <span>Use Carousel in Composer</span>
                    </button>
                  </div>
                )}

                {/* 5. READY CAPTION */}
                {activeTab === "caption" && remixData.ready_to_post_caption && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Formatted Caption
                      </span>
                      <button
                        onClick={() => copyToClipboard(remixData.ready_to_post_caption, "full_caption")}
                        className="text-xs text-neutral-600 dark:text-neutral-300 font-semibold inline-flex items-center gap-1"
                      >
                        {copiedKey === "full_caption" ? <Check size={13} /> : <Copy size={13} />}
                        <span>Copy</span>
                      </button>
                    </div>

                    <div className="p-3.5 bg-neutral-50 dark:bg-white/[0.03] rounded-xl border border-black/[0.06] dark:border-white/[0.08] text-xs text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed font-medium">
                      {remixData.ready_to_post_caption}
                    </div>

                    <button
                      onClick={() =>
                        onSendToComposer({
                          caption: remixData.ready_to_post_caption,
                          mediaUrl: getBestMediaUrl(trendPost),
                        })
                      }
                      className="w-full h-9 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <Send size={12} />
                      <span>Open in Post Composer</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

// -----------------------------------------------------------------------------
// SAVED INSPIRATION BOARD DRAWER
// -----------------------------------------------------------------------------
function SavedIdeasDrawer({ isOpen, onClose, savedPosts, onRemove, onRemix, onCompose, onClearAll }) {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex justify-end">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        <motion.div
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ type: "spring", damping: 26, stiffness: 240 }}
          className="relative w-full max-w-md h-full bg-white dark:bg-[#161B22] border-l border-black/[0.08] dark:border-white/[0.08] shadow-2xl flex flex-col z-10 text-neutral-900 dark:text-neutral-100"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookmarkCheck size={18} className="text-amber-500" />
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  Inspiration Board
                </h2>
                <p className="text-[11px] text-neutral-500">
                  {savedPosts.length} saved trend spark{savedPosts.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {savedPosts.length > 0 && (
                <button
                  onClick={onClearAll}
                  className="text-xs text-red-500 hover:text-red-600 font-semibold px-2 py-1"
                >
                  Clear All
                </button>
              )}
              <button
                onClick={onClose}
                className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
            {savedPosts.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center p-6 text-neutral-400">
                <Bookmark size={32} className="mb-2 opacity-30" />
                <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                  Your board is empty
                </p>
                <p className="text-xs text-neutral-400 mt-1 max-w-xs">
                  Click the bookmark icon on any trend card to save it for your next posting run.
                </p>
              </div>
            ) : (
              savedPosts.map((post) => (
                <div
                  key={post.id}
                  className="p-3 bg-neutral-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.08] rounded-xl flex items-start gap-3"
                >
                  {post.thumbnail_url && (
                    <img
                      src={post.thumbnail_url}
                      alt=""
                      className="w-14 h-14 object-cover rounded-lg flex-shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
                      {post.source_platform}
                    </span>
                    <h4 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 line-clamp-1 mt-0.5">
                      {post.title || post.caption}
                    </h4>
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        onClick={() => {
                          onClose();
                          onRemix(post);
                        }}
                        className="px-2 py-0.5 rounded-md bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-[11px] font-semibold inline-flex items-center gap-1 shadow-sm"
                      >
                        <Zap size={10} className="text-amber-400 fill-current" />
                        <span>Remix</span>
                      </button>
                      <button
                        onClick={() => {
                          onClose();
                          onCompose(post);
                        }}
                        className="px-2 py-0.5 rounded-md border border-black/[0.08] dark:border-white/[0.08] text-neutral-700 dark:text-neutral-300 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Send size={10} />
                        <span>Compose</span>
                      </button>
                      <button
                        onClick={() => onRemove(post.id)}
                        className="text-[11px] text-neutral-400 hover:text-red-500 ml-auto font-medium"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

// -----------------------------------------------------------------------------
// PINTEREST-STYLE SKELETON CARD (Image-First, Exact Card Proportions)
// -----------------------------------------------------------------------------
function TrendCardSkeleton({ heightClass = "h-72" }) {
  return (
    <div className="w-full rounded-2xl bg-white dark:bg-[#161B22] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden shadow-xs animate-pulse flex flex-col">
      {/* 1. Image Preview at Top */}
      <div className={`w-full ${heightClass} bg-gradient-to-b from-neutral-200 to-neutral-300/80 dark:from-neutral-800 dark:to-neutral-800/60`} />

      {/* 2. Body: Topic Tag, Title Lines, Creator & Actions */}
      <div className="p-3 sm:p-3.5 space-y-2.5">
        <div className="w-20 h-2.5 bg-neutral-200 dark:bg-neutral-800 rounded" />
        <div className="w-5/6 h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded" />
        <div className="w-3/5 h-2.5 bg-neutral-200/70 dark:bg-neutral-800/70 rounded" />

        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-full bg-neutral-200 dark:bg-neutral-800" />
            <div className="w-20 h-2.5 bg-neutral-200 dark:bg-neutral-800 rounded" />
          </div>
          <div className="w-8 h-2.5 bg-neutral-200 dark:bg-neutral-800 rounded" />
        </div>

        <div className="w-full h-8 bg-neutral-200/80 dark:bg-neutral-800/80 rounded-lg mt-1" />
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// HIGH-PERFORMANCE CREATOR INTEREST ONBOARDING & TUNING MODAL
// -----------------------------------------------------------------------------
const TOPIC_BY_ID = new Map(TREND_INTEREST_TOPICS.map((topic) => [topic.id, topic]));
const STARTER_TOPICS = STARTER_TOPIC_IDS.map((id) => TOPIC_BY_ID.get(id)).filter(Boolean);

const CARD_ACCENT_STYLES = {
  violet: {
    iconWrap: "bg-violet-50 text-violet-600 border-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-400/20",
    activeIconWrap: "bg-violet-500/20 text-violet-300 border-violet-400/30 dark:bg-violet-100 dark:text-violet-700 dark:border-violet-200",
  },
  orange: {
    iconWrap: "bg-orange-50 text-[#FF5600] border-orange-200/70 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-400/20",
    activeIconWrap: "bg-[#FF5600]/25 text-orange-300 border-orange-400/35 dark:bg-orange-100 dark:text-[#E84F00] dark:border-orange-200",
  },
  amber: {
    iconWrap: "bg-amber-50 text-amber-600 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/20",
    activeIconWrap: "bg-amber-500/20 text-amber-300 border-amber-400/30 dark:bg-amber-100 dark:text-amber-700 dark:border-amber-200",
  },
  rose: {
    iconWrap: "bg-rose-50 text-rose-600 border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/20",
    activeIconWrap: "bg-rose-500/20 text-rose-300 border-rose-400/30 dark:bg-rose-100 dark:text-rose-700 dark:border-rose-200",
  },
  emerald: {
    iconWrap: "bg-emerald-50 text-emerald-600 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/20",
    activeIconWrap: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30 dark:bg-emerald-100 dark:text-emerald-700 dark:border-emerald-200",
  },
  pink: {
    iconWrap: "bg-pink-50 text-pink-600 border-pink-200/70 dark:bg-pink-500/15 dark:text-pink-300 dark:border-pink-400/20",
    activeIconWrap: "bg-pink-500/20 text-pink-300 border-pink-400/30 dark:bg-pink-100 dark:text-pink-700 dark:border-pink-200",
  },
  sky: {
    iconWrap: "bg-sky-50 text-sky-600 border-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/20",
    activeIconWrap: "bg-sky-500/20 text-sky-300 border-sky-400/30 dark:bg-sky-100 dark:text-sky-700 dark:border-sky-200",
  },
  teal: {
    iconWrap: "bg-teal-50 text-teal-600 border-teal-200/70 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-400/20",
    activeIconWrap: "bg-teal-500/20 text-teal-300 border-teal-400/30 dark:bg-teal-100 dark:text-teal-700 dark:border-teal-200",
  },
  cyan: {
    iconWrap: "bg-cyan-50 text-cyan-600 border-cyan-200/70 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-400/20",
    activeIconWrap: "bg-cyan-500/20 text-cyan-300 border-cyan-400/30 dark:bg-cyan-100 dark:text-cyan-700 dark:border-cyan-200",
  },
  indigo: {
    iconWrap: "bg-indigo-50 text-indigo-600 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/20",
    activeIconWrap: "bg-indigo-500/20 text-indigo-300 border-indigo-400/30 dark:bg-indigo-100 dark:text-indigo-700 dark:border-indigo-200",
  },
  slate: {
    iconWrap: "bg-neutral-100 text-neutral-700 border-neutral-200/80 dark:bg-neutral-500/15 dark:text-neutral-300 dark:border-neutral-400/20",
    activeIconWrap: "bg-[#FF5600] text-white border-[#FF5600]",
  },
};

function useOnboardingGridCols() {
  const [cols, setCols] = useState(() =>
    typeof window !== "undefined" && window.innerWidth < 640 ? 2 : 3
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () => setCols(mq.matches ? 3 : 2);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return cols;
}

function OnboardingTopicCard({
  topic,
  isSelected,
  animateEntrance = false,
  onClick,
}) {
  const Icon = topic.icon;
  const meta = TOPIC_META[topic.id] || { subtitle: topic.category, accent: "orange" };
  const accent = CARD_ACCENT_STYLES[meta.accent] || CARD_ACCENT_STYLES.orange;

  return (
    <motion.button
      layout
      type="button"
      initial={animateEntrance ? { opacity: 0, scale: 0.94, y: 8 } : false}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94 }}
      whileTap={{ scale: 0.97 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      onClick={onClick}
      aria-pressed={isSelected}
      className={`group relative flex flex-col justify-between p-3.5 rounded-2xl border text-left transition-all duration-150 cursor-pointer select-none overflow-hidden ${
        isSelected
          ? "bg-[#FFF5EF] dark:bg-[#FF5600]/[0.16] text-neutral-950 dark:text-white border-[#FF5600] ring-2 ring-[#FF5600]/25 shadow-[0_10px_24px_-8px_rgba(255,86,0,0.3)]"
          : "bg-white dark:bg-[#191F2C] text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-white/[0.08] hover:border-neutral-300 dark:hover:border-white/[0.2] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-10px_rgba(17,17,17,0.12)]"
      }`}
    >
      <div className="flex items-start justify-between gap-2 w-full">
        <div
          className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 transition-all duration-150 group-hover:scale-105 ${
            isSelected
              ? "bg-[#FF5600] text-white border-[#FF5600] shadow-[0_4px_12px_rgba(255,86,0,0.35)]"
              : accent.iconWrap
          }`}
        >
          {Icon ? <Icon size={17} strokeWidth={2.1} /> : <span className="text-base">{topic.emoji}</span>}
        </div>

        {isSelected && (
          <span className="w-5 h-5 rounded-full inline-flex items-center justify-center flex-shrink-0 bg-[#FF5600] text-white shadow-xs">
            <Check size={11} strokeWidth={3} />
          </span>
        )}
      </div>

      <div className="mt-3 min-w-0">
        <h4 className="text-[13px] sm:text-[13.5px] font-bold tracking-[-0.015em] leading-snug truncate">
          {topic.label}
        </h4>
        <p
          className={`text-[11px] mt-0.5 truncate leading-tight ${
            isSelected
              ? "text-[#C2410C] dark:text-orange-200 font-medium"
              : "text-neutral-500 dark:text-neutral-400"
          }`}
        >
          {meta.subtitle}
        </p>
      </div>
    </motion.button>
  );
}

function CreatorInterestModal({
  isOpen,
  mode = "onboarding", // "onboarding" | "tune"
  initialTopicIds = [],
  initialProfile = { work: "", interests: "", goal: "" },
  onSave,
  onSkip,
  onClose,
}) {
  const gridCols = useOnboardingGridCols();
  const [localTopicIds, setLocalTopicIds] = useState(initialTopicIds);
  const [visibleTopicIds, setVisibleTopicIds] = useState(STARTER_TOPIC_IDS);
  const [localProfile, setLocalProfile] = useState(() => ({
    work: initialProfile?.work || "",
    interests: initialProfile?.interests || "",
    goal: initialProfile?.goal || "",
  }));

  useEffect(() => {
    if (isOpen) {
      const seedIds = Array.isArray(initialTopicIds) ? initialTopicIds : [];
      setLocalTopicIds(seedIds);
      setVisibleTopicIds(buildInitialVisibleTopicIds(seedIds, gridCols));
      setLocalProfile({
        work: initialProfile?.work || "",
        interests: initialProfile?.interests || "",
        goal: initialProfile?.goal || "",
      });
    }
  }, [isOpen, initialTopicIds, initialProfile, mode, gridCols]);

  if (!isOpen) return null;

  const handleToggleTopic = (topicId) => {
    const isCurrentlySelected = localTopicIds.includes(topicId);
    if (isCurrentlySelected) {
      // Unselecting a topic leaves all other selected and visible topics completely intact
      setLocalTopicIds((prev) => prev.filter((id) => id !== topicId));
      return;
    }

    setLocalTopicIds((prev) => (prev.includes(topicId) ? prev : [...prev, topicId]));
    setVisibleTopicIds((prev) =>
      insertRelatedTopicsInGrid({
        visibleIds: prev,
        clickedTopicId: topicId,
        gridCols,
      })
    );
  };

  const handleClearPicks = () => {
    setLocalTopicIds([]);
    setVisibleTopicIds(STARTER_TOPIC_IDS);
  };

  const handleSave = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    onSave(localTopicIds, localProfile);
  };

  const isTune = mode === "tune";
  const visibleTopics = visibleTopicIds.map((id) => TOPIC_BY_ID.get(id)).filter(Boolean);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose || onSkip}
        className="fixed inset-0 bg-black/60 backdrop-blur-[6px]"
      />

      {/* Modal Container */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className={`relative w-full ${
          isTune ? "max-w-lg" : "max-w-[700px]"
        } max-h-[90vh] sm:max-h-[88vh] bg-white dark:bg-[#11151F] rounded-[24px] border border-neutral-200 dark:border-white/[0.1] shadow-[0_28px_80px_-16px_rgba(0,0,0,0.28)] flex flex-col z-10 overflow-hidden text-neutral-900 dark:text-neutral-100`}
      >
        {/* Header */}
        <div className="relative px-5 sm:px-7 py-4 sm:py-5 border-b border-neutral-100 dark:border-white/[0.07] bg-white dark:bg-[#11151F] flex-shrink-0">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[20px] sm:text-[23px] font-extrabold tracking-[-0.03em] text-neutral-950 dark:text-white leading-tight">
              {isTune ? "Tune your inspiration feed" : "What topics do you create or love?"}
            </h2>

            <button
              type="button"
              onClick={onClose || onSkip}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors flex-shrink-0 cursor-pointer"
              title="Close"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        {isTune ? (
          <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-4 custom-scrollbar overscroll-contain">
            <div>
              <label className="block text-[12px] font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Your creator / brand role
              </label>
              <input
                type="text"
                value={localProfile.work || ""}
                onChange={(e) => setLocalProfile((cur) => ({ ...cur, work: e.target.value }))}
                placeholder="e.g. AI SaaS Founder, YouTube Creator, Agency Lead"
                className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-white/[0.04] border border-neutral-200 dark:border-white/10 text-[13px] text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 outline-none focus:bg-white dark:focus:bg-white/[0.06] focus:border-neutral-900 dark:focus:border-white/30 transition-all"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Additional custom keywords (comma-separated)
              </label>
              <input
                type="text"
                value={localProfile.interests || ""}
                onChange={(e) => setLocalProfile((cur) => ({ ...cur, interests: e.target.value }))}
                placeholder="e.g. prompt engineering, notion templates, blender tutorials"
                className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-white/[0.04] border border-neutral-200 dark:border-white/10 text-[13px] text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 outline-none focus:bg-white dark:focus:bg-white/[0.06] focus:border-neutral-900 dark:focus:border-white/30 transition-all"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Preferred content formats
              </label>
              <input
                type="text"
                value={localProfile.goal || ""}
                onChange={(e) => setLocalProfile((cur) => ({ ...cur, goal: e.target.value }))}
                placeholder="e.g. 30s Viral Reels, Carousels, Twitter/X Threads"
                className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-white/[0.04] border border-neutral-200 dark:border-white/10 text-[13px] text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 outline-none focus:bg-white dark:focus:bg-white/[0.06] focus:border-neutral-900 dark:focus:border-white/30 transition-all"
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 custom-scrollbar overscroll-contain">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <AnimatePresence initial={false}>
                {visibleTopics.map((topic) => (
                  <OnboardingTopicCard
                    key={topic.id}
                    topic={topic}
                    animateEntrance={!STARTER_TOPIC_IDS.includes(topic.id)}
                    isSelected={localTopicIds.includes(topic.id)}
                    onClick={() => handleToggleTopic(topic.id)}
                  />
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}

        {/* Sticky Footer */}
        <div className="px-5 sm:px-7 py-3.5 border-t border-neutral-100 dark:border-white/[0.07] bg-white/95 dark:bg-[#11151F]/95 flex items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={isTune ? (onClose || onSkip) : onSkip}
              className="text-[13px] font-semibold text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white py-1 rounded-lg transition-colors cursor-pointer"
            >
              {isTune ? "Cancel" : "Skip for now"}
            </button>
            {!isTune && localTopicIds.length > 0 && (
              <button
                type="button"
                onClick={handleClearPicks}
                className="text-[12px] font-medium text-neutral-400 hover:text-neutral-800 dark:hover:text-white py-1 transition-colors cursor-pointer"
              >
                Clear ({localTopicIds.length})
              </button>
            )}
          </div>

          <div className="flex items-center gap-3.5">
            {!isTune && (
              <div className="hidden sm:flex items-center gap-2">
                <div className="flex items-center gap-1">
                  {[1, 2, 3].map((step) => (
                    <span
                      key={step}
                      className={`h-1.5 w-4 rounded-full transition-colors duration-200 ${
                        localTopicIds.length >= step
                          ? localTopicIds.length >= 3
                            ? "bg-emerald-500"
                            : "bg-[#FF5600]"
                          : "bg-neutral-200 dark:bg-white/[0.12]"
                      }`}
                    />
                  ))}
                </div>
                {localTopicIds.length >= 3 ? (
                  <span className="text-[12px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                    <CheckCircle2 size={13} className="text-emerald-500" />
                    <span>Ready ({localTopicIds.length})</span>
                  </span>
                ) : (
                  <span className="text-[12px] font-medium text-neutral-400">
                    {localTopicIds.length} / 3 picked
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={!isTune && localTopicIds.length === 0}
              onClick={handleSave}
              className={`h-10 px-5 rounded-xl text-[13px] font-bold tracking-[-0.01em] transition-all duration-150 inline-flex items-center gap-2 group ${
                !isTune && localTopicIds.length === 0
                  ? "bg-neutral-100 text-neutral-400 dark:bg-white/[0.06] dark:text-neutral-500 cursor-not-allowed"
                  : "bg-[#FF5600] hover:bg-[#E84F00] text-white shadow-[0_8px_20px_-4px_rgba(255,86,0,0.45)] active:scale-[0.98] cursor-pointer"
              }`}
            >
              <span>{isTune ? "Save & Apply Tuning" : "Personalize Feed"}</span>
              <ArrowRight
                size={14}
                strokeWidth={2.5}
                className="transition-transform duration-200 group-hover:translate-x-0.5"
              />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// HELPER: SCROLL FEED CONTAINER TO TOP
// -----------------------------------------------------------------------------
function scrollTrendFeedToTop() {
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
  if (document.documentElement) document.documentElement.scrollTop = 0;
  if (document.body) document.body.scrollTop = 0;
}

// -----------------------------------------------------------------------------
// MAIN REDESIGNED TREND FEED COMPONENT
// -----------------------------------------------------------------------------
export default function TrendFeedPage() {
  const { user, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Feed State
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [resettingFeed, setResettingFeed] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState("");

  const colCount = useFeedColumns();

  // Height-balanced Pinterest Waterfall distribution (Greedy shortest-column bin packing)
  const columns = useMemo(() => {
    const uniqueItems = dedupeClientPosts(items);
    const effectiveCols = (loading || uniqueItems.length === 0)
      ? colCount
      : Math.min(uniqueItems.length, colCount);
    const cols = Array.from({ length: effectiveCols }, () => []);
    const colHeights = new Array(effectiveCols).fill(0);

    const getEstimatedHeight = (post) => {
      if (!post) return 300;
      const isShort = (post.source_platform === "youtube" || post.target_platform === "youtube") &&
        (post.content_type === "short" || post.source_url?.includes("/shorts/") || post.is_short);
      if (isShort) return 460;
      if (post.source_platform === "pinterest" || post.content_type === "visual") return 400;
      if (post.source_platform === "youtube" || post.content_type === "video") return 260;
      return 320;
    };

    uniqueItems.forEach((item) => {
      // Find the column that currently has the minimum cumulative height
      let minCol = 0;
      let minH = colHeights[0];
      for (let c = 1; c < effectiveCols; c++) {
        if (colHeights[c] < minH) {
          minH = colHeights[c];
          minCol = c;
        }
      }
      cols[minCol].push(item);
      colHeights[minCol] += getEstimatedHeight(item);
    });

    return cols;
  }, [items, colCount, loading]);

  // Filters State
  const [selectedFormat, setSelectedFormat] = useState("all");
  const [selectedNiche, setSelectedNiche] = useState("all");

  // Tuned Filter active state (When user tunes from Tune Modal: dedicated tab + format optimization)
  const [activeTunedFilter, setActiveTunedFilter] = useState(null);
  const activeTunedFilterRef = useRef(null);
  activeTunedFilterRef.current = activeTunedFilter;
  const [selectedRegion, setSelectedRegion] = useState(() => {
    try {
      return localStorage.getItem("qp_trend_region") || "IN";
    } catch {
      return "IN";
    }
  });
  const [regionOpen, setRegionOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Hot Topics Radar Ticker
  const [hotTopics, setHotTopics] = useState([]);

  const userKey = user?.userId || user?.id || user?.email || "anon";
  const seenStorageKey = `qp_trend_seen_${userKey}`;
  const profileStorageKey = `qp_trend_profile_${userKey}`;
  const savedIdeasStorageKey = `qp_trend_saved_ideas_${userKey}`;
  const onboardingStorageKey = `qp_trend_onboarded_${userKey}`;
  const dismissedSuggestionsStorageKey = `qp_trend_dismissed_suggestions_${userKey}`;
  const onboardingTriggeredRef = useRef(false);
  const activeUserKeyRef = useRef(userKey);

  // Creator Personalization & Interest Onboarding (Always isolated per-user)
  const [profile, setProfile] = useState(() => emptyProfile());
  const [draftProfile, setDraftProfile] = useState(() => emptyProfile());
  const [interestModalMode, setInterestModalMode] = useState("onboarding"); // "onboarding" | "tune"
  const [showInterestModal, setShowInterestModal] = useState(false);
  const [selectedTopicIds, setSelectedTopicIds] = useState(() => []);
  const [selectedTopicFilter, setSelectedTopicFilter] = useState(null);
  const [feedMode, setFeedMode] = useState("personalized");

  // Saved Inspiration Board
  const [savedIdeas, setSavedIdeas] = useState([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);

  // AI Remix Studio Drawer
  const [remixPost, setRemixPost] = useState(null);
  const [showRemixDrawer, setShowRemixDrawer] = useState(false);

  // Details Bottom Sheet
  const [detailsPost, setDetailsPost] = useState(null);

  // Recent DB Searches for personalization (All searched topics are preserved to drive feed)
  const [recentDbSearches, setRecentDbSearches] = useState([]);

  // Dismissed suggestions on the top topics rail (Cross X only turns off suggestion pill, feed still keeps all search topics!)
  const [dismissedSuggestions, setDismissedSuggestions] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(`qp_trend_dismissed_suggestions_${userKey}`) || "[]");
      return new Set(Array.isArray(stored) ? stored.map((s) => String(s).toLowerCase().trim()) : []);
    } catch {
      return new Set();
    }
  });
  const dismissedSuggestionsRef = useRef(dismissedSuggestions);
  dismissedSuggestionsRef.current = dismissedSuggestions;

  // Visible search suggestion pills on the topics rail
  const visibleSearchedTopics = useMemo(() => {
    return (recentDbSearches || []).filter(
      (term) => !dismissedSuggestions.has(String(term || "").toLowerCase().trim().replace(/^#/, ""))
    );
  }, [recentDbSearches, dismissedSuggestions]);

  // Total topics count combining user-selected interest topics + unique searched interest topics
  const totalTopicsCount = useMemo(() => {
    const uniqueSearches = recentDbSearches.filter((term) => {
      const lower = term.toLowerCase().replace(/^#/, "");
      return !selectedTopicIds.some((id) => {
        const def = TREND_INTEREST_TOPICS.find((t) => t.id === id);
        return def && (def.id.toLowerCase() === lower || def.label.toLowerCase() === lower);
      });
    }).length;
    return selectedTopicIds.length + uniqueSearches;
  }, [selectedTopicIds, recentDbSearches]);

  // Post Composer Modal
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerInitialData, setComposerInitialData] = useState({
    caption: "",
    mediaUrls: [],
    hashtags: [],
  });

  const sentinelRef = useRef(null);
  const loadingRef = useRef(false);
  const exhaustedRef = useRef(false);
  const pageRef = useRef(1);
  const cursorRef = useRef(null);
  const seenRef = useRef(new Set());
  const loadRequestIdRef = useRef(0);
  const refreshSeedRef = useRef(
    Math.floor(((Date.now() % 1000000) + Math.random() * 1000)) || 1
  );

  // Stable refs to eliminate infinite re-render loops in loadPage and effects
  const recentDbSearchesRef = useRef(recentDbSearches);
  recentDbSearchesRef.current = recentDbSearches;
  const selectedTopicIdsRef = useRef(selectedTopicIds);
  selectedTopicIdsRef.current = selectedTopicIds;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const selectedTopicFilterRef = useRef(selectedTopicFilter);
  selectedTopicFilterRef.current = selectedTopicFilter;
  const selectedFormatRef = useRef(selectedFormat);
  selectedFormatRef.current = selectedFormat;
  const selectedNicheRef = useRef(selectedNiche);
  selectedNicheRef.current = selectedNiche;
  const selectedRegionRef = useRef(selectedRegion);
  selectedRegionRef.current = selectedRegion;
  const debouncedSearchRef = useRef(debouncedSearch);
  debouncedSearchRef.current = debouncedSearch;
  const feedModeRef = useRef(feedMode);
  feedModeRef.current = feedMode;
  const loadPageRef = useRef(null);

  // Reset all state when active user identity changes (Guarantees 100% user isolation)
  useEffect(() => {
    try {
      const storedDismissed = JSON.parse(localStorage.getItem(dismissedSuggestionsStorageKey) || "[]");
      const nextSet = new Set(
        Array.isArray(storedDismissed) ? storedDismissed.map((s) => String(s).toLowerCase().trim()) : []
      );
      setDismissedSuggestions(nextSet);
      dismissedSuggestionsRef.current = nextSet;
    } catch {
      const nextSet = new Set();
      setDismissedSuggestions(nextSet);
      dismissedSuggestionsRef.current = nextSet;
    }

    if (activeUserKeyRef.current !== userKey) {
      activeUserKeyRef.current = userKey;
      setActiveTunedFilter(null);
      activeTunedFilterRef.current = null;
      setSelectedTopicIds([]);
      setProfile(emptyProfile());
      setDraftProfile(emptyProfile());
      setRecentDbSearches([]);
      setItems([]);
      seenRef.current = new Set();
      pageRef.current = 1;
      cursorRef.current = null;
      onboardingTriggeredRef.current = false;
    }
  }, [userKey, dismissedSuggestionsStorageKey]);

  // Load localStorage state & First-time visit onboarding
  useEffect(() => {
    try {
      const storedSeen = JSON.parse(localStorage.getItem(seenStorageKey) || "[]");
      const cleanSeen = Array.isArray(storedSeen)
        ? storedSeen.filter((s) => s && !String(s).startsWith("http") && String(s).length <= 80).slice(-MAX_SEEN_IDS)
        : [];
      seenRef.current = new Set(cleanSeen);
      localStorage.setItem(seenStorageKey, JSON.stringify(cleanSeen));
    } catch {
      seenRef.current = new Set();
    }

    try {
      const saved = JSON.parse(localStorage.getItem(profileStorageKey) || "null");
      if (saved) {
        const cleanProf = {
          work: saved.work || "",
          interests: sanitizeSavedInterests(saved.interests),
          goal: saved.goal || "",
          selectedTopicIds: Array.isArray(saved.selectedTopicIds) ? saved.selectedTopicIds : [],
        };
        if (cleanProf.interests || cleanProf.work || cleanProf.goal) {
          setProfile(cleanProf);
          setDraftProfile(cleanProf);
        }
        if (cleanProf.selectedTopicIds.length > 0) {
          setSelectedTopicIds(cleanProf.selectedTopicIds);
        }
      }
    } catch {
      // ignore
    }

    // Load local storage saved profile & saved ideas
    try {
      const savedIdeasRaw = JSON.parse(localStorage.getItem(savedIdeasStorageKey) || "[]");
      setSavedIdeas(Array.isArray(savedIdeasRaw) ? savedIdeasRaw : []);
    } catch {
      setSavedIdeas([]);
    }
  }, [seenStorageKey, profileStorageKey, savedIdeasStorageKey]);

  // Load user's saved trend preferences & search history strictly for this specific user from Supabase DB
  useEffect(() => {
    let isMounted = true;
    let onboardingTimer = null;

    const scheduleOnboarding = () => {
      if (!isMounted || onboardingTriggeredRef.current) return;
      if (onboardingTimer) clearTimeout(onboardingTimer);
      onboardingTimer = setTimeout(() => {
        if (!isMounted || onboardingTriggeredRef.current) return;
        onboardingTriggeredRef.current = true;
        setInterestModalMode("onboarding");
        setShowInterestModal(true);
      }, 250);
    };

    async function loadDbPreferences() {
      try {
        const { data } = await apiClient.get("/api/trends/preferences");
        if (!isMounted || !data?.success) return;

        const dbPrefs = data.preferences;
        const hasDbTopics = Array.isArray(dbPrefs?.selectedTopicIds) && dbPrefs.selectedTopicIds.length > 0;
        const dbSearches = Array.isArray(dbPrefs?.recentSearches) ? sanitizeRecentSearches(dbPrefs.recentSearches) : [];
        const hasDbInterests = hasDbTopics || Boolean(dbPrefs?.interests?.trim()) || dbSearches.length > 0;

        if (hasDbInterests) {
          // User HAS saved interests or searches in DB - populate and do not prompt onboarding
          setSelectedTopicIds(dbPrefs.selectedTopicIds || []);
          setRecentDbSearches(dbSearches);
          recentDbSearchesRef.current = dbSearches;

          let interestsStr = sanitizeSavedInterests(dbPrefs.interests || "");
          if (dbSearches.length > 0) {
            const list = Array.from(new Set([...interestsStr.split(",").map((s) => s.trim()).filter(Boolean), ...dbSearches]));
            interestsStr = list.join(", ");
          }

          const dbProfile = {
            work: dbPrefs.work || "",
            interests: interestsStr,
            goal: dbPrefs.goal || "",
            selectedTopicIds: dbPrefs.selectedTopicIds || [],
            recentSearches: dbSearches,
            onboarded: true,
          };
          setProfile(dbProfile);
          setDraftProfile(dbProfile);
          profileRef.current = dbProfile;
          try {
            localStorage.setItem(profileStorageKey, JSON.stringify(dbProfile));
            localStorage.setItem(onboardingStorageKey, "true");
            onboardingTriggeredRef.current = true;
          } catch { }
          setShowInterestModal(false);
          loadPage({ reset: true, overrideProfile: dbProfile });
        } else {
          // DB ME USKA INTEREST KHALI H: Clean slate strictly for this user
          setSelectedTopicIds([]);
          selectedTopicIdsRef.current = [];
          setProfile(emptyProfile());
          setDraftProfile(emptyProfile());
          profileRef.current = emptyProfile();
          const searches = Array.isArray(dbPrefs?.recentSearches) ? sanitizeRecentSearches(dbPrefs.recentSearches) : [];
          setRecentDbSearches(searches);
          recentDbSearchesRef.current = searches;
          try {
            localStorage.removeItem(onboardingStorageKey);
            localStorage.removeItem(profileStorageKey);
          } catch { }

          scheduleOnboarding();
          loadPage({ reset: true, overrideProfile: emptyProfile() });
        }
      } catch (err) {
        // Fallback to per-user localStorage check if network / auth fails
        const userLocalOnboarded = localStorage.getItem(onboardingStorageKey);
        if (userLocalOnboarded !== "true") {
          scheduleOnboarding();
        }
      }
    }

    if (!authLoading) {
      if (user?.userId || user?.email) {
        loadDbPreferences();
      } else {
        // Anonymous visitor first-time check
        const anonOnboarded = localStorage.getItem(onboardingStorageKey);
        if (anonOnboarded !== "true") {
          scheduleOnboarding();
        }
      }
    }

    return () => {
      isMounted = false;
      if (onboardingTimer) clearTimeout(onboardingTimer);
    };
  }, [user?.userId, user?.email, authLoading, profileStorageKey, onboardingStorageKey]);

  // Explicitly add full search topic to DB, to user's interests, and to active topics rail (only on complete submission)
  const registerSearchTopic = useCallback((rawQuery) => {
    const term = String(rawQuery || "").trim().replace(/^#/, "");
    // User pura search kare tabhi add kro - ignore empty or 1-char partial fragments
    if (term.length < 2) return;

    const cleanLower = term.toLowerCase();

    // Re-enable suggestion pill on rail if it was previously turned off
    if (dismissedSuggestionsRef.current.has(cleanLower)) {
      setDismissedSuggestions((prev) => {
        const next = new Set(prev);
        next.delete(cleanLower);
        try {
          localStorage.setItem(dismissedSuggestionsStorageKey, JSON.stringify(Array.from(next)));
        } catch { }
        dismissedSuggestionsRef.current = next;
        return next;
      });
    }

    // 1. Check if it matches any predefined registered topic in TREND_INTEREST_TOPICS
    const matched = TREND_INTEREST_TOPICS.find(
      (t) =>
        t.id.toLowerCase() === cleanLower ||
        t.label.toLowerCase() === cleanLower ||
        t.keywords.toLowerCase().includes(cleanLower)
    );

    // If matched, also add to selectedTopicIds if not already present
    if (matched) {
      setSelectedTopicIds((prev) => {
        if (prev.includes(matched.id)) return prev;
        const next = [...prev, matched.id];
        try {
          const stored = JSON.parse(localStorage.getItem(profileStorageKey) || "{}");
          stored.selectedTopicIds = next;
          localStorage.setItem(profileStorageKey, JSON.stringify(stored));
        } catch { }
        return next;
      });
    }

    // 2. ALWAYS add searched topic to user's interests (both profile & draftProfile)
    setProfile((prev) => {
      const nextInterests = addTermToInterestsString(prev?.interests, term);
      const nextSearches = sanitizeRecentSearches([term, ...(prev?.recentSearches || [])]);
      const next = { ...prev, interests: nextInterests, recentSearches: nextSearches };
      try {
        const stored = JSON.parse(localStorage.getItem(profileStorageKey) || "{}");
        stored.interests = nextInterests;
        stored.recentSearches = nextSearches;
        localStorage.setItem(profileStorageKey, JSON.stringify(stored));
      } catch { }
      return next;
    });

    setDraftProfile((prev) => {
      const nextInterests = addTermToInterestsString(prev?.interests, term);
      return { ...prev, interests: nextInterests };
    });

    // 3. Add to recent searched topics (with full fragment pruning)
    setRecentDbSearches((prev) => {
      const next = sanitizeRecentSearches([term, ...prev]);
      recentDbSearchesRef.current = next;
      return next;
    });

    // 4. Save to database (/api/trends/search-history records query in DB and adds to user's interests)
    apiClient
      .post("/api/trends/search-history", { query: term })
      .then((res) => {
        const prefs = res.data?.preferences;
        if (prefs) {
          if (Array.isArray(prefs.selectedTopicIds) && prefs.selectedTopicIds.length > 0) {
            setSelectedTopicIds((prev) => {
              const merged = Array.from(new Set([...prev, ...prefs.selectedTopicIds]));
              try {
                const stored = JSON.parse(localStorage.getItem(profileStorageKey) || "{}");
                stored.selectedTopicIds = merged;
                localStorage.setItem(profileStorageKey, JSON.stringify(stored));
              } catch { }
              return merged;
            });
          }
          if (prefs.interests) {
            setProfile((prev) => {
              const next = { ...prev, interests: prefs.interests };
              try {
                const stored = JSON.parse(localStorage.getItem(profileStorageKey) || "{}");
                stored.interests = prefs.interests;
                localStorage.setItem(profileStorageKey, JSON.stringify(stored));
              } catch { }
              return next;
            });
            setDraftProfile((prev) => ({ ...prev, interests: prefs.interests }));
          }
          if (Array.isArray(prefs.recentSearches) && prefs.recentSearches.length > 0) {
            const next = sanitizeRecentSearches(prefs.recentSearches);
            setRecentDbSearches(next);
            recentDbSearchesRef.current = next;
          }
        }
      })
      .catch(() => { });
  }, [profileStorageKey, dismissedSuggestionsStorageKey]);

  // Load Hot Topics Radar
  const loadHotTopics = useCallback(async (geoParam = null) => {
    try {
      const geo = geoParam || selectedRegionRef.current || "IN";
      const { data } = await apiClient.get("/api/trends/hot-topics", {
        params: { geo, region: geo },
      });
      if (data.success && Array.isArray(data.hotTopics)) {
        setHotTopics(data.hotTopics);
      }
    } catch (err) {
      console.warn("Hot topics radar error:", err);
    }
  }, []);

  useEffect(() => {
    loadHotTopics(selectedRegion);
  }, [selectedRegion, loadHotTopics]);

  const rememberSeen = useCallback(
    (posts) => {
      const seen = new Set(
        Array.from(seenRef.current).filter((item) => item && !String(item).startsWith("http") && String(item).length <= 80)
      );
      posts.forEach((post) => {
        const idStr = post?.id ? String(post.id) : "";
        if (idStr && !idStr.startsWith("http") && idStr.length <= 80) {
          seen.add(idStr);
        }
        const cKey = getClientPostKey(post);
        if (cKey && !cKey.startsWith("http") && cKey.length <= 80) {
          seen.add(cKey);
        }
      });
      const trimmed = Array.from(seen).slice(-MAX_SEEN_IDS);
      seenRef.current = new Set(trimmed);
      localStorage.setItem(seenStorageKey, JSON.stringify(trimmed));
    },
    [seenStorageKey]
  );

  // Load page with true infinite pagination (stable callback, reads current filter states safely via refs)
  const loadPage = useCallback(
    async ({
      reset = false,
      overrideProfile = null,
      overrideTopic = undefined,
      overrideMode = null,
      overrideRegion = null,
      overrideSearch = undefined,
      overrideFormat = undefined,
    } = {}) => {
      if (authLoading) return;
      const currentRequestId = ++loadRequestIdRef.current;
      if (!reset && loadingRef.current) return;
      if (!reset && exhaustedRef.current) return;
      if (reset) {
        scrollTrendFeedToTop();
        exhaustedRef.current = false;
        setItems([]);
      }
      loadingRef.current = true;
      setLoading(true);
      setError("");

      const targetPage = reset ? 1 : pageRef.current;
      const targetCursor = reset ? null : cursorRef.current;

      const activeProfile = overrideProfile || profileRef.current;
      const activeTopic = overrideTopic !== undefined ? overrideTopic : selectedTopicFilterRef.current;
      const activeMode = overrideMode || feedModeRef.current;
      const activeFormat = overrideFormat !== undefined ? overrideFormat : selectedFormatRef.current;
      const activeNiche = selectedNicheRef.current;
      const activeRegion = overrideRegion || selectedRegionRef.current || "IN";
      const activeSearch = overrideSearch !== undefined ? overrideSearch : debouncedSearchRef.current;
      debouncedSearchRef.current = activeSearch;

      try {
        const topicIds = activeProfile?.selectedTopicIds || selectedTopicIdsRef.current || [];
        const searches = recentDbSearchesRef.current || [];
        const isPersonalized =
          activeMode === "personalized" && (topicIds.length > 0 || activeProfile?.interests || searches.length > 0);

        const interestQuery = [activeProfile?.work, activeProfile?.interests, activeProfile?.goal]
          .filter(Boolean)
          .join(",");

        const compactSeen = Array.from(seenRef.current)
          .filter((item) => item && !String(item).startsWith("http") && String(item).length <= 80)
          .slice(-60);

        const params = {
          limit: PAGE_SIZE,
          page: targetPage,
          cursor: targetCursor || undefined,
          type: activeFormat,
          category: activeNiche,
          region: activeRegion,
          search: activeSearch || undefined,
          seed: refreshSeedRef.current || undefined,
          seen: compactSeen.join(",") || undefined,
        };

        if (!activeSearch) {
          if (activeTopic) {
            params.topic = activeTopic;
          } else {
            if (topicIds.length > 0) {
              params.topics = topicIds.join(",");
            }
            if (searches.length > 0) {
              params.searches = searches.join(",");
            }
            if (interestQuery) {
              params.interests = interestQuery;
            }
          }
        }

        const { data } = await apiClient.get("/api/trends/feed", { params });

        if (currentRequestId !== loadRequestIdRef.current) {
          // Stale request discarded (e.g. user switched country or tab while previous request was in flight)
          return;
        }

        const nextItems = data.items || [];
        rememberSeen(nextItems);

        setItems((current) => {
          const combined = reset ? nextItems : [...current, ...nextItems];
          return dedupeClientPosts(combined);
        });

        cursorRef.current = data.nextCursor || null;
        pageRef.current = targetPage + 1;
        setInitialLoaded(true);
      } catch (err) {
        if (currentRequestId !== loadRequestIdRef.current) return;
        setError(err.response?.data?.error || err.message || "Failed to load trend sparks.");
      } finally {
        if (currentRequestId === loadRequestIdRef.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [rememberSeen, authLoading, user?.userId, user?.id]
  );
  loadPageRef.current = loadPage;

  // Always scroll to top when Trend Feed page is opened / mounted
  useEffect(() => {
    scrollTrendFeedToTop();
    const rafId = requestAnimationFrame(scrollTrendFeedToTop);
    const timer = setTimeout(scrollTrendFeedToTop, 100);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, []);

  // Immediate search execution (real-time live feed update without requiring manual page refresh)
  const handleExecuteSearch = useCallback(
    (rawTerm, registerTopic = true) => {
      const term = String(rawTerm || "").trim().replace(/^#/, "");
      if (!term || term.length < 2) return;
      // Keep searched term visible inside the input until the user clears it
      setSearchQuery(term);
      setDebouncedSearch(term);
      debouncedSearchRef.current = term;
      setSelectedTopicFilter(null);
      selectedTopicFilterRef.current = null;
      pageRef.current = 1;
      cursorRef.current = null;
      seenRef.current = new Set();
      setItems([]);
      if (registerTopic) {
        registerSearchTopic(term);
      }
      loadPage({ reset: true, overrideSearch: term, overrideTopic: null });
    },
    [registerSearchTopic, loadPage]
  );

  // Clear active search and return immediately to normal/personalized feed
  const handleClearSearch = useCallback(() => {
    setSearchQuery("");
    setDebouncedSearch("");
    debouncedSearchRef.current = "";
    setSelectedTopicFilter(null);
    selectedTopicFilterRef.current = null;
    pageRef.current = 1;
    cursorRef.current = null;
    refreshSeedRef.current =
      ((refreshSeedRef.current || 1) + 1 + Math.floor(Math.random() * 97)) % 1000000 || 1;
    setItems([]);
    loadPage({ reset: true, overrideSearch: "", overrideTopic: null });
  }, [loadPage]);

  // Turn off suggestion pill from topics rail (topic feed still keeps all search topics!)
  const handleDismissSuggestion = useCallback(
    (term) => {
      const cleanTerm = String(term || "").trim().toLowerCase().replace(/^#/, "");
      if (!cleanTerm) return;

      // 1. Mark as dismissed in state & localStorage so the pill is hidden from the suggestions rail
      setDismissedSuggestions((prev) => {
        const next = new Set(prev);
        next.add(cleanTerm);
        try {
          localStorage.setItem(dismissedSuggestionsStorageKey, JSON.stringify(Array.from(next)));
        } catch { }
        dismissedSuggestionsRef.current = next;
        return next;
      });

      // 2. If user was viewing only this single search, clear search to return to All Topics feed
      if (debouncedSearchRef.current.toLowerCase() === cleanTerm) {
        handleClearSearch();
      }
    },
    [dismissedSuggestionsStorageKey, handleClearSearch]
  );

  // Trigger reload on filter changes (format, category niche, country region, feed mode)
  useEffect(() => {
    if (authLoading) return;
    pageRef.current = 1;
    cursorRef.current = null;
    loadPage({ reset: true });
  }, [
    authLoading,
    selectedFormat,
    selectedNiche,
    selectedRegion,
    feedMode,
    loadPage,
  ]);

  // Infinite scroll observer
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !loadingRef.current) {
          loadPage({ reset: false });
        }
      },
      { rootMargin: "1000px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadPage]);

  // Bookmark / Save
  const toggleSaveIdea = (post) => {
    const exists = savedIdeas.some((item) => item.id === post.id);
    let updated;
    if (exists) {
      updated = savedIdeas.filter((item) => item.id !== post.id);
      toast("Removed from Inspiration Board", { icon: "🗑️" });
    } else {
      updated = [post, ...savedIdeas];
      toast.success("Saved to Inspiration Board!");
    }
    setSavedIdeas(updated);
    localStorage.setItem(savedIdeasStorageKey, JSON.stringify(updated));
  };

  const clearAllSavedIdeas = () => {
    setSavedIdeas([]);
    localStorage.removeItem(savedIdeasStorageKey);
    toast("Inspiration Board cleared");
  };

  const handleOpenRemix = (post) => {
    setRemixPost(post);
    setShowRemixDrawer(true);
  };

  const handleOpenComposer = (postOrPayload) => {
    if (postOrPayload.caption && postOrPayload.mediaUrl !== undefined) {
      setComposerInitialData({
        caption: postOrPayload.caption,
        mediaUrls: postOrPayload.mediaUrl ? [postOrPayload.mediaUrl] : [],
        hashtags: [],
      });
    } else {
      const post = postOrPayload;
      const initialText = `${post.title || post.caption || "Trending insight"}\n\nVia ${post.source_platform?.toUpperCase() || "TREND"} (${post.source_url || ""})`;
      const mediaUrls = getBestMediaUrls(post);
      if (
        (post.source_platform === "youtube" || post.target_platform === "youtube") &&
        getYouTubeVideoId(post) &&
        !getDirectVideoUrl(post)
      ) {
        toast("YouTube videos can't be downloaded directly — loaded thumbnail & idea into Composer.", {
          icon: "ℹ️",
          duration: 4500,
        });
      }
      setComposerInitialData({
        caption: initialText,
        mediaUrls,
        hashtags: (post.niche_tags || []).filter((t) => t && !t.includes(" ")),
      });
    }
    setComposerOpen(true);
  };

  const handleUseIdea = (post) => {
    // Immediately open Composer with this trend's media and caption!
    handleOpenComposer(post);
  };

  // Clear active tuned filter and return immediately to all formats feed
  const handleClearTunedFilter = useCallback(() => {
    setActiveTunedFilter(null);
    activeTunedFilterRef.current = null;
    setSelectedFormat("all");
    selectedFormatRef.current = "all";
    setSelectedTopicFilter(null);
    selectedTopicFilterRef.current = null;
    pageRef.current = 1;
    cursorRef.current = null;
    seenRef.current = new Set();
    setItems([]);
    loadPage({ reset: true, overrideFormat: "all", overrideTopic: null, overrideSearch: "" });
  }, [loadPage]);

  // Reset all user interest topics, searches, tuning, and reload clean general trend feed
  const handleResetFeed = useCallback(async () => {
    if (resettingFeed) return;
    setResettingFeed(true);
    try {
      if (user?.userId || user?.id || user?.email) {
        try {
          await apiClient.delete("/api/trends/preferences");
        } catch (err) {
          console.warn("[TREND-FEED] Could not reset preferences in database:", err?.message);
        }
      }

      try {
        localStorage.removeItem(profileStorageKey);
        localStorage.removeItem(onboardingStorageKey);
        localStorage.removeItem(dismissedSuggestionsStorageKey);
        localStorage.removeItem(seenStorageKey);
      } catch { }

      const freshProfile = emptyProfile();
      setSelectedTopicIds([]);
      selectedTopicIdsRef.current = [];
      setRecentDbSearches([]);
      recentDbSearchesRef.current = [];
      setProfile(freshProfile);
      setDraftProfile(freshProfile);
      profileRef.current = freshProfile;
      setDismissedSuggestions(new Set());
      dismissedSuggestionsRef.current = new Set();
      setActiveTunedFilter(null);
      activeTunedFilterRef.current = null;
      setSelectedTopicFilter(null);
      selectedTopicFilterRef.current = null;
      setSearchQuery("");
      setDebouncedSearch("");
      debouncedSearchRef.current = "";
      setSelectedFormat("all");
      selectedFormatRef.current = "all";
      setSelectedNiche("all");
      selectedNicheRef.current = "all";
      setFeedMode("personalized");
      feedModeRef.current = "personalized";
      onboardingTriggeredRef.current = false;

      seenRef.current = new Set();
      pageRef.current = 1;
      cursorRef.current = null;
      refreshSeedRef.current =
        ((refreshSeedRef.current || 1) + 1 + Math.floor(Math.random() * 97)) % 1000000 || 1;
      setItems([]);

      // Immediately open the topic onboarding modal so user can pick fresh interests right after reset
      onboardingTriggeredRef.current = true;
      setInterestModalMode("onboarding");
      setShowInterestModal(true);

      toast.success("All interest topics reset!");
      await loadPage({
        reset: true,
        overrideProfile: freshProfile,
        overrideTopic: null,
        overrideSearch: "",
        overrideFormat: "all",
        overrideMode: "personalized",
      });
    } finally {
      setResettingFeed(false);
    }
  }, [
    resettingFeed,
    user?.userId,
    user?.id,
    user?.email,
    profileStorageKey,
    onboardingStorageKey,
    dismissedSuggestionsStorageKey,
    seenStorageKey,
    loadPage,
  ]);

  const handleSaveInterests = async (nextSelectedTopicIds = selectedTopicIds, updatedProfile = draftProfile) => {
    const isTuneModal = interestModalMode === "tune";
    const existingInterests = profileRef.current?.interests || "";
    let customInterests = isTuneModal
      ? (updatedProfile?.interests?.trim() || "")
      : (existingInterests || updatedProfile?.interests?.trim() || "");

    const roleTerm = isTuneModal
      ? (updatedProfile?.work?.trim() || "")
      : (profileRef.current?.work || updatedProfile?.work?.trim() || "");

    const goalTerm = isTuneModal
      ? (updatedProfile?.goal?.trim() || "")
      : (profileRef.current?.goal || updatedProfile?.goal?.trim() || "");

    // If tuned in Tune modal, detect format (e.g. "short video", "reels" -> "shorts")
    const detectedFormat = isTuneModal && goalTerm ? (detectFormatFromGoal(goalTerm) || "all") : null;
    if (detectedFormat) {
      setSelectedFormat(detectedFormat);
      selectedFormatRef.current = detectedFormat;
    }

    // Guarantee that recent searched topics are preserved in custom interests
    if (recentDbSearches.length > 0) {
      const mergedList = Array.from(new Set([
        ...customInterests.split(",").map((s) => s.trim()).filter(Boolean),
        ...recentDbSearches,
      ]));
      customInterests = mergedList.join(", ");
    }

    const hasSavedInterests = (Array.isArray(nextSelectedTopicIds) && nextSelectedTopicIds.length > 0) || Boolean(customInterests) || Boolean(roleTerm);

    if (hasSavedInterests) {
      try {
        localStorage.setItem(onboardingStorageKey, "true");
        onboardingTriggeredRef.current = true;
      } catch { }
    } else {
      try {
        localStorage.removeItem(onboardingStorageKey);
      } catch { }
    }

    setSelectedTopicIds(nextSelectedTopicIds);

    // Extract all tuned terms (creator role + custom keywords) to immediately show on the Topics Rail as interest topics!
    const newTunedTerms = [];
    if (roleTerm && roleTerm.length > 1) {
      newTunedTerms.push(roleTerm);
    }
    if (customInterests) {
      customInterests.split(",").forEach((item) => {
        const t = item.trim();
        if (t.length > 1 && !newTunedTerms.includes(t)) {
          newTunedTerms.push(t);
        }
      });
    }

    // Also un-dismiss any tuned terms from dismissedSuggestions so they appear as suggestion pills on the rail
    if (newTunedTerms.length > 0) {
      setDismissedSuggestions((prev) => {
        const next = new Set(prev);
        newTunedTerms.forEach((t) => next.delete(t.toLowerCase()));
        try {
          localStorage.setItem(dismissedSuggestionsStorageKey, JSON.stringify(Array.from(next)));
        } catch { }
        dismissedSuggestionsRef.current = next;
        return next;
      });

      // Post each new tuned term to search-history API so it is saved in DB recentSearches
      newTunedTerms.forEach((t) => {
        apiClient.post("/api/trends/search-history", { query: t }).catch(() => {});
      });
    }

    const updatedSearches = sanitizeRecentSearches([...newTunedTerms, ...recentDbSearches]);
    setRecentDbSearches(updatedSearches);
    recentDbSearchesRef.current = updatedSearches;

    const nextProfile = {
      work: roleTerm,
      interests: customInterests,
      goal: goalTerm,
      selectedTopicIds: nextSelectedTopicIds,
      recentSearches: updatedSearches,
      onboarded: hasSavedInterests,
    };

    setProfile(nextProfile);
    setDraftProfile(nextProfile);
    profileRef.current = nextProfile;
    setSelectedTopicFilter(null);
    selectedTopicFilterRef.current = null;
    setFeedMode("personalized");
    feedModeRef.current = "personalized";
    try {
      localStorage.setItem(profileStorageKey, JSON.stringify(nextProfile));
    } catch {
      // ignore
    }

    // If tuned via Tune modal, create activeTunedFilter dedicated view
    if (isTuneModal) {
      const tunedLabel = [roleTerm, customInterests].filter(Boolean).join(", ");
      if (tunedLabel || detectedFormat) {
        const filterObj = {
          label: tunedLabel || "Custom Tuning",
          format: detectedFormat || "all",
          terms: newTunedTerms,
        };
        setActiveTunedFilter(filterObj);
        activeTunedFilterRef.current = filterObj;
      }
    }

    setShowInterestModal(false);
    toast.success(
      interestModalMode === "tune"
        ? (detectedFormat === "shorts" ? "Tuned to Shorts & Reels!" : "Tuning saved to database & feed refreshed!")
        : (nextSelectedTopicIds.length > 0
          ? `Saved ${nextSelectedTopicIds.length} topic${nextSelectedTopicIds.length === 1 ? "" : "s"} & personalized feed!`
          : "Preferences saved to database!")
    );

    // Persist strictly to Supabase for this user AND await completion so DB is updated before feed fetch!
    try {
      await apiClient.post("/api/trends/preferences", nextProfile);
    } catch (err) {
      console.warn("[TREND-FEED] Could not save preferences to database:", err?.message);
    }

    seenRef.current = new Set();
    setItems([]);
    pageRef.current = 1;
    cursorRef.current = null;
    loadPage({
      reset: true,
      overrideProfile: nextProfile,
      overrideTopic: null,
      overrideFormat: detectedFormat || undefined,
      overrideMode: "personalized",
    });
  };

  const handleSkipInterests = () => {
    try {
      // Do NOT save permanent onboarding to localStorage on skip
      localStorage.removeItem(onboardingStorageKey);
      onboardingTriggeredRef.current = true;
    } catch {
      // ignore
    }
    // Do NOT post onboarded: true to DB! Keep DB interests empty so next refresh will show modal again
    setShowInterestModal(false);
  };

  const handleCloseModal = () => {
    if (interestModalMode === "onboarding") {
      try {
        // Do NOT save permanent onboarding to localStorage on close without saving
        localStorage.removeItem(onboardingStorageKey);
        onboardingTriggeredRef.current = true;
      } catch { }
      // Do NOT send onboarded: true to DB! Keep DB interests empty so next refresh will show modal again
    }
    setShowInterestModal(false);
  };

  const [headerPortalEl, setHeaderPortalEl] = useState(() =>
    typeof document !== "undefined" ? document.getElementById("header-left-portal") : null
  );

  useEffect(() => {
    if (!headerPortalEl) {
      const el = document.getElementById("header-left-portal");
      if (el) setHeaderPortalEl(el);
    }
  }, [headerPortalEl]);

  const headerContent = (
    <div className="flex items-center justify-between w-full gap-2 sm:gap-3">
      <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-100 whitespace-nowrap leading-none">
        Explore Trends
      </h1>

      {/* Header Right Actions: Search + Tools */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-1 justify-end max-w-xl">
        {/* Integrated Search Bar */}
        <div className="relative w-36 sm:w-52 md:w-64">
          <button
            type="button"
            onClick={() => handleExecuteSearch(searchQuery, true)}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors cursor-pointer"
            title="Search topic"
          >
            <Search size={13} />
          </button>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSearchQuery(val);
              if (!val.trim() && debouncedSearchRef.current) {
                handleClearSearch();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleExecuteSearch(searchQuery, true);
              }
            }}
            placeholder="Search topics, creators, hooks..."
            className="w-full h-8 sm:h-9 pl-8 pr-7 rounded-xl bg-white dark:bg-[#161B22] border border-black/[0.08] dark:border-white/[0.08] text-xs font-normal text-neutral-900 dark:text-white placeholder:text-neutral-400 shadow-sm outline-none focus:border-neutral-400 dark:focus:border-neutral-600 transition-all"
          />
          {(searchQuery || debouncedSearch) && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 p-0.5 cursor-pointer"
              title="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Minimal Region Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setRegionOpen(!regionOpen)}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-white dark:bg-[#161B22] border border-black/[0.08] dark:border-white/[0.08] text-xs font-medium text-neutral-700 dark:text-neutral-300 shadow-sm inline-flex items-center gap-1 sm:gap-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
          >
            <span>{REGION_OPTIONS.find((r) => r.code === selectedRegion)?.flag || "🇮🇳"}</span>
            <span className="hidden md:inline text-xs">
              {REGION_OPTIONS.find((r) => r.code === selectedRegion)?.label || "India"}
            </span>
            <ChevronDown
              size={12}
              className={`text-neutral-400 transition-transform ${regionOpen ? "rotate-180" : ""}`}
            />
          </button>

          <AnimatePresence>
            {regionOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setRegionOpen(false)} />
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-full mt-1.5 w-44 bg-white dark:bg-[#161B22] border border-black/[0.08] dark:border-white/[0.08] rounded-xl shadow-xl overflow-hidden z-40 py-1"
                >
                  {REGION_OPTIONS.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => {
                        if (selectedRegion === r.code) {
                          setRegionOpen(false);
                          return;
                        }
                        setSelectedRegion(r.code);
                        selectedRegionRef.current = r.code;
                        try {
                          localStorage.setItem("qp_trend_region", r.code);
                        } catch { }
                        setRegionOpen(false);
                        seenRef.current = new Set();
                        pageRef.current = 1;
                        cursorRef.current = null;
                        setItems([]);
                        loadHotTopics(r.code);
                        toast.success(`Country switched to ${r.label}`);
                      }}
                      className={`w-full text-left px-3.5 py-2 text-xs font-medium flex items-center gap-2 transition-colors ${selectedRegion === r.code
                        ? "bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-white font-bold"
                        : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                        }`}
                    >
                      <span>{r.flag}</span>
                      <span>{r.label}</span>
                    </button>
                  ))}
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>

        {/* Saved Inspiration Board Pill */}
        <button
          type="button"
          onClick={() => setShowSavedDrawer(true)}
          className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-white dark:bg-[#161B22] border border-black/[0.08] dark:border-white/[0.08] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 shadow-sm inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
        >
          <BookmarkCheck size={13} className="text-amber-500" />
          <span className="hidden sm:inline">Saved</span>
          {savedIdeas.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-[10px] font-bold">
              {savedIdeas.length}
            </span>
          )}
        </button>

        {/* Personalize Interests / Tune Button */}
        <button
          type="button"
          onClick={() => {
            setInterestModalMode("tune");
            setShowInterestModal(true);
          }}
          className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-white dark:bg-[#161B22] border border-black/[0.08] dark:border-white/[0.08] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 shadow-sm inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          title="Fine-tune keywords, role & topics"
        >
          <SlidersHorizontal size={12} />
          <span className="hidden sm:inline">Tune</span>
          {selectedTopicIds.length > 0 && (
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500 flex-shrink-0" />
          )}
        </button>

        {/* Refresh Action */}
        <button
          type="button"
          onClick={() => {
            refreshSeedRef.current =
              ((refreshSeedRef.current || 1) + 1 + Math.floor(Math.random() * 97)) % 1000000 || 1;
            pageRef.current = 1;
            cursorRef.current = null;
            loadPage({ reset: true });
          }}
          disabled={loading}
          className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100 text-xs font-medium shadow-sm inline-flex items-center gap-1 sm:gap-1.5 transition-all disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen bg-[var(--canvas,#f5f1ec)] dark:bg-[#0B0F17] text-neutral-900 dark:text-neutral-100 transition-colors"
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 7rem)",
      }}
    >
      {/* Portals the Explore Trends header row directly into the top Header bar's empty space */}
      {headerPortalEl && createPortal(headerContent, headerPortalEl)}

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-1.5 sm:pt-2">
        {/* Fallback inline header if portal target not mounted */}
        {!headerPortalEl && (
          <header className="mb-2 space-y-2">
            {headerContent}
          </header>
        )}

        {/* 2. UNIFIED COMPACT CREATOR COMMAND BAR: FIXED TABS + ONLY HASHTAGS SCROLLABLE */}
        <div className="rounded-xl bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-md border border-black/[0.07] dark:border-white/[0.08] shadow-xs px-2.5 sm:px-3 py-1.5 sm:py-2 mb-2 sm:mb-2.5">
          <div className="flex items-center gap-2 w-full min-w-0">
            {/* Format / Platform Tabs (Fixed on left, never scrolls off) */}
            <div className="flex items-center gap-1 flex-shrink-0">
              {FORMAT_TABS.map((tab) => {
                const active = selectedFormat === tab.id;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setSelectedFormat(tab.id);
                      selectedFormatRef.current = tab.id;
                      if (activeTunedFilterRef.current) {
                        setActiveTunedFilter((prev) => (prev ? { ...prev, format: tab.id } : null));
                      }
                    }}
                    className={`h-7 px-2.5 sm:px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all inline-flex items-center gap-1.5 ${active
                      ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 shadow-xs"
                      : "bg-neutral-100/70 hover:bg-neutral-200/80 dark:bg-neutral-800/60 dark:hover:bg-neutral-700/80 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                      }`}
                  >
                    {tab.iconSvg ? (
                      <img src={tab.iconSvg} alt="" className="w-3.5 h-3.5 object-contain flex-shrink-0" />
                    ) : Icon ? (
                      <Icon size={12} className="flex-shrink-0" />
                    ) : null}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Divider between platform tabs and trending tags */}
            {hotTopics.length > 0 && (
              <span className="w-px h-4 bg-black/10 dark:bg-white/10 flex-shrink-0 mx-0.5" />
            )}

            {/* Hot Topics Section: Fixed Label + ONLY Hashtags Scrollable */}
            {hotTopics.length > 0 && (
              <div className="flex items-center gap-1.5 flex-1 min-w-0 text-xs overflow-hidden">
                {/* Fixed Label without blinking dot */}
                <div className="flex items-center gap-1 flex-shrink-0 text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider pl-0.5 select-none">
                  <Flame size={12} className="text-amber-500 fill-amber-500 flex-shrink-0" />
                  <span className="hidden sm:inline">TRENDING:</span>
                </div>

                {/* ONLY Trending Hashtags Scrollable */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 py-0.5">
                  {hotTopics.map((topic, idx) => {
                    const isCurrent = (debouncedSearch || searchQuery).toLowerCase() === topic.query.toLowerCase();
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (isCurrent) {
                            handleClearSearch();
                          } else {
                            setSelectedNiche("all");
                            selectedNicheRef.current = "all";
                            handleExecuteSearch(topic.query);
                          }
                        }}
                        className={`h-6.5 px-2.5 rounded-full text-[11px] whitespace-nowrap transition-all border flex items-center gap-1 flex-shrink-0 cursor-pointer ${isCurrent
                          ? "bg-amber-500 text-white border-amber-500 font-bold shadow-xs"
                          : "bg-black/[0.02] dark:bg-white/[0.03] border-black/[0.06] dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-amber-500/50 hover:text-amber-600 dark:hover:text-amber-400"
                          }`}
                        title={topic.volume ? `${topic.volume} searches/mentions` : "Live trend"}
                      >
                        <span>#{topic.query}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Tuned Filter Active Status Banner */}
          {activeTunedFilter && !debouncedSearch && (
            <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50 text-xs mt-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <SlidersHorizontal size={12} className="text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <span className="text-neutral-600 dark:text-neutral-300 text-[11px]">Tuned View:</span>
                <span className="font-bold text-neutral-900 dark:text-white truncate text-[11px]">
                  "{activeTunedFilter.label}"
                </span>
                {activeTunedFilter.format && activeTunedFilter.format !== "all" && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-[10px] font-bold uppercase">
                    {activeTunedFilter.format === "shorts" ? "Shorts & Reels" : activeTunedFilter.format}
                  </span>
                )}
                {items.length > 0 && (
                  <span className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                    • {items.length} sparks
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleClearTunedFilter}
                className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline px-1.5 py-0.5 transition-colors flex-shrink-0 cursor-pointer flex items-center gap-0.5"
              >
                <span>Reset</span>
                <X size={11} />
              </button>
            </div>
          )}
        </div>

        {/* 2B. USER'S CURATED & SEARCHED TOPICS RAIL */}
        {(totalTopicsCount > 0 || Boolean(profile?.interests?.trim()) || Boolean(profile?.work?.trim()) || Boolean(debouncedSearch) || Boolean(activeTunedFilter)) && (
          <div className="rounded-xl bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-md border border-black/[0.07] dark:border-white/[0.08] shadow-xs px-2.5 sm:px-3 py-1.5 mb-2 sm:mb-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0">
              {/* All Topics Combined Pill */}
              <button
                type="button"
                onClick={() => {
                  setSelectedTopicFilter(null);
                  selectedTopicFilterRef.current = null;
                  if (debouncedSearchRef.current || searchQuery) {
                    handleClearSearch();
                  } else {
                    pageRef.current = 1;
                    cursorRef.current = null;
                    seenRef.current = new Set();
                    setItems([]);
                    loadPage({ reset: true, overrideTopic: null, overrideSearch: "" });
                  }
                }}
                className={`h-7 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all inline-flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
                  selectedTopicFilter === null && !debouncedSearch && !activeTunedFilter
                    ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 shadow-xs"
                    : "bg-neutral-100/70 hover:bg-neutral-200/80 dark:bg-neutral-800/60 dark:hover:bg-neutral-700/80 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                }`}
              >
                <span>All My Topics</span>
              </button>

              {/* Tuned Filter Tab with Cross Option */}
              {activeTunedFilter && (
                <div className="h-7 pl-2.5 pr-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all inline-flex items-center gap-1.5 flex-shrink-0 border bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-600 shadow-xs">
                  <SlidersHorizontal size={11} className="text-white" />
                  <span className="max-w-[150px] sm:max-w-[200px] truncate">
                    Tuned: {activeTunedFilter.label}
                  </span>
                  {activeTunedFilter.format !== "all" && (
                    <span className="text-[10px] uppercase font-bold bg-white/20 px-1 py-0.2 rounded">
                      {activeTunedFilter.format === "shorts" ? "Shorts" : activeTunedFilter.format}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleClearTunedFilter}
                    className="p-0.5 hover:bg-black/20 rounded-md transition-colors cursor-pointer text-white/90 hover:text-white"
                    title="Close tuned tab"
                  >
                    <X size={11} />
                  </button>
                </div>
              )}

              {/* Selected Onboarding Topics */}
              {selectedTopicIds.map((topicId) => {
                const topicDef = TREND_INTEREST_TOPICS.find((t) => t.id === topicId);
                if (!topicDef) return null;
                const isSelected = selectedTopicFilter === topicId;
                return (
                  <button
                    key={topicId}
                    type="button"
                    onClick={() => {
                      const next = isSelected ? null : topicId;
                      setSelectedTopicFilter(next);
                      selectedTopicFilterRef.current = next;
                      setSearchQuery("");
                      setDebouncedSearch("");
                      debouncedSearchRef.current = "";
                      pageRef.current = 1;
                      cursorRef.current = null;
                      seenRef.current = new Set();
                      setItems([]);
                      loadPage({ reset: true, overrideTopic: next, overrideSearch: "" });
                    }}
                    className={`h-7 px-2.5 sm:px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-all inline-flex items-center gap-1.5 flex-shrink-0 border cursor-pointer ${
                      isSelected
                        ? "bg-sky-600 text-white border-sky-600 font-bold shadow-xs"
                        : "bg-neutral-100/70 hover:bg-neutral-200/80 dark:bg-neutral-800/60 dark:hover:bg-neutral-700/80 text-neutral-700 dark:text-neutral-300 border-black/[0.04] dark:border-white/[0.06]"
                    }`}
                  >
                    {topicDef.icon ? (
                      <topicDef.icon size={13} strokeWidth={2.2} className="flex-shrink-0" />
                    ) : (
                      <span>{topicDef.emoji}</span>
                    )}
                    <span>{topicDef.label}</span>
                  </button>
                );
              })}

              {/* Searched Topic Suggestion Pills (Dismissable suggestions, full feed remains active for all searched topics!) */}
              {visibleSearchedTopics.map((term) => {
                const isCurrentSearch = debouncedSearch.toLowerCase() === term.toLowerCase();
                return (
                  <div
                    key={term}
                    className={`h-7 pl-2.5 pr-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all inline-flex items-center gap-1 flex-shrink-0 border ${
                      isCurrentSearch
                        ? "bg-amber-500 text-white border-amber-500 font-bold shadow-xs"
                        : "bg-neutral-100/70 hover:bg-neutral-200/80 dark:bg-neutral-800/60 dark:hover:bg-neutral-700/80 text-neutral-700 dark:text-neutral-300 border-black/[0.04] dark:border-white/[0.06]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isCurrentSearch) {
                          handleClearSearch();
                        } else {
                          handleExecuteSearch(term);
                        }
                      }}
                      className="inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Search size={10} className={isCurrentSearch ? "text-white" : "text-amber-500"} />
                      <span>{term}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDismissSuggestion(term);
                      }}
                      className="p-0.5 hover:bg-black/10 dark:hover:bg-white/10 rounded-md transition-colors cursor-pointer text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                      title={`Turn off suggestion "${term}"`}
                    >
                      <X size={10} />
                    </button>
                  </div>
                );
              })}
              </div>

              {/* Distinct Reset Feed Button pinned on right side of Topics Rail */}
              <div className="flex items-center gap-2 flex-shrink-0 pl-1.5 border-l border-black/[0.07] dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleResetFeed}
                  disabled={loading || resettingFeed}
                  className="h-7 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200/80 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white hover:border-rose-500 dark:hover:bg-rose-600 dark:hover:text-white text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer shadow-2xs"
                  title="Clear all saved interest topics & reset feed"
                >
                  <Trash2 size={11} className={resettingFeed ? "animate-pulse" : ""} />
                  <span>{resettingFeed ? "Resetting..." : "Reset Feed"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. TREND FEED CONTENT */}
        {error ? (
          <div className="p-8 text-center bg-white dark:bg-[#161B22] rounded-2xl border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 font-semibold shadow-sm max-w-md mx-auto my-10">
            <p className="text-sm">{error}</p>
            <button
              onClick={() => loadPage({ reset: true })}
              className="mt-3 px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        ) : items.length === 0 && !loading ? (
          <div className="p-12 text-center bg-white dark:bg-[#161B22] rounded-2xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm max-w-md mx-auto my-12">
            <Flame size={36} className="mx-auto text-amber-500 mb-2.5 opacity-80" />
            <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              No trends found
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 mb-5 leading-relaxed font-normal">
              Try switching format tabs, selecting another region, or clearing your search term.
            </p>
            <button
              onClick={() => {
                setSelectedFormat("all");
                setSelectedNiche("all");
                setSearchQuery("");
              }}
              className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 text-xs font-semibold shadow-sm"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          /* Pure Equal-Distribution Multi-Column Pinterest Waterfall */
          <div className="flex w-full gap-4 sm:gap-5 items-start">
            {columns.map((colItems, colIdx) => (
              <div key={colIdx} className="flex-1 min-w-0 flex flex-col gap-4 sm:gap-5">
                {colItems.map((post, postIdx) => (
                  <TrendCard
                    key={post.id || getClientPostKey(post) || `post-${colIdx}-${postIdx}`}
                    post={post}
                    onUseIdea={handleUseIdea}
                    onRemix={handleOpenRemix}
                    onCompose={handleOpenComposer}
                    onSave={toggleSaveIdea}
                    isSaved={savedIdeas.some((item) => item.id === post.id)}
                    onOpenDetails={(p) => setDetailsPost(p)}
                  />
                ))}

                {/* Skeletons distributed simultaneously in all columns while loading */}
                {loading && (
                  <>
                    <TrendCardSkeleton
                      heightClass={SKELETON_HEIGHTS[(colIdx * 2) % SKELETON_HEIGHTS.length]}
                    />
                    <TrendCardSkeleton
                      heightClass={SKELETON_HEIGHTS[(colIdx * 2 + 1) % SKELETON_HEIGHTS.length]}
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 4. INFINITE SCROLL SENTINEL WITH SUBTLE STATUS */}
        <div ref={sentinelRef} className="min-h-[50px] flex items-center justify-center my-4 w-full">
          {loading && (
            <div className="flex items-center gap-2 py-2 select-none pointer-events-none">
              <motion.span
                animate={{ scale: [0.75, 1.25, 0.75], opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 0.9, repeat: Infinity, delay: 0, ease: "easeInOut" }}
                className="w-2.5 h-2.5 rounded-full bg-[#FF5600] shadow-[0_1px_6px_rgba(255,86,0,0.45)]"
              />
              <motion.span
                animate={{ scale: [0.75, 1.25, 0.75], opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 0.9, repeat: Infinity, delay: 0.2, ease: "easeInOut" }}
                className="w-2.5 h-2.5 rounded-full bg-neutral-900 dark:bg-white shadow-[0_1px_4px_rgba(0,0,0,0.15)]"
              />
              <motion.span
                animate={{ scale: [0.75, 1.25, 0.75], opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 0.9, repeat: Infinity, delay: 0.4, ease: "easeInOut" }}
                className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-[0_1px_6px_rgba(245,158,11,0.45)]"
              />
            </div>
          )}
        </div>
      </div>

      {/* 5. REFINED TREND DETAILS BOTTOM SHEET */}
      <TrendDetailsBottomSheet
        isOpen={Boolean(detailsPost)}
        onClose={() => setDetailsPost(null)}
        post={detailsPost}
        onRemix={handleOpenRemix}
        onCompose={handleOpenComposer}
        onSave={toggleSaveIdea}
        isSaved={detailsPost ? savedIdeas.some((item) => item.id === detailsPost.id) : false}
      />

      {/* 6. AI CREATIVE REMIX STUDIO DRAWER */}
      <TrendRemixDrawer
        isOpen={showRemixDrawer}
        onClose={() => setShowRemixDrawer(false)}
        trendPost={remixPost}
        onSendToComposer={(payload) => {
          setShowRemixDrawer(false);
          handleOpenComposer(payload);
        }}
      />

      {/* 7. SAVED IDEAS BOARD DRAWER */}
      <SavedIdeasDrawer
        isOpen={showSavedDrawer}
        onClose={() => setShowSavedDrawer(false)}
        savedPosts={savedIdeas}
        onRemove={(id) => {
          setSavedIdeas((cur) => {
            const updated = cur.filter((p) => p.id !== id);
            localStorage.setItem(savedIdeasStorageKey, JSON.stringify(updated));
            return updated;
          });
        }}
        onRemix={handleOpenRemix}
        onCompose={handleOpenComposer}
        onClearAll={clearAllSavedIdeas}
      />

      {/* 8. POST COMPOSER MODAL */}
      <ComposerModal
        isOpen={composerOpen}
        onClose={() => setComposerOpen(false)}
        initialCaption={composerInitialData.caption}
        initialMediaUrls={composerInitialData.mediaUrls}
        initialHashtags={composerInitialData.hashtags}
        onPostCreated={() => {
          seenRef.current.clear();
          pageRef.current = 1;
          cursorRef.current = null;
          loadPageRef.current && loadPageRef.current({ reset: true });
        }}
      />

      {/* 9. ATTRACTIVE ONBOARDING & TUNE MODAL */}
      <AnimatePresence>
        {showInterestModal && (
          <CreatorInterestModal
            isOpen={showInterestModal}
            mode={interestModalMode}
            initialTopicIds={selectedTopicIds}
            initialProfile={draftProfile}
            onSave={handleSaveInterests}
            onSkip={handleSkipInterests}
            onClose={handleCloseModal}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
