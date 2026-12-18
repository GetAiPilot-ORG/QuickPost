/**
 * Curated starter niches, per-topic visual metadata, and Spotify-style
 * related-topic graph for Trend Feed onboarding.
 * All topic IDs map 1:1 with `TREND_TOPIC_REGISTRY` on the backend.
 */

export const STARTER_TOPIC_IDS = [
  "ai_chatgpt",
  "startups_saas",
  "creator_economy",
  "reels_video",
  "marketing_growth",
  "design_3d",
  "tech_gadgets",
  "fitness_gym",
  "travel_nomad",
  "food_cooking",
  "gaming_stream",
  "finance_stocks",
];

export const TOPIC_META = {
  // Tech & AI
  ai_chatgpt: { subtitle: "LLMs, agents & prompts", accent: "violet" },
  tech_gadgets: { subtitle: "Setups, gear & hardware", accent: "sky" },
  coding_dev: { subtitle: "Apps, APIs & dev tools", accent: "indigo" },
  science_space: { subtitle: "Spaceflight & discoveries", accent: "cyan" },
  robotics_hardware: { subtitle: "Drones, bots & engineering", accent: "teal" },
  cybersecurity_privacy: { subtitle: "Infosec & digital defense", accent: "emerald" },
  apple_ecosystem: { subtitle: "Mac, iOS & Apple gear", accent: "slate" },
  crypto_bitcoin: { subtitle: "Web3, Bitcoin & DeFi", accent: "amber" },

  // Business & Wealth
  startups_saas: { subtitle: "Founders & indie growth", accent: "orange" },
  marketing_growth: { subtitle: "Funnels, SEO & brand", accent: "emerald" },
  finance_stocks: { subtitle: "Markets, wealth & ETFs", accent: "teal" },
  real_estate: { subtitle: "Property & architecture", accent: "amber" },
  ecommerce_dropship: { subtitle: "DTC stores & online sales", accent: "violet" },
  creator_economy: { subtitle: "Monetize & grow reach", accent: "amber" },
  side_hustles: { subtitle: "Solopreneur & freelance", accent: "orange" },
  business_strategy: { subtitle: "Case studies & playbooks", accent: "indigo" },

  // Creative & Media
  reels_video: { subtitle: "Hooks, edits & viral clips", accent: "rose" },
  video_editing_vfx: { subtitle: "Cuts, color & sound", accent: "pink" },
  design_3d: { subtitle: "UI/UX, Blender & visuals", accent: "pink" },
  photography_gear: { subtitle: "Lenses, lighting & shots", accent: "sky" },
  architecture_interiors: { subtitle: "Spaces & modern design", accent: "teal" },
  typography_branding: { subtitle: "Logos, type & identity", accent: "violet" },
  animation_motion: { subtitle: "Motion graphics & CGI", accent: "indigo" },
  filmmaking_cinema: { subtitle: "Directing & camera craft", accent: "rose" },

  // Lifestyle & Health
  fitness_gym: { subtitle: "Workouts & physique", accent: "teal" },
  running_cardio: { subtitle: "Endurance & marathons", accent: "orange" },
  yoga_mindfulness: { subtitle: "Mobility & calm focus", accent: "emerald" },
  nutrition_mealprep: { subtitle: "High-protein & clean eats", accent: "teal" },
  biohacking_sleep: { subtitle: "Longevity, sleep & focus", accent: "cyan" },
  productivity_habits: { subtitle: "Systems & deep work", accent: "amber" },
  mindset_selfhelp: { subtitle: "Discipline & psychology", accent: "indigo" },
  books_learning: { subtitle: "Ideas & reading notes", accent: "sky" },
  skincare_beauty: { subtitle: "Routines & grooming", accent: "pink" },

  // Travel, Food & Style
  travel_nomad: { subtitle: "Destinations & escapes", accent: "cyan" },
  luxury_hiddenplaces: { subtitle: "Boutique stays & gems", accent: "amber" },
  food_cooking: { subtitle: "Recipes, cafes & spots", accent: "orange" },
  coffee_drinks: { subtitle: "Espresso, matcha & cafes", accent: "amber" },
  fashion_style: { subtitle: "Streetwear & outfits", accent: "rose" },
  sneakerhead_drops: { subtitle: "Kicks, drops & rotations", accent: "orange" },
  gardening_plants: { subtitle: "Indoor plants & greens", accent: "emerald" },
  diy_crafting: { subtitle: "Builds & maker crafts", accent: "amber" },

  // Entertainment & Pop
  gaming_stream: { subtitle: "Streams, clips & esports", accent: "indigo" },
  retro_nintendo: { subtitle: "Classics & handhelds", accent: "rose" },
  cinema_movies: { subtitle: "Trailers, film & series", accent: "violet" },
  anime_manga: { subtitle: "Series, art & studios", accent: "pink" },
  comedy_memes: { subtitle: "Skits, jokes & formats", accent: "amber" },
  music_audio: { subtitle: "Tracks & trending sounds", accent: "rose" },
  hiphop_beats: { subtitle: "Producers, beats & bars", accent: "violet" },
  podcasts_talks: { subtitle: "Creator talks & clips", accent: "sky" },
  cars_supercars: { subtitle: "F1, tuning & exotics", accent: "rose" },
  motorcycles_biker: { subtitle: "Superbikes & custom builds", accent: "orange" },
  history_lore: { subtitle: "Stories, empires & myth", accent: "amber" },
  pets_cuteanimals: { subtitle: "Dogs, cats & wildlife", accent: "teal" },
  nature_exploration: { subtitle: "Oceans, peaks & Earth", accent: "emerald" },
};

export const RELATED_TOPIC_MAP = {
  // Tech & AI
  ai_chatgpt: ["coding_dev", "robotics_hardware", "productivity_habits", "science_space", "startups_saas"],
  tech_gadgets: ["apple_ecosystem", "robotics_hardware", "photography_gear", "coding_dev", "gaming_stream"],
  coding_dev: ["cybersecurity_privacy", "apple_ecosystem", "business_strategy", "robotics_hardware", "productivity_habits", "ai_chatgpt"],
  science_space: ["robotics_hardware", "nature_exploration", "history_lore", "biohacking_sleep", "ai_chatgpt"],
  robotics_hardware: ["coding_dev", "science_space", "diy_crafting", "apple_ecosystem", "tech_gadgets"],
  cybersecurity_privacy: ["coding_dev", "crypto_bitcoin", "apple_ecosystem", "business_strategy", "ai_chatgpt"],
  apple_ecosystem: ["photography_gear", "productivity_habits", "video_editing_vfx", "coding_dev", "tech_gadgets"],
  crypto_bitcoin: ["business_strategy", "side_hustles", "cybersecurity_privacy", "real_estate", "finance_stocks"],

  // Business & Wealth
  startups_saas: ["business_strategy", "side_hustles", "ecommerce_dropship", "coding_dev", "ai_chatgpt"],
  marketing_growth: ["ecommerce_dropship", "typography_branding", "side_hustles", "video_editing_vfx", "creator_economy"],
  finance_stocks: ["real_estate", "crypto_bitcoin", "business_strategy", "side_hustles", "books_learning"],
  real_estate: ["architecture_interiors", "luxury_hiddenplaces", "business_strategy", "diy_crafting", "finance_stocks"],
  ecommerce_dropship: ["side_hustles", "fashion_style", "typography_branding", "photography_gear", "marketing_growth"],
  creator_economy: ["video_editing_vfx", "podcasts_talks", "music_audio", "typography_branding", "reels_video"],
  side_hustles: ["ecommerce_dropship", "productivity_habits", "crypto_bitcoin", "business_strategy", "startups_saas"],
  business_strategy: ["books_learning", "podcasts_talks", "real_estate", "ecommerce_dropship", "startups_saas"],

  // Creative & Media
  reels_video: ["video_editing_vfx", "filmmaking_cinema", "music_audio", "comedy_memes", "creator_economy"],
  video_editing_vfx: ["animation_motion", "filmmaking_cinema", "photography_gear", "music_audio", "reels_video"],
  design_3d: ["typography_branding", "animation_motion", "architecture_interiors", "diy_crafting", "apple_ecosystem"],
  photography_gear: ["filmmaking_cinema", "video_editing_vfx", "apple_ecosystem", "nature_exploration", "travel_nomad"],
  architecture_interiors: ["real_estate", "gardening_plants", "luxury_hiddenplaces", "diy_crafting", "design_3d"],
  typography_branding: ["animation_motion", "photography_gear", "ecommerce_dropship", "architecture_interiors", "design_3d"],
  animation_motion: ["video_editing_vfx", "anime_manga", "filmmaking_cinema", "typography_branding", "design_3d"],
  filmmaking_cinema: ["cinema_movies", "video_editing_vfx", "photography_gear", "music_audio", "reels_video"],

  // Lifestyle & Health
  fitness_gym: ["nutrition_mealprep", "running_cardio", "biohacking_sleep", "mindset_selfhelp", "yoga_mindfulness"],
  running_cardio: ["nutrition_mealprep", "biohacking_sleep", "yoga_mindfulness", "nature_exploration", "fitness_gym"],
  yoga_mindfulness: ["biohacking_sleep", "mindset_selfhelp", "skincare_beauty", "nutrition_mealprep", "books_learning"],
  nutrition_mealprep: ["biohacking_sleep", "coffee_drinks", "running_cardio", "gardening_plants", "fitness_gym"],
  biohacking_sleep: ["nutrition_mealprep", "productivity_habits", "yoga_mindfulness", "science_space", "fitness_gym"],
  productivity_habits: ["mindset_selfhelp", "books_learning", "biohacking_sleep", "podcasts_talks", "ai_chatgpt"],
  mindset_selfhelp: ["books_learning", "productivity_habits", "podcasts_talks", "yoga_mindfulness", "fitness_gym"],
  books_learning: ["mindset_selfhelp", "history_lore", "podcasts_talks", "productivity_habits", "business_strategy"],
  skincare_beauty: ["fashion_style", "yoga_mindfulness", "nutrition_mealprep", "luxury_hiddenplaces", "coffee_drinks"],

  // Travel, Food & Style
  travel_nomad: ["luxury_hiddenplaces", "photography_gear", "nature_exploration", "coffee_drinks", "motorcycles_biker"],
  luxury_hiddenplaces: ["architecture_interiors", "real_estate", "cars_supercars", "fashion_style", "travel_nomad"],
  food_cooking: ["coffee_drinks", "nutrition_mealprep", "gardening_plants", "photography_gear", "travel_nomad"],
  coffee_drinks: ["architecture_interiors", "productivity_habits", "skincare_beauty", "photography_gear", "food_cooking"],
  fashion_style: ["sneakerhead_drops", "skincare_beauty", "typography_branding", "photography_gear", "luxury_hiddenplaces"],
  sneakerhead_drops: ["fashion_style", "hiphop_beats", "ecommerce_dropship", "cars_supercars", "gaming_stream"],
  gardening_plants: ["architecture_interiors", "nature_exploration", "diy_crafting", "pets_cuteanimals", "food_cooking"],
  diy_crafting: ["architecture_interiors", "robotics_hardware", "gardening_plants", "cars_supercars", "design_3d"],

  // Entertainment & Pop
  gaming_stream: ["retro_nintendo", "anime_manga", "comedy_memes", "animation_motion", "tech_gadgets"],
  retro_nintendo: ["anime_manga", "animation_motion", "music_audio", "diy_crafting", "gaming_stream"],
  cinema_movies: ["filmmaking_cinema", "anime_manga", "comedy_memes", "podcasts_talks", "music_audio"],
  anime_manga: ["animation_motion", "retro_nintendo", "cinema_movies", "music_audio", "gaming_stream"],
  comedy_memes: ["podcasts_talks", "cinema_movies", "pets_cuteanimals", "music_audio", "reels_video"],
  music_audio: ["hiphop_beats", "podcasts_talks", "filmmaking_cinema", "comedy_memes", "creator_economy"],
  hiphop_beats: ["music_audio", "sneakerhead_drops", "fashion_style", "podcasts_talks", "comedy_memes"],
  podcasts_talks: ["mindset_selfhelp", "business_strategy", "books_learning", "comedy_memes", "creator_economy"],
  cars_supercars: ["motorcycles_biker", "luxury_hiddenplaces", "photography_gear", "sneakerhead_drops", "diy_crafting"],
  motorcycles_biker: ["cars_supercars", "photography_gear", "diy_crafting", "nature_exploration", "travel_nomad"],
  history_lore: ["books_learning", "science_space", "cinema_movies", "podcasts_talks", "architecture_interiors"],
  pets_cuteanimals: ["nature_exploration", "comedy_memes", "gardening_plants", "photography_gear", "music_audio"],
  nature_exploration: ["pets_cuteanimals", "science_space", "photography_gear", "gardening_plants", "travel_nomad"],
};

/**
 * Inserts related topic IDs directly after the row containing `clickedTopicId`
 * inside the unified flat grid (no nested box), keeping all existing visible and
 * selected topics untouched.
 */
export function insertRelatedTopicsInGrid({
  visibleIds = STARTER_TOPIC_IDS,
  clickedTopicId,
  gridCols = 3,
  maxNew,
  maxTotal = 42,
} = {}) {
  if (!clickedTopicId) return visibleIds;

  const cols = Math.max(1, Number(gridCols) || 3);
  const countToAdd = typeof maxNew === "number" ? maxNew : cols;
  const nextVisible = [...visibleIds];
  const existingSet = new Set(nextVisible);

  // If clicked topic came from search and isn't in the visible grid yet, append it first
  if (!existingSet.has(clickedTopicId)) {
    nextVisible.push(clickedTopicId);
    existingSet.add(clickedTopicId);
  }

  if (nextVisible.length >= maxTotal) {
    return nextVisible;
  }

  const additions = [];
  for (const neighborId of RELATED_TOPIC_MAP[clickedTopicId] || []) {
    if (existingSet.has(neighborId)) continue;
    additions.push(neighborId);
    existingSet.add(neighborId);
    if (additions.length >= countToAdd || nextVisible.length + additions.length >= maxTotal) {
      break;
    }
  }

  if (additions.length === 0) {
    return nextVisible;
  }

  const clickedIndex = nextVisible.indexOf(clickedTopicId);
  const insertAt = Math.min(nextVisible.length, (Math.floor(clickedIndex / cols) + 1) * cols);

  return [
    ...nextVisible.slice(0, insertAt),
    ...additions,
    ...nextVisible.slice(insertAt),
  ];
}

export function buildInitialVisibleTopicIds(seedSelectedIds = [], gridCols = 3) {
  let visible = [...STARTER_TOPIC_IDS];
  for (const id of seedSelectedIds || []) {
    if (!visible.includes(id)) {
      visible = insertRelatedTopicsInGrid({
        visibleIds: visible,
        clickedTopicId: id,
        gridCols,
      });
    } else {
      visible = insertRelatedTopicsInGrid({
        visibleIds: visible,
        clickedTopicId: id,
        gridCols,
      });
    }
  }
  return visible;
}

export function filterTopicsByQuery(allTopics = [], query = "") {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  return allTopics.filter((topic) => {
    const label = String(topic.label || "").toLowerCase();
    const category = String(topic.category || "").toLowerCase();
    const keywords = String(topic.keywords || "").toLowerCase();
    return label.includes(q) || category.includes(q) || keywords.includes(q);
  });
}
