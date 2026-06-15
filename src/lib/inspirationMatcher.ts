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

// ---------------------------------------------------------------------------
// Inspiration shortlisting — used by the AI outfit generator.
// The AI MUST pick external suggestions from this shortlist (by id), so the
// final item name, colour, image, and Pinterest URL are guaranteed to match.
// ---------------------------------------------------------------------------

export function getInspirationItemById(id: number | string | undefined | null): InspirationItem | null {
  if (id === undefined || id === null) return null;
  const n = typeof id === "string" ? parseInt(id, 10) : id;
  if (!Number.isFinite(n)) return null;
  return ITEMS.find((it) => it.id === n) || null;
}

export type EligibleQuery = {
  neededCategory: InspirationCategory | string;
  colourSeason?: string;
  kibbeFamily?: string;
  direction?: string;
  weatherCategory?: "cold" | "mild" | "warm";
  maxItems?: number;
};

export type ShortlistItem = {
  id: number;
  name: string;
  category: string;
  colour: string;
  styleTags: string[];
};

// Direction → preferred style tag hints (loose). Used only for ranking, not gating.
const DIRECTION_TAGS: Record<string, string[]> = {
  Everyday: ["basic", "casual", "everyday", "relaxed", "elevated basics", "minimalist"],
  Polished: ["tailored", "structured", "elegant", "refined", "quiet luxury", "classic"],
  Weekend: ["relaxed", "casual", "denim", "knit", "boho", "comfort"],
  "Going out": ["evening", "going out", "glamour", "satin", "silk", "statement"],
};

export function getEligibleInspirationItems(q: EligibleQuery): ShortlistItem[] {
  const cat = normalizeCategory(q.neededCategory) || (q.neededCategory as InspirationCategory);
  const max = Math.max(1, Math.min(20, q.maxItems ?? 12));
  const season = (q.colourSeason || "").toLowerCase();
  const kibbe = (q.kibbeFamily || "").toLowerCase();
  const dirTags = DIRECTION_TAGS[q.direction || ""] || [];

  const scored: Array<{ item: InspirationItem; score: number }> = [];
  for (const item of ITEMS) {
    if (item.category !== cat) continue;
    if (EXCLUDED_IDS.has(item.id)) continue;
    if (item.imageQuality === "bad") continue;
    if (!weatherAllows(q.weatherCategory, item)) continue;

    let score = 10;
    if (season && item.seasonAffinity.some((s) => s.toLowerCase() === season)) score += 30;
    if (kibbe && item.kibbeAffinity.some((k) => k.toLowerCase() === kibbe)) score += 20;
    if (dirTags.length) {
      const hay = [...item.styleTags, ...item.trendTags].map((t) => t.toLowerCase());
      const hits = dirTags.filter((t) => hay.some((h) => h.includes(t))).length;
      score += Math.min(hits, 3) * 5;
    }
    if (item.imageQuality === "clean") score += 5;
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score);

  // Fallback: if season/Kibbe filters left fewer than 6, widen by ignoring season match.
  let chosen = scored.slice(0, max);
  if (chosen.length < 6) {
    chosen = scored.slice(0, Math.min(max, scored.length));
  }

  return chosen.map(({ item }) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    colour: item.colour,
    styleTags: item.styleTags.slice(0, 4),
  }));
}

// ---------------------------------------------------------------------------
// Colour swatch — maps a colour name to a stable hex value so the dot in the
// UI matches the displayed item description. Uses colour families as fallback.
// ---------------------------------------------------------------------------

const COLOUR_SWATCH: Record<string, string> = {
  white: "#F8F8F4",
  ivory: "#F4EFE6", cream: "#F4EFE6", ecru: "#F4EFE6", "off-white": "#F4EFE6",
  champagne: "#EADFC8", pearl: "#F1ECDF", oat: "#E8DFCB", bone: "#EDE6D6",
  black: "#111111", jet: "#111111", onyx: "#111111",
  charcoal: "#3A3A3A",
  grey: "#6E6E6E", gray: "#6E6E6E", dove: "#B5B3AA", slate: "#5B6770", ash: "#8B8B83",
  silver: "#C0C0C0",
  beige: "#D6C7AD", sand: "#D9C9A8", stone: "#BFB6A2", khaki: "#A99770",
  taupe: "#A89B8A", nude: "#D5B79A", biscuit: "#D7BE9A",
  tan: "#B9824A", camel: "#B9824A", cognac: "#9A5A2B",
  brown: "#5A3524", chocolate: "#4A2C1C", espresso: "#3B241A", cocoa: "#5A3524",
  mocha: "#6E4A36", walnut: "#5A3A28", coffee: "#4B3326",
  rust: "#A24A1E", terracotta: "#B0533A",
  navy: "#1E2D44",
  blue: "#496A8F", denim: "#496A8F", indigo: "#2A3A66",
  cobalt: "#0047AB", sky: "#9DB7D4", powder: "#BCC9DE",
  teal: "#1F6E6E", turquoise: "#3FB1AB", aqua: "#7AC8C5",
  green: "#4E7A3A", olive: "#7A7D45", sage: "#A8B99B",
  emerald: "#1F6E4A", forest: "#1F4D36", mint: "#B6DBC0", moss: "#5B6E40",
  red: "#C1121F", crimson: "#A8132A", scarlet: "#B31B1B", cherry: "#A21D2E",
  burgundy: "#6E1F2F", wine: "#6E1F2F", oxblood: "#5A1825", maroon: "#6E1F2F", bordeaux: "#6E1F2F",
  pink: "#E8A7B8", rose: "#D88699", blush: "#E8A7B8",
  fuchsia: "#C1387B", magenta: "#B82A6B", coral: "#E27660", salmon: "#E0866E",
  purple: "#6B4A8E", lilac: "#B7A4D8", lavender: "#B7A4D8", violet: "#7A5AA3",
  plum: "#5A2A4E", mauve: "#A38198",
  yellow: "#E2C04A", mustard: "#C9A227", gold: "#C8A94E", ochre: "#C49444", butter: "#F2DF8B",
  orange: "#D87328", apricot: "#E5A077", peach: "#F0B79A",
};

export function getColourSwatch(colour: string | undefined | null): string {
  const v = (colour || "").toLowerCase().trim();
  if (!v) return "#CCCCCC";
  // Exact key match first.
  if (COLOUR_SWATCH[v]) return COLOUR_SWATCH[v];
  // Word match (e.g. "warm camel" → camel, "dark navy blue" → navy).
  const words = v.split(/[^a-z0-9]+/).filter(Boolean);
  for (const w of words) {
    if (COLOUR_SWATCH[w]) return COLOUR_SWATCH[w];
  }
  // Family fallback.
  const fam = colourFamily(v);
  if (fam) {
    const words2 = COLOUR_FAMILIES[fam];
    for (const w of words2) if (COLOUR_SWATCH[w]) return COLOUR_SWATCH[w];
  }
  // Last resort: accept hex strings.
  if (/^#?[0-9a-f]{6}$/i.test(v)) return v.startsWith("#") ? v : `#${v}`;
  return "#CCCCCC";
}
