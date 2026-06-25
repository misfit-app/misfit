// Single orchestrator for the merged styling feature.
// Tier 1: strict database matches. Tier 2 (AI) hook is a placeholder.
import {
  getInspirationLooks,
  type InspirationLibraryEntry,
} from "./inspirationData";
import { categoriesMatch, categoryToSlot, type Slot } from "./lookMatcher";

// Broad-slot match: a midi_dress anchor matches any look containing a dress;
// wide_leg_trousers matches any look with a bottom; etc. Returns true if the
// inspiration entry's primary OR secondary category resolves to the same slot
// as the anchor.
function anchorBroadMatch(
  entry: { primary_category?: string | null; secondary_category?: string | null },
  anchorCategory: string,
): boolean {
  const anchorSlot: Slot | null = categoryToSlot(anchorCategory);
  if (!anchorSlot) return false;
  const ps = categoryToSlot(entry.primary_category ?? "");
  const ss = categoryToSlot(entry.secondary_category ?? "");
  return ps === anchorSlot || ss === anchorSlot;
}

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

  // ── Tier 1: tiered anchor matching ───────────────────────────────
  // Pass 1 — season + Kibbe + broad-slot anchor match (anchor optional).
  const pool = getInspirationLooks();
  const baseSeasonKibbe = pool.filter((entry) => {
    if (norm(entry.primary_season) !== seasonN) return false;
    const tags = (entry.kibbe_tags ?? []).map(norm);
    return tags.includes(kibbeN);
  });

  let tier1Raw = baseSeasonKibbe.filter((entry) => {
    if (!anchorItem || !anchorItem.category) return true;
    return (
      anchorBroadMatch(entry, anchorItem.category) ||
      categoriesMatch(entry.primary_category, anchorItem.category) ||
      categoriesMatch(entry.secondary_category, anchorItem.category)
    );
  });
  console.log("[styling] tier1 count (pass1: season+kibbe+broad anchor)", tier1Raw.length, {
    anchor: anchorItem?.category, season: seasonN, kibbe: kibbeN,
  });

  // Pass 2 — relax Kibbe, keep season + broad-slot anchor (only when anchored).
  if (anchorItem && anchorItem.category && tier1Raw.length < 4) {
    const seasonOnly = pool.filter(
      (entry) => norm(entry.primary_season) === seasonN,
    );
    const relaxed = seasonOnly.filter(
      (entry) =>
        anchorBroadMatch(entry, anchorItem.category) ||
        categoriesMatch(entry.primary_category, anchorItem.category) ||
        categoriesMatch(entry.secondary_category, anchorItem.category),
    );
    // Merge, preserving pass-1 results first; de-dup by id.
    const seen = new Set(tier1Raw.map((e) => e.id));
    for (const r of relaxed) {
      if (!seen.has(r.id)) {
        tier1Raw.push(r);
        seen.add(r.id);
      }
    }
    console.log("[styling] tier1 count (pass2: season+broad anchor, kibbe relaxed)", tier1Raw.length, {
      anchor: anchorItem?.category, season: seasonN, kibbe: kibbeN,
    });
  }

  const tier1Sorted = [...tier1Raw].sort(
    (a, b) => (b.match_confidence ?? 0) - (a.match_confidence ?? 0),
  );

  const tier1: StyledLook[] = tier1Sorted.slice(0, limit).map(dbEntryToStyledLook);

  const needsTier2 = tier1.length < 2;

  // ── Tier 2: AI-built recipe when the database is thin ────────────
  const tier2: StyledLook[] = [];
  if (needsTier2) {
    const recipe = await fetchStyleRecipe({ anchorItem: anchorItem ?? null, season, kibbe });
    if (recipe && recipe.pieces.length > 0) {
      tier2.push({
        id: `ai-${Date.now()}`,
        source: "ai",
        vibe: recipe.vibe || "",
        season,
        kibbe: [kibbe],
        pieces: recipe.pieces.map((p) => ({
          category: String(p.category ?? "").trim(),
          colour: String(p.colour ?? "").trim(),
        })).filter((p) => p.category.length > 0),
      });
    }
  }

  return {
    looks: [...tier1, ...tier2],
    tier1Count: tier1.length,
    needsTier2,
  };
}

type StyleRecipe = { vibe: string; pieces: { category: string; colour: string }[] };

async function fetchStyleRecipe(payload: {
  anchorItem: AnchorItem | null;
  season: string;
  kibbe: string;
}): Promise<StyleRecipe | null> {
  try {
    const res = await fetch("/api/style-recipe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.warn("[stylingEngine] tier 2 recipe failed", res.status);
      return null;
    }
    const data = (await res.json()) as StyleRecipe | { error?: string };
    if (data && Array.isArray((data as StyleRecipe).pieces)) {
      return data as StyleRecipe;
    }
    return null;
  } catch (e) {
    console.warn("[stylingEngine] tier 2 recipe threw", e);
    return null;
  }
}

