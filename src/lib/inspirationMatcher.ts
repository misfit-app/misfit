// Inspiration matcher — replaces Google Custom Search for external outfit suggestions.
// Strict matching: returns null when no high-confidence match exists, so the UI
// can show a clean placeholder instead of a misleading image.
//
// Hard rules:
//   - Category match is MANDATORY (normalized).
//   - Suggestion must share at least 2 "important" tokens with the candidate.
//   - For SHOES and BAGS, colour family must match.
//   - For SHOES and BAGS, when a subtype is named (crossbody, loafer...),
//     candidate must match that subtype.
//   - Items flagged imageQuality === "bad" or in EXCLUDED_IDS are filtered out.
//   - Final score must be >= MATCH_THRESHOLD (70/100), otherwise return null.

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
  imageQuality?: "clean" | "uncertain" | "bad";
};

type DB = { meta: unknown; items: InspirationItem[] };
const ITEMS: InspirationItem[] = (db as unknown as DB).items || [];

// Manual exclusion list for known-bad images (collages, graphics, text overlays,
// non-product imagery). Add IDs here when a bad image is identified.
export const EXCLUDED_INSPIRATION_IDS: number[] = [];
const EXCLUDED_IDS = new Set<number>(EXCLUDED_INSPIRATION_IDS);

const MATCH_THRESHOLD = 70;

export type InspirationCategory =
  | "TOPS" | "BOTTOMS" | "DRESSES" | "OUTERWEAR" | "SHOES" | "BAGS" | "ACCESSORIES";

const CATEGORY_MAP: Array<[RegExp, InspirationCategory]> = [
  [/\b(dress|gown|one[-\s]?piece|jumpsuit|romper)\b/i, "DRESSES"],
  [/\b(coat|jacket|blazer|trench|parka|puffer|outerwear|cardigan)\b/i, "OUTERWEAR"],
  [/\b(shoe|shoes|boot|boots|flat|flats|sneaker|sneakers|loafer|loafers|sandal|sandals|heel|heels|pump|pumps|mule|mules)\b/i, "SHOES"],
  [/\b(bag|handbag|tote|crossbody|clutch|purse|backpack|satchel|hobo|shoulder\s*bag)\b/i, "BAGS"],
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

// Colour family grouping.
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

function colourMatches(suggested: string, candidate: string): boolean {
  const a = (suggested || "").toLowerCase().trim();
  const b = (candidate || "").toLowerCase().trim();
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const fa = colourFamily(a);
  const fb = colourFamily(b);
  return !!(fa && fb && fa === fb);
}

// All colour words across families — used to strip colours when extracting key tokens.
const ALL_COLOUR_WORDS = new Set<string>(
  Object.values(COLOUR_FAMILIES).flat().concat(["multicolour", "multicolor", "patterned", "printed"]),
);

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "this", "that", "your", "you",
  "women", "woman", "men", "man", "ladies", "girl", "girls",
  "item", "piece", "style", "look", "outfit", "wear", "new", "modern",
  "classic", "basic", "simple", "nice", "beautiful",
]);

function tokenize(s: string): string[] {
  return (s || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

// "Important" tokens from a suggestion: removes stopwords AND colour words,
// so the matcher relies on material/silhouette/type (leather, crossbody, bag).
function importantTokens(s: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tokenize(s)) {
    if (STOPWORDS.has(t)) continue;
    if (ALL_COLOUR_WORDS.has(t)) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

function itemTokenSet(item: InspirationItem): Set<string> {
  const out = new Set<string>();
  for (const t of [item.name, ...item.styleTags, ...item.trendTags]) {
    for (const tok of tokenize(t)) out.add(tok);
  }
  return out;
}

// Subtype detection — only matters for SHOES and BAGS.
const SHOE_SUBTYPES: Array<[RegExp, string[]]> = [
  [/\bloafer/i, ["loafer", "loafers"]],
  [/\bsneaker/i, ["sneaker", "sneakers", "trainer"]],
  [/\bboot/i, ["boot", "boots", "bootie"]],
  [/\bsandal/i, ["sandal", "sandals"]],
  [/\bheel|\bpump/i, ["heel", "heels", "pump", "pumps", "stiletto"]],
  [/\bmule/i, ["mule", "mules"]],
  [/\bflat/i, ["flat", "flats", "ballet"]],
];
const BAG_SUBTYPES: Array<[RegExp, string[]]> = [
  [/\bcrossbody|\bshoulder\s*bag|\bmini\s*bag/i, ["crossbody", "shoulder", "mini"]],
  [/\btote/i, ["tote"]],
  [/\bclutch/i, ["clutch"]],
  [/\bhobo/i, ["hobo"]],
  [/\bbackpack/i, ["backpack"]],
  [/\bsatchel/i, ["satchel"]],
  [/\bbucket/i, ["bucket"]],
];

function detectSubtype(category: InspirationCategory, text: string): string[] | null {
  const table = category === "SHOES" ? SHOE_SUBTYPES : category === "BAGS" ? BAG_SUBTYPES : null;
  if (!table) return null;
  for (const [re, keys] of table) if (re.test(text)) return keys;
  return null;
}

function subtypeMatches(keys: string[], itemTokens: Set<string>): boolean {
  return keys.some((k) => itemTokens.has(k));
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

// Weather coherence — exclude clearly wrong-season items.
const COLD_AVOID = /\b(sandal|sandals|raffia|linen|swim|bikini)\b/i;
const WARM_AVOID = /\b(wool|puffer|parka|shearling|chunky\s*knit|cable\s*knit|winter\s*boot|snow\s*boot|fur|cashmere\s*coat|heavy\s*coat)\b/i;
function weatherAllows(weather: string | undefined, item: InspirationItem): boolean {
  if (!weather) return true;
  const hay = [item.name, ...item.styleTags, ...item.trendTags].join(" ").toLowerCase();
  if (weather === "cold" && COLD_AVOID.test(hay)) return false;
  if (weather === "warm" && WARM_AVOID.test(hay)) return false;
  return true;
}

export function findBestInspirationMatch(
  suggestion: SuggestionInput,
  colourSeason: string,
  kibbeFamily: string,
): InspirationMatch {
  if (!ITEMS.length) return null;

  console.log("[inspiration-match] suggestion", suggestion.name);

  const targetCat = normalizeCategory(suggestion.category) || normalizeCategory(suggestion.name);
  if (!targetCat) {
    console.log("[inspiration-match] rejected reason", "no category");
    return null;
  }

  const suggestionText = [suggestion.name, suggestion.searchQuery, suggestion.category]
    .filter(Boolean).join(" ");
  const keyTokens = importantTokens(suggestionText);
  const needsColour = targetCat === "SHOES" || targetCat === "BAGS";
  const requiredSubtype = detectSubtype(targetCat, suggestionText);

  let best: { item: InspirationItem; score: number } | null = null;

  for (const item of ITEMS) {
    if (item.category !== targetCat) continue;
    if (EXCLUDED_IDS.has(item.id)) continue;
    if (item.imageQuality === "bad") continue;
    if (!weatherAllows(suggestion.weather, item)) continue;

    const tokens = itemTokenSet(item);

    // Hard gate: ≥2 important token overlaps (or all tokens if suggestion has <2).
    let tokenHits = 0;
    for (const t of keyTokens) if (tokens.has(t)) tokenHits++;
    const requiredHits = Math.min(2, keyTokens.length);
    if (tokenHits < requiredHits) continue;

    // Hard gate: colour family required for shoes/bags.
    const colourOk = colourMatches(suggestion.colour, item.colour);
    if (needsColour && !colourOk) continue;

    // Hard gate: subtype required when suggestion names one.
    if (requiredSubtype && !subtypeMatches(requiredSubtype, tokens)) continue;

    // Score 0–100.
    let score = 40; // category match base
    score += Math.min(tokenHits, 4) * 10; // up to +40 for 4 token hits
    if (colourOk) score += 15;
    if (requiredSubtype) score += 5;
    if (colourSeason && item.seasonAffinity.some((s) => s.toLowerCase() === colourSeason.toLowerCase())) {
      score += 5;
    }
    if (kibbeFamily && item.kibbeAffinity.some((k) => k.toLowerCase() === kibbeFamily.toLowerCase())) {
      score += 5;
    }
    if (item.imageQuality === "clean") score += 5;
    if (score > 100) score = 100;

    if (!best || score > best.score) best = { item, score };
  }

  if (!best) {
    console.log("[inspiration-match] best candidate", null);
    console.log("[inspiration-match] rejected reason", "no candidate passed hard gates");
    return null;
  }

  console.log("[inspiration-match] best candidate", best.item.name);
  console.log("[inspiration-match] score", best.score);

  if (best.score < MATCH_THRESHOLD) {
    console.log("[inspiration-match] rejected reason", `score ${best.score} < ${MATCH_THRESHOLD}`);
    return null;
  }

  return {
    name: best.item.name,
    imageUrl: best.item.imageUrl,
    pinterestUrl: best.item.pinterestUrl,
    source: "inspiration_database",
  };
}
