// Inspiration matcher — replaces Google Custom Search for external outfit suggestions.
// Given a generator's external suggestion + user's colour season + Kibbe family,
// pick the closest item in src/data/inspiration_database.json and return its real
// Pinterest image + URL. Pure, synchronous, no network calls.
//
// Hard rules:
//   - Category match is MANDATORY. If no item shares the normalized category,
//     return null (no wrong image rather than a misleading one).
//   - Weather coherence: items whose tags conflict with the outfit's weather
//     are filtered out (cold ≠ sandals/linen, warm ≠ heavy wool/winter boots).

import db from "@/data/inspiration_database.json";

export type InspirationItem = {
  id: number;
  name: string;
  category: "TOPS" | "BOTTOMS" | "DRESSES" | "OUTERWEAR" | "SHOES" | "BAGS" | "ACCESSORIES" | string;
  colour: string;
  seasonAffinity: string[];
  kibbeAffinity: string[];
  styleTags: string[];
  trendTags: string[];
  pinterestUrl: string;
  imageUrl: string;
};

type DB = { meta: unknown; items: InspirationItem[] };
const ITEMS: InspirationItem[] = (db as unknown as DB).items || [];

export type InspirationCategory =
  | "TOPS" | "BOTTOMS" | "DRESSES" | "OUTERWEAR" | "SHOES" | "BAGS" | "ACCESSORIES";

const CATEGORY_MAP: Array<[RegExp, InspirationCategory]> = [
  [/\b(dress|gown|one[-\s]?piece|jumpsuit|romper)\b/i, "DRESSES"],
  [/\b(coat|jacket|blazer|trench|parka|puffer|outerwear|cardigan)\b/i, "OUTERWEAR"],
  [/\b(shoe|shoes|boot|boots|flat|flats|sneaker|sneakers|loafer|loafers|sandal|sandals|heel|heels|pump|pumps|mule|mules)\b/i, "SHOES"],
  [/\b(bag|handbag|tote|crossbody|clutch|purse|backpack|satchel)\b/i, "BAGS"],
  [/\b(accessor|earring|necklace|scarf|belt|jewell?ery|hat|cap|sunglass|sunglasses|bracelet|ring|brooch)\b/i, "ACCESSORIES"],
  [/\b(bottom|trouser|trousers|pant|pants|jean|jeans|skirt|short|shorts|legging|leggings|chino|chinos)\b/i, "BOTTOMS"],
  [/\b(top|blouse|shirt|sweater|knit|knitwear|jumper|tee|t[-\s]?shirt|tank|camisole|cami|bodysuit|polo|turtleneck|vest)\b/i, "TOPS"],
];

export function normalizeCategory(input: string): InspirationCategory | null {
  const hay = (input || "").toLowerCase();
  if (!hay.trim()) return null;
  const direct = hay.trim().toUpperCase();
  if (["TOPS", "BOTTOMS", "DRESSES", "OUTERWEAR", "SHOES", "BAGS", "ACCESSORIES"].includes(direct)) {
    return direct as InspirationCategory;
  }
  for (const [re, cat] of CATEGORY_MAP) if (re.test(hay)) return cat;
  return null;
}

// Colour family grouping — used instead of exact string match.
const COLOUR_FAMILIES: Record<string, string[]> = {
  "light neutral": ["white", "ivory", "cream", "off-white", "ecru", "champagne", "pearl", "oat", "bone"],
  "dark neutral": ["black", "jet", "onyx", "charcoal"],
  "grey": ["grey", "gray", "silver", "dove", "slate", "ash"],
  "beige": ["beige", "sand", "stone", "khaki", "taupe", "nude", "biscuit"],
  "warm brown": ["tan", "camel", "cognac", "brown", "chocolate", "espresso", "cocoa", "mocha", "walnut", "coffee", "rust", "terracotta"],
  "blue": ["blue", "navy", "denim", "indigo", "cobalt", "sky", "powder"],
  "teal": ["teal", "turquoise", "aqua"],
  "green": ["green", "olive", "sage", "emerald", "forest", "mint", "moss"],
  "red": ["red", "crimson", "scarlet", "cherry"],
  "burgundy": ["burgundy", "wine", "oxblood", "maroon", "bordeaux"],
  "pink": ["pink", "rose", "blush", "fuchsia", "magenta", "coral", "salmon"],
  "purple": ["purple", "lilac", "lavender", "violet", "plum", "mauve"],
  "yellow": ["yellow", "mustard", "gold", "ochre", "butter"],
  "orange": ["orange", "apricot", "peach"],
};

function colourFamily(c: string): string | null {
  const v = (c || "").toLowerCase().trim();
  if (!v) return null;
  for (const [g, words] of Object.entries(COLOUR_FAMILIES)) {
    if (words.some((w) => v.includes(w))) return g;
  }
  return null;
}

function colourScore(a: string, b: string): number {
  const av = (a || "").toLowerCase().trim();
  const bv = (b || "").toLowerCase().trim();
  if (!av || !bv) return 0;
  if (av === bv) return 30;
  const ga = colourFamily(av);
  const gb = colourFamily(bv);
  if (ga && gb && ga === gb) return 22;
  if (av.includes(bv) || bv.includes(av)) return 10;
  return 0;
}

function tokenize(s: string): string[] {
  return (s || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "this", "that", "your", "you",
  "women", "woman", "men", "man", "ladies", "girl", "girls",
  "item", "piece", "style", "look", "outfit", "wear",
]);

function tagScore(suggestionText: string, item: InspirationItem): number {
  const tokens = new Set(tokenize(suggestionText).filter((t) => !STOPWORDS.has(t)));
  if (tokens.size === 0) return 0;
  const itemTokens = new Set<string>();
  for (const t of [...item.styleTags, ...item.trendTags, item.name]) {
    for (const tok of tokenize(t)) itemTokens.add(tok);
  }
  let hits = 0;
  for (const t of tokens) if (itemTokens.has(t)) hits++;
  return Math.min(hits * 4, 16);
}

function directionScore(direction: string | undefined, item: InspirationItem): number {
  if (!direction) return 0;
  const dir = direction.toLowerCase();
  const hay = [...item.styleTags, ...item.trendTags, item.name].join(" ").toLowerCase();
  const map: Record<string, string[]> = {
    everyday: ["everyday", "casual", "basic", "staple", "easy", "minimalist", "elevated basics"],
    polished: ["polished", "tailored", "tailoring", "classic", "elegant", "office", "workwear", "quiet luxury", "structured"],
    weekend: ["casual", "relaxed", "weekend", "denim", "knit", "easy"],
    "going out": ["evening", "going out", "glamour", "satin", "silk", "party", "night"],
  };
  const keys = map[dir] || [];
  let hits = 0;
  for (const k of keys) if (hay.includes(k)) hits++;
  return Math.min(hits * 3, 9);
}

// Weather coherence — return false to exclude the item entirely.
const COLD_AVOID = /\b(sandal|sandals|raffia|linen|swim|bikini|sleeveless\s*linen)\b/i;
const WARM_AVOID = /\b(wool|wool[-\s]?coat|puffer|parka|shearling|chunky\s*knit|cable\s*knit|winter\s*boot|snow\s*boot|fur|cashmere\s*coat|heavy\s*coat)\b/i;

function weatherAllows(weather: string | undefined, item: InspirationItem): boolean {
  if (!weather) return true;
  const hay = [item.name, ...item.styleTags, ...item.trendTags].join(" ").toLowerCase();
  if (weather === "cold" && COLD_AVOID.test(hay)) return false;
  if (weather === "warm" && WARM_AVOID.test(hay)) return false;
  return true;
}

function weatherBoost(weather: string | undefined, item: InspirationItem): number {
  if (!weather) return 0;
  const hay = [item.name, ...item.styleTags, ...item.trendTags].join(" ").toLowerCase();
  const coldPrefer = ["wool", "knit", "knitwear", "boot", "loafer", "leather", "suede", "structured", "coat", "outerwear", "cashmere"];
  const warmPrefer = ["linen", "sandal", "raffia", "cotton", "lightweight", "sleeveless", "breezy", "summer"];
  const prefer = weather === "cold" ? coldPrefer : weather === "warm" ? warmPrefer : [];
  let hits = 0;
  for (const k of prefer) if (hay.includes(k)) hits++;
  return Math.min(hits * 2, 8);
}

export type SuggestionInput = {
  name: string;
  category: string;
  colour: string;
  searchQuery?: string;
  direction?: string;
  weather?: "cold" | "mild" | "warm";
};

export type InspirationMatch = {
  name: string;
  imageUrl: string;
  pinterestUrl: string;
  source: "inspiration_database";
} | null;

export function findBestInspirationMatch(
  suggestion: SuggestionInput,
  colourSeason: string,
  kibbeFamily: string,
): InspirationMatch {
  if (!ITEMS.length) return null;

  const targetCat = normalizeCategory(suggestion.category) || normalizeCategory(suggestion.name);
  // Category match is MANDATORY — refuse to return a wrong-category match.
  if (!targetCat) return null;

  const suggestionText = [suggestion.name, suggestion.searchQuery, suggestion.category]
    .filter(Boolean).join(" ");

  let best: { item: InspirationItem; score: number } | null = null;

  for (const item of ITEMS) {
    if (item.category !== targetCat) continue;
    if (!weatherAllows(suggestion.weather, item)) continue;

    let score = 100; // category match base

    // Colour family — third priority but heavy.
    score += colourScore(suggestion.colour, item.colour);

    // Season affinity.
    if (colourSeason && item.seasonAffinity.some((s) => s.toLowerCase() === colourSeason.toLowerCase())) {
      score += 30;
    }
    // Kibbe family.
    if (kibbeFamily && item.kibbeAffinity.some((k) => k.toLowerCase() === kibbeFamily.toLowerCase())) {
      score += 30;
    }

    score += tagScore(suggestionText, item);
    score += directionScore(suggestion.direction, item);
    score += weatherBoost(suggestion.weather, item);

    if (!best || score > best.score) best = { item, score };
  }

  // If weather filter eliminated everything, retry without the filter so we
  // still return a category-correct image rather than nothing.
  if (!best && suggestion.weather) {
    for (const item of ITEMS) {
      if (item.category !== targetCat) continue;
      let score = 100;
      score += colourScore(suggestion.colour, item.colour);
      if (colourSeason && item.seasonAffinity.some((s) => s.toLowerCase() === colourSeason.toLowerCase())) score += 30;
      if (kibbeFamily && item.kibbeAffinity.some((k) => k.toLowerCase() === kibbeFamily.toLowerCase())) score += 30;
      score += tagScore(suggestionText, item);
      score += directionScore(suggestion.direction, item);
      if (!best || score > best.score) best = { item, score };
    }
  }

  if (!best) return null;
  return {
    name: best.item.name,
    imageUrl: best.item.imageUrl,
    pinterestUrl: best.item.pinterestUrl,
    source: "inspiration_database",
  };
}
