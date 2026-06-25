// Single orchestrator for the merged styling feature.
// Tier 1: strict database matches. Tier 2 (AI) hook is a placeholder.
import {
  getInspirationLooks,
  type InspirationLibraryEntry,
} from "./inspirationData";
import { categoriesMatch } from "./lookMatcher";

export type StyledLookPiece = {
  category: string;
  colour: string;
};

export type StyledLook = {
  id: string;
  source: "database" | "ai";
  vibe: string;
  season: string;
  kibbe: string[];
  heroImageUrl?: string;
  pieces: StyledLookPiece[];
};

export type AnchorItem = {
  id?: string;
  category: string;
  colour?: string;
};

export type GetStyledLooksArgs = {
  anchorItem?: AnchorItem | null;
  season: string;
  kibbe: string;
  limit?: number;
};

export type GetStyledLooksResult = {
  looks: StyledLook[];
  tier1Count: number;
  needsTier2: boolean;
};

function norm(s: string | undefined | null): string {
  return String(s ?? "").trim().toLowerCase();
}

export function dbEntryToStyledLook(entry: InspirationLibraryEntry): StyledLook {
  const pieces: StyledLookPiece[] = [];
  if (entry.primary_category) {
    pieces.push({
      category: entry.primary_category,
      colour: entry.dominant_color,
    });
  }
  if (entry.secondary_category && String(entry.secondary_category).trim().length > 0) {
    const secColour =
      (entry.secondary_colors && entry.secondary_colors[0]) || entry.dominant_color;
    pieces.push({
      category: entry.secondary_category,
      colour: secColour,
    });
  }
  return {
    id: `db-${entry.id}`,
    source: "database",
    vibe: (entry.style_tags && entry.style_tags[0]) || "",
    season: entry.primary_season,
    kibbe: entry.kibbe_tags ?? [],
    heroImageUrl: entry.image_url,
    pieces,
  };
}

export async function getStyledLooks(
  args: GetStyledLooksArgs,
): Promise<GetStyledLooksResult> {
  const { anchorItem, season, kibbe, limit = 8 } = args;
  const seasonN = norm(season);
  const kibbeN = norm(kibbe);

  // ── Tier 1: strict database matches ──────────────────────────────
  const tier1Raw = getInspirationLooks().filter((entry) => {
    if (norm(entry.primary_season) !== seasonN) return false;
    const tags = (entry.kibbe_tags ?? []).map(norm);
    if (!tags.includes(kibbeN)) return false;

    if (anchorItem && anchorItem.category) {
      const matchesAnchor =
        categoriesMatch(entry.primary_category, anchorItem.category) ||
        categoriesMatch(entry.secondary_category, anchorItem.category);
      if (!matchesAnchor) return false;
    }
    return true;
  });

  const tier1Sorted = [...tier1Raw].sort(
    (a, b) => (b.match_confidence ?? 0) - (a.match_confidence ?? 0),
  );

  const tier1: StyledLook[] = tier1Sorted.slice(0, limit).map(dbEntryToStyledLook);

  const needsTier2 = tier1.length < 2;

  // ── TIER 2 HOOK ──────────────────────────────────────────────────
  // TODO (Prompt B): if `needsTier2`, generate additional StyledLooks via AI
  // (source: 'ai') and append them here. For now, return an empty Tier 2.
  const tier2: StyledLook[] = [];

  return {
    looks: [...tier1, ...tier2],
    tier1Count: tier1.length,
    needsTier2,
  };
}
