// Inspiration matcher — replaces Google Custom Search for external outfit suggestions.
// Given a generator's external suggestion + user's colour season + Kibbe family,
// pick the closest item in src/data/inspiration_database.json and return its real
// Pinterest image + URL. Pure, synchronous, no network calls.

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
  // Direct match to DB enum first
  const direct = hay.trim().toUpperCase();
  if (["TOPS", "BOTTOMS", "DRESSES", "OUTERWEAR", "SHOES", "BAGS", "ACCESSORIES"].includes(direct)) {
    return direct as InspirationCategory;
  }
  for (const [re, cat] of CATEGORY_MAP) if (re.test(hay)) return cat;
  return null;
}

// Lightweight colour grouping for similarity scoring.
const COLOUR_GROUPS: Record<string, string[]> = {
  white: ["white", "ivory", "cream", "off-white", "ecru", "champagne", "pearl"],
  black: ["black", "jet", "onyx", "charcoal"],
  grey: ["grey", "gray", "silver", "dove", "slate", "ash"],
  beige: ["beige", "tan", "camel", "sand", "stone", "khaki", "taupe", "nude", "biscuit", "oat"],
  brown: ["brown", "chocolate", "espresso", "cocoa", "mocha", "walnut", "coffee"],
  blue: ["blue", "navy", "denim", "indigo", "cobalt", "sky", "teal", "powder"],
  green: ["green", "olive", "sage", "emerald", "forest", "mint", "moss"],
  red: ["red", "crimson", "burgundy", "wine", "scarlet", "cherry"],
  pink: ["pink", "rose", "blush", "fuchsia", "magenta", "coral", "salmon"],
  purple: ["purple", "lilac", "lavender", "violet", "plum", "mauve"],
  yellow: ["yellow", "mustard", "gold", "ochre", "butter"],
  orange: ["orange", "rust", "terracotta", "apricot", "peach"],
};

function colourGroup(c: string): string | null {
  const v = (c || "").toLowerCase().trim();
  if (!v) return null;
  for (const [g, words] of Object.entries(COLOUR_GROUPS)) {
    if (words.some((w) => v.includes(w))) return g;
  }
  return null;
}

function colourScore(a: string, b: string): number {
  const av = (a || "").toLowerCase().trim();
  const bv = (b || "").toLowerCase().trim();
  if (!av || !bv) return 0;
  if (av === bv) return 30;
  const ga = colourGroup(av);
  const gb = colourGroup(bv);
  if (ga && gb && ga === gb) return 18;
  // Substring overlap (e.g. "ivory silk" contains "ivory")
  if (av.includes(bv) || bv.includes(av)) return 12;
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

export type SuggestionInput = {
  name: string;
  category: string;
  colour: string;
  searchQuery?: string;
  direction?: string;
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
  const suggestionText = [suggestion.name, suggestion.searchQuery, suggestion.category]
    .filter(Boolean).join(" ");

  let best: { item: InspirationItem; score: number } | null = null;

  for (const item of ITEMS) {
    let score = 0;
    // Category — most important.
    if (targetCat && item.category === targetCat) score += 100;
    else if (targetCat) continue; // Skip if category known but mismatched.

    // Season affinity — second.
    if (colourSeason && item.seasonAffinity.some((s) => s.toLowerCase() === colourSeason.toLowerCase())) {
      score += 40;
    }
    // Kibbe family — second.
    if (kibbeFamily && item.kibbeAffinity.some((k) => k.toLowerCase() === kibbeFamily.toLowerCase())) {
      score += 40;
    }

    // Colour — third.
    score += colourScore(suggestion.colour, item.colour);

    // Style / trend tag overlap.
    score += tagScore(suggestionText, item);

    // Outfit direction hint.
    score += directionScore(suggestion.direction, item);

    if (!best || score > best.score) best = { item, score };
  }

  // If no category match at all, fall back to best-scoring item overall by tags/colour.
  if (!best) {
    for (const item of ITEMS) {
      const score =
        colourScore(suggestion.colour, item.colour) +
        tagScore(suggestionText, item) +
        directionScore(suggestion.direction, item);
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
