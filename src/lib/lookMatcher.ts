// Compares an inspiration look's component pieces against the user's wardrobe.
// Each piece is classified as "own", "close", or "gap".
import { getInspirationItems, type InspirationLibraryEntry } from "./inspirationData";

export type Slot = "top" | "bottom" | "shoe" | "bag" | "outer" | "dress";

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

const SLOT_MAP: Record<string, Slot> = {
  // tops
  blouse: "top", shirt: "top", top: "top", t_shirt: "top", tshirt: "top",
  knit_sweater: "top", sweater: "top", cardigan: "top",
  // bottoms
  wide_leg_trousers: "bottom", jeans: "bottom", trousers: "bottom", pants: "bottom",
  midi_skirt: "bottom", skirt: "bottom", maxi_skirt: "bottom", mini_skirt: "bottom",
  shorts: "bottom",
  // shoes
  loafers: "shoe", ballet_flats: "shoe", mesh_flats: "shoe", flats: "shoe",
  boots: "shoe", ankle_boots: "shoe", sneakers: "shoe", heels: "shoe",
  sandals: "shoe", mules: "shoe",
  // bags
  tote_bag: "bag", shoulder_bag: "bag", crossbody_bag: "bag", clutch: "bag",
  bag: "bag", handbag: "bag",
  // outer
  blazer: "outer", coat: "outer", trench: "outer", jacket: "outer",
  puffer: "outer", parka: "outer",
  // dress
  dress: "dress", midi_dress: "dress", maxi_dress: "dress", mini_dress: "dress",
};

export function categoryToSlot(category: string | undefined | null): Slot | null {
  if (!category) return null;
  const key = String(category).trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (SLOT_MAP[key]) return SLOT_MAP[key];
  // fuzzy fallbacks
  if (key.includes("dress")) return "dress";
  if (key.includes("skirt") || key.includes("trouser") || key.includes("pant") || key.includes("jean")) return "bottom";
  if (key.includes("shoe") || key.includes("boot") || key.includes("sneaker") || key.includes("heel") || key.includes("flat") || key.includes("loafer") || key.includes("sandal")) return "shoe";
  if (key.includes("bag") || key.includes("clutch") || key.includes("tote")) return "bag";
  if (key.includes("coat") || key.includes("jacket") || key.includes("blazer") || key.includes("trench")) return "outer";
  if (key.includes("shirt") || key.includes("top") || key.includes("blouse") || key.includes("sweater") || key.includes("knit") || key.includes("cardigan") || key.includes("tee")) return "top";
  return null;
}

const COLOUR_FAMILIES: Record<string, string[]> = {
  black: ["black", "blacks", "charcoal", "graphite", "jet", "onyx", "noir"],
  grey: ["grey", "gray", "silver", "dove", "stone", "ash"],
  white: ["white", "whites", "ivory", "cream", "off_white", "ecru", "bone"],
  brown: ["brown", "browns", "camel", "tan", "taupe", "chocolate", "cognac", "caramel", "mocha", "coffee", "beige", "sand", "khaki", "nude"],
  blue: ["blue", "blues", "navy", "powder_blue", "slate", "denim", "indigo", "cobalt", "sky", "teal"],
  green: ["green", "greens", "sage", "olive", "forest", "emerald", "mint", "moss"],
  pink: ["pink", "pinks", "rose", "blush", "fuchsia", "magenta", "salmon"],
  red: ["red", "reds", "burgundy", "rust", "terracotta", "wine", "crimson", "scarlet", "maroon"],
  orange: ["orange", "peach", "apricot", "coral"],
  yellow: ["yellow", "mustard", "gold", "ochre", "honey"],
  purple: ["purple", "violet", "lavender", "lilac", "plum", "aubergine"],
};

function normaliseColour(colour: string | undefined | null): string {
  return String(colour ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function colourFamily(colour: string | undefined | null): string | null {
  const c = normaliseColour(colour);
  if (!c) return null;
  for (const [family, members] of Object.entries(COLOUR_FAMILIES)) {
    if (members.includes(c)) return family;
    if (members.some((m) => c.includes(m) || m.includes(c))) return family;
  }
  return null;
}

export function coloursMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  const fa = colourFamily(a);
  const fb = colourFamily(b);
  if (!fa || !fb) return false;
  return fa === fb;
}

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
export type LookMatchClose = {
  state: "close";
  piece: LookPiece;
  wardrobeItemId: string;
  reason: string;
};
export type LookMatchGap = {
  state: "gap";
  piece: LookPiece;
  suggestions: InspirationLibraryEntry[];
};
export type LookMatch = LookMatchOwn | LookMatchClose | LookMatchGap;

function extractPieces(look: InspirationLibraryEntry): LookPiece[] {
  const pieces: LookPiece[] = [];
  const primarySlot = categoryToSlot(look.primary_category);
  if (look.primary_category && primarySlot) {
    pieces.push({
      category: look.primary_category,
      colour: look.dominant_color,
      slot: primarySlot,
    });
  }
  if (look.secondary_category && String(look.secondary_category).trim().length > 0) {
    const secSlot = categoryToSlot(look.secondary_category);
    if (secSlot) {
      const secColour = (look.secondary_colors && look.secondary_colors[0]) || look.dominant_color;
      pieces.push({
        category: look.secondary_category,
        colour: secColour,
        slot: secSlot,
      });
    }
  }
  return pieces;
}

function findSuggestionsForGap(slot: Slot, season: string): InspirationLibraryEntry[] {
  const items = getInspirationItems();
  const seasonNorm = String(season ?? "").trim().toLowerCase();
  return items
    .filter((it) => {
      const itSlot = categoryToSlot(it.primary_category);
      if (itSlot !== slot) return false;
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
    // Same-slot wardrobe candidates not yet used in this look match.
    const candidates = wardrobeItems.filter((w) => {
      if (usedWardrobeIds.has(w.id)) return false;
      const wSlot = categoryToSlot(w.category) ?? categoryToSlot(w.garmentType);
      return wSlot === piece.slot;
    });

    // Prefer same colour family ("own").
    const own = candidates.find((w) => coloursMatch(w.colour, piece.colour));
    if (own) {
      usedWardrobeIds.add(own.id);
      return {
        state: "own",
        piece,
        wardrobeItemId: own.id,
        reason: `your ${own.colour} ${own.category.replace(/_/g, " ")} matches this piece.`,
      } as LookMatchOwn;
    }

    // Otherwise any same-slot item is "close".
    const close = candidates[0];
    if (close) {
      usedWardrobeIds.add(close.id);
      return {
        state: "close",
        piece,
        wardrobeItemId: close.id,
        reason: `your ${close.colour} ${close.category.replace(/_/g, " ")} works here — same silhouette, sits in your palette.`,
      } as LookMatchClose;
    }

    // No wardrobe item — gap.
    return {
      state: "gap",
      piece,
      suggestions: findSuggestionsForGap(piece.slot, look.primary_season),
    } as LookMatchGap;
  });
}

export function countOwnedPieces(
  look: InspirationLibraryEntry,
  wardrobeItems: WardrobeLike[],
): { owned: number; total: number } {
  const matches = matchLookToWardrobe(look, wardrobeItems);
  const owned = matches.filter((m) => m.state === "own" || m.state === "close").length;
  return { owned, total: matches.length };
}
