// High-level orchestrator. Two surfaces, one pipeline.
//
//   getLooksFeed()       — browse the database, every look resolved against
//                          wardrobe → inspiration items → generated fallback.
//   buildAnchorOutfit()  — start from a wardrobe item, decide outfit structure
//                          from the user's slot, then fill the other slots.
//
// Everything goes through `resolveSuggestion`. No second matching layer exists.

import { categoryToSlot } from "./categories";
import {
  findWardrobeMatch,
  getEligibleLooks,
  resolveSuggestion,
} from "./inspirationEngine";
import type {
  OutfitContext,
  ResolvedLook,
  Slot,
  WardrobeLike,
} from "./types";

// Standard outfit structures by anchor slot.
const OUTFIT_STRUCTURES: Record<Slot, Slot[]> = {
  TOP:        ["BOTTOM", "SHOES", "BAG"],
  BOTTOM:     ["TOP", "SHOES", "BAG"],
  DRESS:      ["SHOES", "BAG", "OUTERWEAR"],
  OUTERWEAR:  ["TOP", "BOTTOM", "SHOES"],
  SHOES:      ["TOP", "BOTTOM", "BAG"],
  BAG:        ["TOP", "BOTTOM", "SHOES"],
  ACCESSORY:  ["TOP", "BOTTOM", "SHOES"],
};

function complementaryColour(anchor: string): string {
  // Conservative pairing — neutral pieces complement coloured anchors.
  const lower = anchor?.toLowerCase() ?? "";
  if (["black", "charcoal", "navy", "dark_blue"].includes(lower)) return "ivory";
  if (["ivory", "cream", "white", "beige"].includes(lower)) return "camel";
  if (["camel", "tan", "taupe", "brown", "chocolate"].includes(lower)) return "ivory";
  return "ivory";
}

export async function buildAnchorOutfit(args: {
  anchor: WardrobeLike;
  wardrobe: WardrobeLike[];
  ctx: OutfitContext;
}): Promise<ResolvedLook> {
  const { anchor, wardrobe, ctx } = args;
  const anchorSlot = categoryToSlot(anchor.category) ?? categoryToSlot(anchor.garmentType) ?? "TOP";
  const otherSlots = OUTFIT_STRUCTURES[anchorSlot];

  const used = new Set<string>([anchor.id]);
  const slots: import("./types").ResolvedSuggestion[] = [
    {
      source: "wardrobe",
      slot: anchorSlot,
      itemId: anchor.id,
      name: anchor.name || `${anchor.colour} ${anchor.category}`,
      imageUrl: anchor.thumb || anchor.sourceThumb || "",
      colour: anchor.colour,
      colourHex: anchor.colourHex || "#9A9A9A",
    },
  ];

  for (const slot of otherSlots) {
    const targetColour = complementaryColour(anchor.colour);
    const wardrobeMatch = findWardrobeMatch(slot, targetColour, wardrobe, used);
    if (wardrobeMatch) used.add(wardrobeMatch.id);
    const resolved = await resolveSuggestion({ slot, targetColour, ctx, wardrobeMatch });
    if (resolved) slots.push(resolved);
  }

  return {
    id: `anchor-${anchor.id}-${Date.now()}`,
    source: "anchor",
    vibe: "styled for you",
    season: ctx.season,
    kibbeAffinity: ctx.kibbeFamily ? [ctx.kibbeFamily] : [],
    slots,
  };
}

export async function getLooksFeed(args: {
  wardrobe: WardrobeLike[];
  ctx: OutfitContext;
  limit?: number;
}): Promise<ResolvedLook[]> {
  const { wardrobe, ctx, limit = 12 } = args;
  const looks = getEligibleLooks(ctx).slice(0, limit);

  const out: ResolvedLook[] = [];
  for (const look of looks) {
    const used = new Set<string>();
    const slots: import("./types").ResolvedSuggestion[] = [];
    for (const piece of look.pieces) {
      const wardrobeMatch = findWardrobeMatch(piece.slot, piece.colour, wardrobe, used);
      if (wardrobeMatch) used.add(wardrobeMatch.id);
      const resolved = await resolveSuggestion({
        slot: piece.slot,
        targetColour: piece.colour,
        ctx,
        wardrobeMatch,
      });
      if (resolved) slots.push(resolved);
    }
    out.push({
      id: look.id,
      source: "database",
      vibe: look.vibe,
      season: look.season,
      kibbeAffinity: look.kibbeAffinity,
      heroImageUrl: look.heroImageUrl,
      pinterestUrl: look.pinterestUrl,
      slots,
    });
  }
  return out;
}
