// The one and only inspiration service.
// Loads the canonical JSON, normalises every record into `InspirationItem` /
// `InspirationLook`, and exposes the helpers every renderer must use:
//
//   getEligibleItems / findBestItem / generateMissingItem
//   cacheGeneratedItem / resolveSuggestion / getEligibleLooks
//
// No component implements matching logic. No second database exists.

import data from "@/data/inspiration_library.json";
import type {
  InspirationItem,
  InspirationLook,
  OutfitContext,
  ResolvedSuggestion,
  Slot,
  WardrobeLike,
} from "./types";
import { categoryToSlot, normaliseCategoryKey, prettify, slotsMatch } from "./categories";
import { colourSimilarity, colourSwatchHex, normaliseColour } from "./colour";
import {
  cacheGeneratedItem as persistGenerated,
  cacheKey,
  getAllGeneratedItems,
  getCachedGeneratedItem,
} from "./generatedCache";

// ── raw library row (legacy JSON shape) ───────────────────────────────────
type RawRow = {
  id: number;
  image_url: string;
  source_url: string;
  library: "item" | "inspiration" | string;
  primary_category: string;
  secondary_category: string;
  dominant_color: string;
  secondary_colors: string[];
  style_tags: string[];
  primary_season: string;
  colour_season_affinity: string[];
  kibbe_tags: string[];
  match_confidence: number;
};

// ── one-time normalisation ────────────────────────────────────────────────
const RAW = data as RawRow[];

const NORMALISED_ITEMS: InspirationItem[] = (() => {
  const out: InspirationItem[] = [];
  for (const r of RAW.filter((x) => x.library === "item")) {
    const slot = categoryToSlot(r.primary_category);
    if (!slot) continue;
    out.push({
      id: `lib-${r.id}`,
      name: `${prettify(r.dominant_color)} ${prettify(r.primary_category)}`.trim(),
      category: normaliseCategoryKey(r.primary_category),
      slot,
      colour: normaliseColour(r.dominant_color),
      colourHex: colourSwatchHex(r.dominant_color),
      imageUrl: r.image_url,
      pinterestUrl: r.source_url,
      seasonAffinity: (r.colour_season_affinity ?? []).map((s) => s.toLowerCase()),
      kibbeAffinity: (r.kibbe_tags ?? []).map((s) => s.toLowerCase()),
      styleTags: r.style_tags ?? [],
      trendTags: [],
      source: "library",
    });
  }
  return out;
})();

const NORMALISED_LOOKS: InspirationLook[] = (() => {
  const out: InspirationLook[] = [];
  for (const r of RAW.filter((x) => x.library === "inspiration")) {
    const primarySlot = categoryToSlot(r.primary_category);
    if (!primarySlot) continue;
    const pieces: InspirationLook["pieces"] = [];
    pieces.push({
      category: normaliseCategoryKey(r.primary_category),
      slot: primarySlot,
      colour: normaliseColour(r.dominant_color),
    });
    const secSlot = categoryToSlot(r.secondary_category);
    if (secSlot && secSlot !== primarySlot) {
      pieces.push({
        category: normaliseCategoryKey(r.secondary_category),
        slot: secSlot,
        colour: normaliseColour(r.secondary_colors?.[0] ?? r.dominant_color),
      });
    }
    out.push({
      id: `look-${r.id}`,
      vibe: prettify(r.style_tags?.[0] ?? "everyday"),
      heroImageUrl: r.image_url,
      pinterestUrl: r.source_url,
      season: r.primary_season?.toLowerCase() ?? "",
      seasonAffinity: (r.colour_season_affinity ?? []).map((s) => s.toLowerCase()),
      kibbeAffinity: (r.kibbe_tags ?? []).map((s) => s.toLowerCase()),
      styleTags: r.style_tags ?? [],
      pieces,
      matchConfidence: r.match_confidence ?? 0,
    });
  }
  return out;
})();

if (typeof console !== "undefined") {
  console.log("[inspirationEngine] normalised", {
    items: NORMALISED_ITEMS.length,
    looks: NORMALISED_LOOKS.length,
  });
}

// ── scoring ───────────────────────────────────────────────────────────────
function seasonScore(item: InspirationItem, season: string): number {
  if (!season) return 0.5;
  const s = season.toLowerCase();
  if (item.seasonAffinity.includes(s)) return 1;
  return 0;
}

function kibbeScore(item: InspirationItem, kibbeFamily: string): number {
  if (!kibbeFamily) return 0.5;
  const k = kibbeFamily.toLowerCase();
  if (item.kibbeAffinity.some((t) => t.includes(k) || k.includes(t))) return 1;
  return 0.4; // compatible but not perfect
}

function styleScore(item: InspirationItem, tags?: string[]): number {
  if (!tags || tags.length === 0) return 0.6;
  const set = new Set(item.styleTags.map((t) => t.toLowerCase()));
  const hits = tags.filter((t) => set.has(t.toLowerCase())).length;
  return Math.min(1, 0.4 + hits * 0.3);
}

export function scoreItem(
  item: InspirationItem,
  ctx: OutfitContext & { targetColour?: string },
): number {
  const season = seasonScore(item, ctx.season);
  const kibbe = kibbeScore(item, ctx.kibbeFamily);
  const colour = ctx.targetColour ? colourSimilarity(item.colour, ctx.targetColour) : 0.7;
  const style = styleScore(item, ctx.styleTags);
  // hard gate: season mismatch is rejected
  if (season === 0) return 0;
  return season * 0.3 + kibbe * 0.25 + colour * 0.3 + style * 0.15;
}

// ── public API ────────────────────────────────────────────────────────────
export function getEligibleItems(
  slot: Slot,
  ctx: OutfitContext & { targetColour?: string },
  limit = 12,
): InspirationItem[] {
  const pool = [...NORMALISED_ITEMS, ...getAllGeneratedItems()];
  return pool
    .filter((it) => it.slot === slot)
    .map((it) => ({ it, s: scoreItem(it, ctx) }))
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ it }) => it);
}

export const QUALITY_THRESHOLD = 0.75;

export function findBestItem(
  slot: Slot,
  ctx: OutfitContext & { targetColour?: string },
): { item: InspirationItem | null; score: number } {
  const pool = [...NORMALISED_ITEMS, ...getAllGeneratedItems()];
  let best: InspirationItem | null = null;
  let bestScore = 0;
  for (const it of pool) {
    if (it.slot !== slot) continue;
    const s = scoreItem(it, ctx);
    if (s > bestScore) {
      bestScore = s;
      best = it;
    }
  }
  return { item: best, score: bestScore };
}

export function getInspirationItemById(id: string): InspirationItem | null {
  return (
    NORMALISED_ITEMS.find((i) => i.id === id) ||
    getAllGeneratedItems().find((i) => i.id === id) ||
    null
  );
}

export function getEligibleLooks(ctx: OutfitContext): InspirationLook[] {
  const s = ctx.season?.toLowerCase();
  const k = ctx.kibbeFamily?.toLowerCase();
  return NORMALISED_LOOKS
    .map((look) => {
      let score = 0;
      if (s && look.seasonAffinity.includes(s)) score += 1;
      else if (s && look.season === s) score += 0.7;
      if (k && look.kibbeAffinity.some((t) => t.includes(k) || k.includes(t))) score += 0.8;
      score += (look.matchConfidence ?? 0) * 0.2;
      return { look, score };
    })
    .filter(({ score }) => score > 0.5)
    .sort((a, b) => b.score - a.score)
    .map(({ look }) => look);
}

export function cacheGeneratedItem(item: InspirationItem): InspirationItem {
  return persistGenerated(item);
}

// Generate one missing inspiration item via the dedicated API.
// Caches the result so future outfits reuse the same image.
export async function generateMissingItem(
  slot: Slot,
  colour: string,
  ctx: OutfitContext,
): Promise<InspirationItem | null> {
  const key = cacheKey(slot, colour, ctx.season, ctx.kibbeFamily);
  const cached = getCachedGeneratedItem(key);
  if (cached) return cached;

  try {
    const res = await fetch("/api/generate-inspiration-item", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot, colour, season: ctx.season, kibbe: ctx.kibbeFamily }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { imageUrl?: string };
    if (!json.imageUrl) return null;
    const item: InspirationItem = {
      id: `gen-${key}`,
      name: `${prettify(colour)} ${slot.toLowerCase()}`,
      category: slot.toLowerCase(),
      slot,
      colour: normaliseColour(colour),
      colourHex: colourSwatchHex(colour),
      imageUrl: json.imageUrl,
      seasonAffinity: [ctx.season.toLowerCase()],
      kibbeAffinity: ctx.kibbeFamily ? [ctx.kibbeFamily.toLowerCase()] : [],
      styleTags: ctx.styleTags ?? [],
      trendTags: [],
      source: "generated",
    };
    return cacheGeneratedItem(item);
  } catch {
    return null;
  }
}

// One canonical resolver. Wardrobe-first → database-second → AI last resort.
// Renderers receive a single `ResolvedSuggestion` whose image, name, colour and
// swatch all originate from the same record.
export async function resolveSuggestion(args: {
  slot: Slot;
  targetColour: string;
  ctx: OutfitContext;
  wardrobeMatch?: WardrobeLike | null;
}): Promise<ResolvedSuggestion | null> {
  const { slot, targetColour, ctx, wardrobeMatch } = args;

  if (wardrobeMatch) {
    return {
      source: "wardrobe",
      slot,
      itemId: wardrobeMatch.id,
      name: wardrobeMatch.name || `${prettify(wardrobeMatch.colour)} ${prettify(wardrobeMatch.category)}`,
      imageUrl: wardrobeMatch.thumb || wardrobeMatch.sourceThumb || "",
      colour: wardrobeMatch.colour,
      colourHex: colourSwatchHex(wardrobeMatch.colour, wardrobeMatch.colourHex),
    };
  }

  const { item, score } = findBestItem(slot, { ...ctx, targetColour });
  if (item && score >= QUALITY_THRESHOLD) {
    return {
      source: item.source === "generated" ? "generated" : "inspiration",
      slot,
      itemId: item.id,
      name: item.name,
      imageUrl: item.imageUrl,
      colour: item.colour,
      colourHex: item.colourHex,
      pinterestUrl: item.pinterestUrl,
    };
  }

  // last-resort generation, then cache + reuse
  const generated = await generateMissingItem(slot, targetColour, ctx);
  if (!generated) {
    if (item) {
      return {
        source: "inspiration",
        slot,
        itemId: item.id,
        name: item.name,
        imageUrl: item.imageUrl,
        colour: item.colour,
        colourHex: item.colourHex,
        pinterestUrl: item.pinterestUrl,
      };
    }
    return null;
  }
  return {
    source: "generated",
    slot,
    itemId: generated.id,
    name: generated.name,
    imageUrl: generated.imageUrl,
    colour: generated.colour,
    colourHex: generated.colourHex,
  };
}

// Strict wardrobe matching (slot + colour). Returns the best wardrobe item or
// null. Used as the wardrobe-first step in `resolveSuggestion`.
export function findWardrobeMatch(
  slot: Slot,
  targetColour: string,
  wardrobe: WardrobeLike[],
  used: Set<string>,
): WardrobeLike | null {
  let best: WardrobeLike | null = null;
  let bestScore = 0;
  for (const w of wardrobe) {
    if (used.has(w.id)) continue;
    if (!slotsMatch(w.category, slot) && !slotsMatch(w.garmentType, slot)) continue;
    const s = colourSimilarity(w.colour, targetColour);
    if (s > bestScore) {
      bestScore = s;
      best = w;
    }
  }
  return bestScore >= 0.85 ? best : null;
}

export { colourSwatchHex };
