// Compares an inspiration look's component pieces against the user's wardrobe.
// Strict two-state matching: each piece is either "own" (exact category + colour
// match against a wardrobe item) or "gap" (suggest inspiration items to buy).
import { getInspirationItems, type InspirationLibraryEntry } from "./inspirationData";

// Slot is retained only as a coarse hint for the caller's analytics payload.
// Matching itself does NOT use slots — it uses strict category equivalence.
export type Slot = "top" | "bottom" | "shoe" | "bag" | "outer" | "dress" | "other";

type WardrobeLike = {
  id: string;
  category: string;
  garmentType?: string;
  colour: string;
  colourHex?: string;
  name?: string;
  thumb?: string;
  sourceThumb?: string;
};

// ─────────────────────────────────────────────────────────────────────
// Category normalisation
// ─────────────────────────────────────────────────────────────────────

function normCategory(cat: string | undefined | null): string {
  return String(cat ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

// Returns the set of category keys considered equivalent to `cat`.
// Only genuinely-equivalent garment types merge. Distinct true types
// (coat vs blazer, loafers vs flats, tote vs clutch, etc.) never merge.
function categorySynonyms(cat: string | undefined | null): string[] {
  const k = normCategory(cat);
  if (!k) return [];

  // trousers cluster
  if (k === "trousers" || k === "wide_leg_trousers" || k === "barrel_trousers" || k === "pants" || k === "pant") {
    return ["trousers", "wide_leg_trousers", "barrel_trousers"];
  }
  // shirt / blouse
  if (k === "blouse" || k === "shirt") return ["blouse", "shirt"];
  // basic top / t-shirt
  if (k === "top" || k === "t_shirt" || k === "tshirt" || k === "tee") return ["top", "t_shirt"];

  // skirt: bare "skirt" (no length) merges with midi_skirt only
  if (k === "skirt") return ["skirt", "midi_skirt"];
  if (k === "midi_skirt") return ["skirt", "midi_skirt"];
  // mini_skirt, maxi_skirt stay distinct

  // dress: bare "dress" (no length) merges with midi_dress & maxi_dress
  if (k === "dress") return ["dress", "midi_dress", "maxi_dress"];
  if (k === "midi_dress") return ["dress", "midi_dress"];
  if (k === "maxi_dress") return ["dress", "maxi_dress"];
  // mini_dress stays distinct

  return [k];
}

function categoriesMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  const sa = categorySynonyms(a);
  const sb = categorySynonyms(b);
  if (sa.length === 0 || sb.length === 0) return false;
  return sa.some((x) => sb.includes(x));
}

// Coarse slot hint used only for the caller's analytics ctx.
export function categoryToSlot(category: string | undefined | null): Slot | null {
  const k = normCategory(category);
  if (!k) return null;
  if (k.includes("dress")) return "dress";
  if (k.includes("skirt") || k.includes("trouser") || k.includes("pant") || k.includes("jean") || k === "shorts") return "bottom";
  if (k.includes("shoe") || k.includes("boot") || k.includes("sneaker") || k.includes("heel") || k.includes("flat") || k.includes("loafer") || k.includes("sandal") || k.includes("mule")) return "shoe";
  if (k.includes("bag") || k.includes("clutch") || k.includes("tote")) return "bag";
  if (k === "coat" || k === "blazer" || k === "trench" || k === "jacket" || k === "puffer" || k === "parka" || k === "cardigan") return "outer";
  if (k === "blouse" || k === "shirt" || k === "top" || k === "t_shirt" || k === "tshirt" || k === "tee" || k.includes("sweater") || k.includes("knit")) return "top";
  return "other";
}

// ─────────────────────────────────────────────────────────────────────
// Colour normalisation (strict tight clusters)
// ─────────────────────────────────────────────────────────────────────

const COLOUR_CLUSTERS: string[][] = [
  ["camel", "tan", "taupe"],
  ["ivory", "cream", "white"],
  ["black", "charcoal"],
  ["gray", "grey"],
  ["navy", "dark_blue"],
  ["chocolate", "brown", "espresso"],
];

function normaliseColour(colour: string | undefined | null): string {
  return String(colour ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function colourFamily(colour: string | undefined | null): string | null {
  const c = normaliseColour(colour);
  if (!c) return null;
  for (const cluster of COLOUR_CLUSTERS) {
    if (cluster.includes(c)) return cluster[0];
  }
  return c; // every other colour matches only itself
}

export function coloursMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  const ca = normaliseColour(a);
  const cb = normaliseColour(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  for (const cluster of COLOUR_CLUSTERS) {
    if (cluster.includes(ca) && cluster.includes(cb)) return true;
  }
  return false;
}

// ─────────────────────────────────────────────────────────────────────
// Pieces & matching
// ─────────────────────────────────────────────────────────────────────

export type LookPiece = {
  category: string;
  colour: string;
  slot: Slot;
};

export type LookMatchOwn = {
  state: "own";
  piece: LookPiece;
  wardrobeItemId: string;
  reason: string;
};
export type LookMatchGap = {
  state: "gap";
  piece: LookPiece;
  suggestions: InspirationLibraryEntry[];
};
export type LookMatch = LookMatchOwn | LookMatchGap;

function extractPieces(look: InspirationLibraryEntry): LookPiece[] {
  const pieces: LookPiece[] = [];
  if (look.primary_category) {
    pieces.push({
      category: look.primary_category,
      colour: look.dominant_color,
      slot: categoryToSlot(look.primary_category) ?? "other",
    });
  }
  if (look.secondary_category && String(look.secondary_category).trim().length > 0) {
    const secColour = (look.secondary_colors && look.secondary_colors[0]) || look.dominant_color;
    pieces.push({
      category: look.secondary_category,
      colour: secColour,
      slot: categoryToSlot(look.secondary_category) ?? "other",
    });
  }
  return pieces;
}

function findSuggestionsForGap(category: string, season: string): InspirationLibraryEntry[] {
  const items = getInspirationItems();
  const seasonNorm = String(season ?? "").trim().toLowerCase();
  return items
    .filter((it) => {
      if (!categoriesMatch(it.primary_category, category)) return false;
      if (seasonNorm && String(it.primary_season ?? "").trim().toLowerCase() !== seasonNorm) return false;
      return true;
    })
    .sort((a, b) => (b.match_confidence ?? 0) - (a.match_confidence ?? 0))
    .slice(0, 2);
}

export function matchLookToWardrobe(
  look: InspirationLibraryEntry,
  wardrobeItems: WardrobeLike[],
): LookMatch[] {
  const pieces = extractPieces(look);
  const usedWardrobeIds = new Set<string>();

  return pieces.map((piece) => {
    // Strict: BOTH category and colour must match a single wardrobe item.
    const own = wardrobeItems.find((w) => {
      if (usedWardrobeIds.has(w.id)) return false;
      const catOk =
        categoriesMatch(w.category, piece.category) ||
        categoriesMatch(w.garmentType, piece.category);
      if (!catOk) return false;
      return coloursMatch(w.colour, piece.colour);
    });

    if (own) {
      usedWardrobeIds.add(own.id);
      return {
        state: "own",
        piece,
        wardrobeItemId: own.id,
        reason: `your ${prettify(own.colour)} ${prettify(own.category)} matches this piece.`,
      } as LookMatchOwn;
    }

    return {
      state: "gap",
      piece,
      suggestions: findSuggestionsForGap(piece.category, look.primary_season),
    } as LookMatchGap;
  });
}

function prettify(s: string | undefined | null): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

export function countOwnedPieces(
  look: InspirationLibraryEntry,
  wardrobeItems: WardrobeLike[],
): { owned: number; total: number } {
  const matches = matchLookToWardrobe(look, wardrobeItems);
  const owned = matches.filter((m) => m.state === "own").length;
  return { owned, total: matches.length };
}
