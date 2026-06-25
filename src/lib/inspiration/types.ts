// Canonical types for the outfit-generation feature.
// One database, one shape — every renderer reads this.

export type Slot = "TOP" | "BOTTOM" | "DRESS" | "OUTERWEAR" | "SHOES" | "BAG" | "ACCESSORY";

export type InspirationItem = {
  id: string;                  // stable id ("lib-12", "gen-<hash>")
  name: string;                // "ivory wide_leg_trousers"
  category: string;            // raw category (wide_leg_trousers, loafers, …)
  slot: Slot;
  colour: string;              // raw colour token
  colourHex: string;           // always present — used by the swatch
  imageUrl: string;
  pinterestUrl?: string;
  seasonAffinity: string[];
  kibbeAffinity: string[];
  styleTags: string[];
  trendTags: string[];
  source: "library" | "generated";
};

export type InspirationLook = {
  id: string;
  vibe: string;
  heroImageUrl: string;
  pinterestUrl?: string;
  season: string;
  seasonAffinity: string[];
  kibbeAffinity: string[];
  styleTags: string[];
  pieces: { category: string; slot: Slot; colour: string }[];
  matchConfidence: number;
};

export type WardrobeLike = {
  id: string;
  category: string;
  garmentType?: string;
  colour: string;
  colourHex?: string;
  name?: string;
  thumb?: string;
  sourceThumb?: string;
};

export type ResolvedSource = "wardrobe" | "inspiration" | "generated";

export type ResolvedSuggestion = {
  source: ResolvedSource;
  slot: Slot;
  itemId: string;
  name: string;
  imageUrl: string;
  colour: string;
  colourHex: string;
  pinterestUrl?: string;
};

export type ResolvedLook = {
  id: string;
  source: "database" | "anchor";
  vibe: string;
  season: string;
  kibbeAffinity: string[];
  heroImageUrl?: string;
  pinterestUrl?: string;
  slots: ResolvedSuggestion[];
};

export type OutfitContext = {
  season: string;
  kibbeFamily: string;
  weather?: "cold" | "mild" | "warm";
  styleTags?: string[];
};
