// Static read-only inspiration library. Loaded from JSON, identical for all users.
import data from "@/data/inspiration_library.json";

export type InspirationLibraryEntry = {
  id: number;
  image_url: string;
  source_url: string;
  image_type: string;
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

const ALL = data as InspirationLibraryEntry[];

const LOOKS = ALL.filter((r) => r.library === "inspiration");
const ITEMS = ALL.filter((r) => r.library === "item");

if (typeof console !== "undefined") {
  console.log("[inspiration-library] loaded", {
    total: ALL.length,
    inspiration: LOOKS.length,
    item: ITEMS.length,
  });
}

export function getInspirationLooks(): InspirationLibraryEntry[] {
  return LOOKS;
}

export function getInspirationItems(): InspirationLibraryEntry[] {
  return ITEMS;
}

export function getLookById(id: number): InspirationLibraryEntry | null {
  return ALL.find((r) => r.id === id) || null;
}
