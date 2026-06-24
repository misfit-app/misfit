import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { Component, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { toast } from "sonner";
import { useI18n, useT, aiLanguageInstruction, directionLabel, tStatic, localizeFeatureValue, translateAnalysisPhrase, type Lang } from "@/lib/i18n";
import { InstallPromptSheet, hasSeenInstallPrompt } from "@/components/InstallPrompt";
import { SaveProgressSheet } from "@/components/SaveProgressSheet";
import { LooksFeed } from "@/components/LooksFeed";
import { CompleteTheLook } from "@/components/CompleteTheLook";
// getLookById is consumed inside CompleteTheLook directly.
import { supabase } from "@/integrations/supabase/client";
import {
  hydrateFromCloud,
  savePersistedAnalysis,
  savePersistedWardrobeItem,
  deletePersistedWardrobeItem,
  savePersistedOutfit,
  setOutfitSavedFlag,
  savePersistedShoppingItem,
  deletePersistedShoppingItem,
  savePersistedProfile,
  claimGuestDataNow,
} from "@/lib/persistence";
import {
  getEligibleInspirationItems,
  getInspirationItemById,
  getColourSwatch,
} from "@/lib/inspirationMatcher";

export const Route = createFileRoute("/")({
  component: App,
  head: () => ({
    meta: [
      { title: "misfit — dress like yourself" },
      { name: "description", content: "Two photos. Real answers. Score every item against your colour season and Kibbe type." },
    ],
  }),
});

// ──────────────────────────────────────────────────────────────────────────
// Types
type Confidence = "clear" | "borderline" | "unclear";
type FeatureConfidence = "high" | "medium" | "low";
type PhotoQuality = {
  overall: "good" | "acceptable" | "poor";
  faceVisible?: boolean;
  bodyVisible?: boolean;
  notes?: string;
};
type ColourResult = {
  season: string;
  confidence: Confidence;
  alternateSeason: string | null;
  depth?: string | null;
  chroma?: string | null;
  seasonScores?: Record<string, number>;
  metrics?: {
    temperature?: string;
    depth?: string;
    chroma?: string;
    contrast?: string;
    contrastScore?: number;
    clarity?: string;
    luminosity?: string;
    winterStrength?: string;
    springEnergy?: string;
    dominantCharacteristic?: string;
  };
  features: {
    skinUndertone: string;
    skinUndertoneOptions?: string[];
    eyeColour: string;
    eyeColourOptions?: string[];
    hairColour: string;
    hairColourOptions?: string[];
  };
  featureSwatches?: { skinUndertone: string; eyeColour: string; hairColour: string };
  featureConfidence?: Record<string, FeatureConfidence>;
  photoQuality?: PhotoQuality;
  palette: string[];
  reasoning: string;
};
type KibbeResult = {
  type: string;
  confidence: Confidence;
  alternateType: string | null;
  features: {
    boneStructure: string;
    boneStructureOptions?: string[];
    bodyFlesh: string;
    bodyFleshOptions?: string[];
    verticalLine: string;
    verticalLineOptions?: string[];
    overallImpression: string;
  };
  featureConfidence?: Record<string, FeatureConfidence>;
  photoQuality?: PhotoQuality;
  reasoning: string;
};
type StyleMeaning = {
  headline: string;
  palette: { hero: string[]; neutrals: string[]; avoid: string[] };
  silhouette: { lines: string; fabrics: string; avoid: string };
  narrative: string;
  wearMore: string[];
  avoid: string[];
  kibbeDescription: string;
  colourDescription: string;
  kibbeKeywords: string[];
  colourKeywords: string[];
  finalSeason?: string;
  finalType?: string;
};
type WardrobeItem = {
  id: string;
  thumb: string;
  sourceThumb?: string;
  category: string;
  garmentType?: string;
  colour: string;
  colourHex: string;
  visualDescription?: string;
  paletteScore: number;
  kibbeMatch: string;
  paletteNote: string;
  kibbeNote: string;
  rendering?: boolean;
  imageFailed?: boolean;
  scored?: boolean;
};

type Screen =
  | "01" | "01b" | "02"
  | "04a" | "04b" | "04c" | "04d"
  | "05" | "06" | "06b" | "07" | "08" | "09" | "10"
  | "11" | "11b" | "12" | "12s" | "12p" | "13" | "14" | "15" | "16" | "17"
  | "outfits"
  | "looks"
  | "look"
  | "results"
  | "meaning";

type OutfitDirection = "Everyday" | "Polished" | "Weekend" | "Going out";
type WeatherCategory = "cold" | "mild" | "warm";

type OutfitSuggestion = {
  id: string;
  name: string;
  category: string;
  colour: string;
  source: "wardrobe" | "inspiration";
  wardrobeItemId?: string;
  inspirationItemId?: number;
  matchReason: string;
  imageDataUrl?: string;
  imageUrl?: string;
  pinterestUrl?: string;
  inspirationName?: string;
  rendering?: boolean;
  failed?: boolean;
};

type Outfit = {
  id: string;
  direction: OutfitDirection;
  anchorItemId: string;
  anchorName: string;
  anchorScore: number;
  weatherCategory: WeatherCategory;
  vibe?: string;
  suggestions: OutfitSuggestion[];
  score: number;
  explanation?: string;
};

type ShoppingItem = {
  id: string;
  suggestionId: string;
  name: string;
  category: string;
  colour: string;
  imageDataUrl?: string;
  imageUrl?: string;
  pinterestUrl?: string;
  inspirationName?: string;
  direction: OutfitDirection;
  anchorName: string;
  anchorItemId: string;
};

const INELIGIBLE_ANCHOR_RE = /\b(bra|sports?\s*bra|underwear|brief|briefs|panty|panties|thong|shapewear|lingerie|slip|swim(wear|suit|\s*shorts)?|bikini|one[-\s]?piece(\s*swim)?|beach\s*cover[-\s]?up|cover[-\s]?up|sleepwear|pajama|pyjama|nightgown|nightie|nightwear)\b/i;
function isEligibleAnchor(it: WardrobeItem): boolean {
  const hay = `${it.category || ""} ${it.garmentType || ""}`.toLowerCase();
  return !INELIGIBLE_ANCHOR_RE.test(hay);
}

// Draping fan label — may be a broad family (legacy fallback) or any of the 12 canonical seasons.
type SeasonFamily = string;

type UserGender = "woman" | "man" | "nonbinary";


class WardrobeFlowErrorBoundary extends Component<{
  children: ReactNode;
  onRecover: () => void;
}, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("[WardrobeFlowErrorBoundary]", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="screen dark" style={{ justifyContent: "center", gap: 18 }}>
          <div className="eyebrow" style={{ color: "#C8E600" }}>{tStatic("err.wardrobe.eyebrow")}</div>
          <h1 className="h1" style={{ maxWidth: 360 }}>{tStatic("err.wardrobe.title")}</h1>
          <p style={{ color: "#aaa", fontSize: 14, lineHeight: 1.6, maxWidth: 360, margin: 0 }}>
            {tStatic("err.wardrobe.body")}
          </p>
          <button
            className="btn btn-primary-dark"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRecover();
            }}
          >
            {tStatic("err.wardrobe.cta")}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

class ScreenErrorBoundary extends Component<{
  children: ReactNode;
  onRecover: () => void;
  screenKey: string;
}, { hasError: boolean; error: Error | null }> {
  state = { hasError: false, error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("[ScreenErrorBoundary]", this.props.screenKey, error, errorInfo);
  }

  componentDidUpdate(prevProps: { screenKey: string }) {
    if (prevProps.screenKey !== this.props.screenKey && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="screen dark" style={{ justifyContent: "center", gap: 18, padding: 24 }}>
          <div className="eyebrow" style={{ color: "#C8E600" }}>{tStatic("err.screen.eyebrow")}</div>
          <h1 className="h1" style={{ maxWidth: 360 }}>{tStatic("err.screen.title")}</h1>
          <p style={{ color: "#aaa", fontSize: 13, lineHeight: 1.6, maxWidth: 360, margin: 0 }}>
            {this.state.error?.message || tStatic("err.screen.body")}
          </p>
          <button
            className="btn btn-primary-dark"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              this.props.onRecover();
            }}
          >
            {tStatic("err.screen.cta")}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// Constant lists
const SEASONS_BY_GROUP: Record<string, string[]> = {
  Spring: ["Light Spring", "Bright Spring", "Warm Spring", "True Spring"],
  Summer: ["Light Summer", "Cool Summer", "Soft Summer", "True Summer"],
  Autumn: ["Soft Autumn", "Warm Autumn", "Deep Autumn", "True Autumn"],
  Winter: ["Bright Winter", "Cool Winter", "Deep Winter", "True Winter"],
};
const KIBBE_BY_GROUP: Record<string, string[]> = {
  Dramatic: ["Dramatic", "Soft Dramatic"],
  Natural: ["Natural", "Soft Natural", "Flamboyant Natural"],
  Classic: ["Classic", "Soft Classic", "Dramatic Classic"],
  Gamine: ["Gamine", "Soft Gamine", "Flamboyant Gamine"],
  Romantic: ["Romantic", "Theatrical Romantic"],
};

const KIBBE_ADJACENT: Record<string, string[]> = {
  "Romantic": ["Theatrical Romantic", "Soft Classic"],
  "Natural": ["Soft Natural", "Flamboyant Natural"],
  "Classic": ["Soft Classic", "Dramatic Classic"],
  "Dramatic": ["Soft Dramatic", "Dramatic Classic"],
  "Gamine": ["Soft Gamine", "Flamboyant Gamine"],
};

// Snap each RGB channel to the nearest multiple of 16 so near-identical
// detected colours collapse to a single representative hex before scoring.
// Prevents the model from returning different palette scores for visually
// identical colours due to minor detection variance.
function normaliseHex(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const snap = (v: number) => Math.min(255, Math.round(v / 16) * 16);
  const r = snap((n >> 16) & 0xff);
  const g = snap((n >> 8) & 0xff);
  const b = snap(n & 0xff);
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}
const VALID_KIBBE_TYPES = [
  "Dramatic", "Soft Dramatic", "Natural", "Soft Natural", "Flamboyant Natural",
  "Classic", "Soft Classic", "Dramatic Classic",
  "Gamine", "Soft Gamine", "Flamboyant Gamine",
  "Romantic", "Theatrical Romantic",
];
function sanitizeKibbeMatch(raw: string | undefined): string {
  if (!raw) return "—";
  const trimmed = raw.trim();
  const exact = VALID_KIBBE_TYPES.find((t) => t.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  // Long sentence from the model — extract the first valid type mentioned
  const found = VALID_KIBBE_TYPES
    .slice()
    .sort((a, b) => b.length - a.length)
    .find((t) => new RegExp(`\\b${t}\\b`, "i").test(trimmed));
  return found || "—";
}
function kibbeMatchTone(userType: string | undefined, itemMatch: string): "match" | "adjacent" | "conflict" {
  if (!userType || !itemMatch) return "conflict";
  const u = userType.trim();
  const i = sanitizeKibbeMatch(itemMatch);
  if (i === "—") return "conflict";
  if (u === i) return "match";
  const adj = KIBBE_ADJACENT[u] || [];
  const revAdj = Object.entries(KIBBE_ADJACENT).filter(([, v]) => v.includes(u)).map(([k]) => k);
  if (adj.includes(i) || revAdj.includes(i)) return "adjacent";
  return "conflict";
}

// Translations used by Screen 06/07 confirmation rows
const TR_SKIN: Record<string, string> = {
  "warm": "golden, peachy cast",
  "neutral-warm": "leans warm, not fully",
  "neutral warm": "leans warm, not fully",
  "neutral-cool": "leans cool, not fully",
  "neutral cool": "leans cool, not fully",
  "neutral": "no clear cast",
  "cool": "pink, blue cast",
  "olive": "yellow-green cast",
};
const TR_EYE: Record<string, string> = {
  "blue-grey": "cool, soft blue",
  "blue grey": "cool, soft blue",
  "grey-green": "cool with green fleck",
  "grey green": "cool with green fleck",
  "hazel": "warm mix of green-brown",
  "light brown": "warm, medium depth",
  "medium brown": "warm mid-tone",
  "dark brown": "deep, rich brown",
  "black-brown": "near-black depth",
  "black brown": "near-black depth",
  "blue": "clear blue iris",
  "grey": "no colour, neutral",
  "gray": "no colour, neutral",
};
const TR_HAIR: Record<string, string> = {
  "light blonde": "cool or warm pale",
  "dark blonde": "warm golden tone",
  "light brown": "warm mid tone",
  "medium brown": "classic warm brown",
  "dark brown": "deep warm-cool",
  "black": "high depth, cool",
  "red": "warm, vivid tone",
  "auburn": "warm red-brown",
};
const TR_KIBBE: Record<string, string> = {
  "moderate balanced": "even, neither extreme",
  "delicate fine": "small, narrow frame",
  "broad strong": "wide, substantial frame",
  "soft with gentle": "rounded, soft tissue",
  "angular and minimal": "lean, little softness",
  "lush and rounded": "full, very soft flesh",
  "petite compact": "short, compact frame",
  "moderate vertical": "average height range",
  "elongated vertical": "long, tall frame",
};
function lookupTranslation(table: Record<string, string>, v: string, kind?: "skin" | "eye" | "hair" | "kibbe"): string | undefined {
  const lc = (v || "").toLowerCase();
  let best: string | undefined;
  let bestKey: string | undefined;
  let bestLen = 0;
  for (const k of Object.keys(table)) {
    const k2 = k.toLowerCase();
    if (lc.includes(k2) && k2.length > bestLen) {
      best = table[k];
      bestKey = k2;
      bestLen = k2.length;
    }
  }
  if (kind && bestKey) {
    const translated = tStatic(`desc.${kind}.${bestKey}`, best);
    return translated;
  }
  return best;
}

// Kibbe type → abbreviation map for badges
const KIBBE_ABBR: Record<string, string> = {
  "Dramatic": "DR",
  "Soft Dramatic": "SD",
  "Flamboyant Natural": "FN",
  "Natural": "N",
  "Soft Natural": "SN",
  "Dramatic Classic": "DC",
  "Classic": "C",
  "Soft Classic": "SC",
  "Theatrical Romantic": "TR",
  "Romantic": "R",
  "Flamboyant Gamine": "FG",
  "Gamine": "G",
  "Soft Gamine": "SG",
};
// Kibbe type → silhouette family
const KIBBE_FAMILY: Record<string, "romantic" | "dramatic" | "natural" | "classic" | "gamine"> = {
  "Romantic": "romantic",
  "Theatrical Romantic": "romantic",
  "Soft Gamine": "romantic",
  "Dramatic": "dramatic",
  "Soft Dramatic": "dramatic",
  "Natural": "natural",
  "Soft Natural": "natural",
  "Flamboyant Natural": "natural",
  "Classic": "classic",
  "Soft Classic": "classic",
  "Dramatic Classic": "classic",
  "Gamine": "gamine",
  "Flamboyant Gamine": "gamine",
};
function KibbeSilhouette({ type, width = 10, height = 14 }: { type?: string; width?: number; height?: number }) {
  const fam = (type && KIBBE_FAMILY[sanitizeKibbeMatch(type)]) || "classic";
  return (
    <svg width={width} height={height} viewBox="0 0 20 28" style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0 }} aria-hidden>
      {fam === "romantic" && (
        <>
          <path d="M6,2 C6,1 14,1 14,2 L16,4 C17,5 17,7 16,8 L14,9 C14,11 13,13 12,15 Q10,16 10,16 Q10,16 8,15 C7,13 6,11 6,9 L4,8 C3,7 3,5 4,4 Z" fill="currentColor" />
          <path d="M8,15 Q6,18 6,21 Q6,24 8,25 Q10,26 10,26 Q10,26 12,25 Q14,24 14,21 Q14,18 12,15 Q10,16 10,16 Q10,16 8,15Z" fill="currentColor" />
        </>
      )}
      {fam === "dramatic" && (
        <path d="M5,2 C5,1 15,1 15,2 L17,4 C18,5 17,7 16,8 L14,9 L14,20 L12,21 L10,21 L8,21 L6,20 L6,9 L4,8 C3,7 2,5 3,4 Z" fill="currentColor" />
      )}
      {fam === "natural" && (
        <path d="M4,2 C4,1 16,1 16,2 L18,4 C19,5 19,7 18,8 L16,9 C16,13 15,17 15,20 Q13,22 10,22 Q7,22 5,20 C5,17 4,13 4,9 L2,8 C1,7 1,5 2,4 Z" fill="currentColor" />
      )}
      {fam === "classic" && (
        <path d="M5,2 C5,1 15,1 15,2 L17,4 C18,5 18,7 17,8 L15,9 C15,12 14,16 13,19 Q11,21 10,21 Q9,21 7,19 C6,16 5,12 5,9 L3,8 C2,7 2,5 3,4 Z" fill="currentColor" />
      )}
      {fam === "gamine" && (
        <path d="M6,2 C6,1 14,1 14,2 L16,4 C16,5 16,7 15,8 L13,9 L13,19 L11,20 L10,20 L9,20 L7,19 L7,9 L5,8 C4,7 4,5 4,4 Z" fill="currentColor" />
      )}
    </svg>
  );
}
function kibbeAbbr(type?: string): string {
  if (!type) return "—";
  const s = sanitizeKibbeMatch(type);
  return KIBBE_ABBR[s] || s.slice(0, 2).toUpperCase();
}

// Score → palette badge palette (light theme — for wardrobe cards)
function paletteBadgeColours(score: number): { bg: string; fg: string } {
  if (score >= 75) return { bg: "#F0F9D0", fg: "#3A5200" };
  if (score >= 40) return { bg: "#FFF3C0", fg: "#7A5500" };
  return { bg: "#F5F5F5", fg: "#888" };
}
function kibbeBadgeColours(tone: "match" | "adjacent" | "conflict"): { bg: string; fg: string } {
  if (tone === "match") return { bg: "#F0F9D0", fg: "#3A5200" };
  if (tone === "adjacent") return { bg: "#FFF3C0", fg: "#7A5500" };
  return { bg: "#F5F5F5", fg: "#888" };
}
function PaletteScoreBadge({ score, colourHex, scoring }: { score: number; colourHex?: string; scoring?: boolean }) {
  if (scoring) {
    return <span style={{ fontSize: 10, padding: "2px 6px", background: "#eee", color: "#888", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}>Scoring…</span>;
  }
  const { bg, fg } = paletteBadgeColours(score);
  return (
    <span style={{ fontSize: 10, padding: "2px 6px", background: bg, color: fg, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: colourHex || "#ccc", border: "1px solid rgba(0,0,0,0.12)", flexShrink: 0, display: "inline-block" }} />
      {score}%
    </span>
  );
}
function KibbeFitBadge({ type, tone, scoring }: { type: string; tone: "match" | "adjacent" | "conflict"; scoring?: boolean }) {
  if (scoring) {
    return <span style={{ fontSize: 10, padding: "2px 6px", background: "#eee", color: "#888", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}>…</span>;
  }
  const { bg, fg } = kibbeBadgeColours(tone);
  return (
    <span style={{ fontSize: 10, padding: "2px 6px", background: bg, color: fg, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ color: fg, display: "inline-flex" }}><KibbeSilhouette type={type} /></span>
      {kibbeAbbr(type)}
    </span>
  );
}

const STRICT_SCORING_PROMPT = `You are a strict and honest colour season and Kibbe analyst. Score each wardrobe item critically against the user's specific season, and identify which Kibbe type the item itself naturally represents. Do not default to high scores — most wardrobes contain items that don't work well. Use this scoring guide:

Palette score (against the user's season):
- 85-100%: colour is a hero colour directly from the season palette
- 65-84%: colour works but is not ideal — adjacent or neutral
- 40-64%: colour is outside the palette but wearable in small doses
- 0-39%: colour actively clashes with the season — avoid

Garment type — return a SPECIFIC garmentType using ONLY these exact values:
- Tops: t-shirt | fitted top | blouse | button shirt | linen shirt | knit sweater | cardigan | turtleneck | crop top | tank top | corset top | wrap top | bodysuit
- Bottoms: jeans | trousers | wide-leg trousers | tailored trousers | leggings | mini skirt | midi skirt | maxi skirt | pleated skirt | denim skirt
- Dresses: mini dress | midi dress | maxi dress | slip dress | wrap dress | shirt dress | bodycon dress | fit-and-flare dress | structured dress | sundress
- Outerwear: blazer | structured blazer | oversized blazer | trench coat | wool coat | leather jacket | denim jacket | bomber jacket | cardigan coat
- One-piece: jumpsuit | boilersuit | overall | playsuit | romper
- Shoes: heels | block heels | stilettos | boots | ankle boots | knee-high boots | trainers | loafers | ballet flats | sandals | mules
- Accessories: belt | scarf | bag | tote | crossbody bag | clutch | jewellery | hat | sunglasses
Pick the closest match from the list — never invent new garmentType values.

Kibbe match (independent of the user):
- kibbeMatch must be the Kibbe type the garment itself naturally belongs to — based on its silhouette, structure and fabric weight. This is NOT the user's type. A structured blazer is Dramatic Classic regardless of who is wearing it. A wrap dress is Romantic regardless of who owns it. Always return the type the ITEM represents, not the user's type. Use one of: Dramatic, Soft Dramatic, Natural, Soft Natural, Flamboyant Natural, Classic, Soft Classic, Dramatic Classic, Gamine, Soft Gamine, Flamboyant Gamine, Romantic, Theatrical Romantic.

Use the specific garmentType to inform your Kibbe assessment. Examples:
- slip dress, wrap dress, midi skirt → naturally suit Romantic, Soft Natural, Soft Classic
- structured blazer, tailored trousers, bodycon dress → naturally suit Dramatic, Classic, Dramatic Classic
- oversized blazer, wide-leg trousers, linen shirt → naturally suit Natural, Flamboyant Natural
- fit-and-flare dress, pleated skirt, crop top → naturally suit Gamine, Soft Gamine
- wool coat, trench coat, button shirt → naturally suit Classic, Dramatic Classic, Soft Classic
A garment's structure, silhouette and fabric weight are the primary Kibbe signals — always factor the garmentType into your kibbeMatch.

paletteNote: maximum 2 short sentences. First sentence states why the score is what it is. Second sentence (optional) gives one specific alternative. Never write more than 2 sentences.

kibbeNote: maximum 2 short sentences. First sentence states why the item suits or conflicts with its Kibbe type. Second sentence (optional) gives one brief alternative suggestion. Never write more than 2 sentences.

If no image is provided, score the item based on the colour and garment type description alone. Be honest that this is an estimate without seeing the actual item — reflect this in your paletteNote and kibbeNote.`;

function trimNote(s: string | undefined | null, max = 200): string {
  if (!s) return "";
  const t = s.trim();
  if (t.length <= max) return t;
  const slice = t.slice(0, max);
  const lastEnd = Math.max(slice.lastIndexOf("."), slice.lastIndexOf("!"), slice.lastIndexOf("?"));
  if (lastEnd > 0) return slice.slice(0, lastEnd + 1).trim();
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > 0 ? slice.slice(0, lastSpace) : slice).trim();
}

// ──────────────────────────────────────────────────────────────────────────
// Validation: enforce honest confidence after each analysis call.
// A result cannot be CLEAR when:
//   • photo quality is poor
//   • a critical feature has low confidence
//   • analysis says borderline but no alternate was named
// Face/body must be visible — otherwise the result is forced to UNCLEAR.
const COLOUR_CRITICAL_FEATURES = ["skinUndertone", "valueDepth", "chromaQuality", "contrastLevel"];
const KIBBE_CRITICAL_FEATURES = ["verticalLine", "boneStructure", "bodyFlesh", "balance", "width"];

function hasLowCriticalConfidence(
  conf: Record<string, FeatureConfidence> | undefined,
  critical: string[],
): boolean {
  if (!conf) return false;
  return critical.some((k) => conf[k] === "low");
}

function validateColourResult(r: ColourResult): ColourResult {
  const next = { ...r };
  const pq = r.photoQuality?.overall;
  const faceVisible = r.photoQuality?.faceVisible !== false; // default true if not provided

  // Block-equivalent: no face → cannot interpret colour at all.
  if (!faceVisible) {
    next.confidence = "unclear";
    next.alternateSeason = null;
    return next;
  }

  const lowCritical = hasLowCriticalConfidence(r.featureConfidence, COLOUR_CRITICAL_FEATURES);

  // Downgrade clear → borderline when photo is acceptable/poor or a critical feature is low confidence.
  if (next.confidence === "clear" && (pq === "acceptable" || pq === "poor" || lowCritical)) {
    next.confidence = "borderline";
  }
  // Poor photo can never be clear.
  if (pq === "poor" && next.confidence === "clear") {
    next.confidence = "borderline";
  }
  // Borderline must always name an alternate season. If missing, downgrade to unclear.
  if (next.confidence === "borderline" && !next.alternateSeason) {
    next.confidence = "unclear";
  }
  return next;
}

function validateKibbeResult(r: KibbeResult): KibbeResult {
  const next = { ...r };
  const pq = r.photoQuality?.overall;
  const bodyVisible = r.photoQuality?.bodyVisible !== false;

  if (!bodyVisible) {
    next.confidence = "unclear";
    next.alternateType = null;
    return next;
  }

  const lowCritical = hasLowCriticalConfidence(r.featureConfidence, KIBBE_CRITICAL_FEATURES);

  if (next.confidence === "clear" && (pq === "acceptable" || pq === "poor" || lowCritical)) {
    next.confidence = "borderline";
  }
  if (pq === "poor" && next.confidence === "clear") {
    next.confidence = "borderline";
  }
  if (next.confidence === "borderline" && !next.alternateType) {
    next.confidence = "unclear";
  }
  return next;
}

const COLOUR_ANALYSIS_SYSTEM_PROMPT = `You are a professional colour season analyst. Determine the user's most likely colour season from a portrait photo using only natural colouring. Ignore clothing, makeup, and background.

Return one of 12 seasons: Cool Winter, Bright Winter, Deep Winter, Cool Summer, Soft Summer, Light Summer, Warm Spring, Light Spring, Bright Spring, Warm Autumn, Soft Autumn, Deep Autumn.

Return confidence as CLEAR, BORDERLINE, or UNCLEAR.

Core rules:
- Skin depth never determines undertone.
- Do not default warm for deeper skin.
- Do not default cool for fair skin.
- Camera cool-shift can affect medium-deep/deep skin; apply only a small correction.
- Dark hair, dark eyes, olive skin, and deep skin do NOT imply Autumn or mutedness.
- Do not default to muted seasons when uncertain.

Analyse these dimensions separately:
1. undertone
2. hair tone
3. eye tone
4. contrast
5. depth/value
6. chroma/clarity
7. photo quality

Scoring rules:
- Score ALL 12 seasons independently from 0-100 in seasonScores.
- Treat family mapping only as guidance:
  - warm + clear -> Spring
  - warm + muted -> Autumn
  - cool + clear/high contrast -> Winter
  - cool + softer/lower contrast -> Summer
- Before any Summer result, compare Winter strength: can they wear black, optic white, cobalt, emerald, magenta, jewel tones without being overwhelmed?
- Before any Autumn result, compare Spring energy: can they wear coral, peach, warm turquoise, grass green, and clear tomato red without being overwhelmed?
- If value is deep, actively score Deep Winter and Deep Autumn.
- If eyes are clear and contrast is high, actively score Bright Winter and Bright Spring.

Critical bias protections:
- Cool Summer is defined by COOLNESS dominance, not by softness or lightness.
- Light Summer only if lightness clearly dominates, contrast is low, and overall colouring is delicate.
- Soft Summer only if softness clearly dominates and mutedness is stronger than coolness.
- If contrast is medium or stronger, hair/eyebrows frame the face, or cool harmony is stronger than pastel harmony, raise Cool Summer over Light Summer.
- Blue or grey eyes alone must never cause Light Summer.
- Before selecting Light Summer, explicitly compare against Cool Summer.
- Before selecting any Autumn subtype, explicitly compare Bright Spring and Warm Spring against Autumn.
- Before selecting any Summer subtype, explicitly compare Winter family against Summer family.

Dominant characteristic:
- Identify exactly one dominantCharacteristic: cool, warm, light, soft, bright, or deep.
- The final season MUST match the dominant characteristic.

Borderline rules:
- If the top two seasons are within 10 points, confidence must be BORDERLINE and include alternateSeason.
- If the photo is unclear, strongly lit, blurry, or key features are not visible, return UNCLEAR.

Validation before final answer:
- All 12 seasons were scored.
- Cool Summer was compared with Light Summer and Soft Summer.
- Bright Spring was compared with Autumn subtypes.
- Winter family was compared with Summer family.
- The dominant characteristic was identified.
- The chosen season matches the dominant characteristic.

Output valid JSON only. No prose outside JSON.

Required fields:
- season
- confidence
- alternateSeason (only when BORDERLINE, else null)
- undertone
- depth
- chroma
- eyeColour
- hairColour
- seasonScores (all 12 canonical season names required)
- metrics with: temperature, depth, chroma, contrastScore, contrast, clarity, luminosity, winterStrength, springEnergy, dominantCharacteristic
- features with: skinUndertone, eyeColour, hairColour, valueDepth, chroma, contrastLevel, lightingCorrection, photoQuality
- reasoning (2-4 sentences)
- second_season (mirror alternateSeason or null)
- photo_issues (only if UNCLEAR, else null)

If eye or hair colour cannot be identified, use the exact string "not detected".`;

// ──────────────────────────────────────────────────────────────────────────
// API helper
async function callClaude<T>(payload: {
  system: string;
  user: string;
  imageBase64?: string;
  imageMediaType?: string;
}): Promise<T> {
  // Inject language instruction so AI free-text comes back in the user's
  // selected language. Reads localStorage directly to avoid threading a
  // hook through hundreds of call sites.
  let lang: Lang = "en";
  try {
    const stored = typeof window !== "undefined" ? window.localStorage.getItem("misfit.lang") : null;
    if (stored === "pt-BR" || stored === "en") lang = stored;
  } catch {
    /* ignore */
  }
  const langSuffix = aiLanguageInstruction(lang);
  const augmented = { ...payload, system: payload.system + langSuffix };

  // Retry once on transient upstream timeouts (502/504) — the colour
  // analysis prompt is large and can occasionally exceed the edge
  // gateway's first-try window.
  const RETRYABLE = new Set([502, 503, 504]);
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch("/api/claude", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(augmented),
      });
    } catch (e) {
      lastErr = e as Error;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 750));
        continue;
      }
      throw lastErr;
    }
    const text = await res.text();
    if (res.ok) return JSON.parse(text) as T;
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      msg = parsed?.error || text;
    } catch {
      /* keep raw */
    }
    console.error("[callClaude] failed", res.status, msg);
    if (RETRYABLE.has(res.status) && attempt === 0) {
      lastErr = new Error(msg || `Request failed (${res.status})`);
      await new Promise((r) => setTimeout(r, 750));
      continue;
    }
    throw new Error(msg || `Request failed (${res.status})`);
  }
  throw lastErr ?? new Error("Request failed");
}

function readFileDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
}

// Compress on the client before any API call: cap width at maxWidth, encode
// as JPEG at the given quality. Never upscales. Falls back to the original
// data URL if a canvas isn't available (SSR) or the image is already small.
async function compressImage(
  file: File,
  maxWidth = 1024,
  quality = 0.85,
): Promise<{ data: string; mime: string; url: string }> {
  const originalUrl = await readFileDataUrl(file);
  const passthrough = () => ({
    data: originalUrl.split(",")[1] || "",
    mime: file.type || "image/jpeg",
    url: originalUrl,
  });
  if (typeof window === "undefined" || typeof document === "undefined") {
    return passthrough();
  }
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Could not load image"));
    i.src = originalUrl;
  });
  let width = img.naturalWidth;
  let height = img.naturalHeight;
  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width);
    width = maxWidth;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return passthrough();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);
  const url = canvas.toDataURL("image/jpeg", quality);
  return { data: url.split(",")[1] || "", mime: "image/jpeg", url };
}

// All upload entry points (selfie, full body, flat-lay, single item, photo
// of yourself) route through these helpers. Both compress to keep payloads
// small and uploads reliable.
function fileToBase64(file: File) {
  return compressImage(file, 1024, 0.85);
}

function fileToBase64Flatlay(file: File) {
  return compressImage(file, 1024, 0.85);
}

// Full-resolution, no resizing/compression. Used when colour fidelity matters
// (e.g. single-item wardrobe analysis, API Call 4).
function fileToBase64Original(file: File): Promise<{ data: string; mime: string; url: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("read failed"));
    reader.onload = () => {
      const url = String(reader.result || "");
      const data = url.split(",")[1] || "";
      const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
      resolve({ data, mime, url });
    };
    reader.readAsDataURL(file);
  });
}

// ──────────────────────────────────────────────────────────────────────────
function App() {
  const hydrated = useHydrated();
  const [screen, setScreen] = useState<Screen>("01");
  const [navTab, setNavTab] = useState<"wardrobe" | "outfits" | "looks" | "results" | "profile">("wardrobe");
  const [selectedLookId, setSelectedLookId] = useState<number | null>(null);
  const [showOutfitsToast, setShowOutfitsToast] = useState(false);
  const [hasSeenOutfitsToast, setHasSeenOutfitsToast] = useState(false);
  useEffect(() => {
    if (!showOutfitsToast) return;
    const t = setTimeout(() => setShowOutfitsToast(false), 2500);
    return () => clearTimeout(t);
  }, [showOutfitsToast]);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [userGender, setUserGender] = useState<UserGender | null>(null);

  // Onboarding choices
  const [colourKnown, setColourKnown] = useState(false);
  const [kibbeKnown, setKibbeKnown] = useState(false);
  const [selfie, setSelfie] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [fullbody, setFullbody] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [height, setHeight] = useState("");
  const [heightUnit, setHeightUnit] = useState<"cm" | "ft">("cm");
  const [knownSeason, setKnownSeason] = useState("");
  const [knownKibbe, setKnownKibbe] = useState("");

  // Results
  const [colour, setColour] = useState<ColourResult | null>(null);
  const [colourAnalysisComplete, setColourAnalysisComplete] = useState(false);
  const colourAnalysisInFlightRef = useRef(false);
  const analysisCancelledRef = useRef(false);
  const [backConfirm, setBackConfirm] = useState(false);
  const backConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [kibbe, setKibbe] = useState<KibbeResult | null>(null);
  const [meaning, setMeaning] = useState<StyleMeaning | null>(null);

  // Wardrobe
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [pendingItems, setPendingItems] = useState<WardrobeItem[]>([]);
  const [flatlayImage, setFlatlayImage] = useState<{ data: string; mime: string; url: string } | null>(null);

  // Outfits
  const [outfits, setOutfits] = useState<Outfit[] | null>(null);
  const [outfitStatus, setOutfitStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [outfitError, setOutfitError] = useState<string | null>(null);
  const [outfitDirection, setOutfitDirection] = useState<OutfitDirection>("Everyday");
  const [shoppingList, setShoppingList] = useState<ShoppingItem[]>([]);
  const [savedOutfits, setSavedOutfits] = useState<Outfit[]>([]);
  const [anchorItemId, setAnchorItemId] = useState<string | null>(null);
  const [generatedDirections, setGeneratedDirections] = useState<OutfitDirection[]>([]);
  const previousSuggestionNamesRef = useRef<string[]>([]);

  // PWA install prompt — fires once after the user's first outfit generation.
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const installManualOpenRef = useRef(false);
  const installAutoTriggeredRef = useRef(false);
  useEffect(() => {
    if (installAutoTriggeredRef.current) return;
    if (outfitStatus !== "ready") return;
    if (!outfits || outfits.length === 0) return;
    if (hasSeenInstallPrompt()) { installAutoTriggeredRef.current = true; return; }
    installAutoTriggeredRef.current = true;
    // Small delay so the user sees their outfits first.
    const id = setTimeout(() => setShowInstallPrompt(true), 1200);
    return () => clearTimeout(id);
  }, [outfitStatus, outfits]);

  

  // Outfit detection (background, from full-body Kibbe photo)
  const [detectedItems, setDetectedItems] = useState<WardrobeItem[]>([]);
  const [detectionStatus, setDetectionStatus] = useState<"idle" | "running" | "ready" | "empty" | "failed">("idle");
  const [photoInterstitialDone, setPhotoInterstitialDone] = useState(false);
  const [retakeMode, setRetakeMode] = useState<"none" | "colour" | "kibbe">("none");
  const [isRetake, setIsRetake] = useState(false);
  const retakeToastShownRef = useRef(false);
  const scoringStartedRef = useRef(false);
  const [skipMode, setSkipMode] = useState(false);
  const [showOnboardingPopup, setShowOnboardingPopup] = useState(true);
  const [analysisCompleted, setAnalysisCompleted] = useState(false);
  
  const [showAnalysisCompleteStrip, setShowAnalysisCompleteStrip] = useState(false);
  useEffect(() => {
    if (!showAnalysisCompleteStrip) return;
    const t = setTimeout(() => setShowAnalysisCompleteStrip(false), 4000);
    return () => clearTimeout(t);
  }, [showAnalysisCompleteStrip]);

  // Email capture
  const [hasSeenEmailCapture, setHasSeenEmailCapture] = useState(false);
  const [showEmailSheet, setShowEmailSheet] = useState(false);
  const allImagesResolved = wardrobe.length > 0 && wardrobe.every((it) => it.rendering !== true);
  const onWardrobeScreen = screen === "11" || screen === "16";
  useEffect(() => {
    if (!hydrated) return;
    if (hasSeenEmailCapture) return;
    if (!onWardrobeScreen) return;
    if (!allImagesResolved) return;
    const t = setTimeout(() => setShowEmailSheet(true), 2000);
    return () => clearTimeout(t);
  }, [hydrated, hasSeenEmailCapture, onWardrobeScreen, allImagesResolved]);
  const dismissEmailSheet = () => {
    setShowEmailSheet(false);
    setHasSeenEmailCapture(true);
  };

  // Confirmation states for screens 06/07
  const [colourConfirmed, setColourConfirmed] = useState<Record<string, boolean>>({});
  const [kibbeConfirmed, setKibbeConfirmed] = useState<Record<string, boolean>>({});
  const [hasSeenBadgeLegend, setHasSeenBadgeLegend] = useState(false);
  const [hasSeenFabPulse, setHasSeenFabPulse] = useState(false);
  // Per-row overrides chosen by the user
  const [colourOverrides, setColourOverrides] = useState<Record<string, string>>({});
  const [kibbeOverrides, setKibbeOverrides] = useState<Record<string, string>>({});
  const [meaningLoading, setMeaningLoading] = useState(false);
  const [meaningError, setMeaningError] = useState<string | null>(null);

  // Draping (Screen 06b)
  const [drapingChoice, setDrapingChoice] = useState<SeasonFamily | null>(null);
  const [aiDrapingChoice, setAiDrapingChoice] = useState<SeasonFamily | null>(null);

  // Save-progress (optional sign-in) sheet
  const [showSaveProgress, setShowSaveProgress] = useState(false);
  const [authMode, setAuthMode] = useState<"signup" | "login">("signup");
  const { lang: appLang } = useI18n();
  const hydratedRef = useRef(false);
  const savedSnapshotRef = useRef<Map<string, string>>(new Map());

  const goto = (s: Screen) => {
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
    setScreen(s);
  };

  // Safety net: if the current screen requires state that's missing, redirect
  // to a safe screen instead of rendering null (which causes a blank screen).
  useEffect(() => {
    if (screen === "06b" && (!colour || !selfie)) {
      console.warn("[nav] 06b missing colour/selfie — redirecting");
      if (colour && kibbe && analysisFlow === "both" && kibbe.confidence !== "unclear") goto("07");
      else if (colour && kibbe) goto("meaning");
      else goto("01");
    }
    if (screen === "06" && !colour) { console.warn("[nav] 06 missing colour"); goto("01"); }
    if (screen === "07" && !kibbe) { console.warn("[nav] 07 missing kibbe"); goto("01"); }
    if (screen === "08" && (!colour || !kibbe)) { console.warn("[nav] 08 missing colour/kibbe"); goto("01"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, colour, kibbe, selfie]);

  // ── Cloud persistence: hydrate (mount + after sign-in) ─────────────────
  const applySnapshot = (snap: Awaited<ReturnType<typeof hydrateFromCloud>>, opts: { forceNavigate: boolean }) => {
    if (!snap) return;
    let hasWardrobe = false;
    let hasAnalysis = false;
    if (snap.analysis && !colour && !kibbe) {
      if (snap.analysis.colour) { setColour(snap.analysis.colour as ColourResult); hasAnalysis = true; }
      if (snap.analysis.kibbe) { setKibbe(snap.analysis.kibbe as KibbeResult); hasAnalysis = true; }
      if (snap.analysis.meaning) setMeaning(snap.analysis.meaning as StyleMeaning);
    } else if (colour || kibbe) {
      hasAnalysis = true;
    }
    if (hasAnalysis) {
      setHasCompletedOnboarding(true);
      setShowOnboardingPopup(false);
      setAnalysisCompleted(true);
    }
    if (snap.wardrobe.length) {
      if (wardrobe.length === 0) setWardrobe(snap.wardrobe as unknown as WardrobeItem[]);
      hasWardrobe = true;
    } else if (wardrobe.length > 0) {
      hasWardrobe = true;
    }
    if (snap.outfits.length && (outfits === null || outfits.length === 0)) {
      const saved = snap.outfits.filter((o) => o.isSaved) as unknown as Outfit[];
      if (saved.length) setSavedOutfits(saved);
    }
    if (snap.shopping.length && shoppingList.length === 0) {
      setShoppingList(snap.shopping as unknown as ShoppingItem[]);
    }
    if (snap.profile?.has_completed_onboarding) {
      setHasCompletedOnboarding(true);
      setShowOnboardingPopup(false);
      setAnalysisCompleted(true);
    }

    // Auto-navigate after sign-in (or on first mount if still on splash with data).
    if ((opts.forceNavigate || screen === "01") && (hasWardrobe || hasAnalysis)) {
      goto(hasWardrobe ? "11" : "08");
    }
  };

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    // Wait for Supabase to restore the session from storage before hydrating,
    // otherwise getUser() inside hydrateFromCloud returns null and we'd load
    // guest rows instead of the signed-in user's rows.
    void (async () => {
      try { await supabase.auth.getSession(); } catch {}
      const snap = await hydrateFromCloud();
      applySnapshot(snap, { forceNavigate: false });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // ── Mirror state → cloud (fire-and-forget) ─────────────────────────────
  useEffect(() => {
    if (!colour && !kibbe && !meaning) return;
    savePersistedAnalysis({ colour, kibbe, meaning });
  }, [colour, kibbe, meaning]);

  useEffect(() => {
    const snap = savedSnapshotRef.current;
    for (const item of wardrobe) {
      const key = `w:${item.id}`;
      const json = JSON.stringify(item);
      if (snap.get(key) !== json) {
        snap.set(key, json);
        savePersistedWardrobeItem(item as unknown as { id: string });
      }
    }
  }, [wardrobe]);

  useEffect(() => {
    if (!outfits) return;
    for (const o of outfits) {
      const key = `o:${o.id}`;
      const json = JSON.stringify(o);
      if (savedSnapshotRef.current.get(key) !== json) {
        savedSnapshotRef.current.set(key, json);
        savePersistedOutfit({ ...(o as unknown as Record<string, unknown>), id: o.id, isSaved: false } as { id: string });
      }
    }
  }, [outfits]);

  useEffect(() => {
    const savedIds = new Set(savedOutfits.map((o) => o.id));
    for (const o of savedOutfits) {
      savePersistedOutfit({ ...(o as unknown as Record<string, unknown>), id: o.id, isSaved: true } as { id: string });
    }
    // Flip is_saved=false for previously-saved outfits no longer in the saved list.
    for (const key of savedSnapshotRef.current.keys()) {
      if (!key.startsWith("savedFlag:")) continue;
      const id = key.slice("savedFlag:".length);
      if (!savedIds.has(id)) {
        savedSnapshotRef.current.delete(key);
        setOutfitSavedFlag(id, false);
      }
    }
    for (const o of savedOutfits) savedSnapshotRef.current.set(`savedFlag:${o.id}`, "1");
  }, [savedOutfits]);

  useEffect(() => {
    const seenIds = new Set<string>();
    for (const item of shoppingList) {
      seenIds.add(item.id);
      const key = `s:${item.id}`;
      const json = JSON.stringify(item);
      if (savedSnapshotRef.current.get(key) !== json) {
        savedSnapshotRef.current.set(key, json);
        savePersistedShoppingItem(item as unknown as { id: string });
      }
    }
    for (const key of [...savedSnapshotRef.current.keys()]) {
      if (!key.startsWith("s:")) continue;
      const id = key.slice(2);
      if (!seenIds.has(id)) {
        savedSnapshotRef.current.delete(key);
        deletePersistedShoppingItem(id);
      }
    }
  }, [shoppingList]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    savePersistedProfile({
      language: appLang,
      user_gender: userGender ?? null,
      has_completed_onboarding: hasCompletedOnboarding,
    });
  }, [appLang, userGender, hasCompletedOnboarding]);

  // ── Auth listener: on sign-in, claim guest rows, re-hydrate, navigate ──
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN") return;
      // Defer awaits out of the callback to avoid Supabase auth deadlock.
      setTimeout(async () => {
        try {
          await claimGuestDataNow();
          const snap = await hydrateFromCloud();
          applySnapshot(snap, { forceNavigate: true });
        } catch (err) {
          console.warn("[auth] post-signin hydrate failed:", err);
        }
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);




  // NOTE: The previous `loadReturningUserMock` populated demo wardrobe/analysis
  // data into the live guest session, which leaked into Supabase persistence and
  // appeared for unrelated guests. It has been removed. The "I already have an
  // account" button now opens the real magic-link login flow instead.


  // route on confidence
  const analysisFlow: "both" | "colourOnly" | "kibbeOnly" | "noneAnalysed" =
    !colourKnown && !kibbeKnown
      ? "both"
      : !colourKnown
        ? "colourOnly"
        : !kibbeKnown
          ? "kibbeOnly"
          : "noneAnalysed";

  const routeAfterAnalysis = (c: ColourResult, k: KibbeResult) => {
    // Returning users without a retake intent: re-build meaning and land on results.
    // Retakes (isRetake) fall through to the normal flow so the check-my-reading
    // screens are shown again with the fresh AI reading.
    if (hasCompletedOnboarding && !isRetake) {
      void runMeaningWith(c, k);
      return goto("meaning");
    }
    console.log("[flow]", analysisFlow);
    // Flow D — both manually entered → straight to results, no check screens.
    if (analysisFlow === "noneAnalysed") {
      void runMeaningWith(c, k);
      return goto("meaning");
    }
    // Flow C — only Kibbe was analysed → skip colour check, show Kibbe check.
    if (analysisFlow === "kibbeOnly") {
      // If Kibbe came back unclear there's nothing to confirm → results.
      if (k.confidence === "unclear") {
        void runMeaningWith(c, k);
        return goto("meaning");
      }
      return goto("07");
    }
    // Flow A & B — colour was analysed → always show colour check first.
    console.log("[nav]", "navigating to Screen 06");
    if (c.confidence === "unclear") {
      // Colour unreadable; fall through to Kibbe check (Flow A) or results (Flow B).
      if (analysisFlow === "both" && k.confidence !== "unclear") return goto("07");
      void runMeaningWith(c, k);
      return goto("meaning");
    }
    return goto("06");
  };

  const fireAnalysis = async () => {
    if (typeof window !== "undefined") {
      // eslint-disable-next-line no-console
      console.log("[colour-call] API Call 2 triggered. colourAnalysisComplete:", colourAnalysisComplete, "inFlight:", colourAnalysisInFlightRef.current);
    }
    if (colourAnalysisInFlightRef.current) {
      // eslint-disable-next-line no-console
      console.log("[colour] Skipping duplicate API Call 2 — already in flight");
      return;
    }
    if (colourAnalysisComplete) {
      // eslint-disable-next-line no-console
      console.log("[colour] Skipping duplicate API Call 2 — already complete");
      goto("05");
      return;
    }
    colourAnalysisInFlightRef.current = true;
    analysisCancelledRef.current = false;
    goto("05");
    try {
      const tasks: Promise<unknown>[] = [];
      if (colourKnown) {
        tasks.push(
          Promise.resolve({
            season: knownSeason,
            confidence: "clear" as const,
            alternateSeason: null,
            features: { skinUndertone: "—", eyeColour: "—", hairColour: "—" },
            palette: paletteForSeason(knownSeason, ["#d8c2a8", "#a87560", "#5b3a2e", "#e8d5c0", "#3a2820", "#c89a7a"], "known-season"),
            reasoning: "User-provided.",
          }),
        );
      } else if (selfie) {
        tasks.push(
          callClaude<ColourResult>({
            system: COLOUR_ANALYSIS_SYSTEM_PROMPT,
            user: "Please analyse the colour season from this portrait photo. Focus only on natural features — ignore all clothing. If lighting appears warm or artificial, mentally correct for it. Follow every step before committing to a season.",
            imageBase64: selfie.data,
            imageMediaType: selfie.mime,
          }),
        );
      }
      if (kibbeKnown) {
        tasks.push(
          Promise.resolve({
            type: knownKibbe,
            confidence: "clear" as const,
            alternateType: null,
            features: {
              boneStructure: "—",
              verticalLine: "—",
              bodyFlesh: "—",
              overallImpression: "User-provided",
            },
            reasoning: "User-provided.",
          }),
        );
      } else if (fullbody) {
        tasks.push(
          callClaude<KibbeResult>({
            system: `You are an expert Kibbe analyst trained in David Kibbe's Image Identity system. Your task is to determine the user's most likely Kibbe family and subtype as accurately and honestly as possible. Do not classify directly from appearance. Do not use body-shape systems (pear, hourglass, rectangle, apple, triangle — ignore them entirely). Do not use stereotypes. Do not type based on weight. Do not type based on facial attractiveness. Do not commit to a subtype before analysing accommodations. Accuracy is more important than certainty. If evidence conflicts, return BORDERLINE or UNCLEAR rather than forcing a result. Return valid JSON only.\n\nCRITICAL KIBBE RULES — Kibbe is an ACCOMMODATION system. Your job is to determine: Vertical, Width, Curve, Balance, Petite — and then derive Image Identity from those accommodations.\n\nSOURCE PRIORITY — weight evidence as follows: full-body accommodations 70%, portrait facial structure 15%, user corrections 15%. The portrait may support or challenge but may never independently determine a Kibbe subtype. The body remains the primary source of truth.\n\nSTEP 0 — PHOTO QUALITY ASSESSMENT. Evaluate full body visibility, camera angle, pose neutrality, clothing obstruction, mirror distortion, image clarity. Classify photoQuality as good | acceptable | poor. Rules: good → clear, borderline, or unclear allowed. Acceptable → clear only if accommodations strongly agree. Poor → never return clear. If body structure cannot be assessed, confidence = unclear and bodyVisible=false.\n\nSTEP 1 — HEIGHT AS CONSTRAINT. Height does not determine Kibbe type. Use only as supporting evidence to eliminate unlikely extremes. Never assign a type because of height alone. Petite height does not automatically imply Romantic / Soft Gamine. Tall height does not automatically imply Dramatic / Flamboyant Natural.\n\nSTEP 2 — ACCOMMODATION ANALYSIS. Assess Vertical, Width, Curve, Balance, Petite independently. Do not infer one accommodation from another. Do not infer from weight or clothing. Focus only on visible structure. For each return {value: boolean, confidence: high|medium|low}.\n  Vertical: need for elongated silhouette accommodation.\n  Width: need for horizontal/blunt accommodation.\n  Curve: need for curved line accommodation.\n  Balance: symmetrical, evenly distributed proportions.\n  Petite: need for compact scale accommodation.\n\nSTEP 3 — FACIAL STRUCTURE VALIDATION (portrait only, if present). Assess angularity, bluntness, softness, symmetry, width. Determine possible family tendency (Natural=blunt/broad; Dramatic=angular/elongated; Classic=balanced/symmetrical; Gamine=compact/contrast; Romantic=soft/rounded). The face may only support, weaken or validate body-based conclusions — never assign a type.\n\nSTEP 4 — USER CORRECTION VALIDATION. Treat user corrections as evidence, not commands. If supports analysis → increase confidence. If conflicts → reduce confidence. If multiple corrections conflict → final confidence cannot be CLEAR. Never blindly overwrite. Never ignore repeated feedback.\n\nSTEP 5 — FAMILY IDENTIFICATION. Determine most likely family from: Dramatic, Natural, Classic, Gamine, Romantic. Vertical dominant → Dramatic; Width dominant → Natural; Balance dominant → Classic; Petite + contrast → Gamine; Curve dominant → Romantic.\n\nSTEP 6 — SUBTYPE IDENTIFICATION. Only after accommodations and family are established. Valid subtypes: Dramatic / Soft Dramatic; Flamboyant Natural / Natural / Soft Natural; Dramatic Classic / Classic / Soft Classic; Flamboyant Gamine / Gamine / Soft Gamine; Theatrical Romantic / Romantic. Subtype must be logically derived from accommodations. Never assign subtype first.\n\nSTEP 7 — VALIDATION. Width+Curve → Soft Natural candidate. Vertical+Width → Flamboyant Natural. Balance+slight Curve → Soft Classic. Petite+Curve → Soft Gamine. Strong Curve dominance → Romantic. If subtype and accommodations disagree, reduce confidence and consider alternate.\n\nSTEP 8 — CONFIDENCE. CLEAR only when accommodations strongly agree, body visibility good, corrections support, face signals support, no major contradictions. BORDERLINE when two families/subtypes plausible, one accommodation uncertain, corrections partially conflict, or face/body disagree. UNCLEAR when body visibility poor, accommodations cannot be assessed, or multiple major signals conflict. If reasoning contains "possibly", "might", "could be", "difficult to determine" — confidence cannot be CLEAR.\n\nSTEP 9 — BORDERLINE VALIDATION. If borderline, alternateFamily and alternateType are REQUIRED and must be logically adjacent (e.g. Soft Natural ↔ Soft Classic; Soft Gamine ↔ Theatrical Romantic; Dramatic Classic ↔ Flamboyant Natural). Valid alternates share accommodation traits. Do not generate random alternates.\n\nReturn ONLY valid JSON, no other text, in this exact schema:\n{\n  "photoQuality": { "overall": "good" | "acceptable" | "poor", "bodyVisible": boolean, "notes": string },\n  "family": string,\n  "alternateFamily": string | null,\n  "type": string,\n  "confidence": "clear" | "borderline" | "unclear",\n  "alternateType": string | null,\n  "accommodations": {\n    "vertical": { "value": boolean, "confidence": "high"|"medium"|"low" },\n    "width": { "value": boolean, "confidence": "high"|"medium"|"low" },\n    "curve": { "value": boolean, "confidence": "high"|"medium"|"low" },\n    "balance": { "value": boolean, "confidence": "high"|"medium"|"low" },\n    "petite": { "value": boolean, "confidence": "high"|"medium"|"low" }\n  },\n  "faceFamily": string,\n  "heightImpact": string,\n  "correctionImpact": string,\n  "features": {\n    "boneStructure": string (max 5 words),\n    "boneStructureOptions": [5-6 adjacent short alternatives, max 5 words each],\n    "bodyFlesh": string (max 5 words),\n    "bodyFleshOptions": [5-6 adjacent short alternatives],\n    "verticalLine": string (max 5 words),\n    "verticalLineOptions": [5-6 adjacent short alternatives],\n    "overallImpression": string (max 5 words)\n  },\n  "featureConfidence": {\n    "verticalLine": "high" | "medium" | "low",\n    "boneStructure": "high" | "medium" | "low",\n    "bodyFlesh": "high" | "medium" | "low",\n    "balance": "high" | "medium" | "low",\n    "width": "high" | "medium" | "low",\n    "curve": "high" | "medium" | "low",\n    "overallImpression": "high" | "medium" | "low"\n  },\n  "reasoning": string\n}\n\nReasoning must be maximum 3 short sentences and mention only the most decisive accommodations. Never exaggerate certainty. A trustworthy borderline result is better than a confident wrong answer.`,
            user: `User height: ${height} ${heightUnit}. Please analyse this photo.`,
            imageBase64: fullbody.data,
            imageMediaType: fullbody.mime,
          }),
        );
      }
      const [cRaw, k] = (await Promise.all(tasks)) as [unknown, KibbeResult];
      if (typeof window !== "undefined") {
        // eslint-disable-next-line no-console
        console.log("colour API raw response:", cRaw);
        // eslint-disable-next-line no-console
        console.log("[colour-parse] Full API response:", (() => { try { return JSON.stringify(cRaw); } catch { return String(cRaw); } })());
      }
      if (typeof window !== "undefined") {
        // eslint-disable-next-line no-console
        console.log("[colour] raw API response", cRaw);
      }
      // Defensive normalisation: the colour API prompt has evolved over time
      // and may return a shape with different/missing fields. Fill in safe
      // defaults so downstream rendering never throws on missing properties.
      const cObj = (cRaw && typeof cRaw === "object" ? cRaw : {}) as Record<string, unknown>;
      const rawFeatures = (cObj.features && typeof cObj.features === "object" ? cObj.features : {}) as Record<string, unknown>;
      const colourFeaturesObj = ((cObj as Record<string, unknown>).colourFeatures && typeof (cObj as Record<string, unknown>).colourFeatures === "object"
        ? (cObj as Record<string, unknown>).colourFeatures
        : {}) as Record<string, unknown>;
      const pickStr = (...vals: unknown[]): string => {
        for (const v of vals) {
          if (v != null) {
            const s = String(v).trim();
            if (s.length > 0) return s;
          }
        }
        return "";
      };
      const normalized = {
        season: pickStr(cObj.season),
        confidence: pickStr(cObj.confidence, "unclear").toLowerCase(),
        undertone: pickStr(cObj.undertone, (cObj as Record<string, unknown>).skinUndertone, rawFeatures.undertone, rawFeatures.skinUndertone),
        depth: pickStr(cObj.depth, (cObj as Record<string, unknown>).valueDepth, rawFeatures.valueDepth, rawFeatures.depth),
        chroma: pickStr(cObj.chroma, (cObj as Record<string, unknown>).chromaQuality, rawFeatures.chroma, rawFeatures.chromaQuality),
        eyeColour: pickStr(
          (cObj as Record<string, unknown>).eyeColour,
          (cObj as Record<string, unknown>).eye_color,
          (cObj as Record<string, unknown>).eyeColor,
          rawFeatures.eyeColour,
          (rawFeatures as Record<string, unknown>).eye_color,
          (rawFeatures as Record<string, unknown>).eyeColor,
          colourFeaturesObj.eyeColour,
        ),
        hairColour: pickStr(
          (cObj as Record<string, unknown>).hairColour,
          (cObj as Record<string, unknown>).hair_color,
          (cObj as Record<string, unknown>).hairColor,
          (cObj as Record<string, unknown>).naturalHair,
          (cObj as Record<string, unknown>).naturalHairColour,
          rawFeatures.hairColour,
          (rawFeatures as Record<string, unknown>).hair_color,
          (rawFeatures as Record<string, unknown>).hairColor,
          (rawFeatures as Record<string, unknown>).naturalHair,
          (rawFeatures as Record<string, unknown>).naturalHairColour,
          colourFeaturesObj.hairColour,
        ),
        lightingCorrection: (cObj as Record<string, unknown>).lightingCorrection ?? null,
        photoQuality: (cObj.photoQuality as PhotoQuality) ?? undefined,
      };
      if (typeof window !== "undefined") {
        // eslint-disable-next-line no-console
        console.log("[colour] normalized finalColourFeatures", normalized);
      }
      const rawConfidence = normalized.confidence;
      const normalisedConfidence: Confidence =
        rawConfidence === "clear" || rawConfidence === "borderline" || rawConfidence === "unclear"
          ? (rawConfidence as Confidence)
          : "unclear";
      const rawAlt = (cObj.alternateSeason ?? (cObj as Record<string, unknown>).second_season ?? null) as string | null;
      const c: ColourResult = {
        season: normalized.season,
        confidence: normalisedConfidence,
        alternateSeason: rawAlt ? String(rawAlt) : null,
        depth: normalized.depth || null,
        chroma: normalized.chroma || null,
        features: {
          skinUndertone: normalized.undertone,
          skinUndertoneOptions: Array.isArray(rawFeatures.skinUndertoneOptions) ? rawFeatures.skinUndertoneOptions as string[] : [],
          eyeColour: normalized.eyeColour,
          eyeColourOptions: Array.isArray(rawFeatures.eyeColourOptions) ? rawFeatures.eyeColourOptions as string[] : [],
          hairColour: normalized.hairColour,
          hairColourOptions: Array.isArray(rawFeatures.hairColourOptions) ? rawFeatures.hairColourOptions as string[] : [],
        },
        featureSwatches: (cObj.featureSwatches as ColourResult["featureSwatches"]) ?? undefined,
        featureConfidence: (cObj.featureConfidence as ColourResult["featureConfidence"]) ?? undefined,
        photoQuality: normalized.photoQuality,
        palette: Array.isArray(cObj.palette) ? (cObj.palette as string[]) : [],
        reasoning: String(cObj.reasoning ?? ""),
        seasonScores: (() => {
          const raw = (cObj as Record<string, unknown>).seasonScores
            ?? (cObj as Record<string, unknown>).season_scores
            ?? (cObj as Record<string, unknown>).scores;
          if (!raw || typeof raw !== "object") return undefined;
          const out: Record<string, number> = {};
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            const n = typeof v === "number" ? v : Number(v);
            if (Number.isFinite(n)) {
              const canonical = normaliseSeason(k) || k;
              out[canonical] = n;
            }
          }
          return Object.keys(out).length ? out : undefined;
        })(),
        metrics: (() => {
          const raw = (cObj as Record<string, unknown>).metrics;
          if (!raw || typeof raw !== "object") return undefined;
          const r = raw as Record<string, unknown>;
          const str = (v: unknown) => (typeof v === "string" ? v : undefined);
          const numRaw = r.contrastScore ?? r.contrast_score;
          const numVal = typeof numRaw === "number" ? numRaw : Number(numRaw);
          const out = {
            temperature: str(r.temperature),
            depth: str(r.depth),
            chroma: str(r.chroma),
            contrast: str(r.contrast),
            contrastScore: Number.isFinite(numVal) ? numVal : undefined,
            clarity: str(r.clarity),
            luminosity: str(r.luminosity),
            winterStrength: str(r.winterStrength ?? r.winter_strength),
            springEnergy: str(r.springEnergy ?? r.spring_energy),
            dominantCharacteristic: str(r.dominantCharacteristic ?? r.dominant_characteristic ?? r.dominant),
          };
          return Object.values(out).some((v) => v !== undefined) ? out : undefined;
        })(),
      };
      if (typeof window !== "undefined") {
        // eslint-disable-next-line no-console
        console.log("[colour] seasonScores", c.seasonScores);
        // eslint-disable-next-line no-console
        console.log("[colour] metrics", c.metrics);
      }
      if (typeof window !== "undefined") {
        // eslint-disable-next-line no-console
        console.log("[colour-parse] season:", c.season, "confidence:", c.confidence, "alternateSeason:", c.alternateSeason);
      }
      const validatedColour = validateColourResult(c);
      const validatedKibbe = k ? validateKibbeResult(k) : k;
      // On retake, do NOT inherit stale alternateSeason from the previous result.
      const inheritAlt = !isRetake && !colourKnown;
      const resolvedColour: ColourResult = {
        ...validatedColour,
        season: normaliseSeason(validatedColour.season) || validatedColour.season,
        alternateSeason: validatedColour.alternateSeason
          ? (normaliseSeason(validatedColour.alternateSeason) || validatedColour.alternateSeason)
          : (inheritAlt ? (colour?.alternateSeason ?? null) : null),
        palette: paletteForSeason(validatedColour.season, validatedColour.palette, "analysis-result"),
      };
      // Only overwrite the side that was actually analysed. The other side
      // uses a placeholder (knownSeason/knownKibbe) which can be empty —
      // never let it clobber an existing valid result (e.g. during a one-sided retake).
      const nextColour = !colourKnown ? resolvedColour : (colour ?? resolvedColour);
      const nextKibbe = !kibbeKnown ? validatedKibbe : (kibbe ?? validatedKibbe);
      if (!colourKnown) setColour(resolvedColour);
      if (!kibbeKnown) setKibbe(validatedKibbe);
      // Any retake invalidates the previously generated style meaning.
      if (isRetake) setMeaning(null);
      setColourAnalysisComplete(true);
      if (fullbody && !kibbeKnown) void startOutfitDetection(fullbody);
      routeAfterAnalysis(nextColour, nextKibbe);
    } catch (e) {
      const msg = (e as Error).message || "Unknown error";
      toast(msg.slice(0, 100), {
        action: { label: "Retry", onClick: () => { setColourAnalysisComplete(false); fireAnalysis(); } },
      });
      goto("04a");
    } finally {
      colourAnalysisInFlightRef.current = false;
    }
  };

  // Background: detect clothing items from the full-body photo
  const startOutfitDetection = async (photo: { data: string; mime: string }) => {
    setDetectionStatus("running");
    setDetectedItems([]);
    scoringStartedRef.current = false;
    try {
      type Detected = {
        id: number;
        category: string;
        garmentType: string;
        colour: string;
        colourHex: string;
        description: string;
        confidence: "high" | "medium" | "low";
      };
      const r = await callClaude<{ itemCount: number; items: Detected[] }>({
        system: `You are a clothing detection specialist. Analyse this full-body photo and identify every individual clothing item the person is wearing. For each item, describe it precisely. Ignore shoes unless clearly visible. Ignore accessories unless very prominent. Focus on main garments only.\n\nReturn ONLY valid JSON:\n{\n  "itemCount": number,\n  "items": [\n    {\n      "id": number,\n      "category": "Top" | "Bottom" | "Dress" | "Outerwear" | "One-piece",\n      "garmentType": string,\n      "colour": string,\n      "colourHex": string,\n      "description": string,\n      "confidence": "high" | "medium" | "low"\n    }\n  ]\n}`,
        user: "Please detect and describe all clothing items worn in this photo.",
        imageBase64: photo.data,
        imageMediaType: photo.mime,
      });
      const qualified = (r.items || []).filter((d) => d.confidence === "high" || d.confidence === "medium");
      if (qualified.length === 0) { setDetectionStatus("empty"); return; }
      const provisional: WardrobeItem[] = qualified.map((d) => ({
        id: crypto.randomUUID(),
        thumb: "",
        sourceThumb: makeColourImageDataUrl(d.colourHex || "#888888"),
        category: normaliseCategory(d.category),
        garmentType: d.garmentType,
        colour: d.colour,
        colourHex: d.colourHex || "#888888",
        paletteScore: 0,
        kibbeMatch: "—",
        paletteNote: "Scoring…",
        kibbeNote: "Scoring…",
        rendering: true,
        imageFailed: false,
      }));
      setDetectedItems(provisional);
      setDetectionStatus("ready");

      // Kick off text-to-image generation for each detected item (no crop available)
      provisional.forEach((item) => {
        console.log("[outfit-detection] Generating image for:", item.garmentType, item.colour);
        const prompt = `Professional fashion e-commerce product photo of a ${(item.colour || "neutral").toLowerCase()} ${(item.garmentType || item.category || "garment").toLowerCase()}. Clean white background. Soft even studio lighting. No model, no hanger. Centred, fills the frame. Photorealistic, high resolution.`;
        void fetch("/api/generate-product-image", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ prompt, itemName: `${item.colour} ${item.garmentType}` }),
        })
          .then(async (r) => {
            if (!r.ok) throw new Error(`status ${r.status}`);
            return r.json() as Promise<{ dataUrl?: string }>;
          })
          .then((data) => {
            if (!data.dataUrl) throw new Error("no dataUrl");
            setDetectedItems((prev) => prev.map((it) =>
              it.id === item.id ? { ...it, thumb: data.dataUrl!, rendering: false, imageFailed: false } : it,
            ));
          })
          .catch((e) => {
            console.warn("[outfit-detection] image gen failed", e);
            setDetectedItems((prev) => prev.map((it) =>
              it.id === item.id ? { ...it, rendering: false, imageFailed: true } : it,
            ));
          });
      });
    } catch (e) {
      console.warn("[outfit detection] failed", e);
      setDetectionStatus("failed");
    }
  };

  // Score detected items — fires ONLY after both user-confirmed values (season + Kibbe type)
  // are available via the meaning step (Screen 06 + Screen 07 confirmations → runMeaning()).
  const outfitDetectionComplete = detectionStatus === "ready";
  const confirmedSeason = meaning?.finalSeason || null;
  const confirmedKibbeType = meaning?.finalType || null;

  useEffect(() => {
    if (!outfitDetectionComplete) return;
    if (detectedItems.length === 0) return;
    if (scoringStartedRef.current) return;

    console.log("[outfit-flow] Detection complete. Items:", detectedItems.length);
    console.log("[outfit-flow] Confirmed season:", confirmedSeason);
    console.log("[outfit-flow] Confirmed Kibbe:", confirmedKibbeType);

    if (!confirmedSeason || !confirmedKibbeType) {
      console.log("[outfit-flow] Waiting for user-confirmed season + Kibbe type before scoring…");
      return;
    }

    scoringStartedRef.current = true;
    console.log("[outfit-flow] Scoring START for", detectedItems.length, "items — season:", confirmedSeason, "kibbe:", confirmedKibbeType);

    const toScore = detectedItems;
    let remaining = toScore.length;

    toScore.forEach((item) => {
      const scoringHex = normaliseHex(item.colourHex);
      console.log("[outfit-flow] Scoring triggered for item:", item.garmentType, "hex:", item.colourHex, "→", scoringHex);
      void callClaude<{ paletteScore: number; kibbeMatch: string; kibbeMatchType?: "match" | "adjacent" | "conflict"; paletteNote: string; kibbeNote: string }>({
        system: `You are a fashion analyst expert in colour theory and Kibbe styling. Score a clothing item against the user's colour season, and identify the Kibbe type the item itself naturally belongs to.\n\nCRITICAL SCORING RULE: When no photo is available, base the paletteScore SOLELY on the colourHex value provided. The garment type and category MUST NOT influence paletteScore — they only influence kibbeMatch. Two items with the same colourHex must receive the exact same paletteScore regardless of garment type, category, or name.\n\nkibbeMatch must be the Kibbe type the garment itself naturally belongs to — based on its silhouette, structure and fabric weight. This is NOT the user's type. A structured blazer is Dramatic Classic regardless of who is wearing it. A wrap dress is Romantic regardless of who owns it. Always return the type the ITEM represents, not the user's type.\n\npaletteNote: maximum 2 short sentences. First sentence states why the score is what it is. Second sentence (optional) gives one specific alternative. Never write more than 2 sentences.\n\nkibbeNote: maximum 2 short sentences. First sentence states why the item suits or conflicts with its Kibbe type. Second sentence (optional) gives one brief alternative suggestion. Never write more than 2 sentences.\n\nReturn ONLY valid JSON:\n{\n  "category": "${item.category}",\n  "garmentType": "${item.garmentType}",\n  "colour": "${item.colour}",\n  "colourHex": "${scoringHex}",\n  "paletteScore": number (0-100, derived ONLY from colourHex vs user's season palette),\n  "kibbeMatch": string,\n  "kibbeMatchType": "match" | "adjacent" | "conflict",\n  "paletteNote": string,\n  "kibbeNote": string\n}`,
        user: `User colour season: ${confirmedSeason}. Kibbe type: ${confirmedKibbeType} (for reference only — kibbeMatch must describe the ITEM, not the user). Score this item — colourHex: ${scoringHex} (use this hex value ONLY for paletteScore). Garment type: ${item.garmentType}. Category: ${item.category}. No photo available. paletteScore must depend on colourHex only; garment/category influence kibbeMatch only. Be honest and critical.`,
      })
        .then((scored) => {
          console.log("[outfit-flow] Score returned:", scored.paletteScore, scored.kibbeMatch);
          setDetectedItems((prev) => prev.map((i) => i.id === item.id ? {
            ...i,
            paletteScore: scored.paletteScore ?? 0,
            kibbeMatch: scored.kibbeMatch || "—",
            paletteNote: trimNote(scored.paletteNote),
            kibbeNote: trimNote(scored.kibbeNote),
            scored: true,
          } : i));
        })
        .catch((e) => console.warn("[outfit-flow] scoring failed for", item.garmentType, e))
        .finally(() => {
          remaining -= 1;
          if (remaining <= 0) {
            console.log("[outfit-flow] Scoring COMPLETE for all items");
          }
        });
    });
  }, [outfitDetectionComplete, confirmedSeason, confirmedKibbeType, detectedItems.length]);

  // Score wardrobe items added in skip mode once analysis is complete.
  const pendingScoreQueueRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!confirmedSeason || !confirmedKibbeType) return;
    const pending = wardrobe.filter((it) => !it.scored && (!it.paletteScore || it.paletteScore === 0) && !pendingScoreQueueRef.current.has(it.id));
    if (pending.length === 0) return;
    pending.forEach((item) => {
      pendingScoreQueueRef.current.add(item.id);
      const scoringHex = normaliseHex(item.colourHex);
      void callClaude<{ paletteScore: number; kibbeMatch: string; paletteNote: string; kibbeNote: string }>({
        system: `${STRICT_SCORING_PROMPT}\n\nReturn ONLY valid JSON:\n{\n  "paletteScore": number,\n  "kibbeMatch": string,\n  "paletteNote": string,\n  "kibbeNote": string\n}`,
        user: `User colour season: ${confirmedSeason}. User Kibbe: ${confirmedKibbeType} (reference only). Score item — colourHex: ${scoringHex}, garment: ${item.garmentType}, category: ${item.category}.`,
      })
        .then((s) => {
          patchItemById(item.id, {
            paletteScore: s.paletteScore ?? 0,
            kibbeMatch: s.kibbeMatch || item.kibbeMatch,
            paletteNote: trimNote(s.paletteNote),
            kibbeNote: trimNote(s.kibbeNote),
            scored: true,
          });
        })
        .catch((e) => console.warn("[pending-score] failed", e))
        .finally(() => pendingScoreQueueRef.current.delete(item.id));
    });
  }, [confirmedSeason, confirmedKibbeType, wardrobe]);




  // Compute final feature values (override if user picked one, else original AI value)
  const finalColourFeatures = colour ? {
    skinUndertone: colourOverrides.skin ?? colour.features.skinUndertone,
    eyeColour: colourOverrides.eye ?? colour.features.eyeColour,
    hairColour: colourOverrides.hair ?? colour.features.hairColour,
  } : null;
  const finalKibbeFeatures = kibbe ? {
    boneStructure: kibbeOverrides.bone ?? kibbe.features.boneStructure,
    bodyFlesh: kibbeOverrides.flesh ?? kibbe.features.bodyFlesh,
    verticalLine: kibbeOverrides.line ?? kibbe.features.verticalLine,
  } : null;

  // API Call 3 — re-determine final type/season from confirmed features, then meaning.
  const runMeaning = async () => {
    if (!colour || !kibbe || !finalColourFeatures || !finalKibbeFeatures) return;
    setMeaningLoading(true);
    setMeaningError(null);
    try {
      let workingColour = colour;
      let workingKibbe = kibbe;

      let colourCorrected =
        !colourKnown && (
          colourOverrides.skin && colourOverrides.skin !== colour.features.skinUndertone ||
          colourOverrides.eye && colourOverrides.eye !== colour.features.eyeColour ||
          colourOverrides.hair && colourOverrides.hair !== colour.features.hairColour
        );
      const kibbeCorrected =
        !kibbeKnown && (
          kibbeOverrides.bone && kibbeOverrides.bone !== kibbe.features.boneStructure ||
          kibbeOverrides.flesh && kibbeOverrides.flesh !== kibbe.features.bodyFlesh ||
          kibbeOverrides.line && kibbeOverrides.line !== kibbe.features.verticalLine
        );

      const reanalysis: Promise<unknown>[] = [];
      if (colourCorrected) {
        reanalysis.push(
          callClaude<{ season: string; confidence: Confidence; alternateSeason: string | null; reasoning?: string }>({
            system: `You are an expert colour season analyst trained in 12-season and 16-season colour theory. The user has manually confirmed their natural features. Determine the most accurate colour season based SOLELY on these confirmed values, ignoring any photo. Apply these confidence rules:\n- CLEAR: the features clearly and consistently point to one season with minimal overlap\n- BORDERLINE: genuine ambiguity exists — features point in different directions, OR the result sits meaningfully between two adjacent seasons, OR you can make a strong case for two different seasons. Do not use BORDERLINE just because colour analysis is generally subjective — use it when you genuinely see two plausible options.\n- UNCLEAR: insufficient information\nAim for roughly 40% CLEAR, 50% BORDERLINE, 10% UNCLEAR.\n\nReturn ONLY valid JSON:\n{ "season": string, "confidence": "clear" | "borderline" | "unclear", "alternateSeason": string | null, "reasoning": string }`,
            user: `Based on these CONFIRMED features — skin undertone: ${finalColourFeatures.skinUndertone}, eye colour: ${finalColourFeatures.eyeColour}, natural hair: ${finalColourFeatures.hairColour} — what is the most accurate colour season? The user has manually confirmed these values. Return your season result and confidence based solely on these confirmed features, not on the photo.`,
          }).then((r) => {
            workingColour = validateColourResult({ ...colour, season: r.season, confidence: r.confidence, alternateSeason: r.alternateSeason });
          }),
        );
      }
      if (kibbeCorrected) {
        reanalysis.push(
          callClaude<{ type: string; confidence: Confidence; alternateType: string | null; reasoning?: string }>({
            system: `You are an expert Kibbe body type analyst with deep knowledge of all 13 Kibbe types. The user has manually confirmed their body features. Determine the most accurate Kibbe type based SOLELY on the confirmed silhouette features. HEIGHT IS A CONSTRAINT, NOT A CLASSIFIER — use it only to eliminate clearly implausible types (e.g. very tall + delicate is unusual for Romantic). Do NOT let height determine the type by itself. The primary drivers are vertical line, bone structure, body flesh, balance, width, curve and overall silhouette. Apply these strict confidence rules:\n- CLEAR: all major structural signals align unambiguously to one type, no critical feature pulls elsewhere\n- BORDERLINE: at least one major feature pulls toward a different type, OR two types are genuinely plausible — alternateType MUST be named\n- UNCLEAR: insufficient information OR major signals conflict\nDo not pad CLEAR — when in doubt, prefer BORDERLINE.\n\nReturn ONLY valid JSON:\n{ "type": string, "confidence": "clear" | "borderline" | "unclear", "alternateType": string | null, "reasoning": string }`,
            user: `Based on these CONFIRMED features — bone structure: ${finalKibbeFeatures.boneStructure}, body flesh: ${finalKibbeFeatures.bodyFlesh}, vertical line: ${finalKibbeFeatures.verticalLine}, height: ${height} ${heightUnit} (constraint only, not classifier) — what is the most accurate Kibbe type? Return your type result and confidence based on these confirmed silhouette features. Height is supporting evidence only.`,
          }).then((r) => {
            workingKibbe = validateKibbeResult({ ...kibbe, type: r.type, confidence: r.confidence, alternateType: r.alternateType });
          }),
        );
      }
      if (reanalysis.length) await Promise.all(reanalysis);

      // API Call 2b — Final colour refinement using photo + confirmed features + draping signals
      if (!colourKnown && drapingChoice) {
        // eslint-disable-next-line no-console
        console.log("[Call2b] drapingChoice at fire time:", drapingChoice);
        // eslint-disable-next-line no-console
        console.log("[Call2b] aiDrapingChoice at fire time:", aiDrapingChoice);
        // eslint-disable-next-line no-console
        console.log("[Call2b-input] drapingChoice:", drapingChoice, "aiDrapingChoice:", aiDrapingChoice, "photoSeason:", workingColour.season, "photoConfidence:", workingColour.confidence);
        const photoSeasonFamily = seasonToBroadFamily(workingColour.season);
        const drapingFamily = drapingChoice ? (seasonToBroadFamily(drapingChoice) ?? drapingChoice) : null;
        const effectiveAiDraping = aiDrapingChoice || drapingChoice;
        const signalsAgree = photoSeasonFamily != null && drapingFamily != null && photoSeasonFamily === drapingFamily;
        const call2bUserMessage = `Signal 1 — Photo analysis: ${workingColour.season} (${workingColour.confidence})\nSignal 2 — User confirmed features: undertone=${finalColourFeatures.skinUndertone}, eyes=${finalColourFeatures.eyeColour}, hair=${finalColourFeatures.hairColour}\nSignal 3 — User draping choice: ${drapingChoice} (user selected the ${drapingChoice} season fan as more flattering — this is the user's lived choice and MUST appear in finalSeason or alternateSeason)\nSignal 4 — AI draping assessment: ${effectiveAiDraping} (AI assessed the ${effectiveAiDraping} fan as better for this person)\n\nCurrent result to evaluate: ${workingColour.season}\nUser chose draping fan: ${drapingChoice}\nThese signals ${signalsAgree ? "AGREE" : "CONFLICT"}.${!signalsAgree ? " Because the user's draping choice points to a DIFFERENT season family than the photo analysis, the final result MUST be BORDERLINE — name both families." : ""}`;
        // eslint-disable-next-line no-console
        console.log("[Call2b] message being sent:", call2bUserMessage);
        try {
          const refined = await callClaude<{
            finalSeason: string;
            finalConfidence: Confidence;
            alternateSeason: string | null;
            signalSummary?: Record<string, string>;
            reasoning?: string;
          }>({
            system: `You are a colour season analyst. You have four signals pointing to a colour season result. Weigh them and return the most accurate final season.\n\nSignal 1 — Photo analysis: [SEASON] ([CONFIDENCE])\nSignal 2 — User confirmed features: undertone=[UNDERTONE], eyes=[EYES], hair=[HAIR]\nSignal 3 — User draping choice: [USER_DRAPING_FAMILY]\n\nThis signal carries significant weight. The user has physically compared two season-family fans against their own face and selected the one that makes them glow. This is real, lived perceptual data — not a guess. The draping choice represents the user's direct visual experience of which colours made their skin glow. It has equal weight to the photo analysis.\n\nSignal 4 — AI draping assessment: [AI_DRAPING_FAMILY] (AI's read of which fan suits this photo)\n\nABSOLUTE RULE: If the user's draping choice (Signal 3) points to a DIFFERENT season family than the photo analysis (Signal 1), the final result MUST be BORDERLINE. You CANNOT return a CLEAR result when these two signals conflict. Example: photo says Summer family, user chose Winter fan → return BORDERLINE with finalSeason and alternateSeason naming both families (e.g. "True Winter" and "True Summer"). NEVER return only Summer when the user chose Winter. NEVER ignore the user's draping choice entirely. NEVER return a pure result in the opposite family from the user's draping choice.\n\nDecision rules:\n- All four signals agree → CLEAR result, most specific season\n- User draping disagrees with photo analysis → BORDERLINE with both families named (user's chosen family must appear as either finalSeason or alternateSeason)\n- Draping signals agree with each other but differ from photo → weight draping 60% / photo 40%, return user's draping family as finalSeason\n- All signals disagree wildly → UNCLEAR\n\nThe user's draping choice family must ALWAYS appear in the final result, either as finalSeason or alternateSeason. Never drop it.\n\nReturn ONLY valid JSON:\n{\n  "finalSeason": string,\n  "finalConfidence": "clear" | "borderline" | "unclear",\n  "alternateSeason": string | null,\n  "signalSummary": {\n    "photoAnalysis": string,\n    "featuresConfirmed": string,\n    "userDraping": string,\n    "aiDraping": string,\n    "agreement": "full" | "partial" | "conflict"\n  },\n  "reasoning": string (2 sentences maximum)\n}`,
            user: call2bUserMessage,
          });
          // eslint-disable-next-line no-console
          console.log("[Call2b-result]", refined);
          if (refined?.finalSeason) {
            workingColour = {
              ...workingColour,
              season: refined.finalSeason,
              confidence: refined.finalConfidence || workingColour.confidence,
              alternateSeason: refined.alternateSeason ?? workingColour.alternateSeason,
            };
            // FIX: Apply Call 2b refined result to colour state immediately.
            // Previously this only ran when colourCorrected was true, so Call 2b's
            // conflict-resolved season was computed but never reached Screen 08.
            // eslint-disable-next-line no-console
            console.log("[Call2b-apply] Applying to colour state:", refined.finalSeason, refined.alternateSeason, refined.finalConfidence);
            const appliedSeason = normaliseSeason(refined.finalSeason) || refined.finalSeason;
            const appliedAlt = refined.alternateSeason ? (normaliseSeason(refined.alternateSeason) || refined.alternateSeason) : null;
            // Validation: borderline must keep an alternate season; if Call 2b
            // returns clear-but-conflicted, the validator downgrades it.
            const refinedColour = validateColourResult({
              ...workingColour,
              season: appliedSeason,
              alternateSeason: appliedAlt,
              confidence: refined.finalConfidence || workingColour.confidence,
              palette: paletteForSeason(appliedSeason, workingColour.palette, "call2b-refinement"),
            });
            setColour(refinedColour);
            colourCorrected = false; // already written; avoid double-write below
          }
        } catch (e) {
          console.warn("[Call 2b] draping refinement failed, falling back", e);
        }
      } else if (!colourKnown) {
        // eslint-disable-next-line no-console
        console.warn("[Call2b] SKIPPED — drapingChoice is null at fire time. aiDrapingChoice:", aiDrapingChoice);
      }


      if (colourCorrected) {
        setColour({
          ...workingColour,
          season: normaliseSeason(workingColour.season) || workingColour.season,
          alternateSeason: workingColour.alternateSeason ? normaliseSeason(workingColour.alternateSeason) : workingColour.alternateSeason,
          palette: paletteForSeason(workingColour.season, workingColour.palette, "meaning-reanalysis"),
        });
      }
      if (kibbeCorrected) setKibbe(workingKibbe);

      const m = await callClaude<StyleMeaning>({
        system: `You are a personal stylist expert in colour theory and Kibbe body typing. The user has confirmed/corrected the underlying feature readings. FIRST, re-determine the final colour season and final Kibbe type using the CONFIRMED features (not the original AI guesses) — return them as finalSeason and finalType. THEN write a personalised style narrative grounded in those confirmed features.\n\nTEXT IS A REFERENCE CARD, NOT AN ESSAY. Be ruthlessly concise. Plain language. No styling jargon. STRICT WORD LIMITS — count words and obey them.\n\nPALETTE ACCURACY: When returning palette hex codes, use these verified season palettes as reference. Never return warm or saturated colours for cool/muted seasons. Always return palette colours that accurately represent the season's temperature (cool vs warm) and saturation (muted vs bright).\n- True Summer (cool, muted): #8FA3B1 dusty blue-grey, #B8A9C9 soft mauve, #C4A4B0 dusty rose, #9AABB8 grey-blue, #B5C4CC pale steel blue, #A896A8 muted purple-grey\n- Soft Summer (cool, very muted): #A89BAE muted lavender, #B8A9A9 dusty pink, #9BA8A8 grey-sage, #C4B8C0 soft mauve, #8A9BAA blue-grey, #B0A8B8 dusty lilac\n- True Winter (cool, saturated): #1A1A2E deep navy, #C41E3A true red, #2E4057 slate blue, #8B0000 deep burgundy, #1C7C54 emerald, #CCCCCC cool grey\n- Bright Winter (cool, bright): #FF0066 hot pink, #0047AB cobalt, #FF3300 true red, #00CED1 bright teal, #FFD700 clear yellow, #FFFFFF pure white\n- Soft Autumn (warm, muted): #B87333 copper, #C4956A warm tan, #8B6914 golden brown, #A0785A warm terracotta, #6B4226 deep brown, #D4A76A camel\n- Warm Autumn (warm, rich): #8B4513 saddle brown, #CD853F peru, #556B2F dark olive, #8B7355 warm taupe, #A0522D sienna, #BDB76B dark khaki\n\nReturn ONLY valid JSON, no other text:\n{\n  "finalSeason": string,\n  "finalType": string,\n  "headline": string (ONE sentence, MAX 10 words, ends with a period. Example: "You are bold contrast dressed with ease."),\n  "palette": { "hero": [3 hex codes], "neutrals": [3 hex codes], "avoid": [2 hex codes] },\n  "silhouette": { "lines": string (MAX 4 words, e.g. "Relaxed, flowing, unconstructed."), "fabrics": string (MAX 4 words, e.g. "Linen, jersey, soft knits."), "avoid": string (MAX 4 words, e.g. "Stiff tailoring, rigid structure.") },\n  "narrative": string (MAX 2 sentences, MAX 30 words total, plain language, no styling jargon),\n  "wearMore": [EXACTLY 3 strings, each MAX 2 words, e.g. "Relaxed fits"],\n  "avoid": [EXACTLY 2 strings, each MAX 2 words, e.g. "Rigid structure"],\n  "kibbeDescription": string (MAX 2 short sentences, STRICTLY UNDER 30 WORDS TOTAL),\n  "colourDescription": string (MAX 2 short sentences, STRICTLY UNDER 30 WORDS TOTAL),\n  "kibbeKeywords": [2 single-word tags],\n  "colourKeywords": [2 single-word tags]\n}`,
        user: `${workingColour.confidence === "borderline" && workingColour.alternateSeason ? `User colour season: BORDERLINE between ${workingColour.season} and ${workingColour.alternateSeason}. Generate style meaning that works for both seasons — focus on what they share (their common temperature, value or chroma quality) rather than what separates them.` : `Colour season: ${workingColour.season} (confidence: ${workingColour.confidence}).`} Confirmed features: skin undertone ${finalColourFeatures.skinUndertone}, eye colour ${finalColourFeatures.eyeColour}, hair colour ${finalColourFeatures.hairColour}. Kibbe type: ${workingKibbe.type}${workingKibbe.confidence === "borderline" && workingKibbe.alternateType ? ` (BORDERLINE with ${workingKibbe.alternateType})` : ` (confidence: ${workingKibbe.confidence})`}. Confirmed features: bone structure ${finalKibbeFeatures.boneStructure}, body flesh ${finalKibbeFeatures.bodyFlesh}, vertical line ${finalKibbeFeatures.verticalLine}.${drapingChoice ? ` User draping choice: ${drapingChoice}. AI draping read: ${aiDrapingChoice ?? "n/a"}. Draping agreement: ${aiDrapingChoice && aiDrapingChoice === drapingChoice ? "agree" : "disagree"}.` : ""} Generate style meaning based on these confirmed values.`,
      });
      const resolvedMeaning = {
        ...m,
        finalSeason: normaliseSeason(m.finalSeason) || m.finalSeason,
        palette: paletteSectionsForSeason(m.finalSeason, m.palette),
      };
      setMeaning(resolvedMeaning);
      // Call 3 must never update colour season state
      // NOTE: Do NOT overwrite colour.season / alternateSeason / confidence from
      // the meaning API (Call 3). The authoritative colour result is set by
      // Call 2 and refined by Call 2b. Letting Call 3's finalSeason mutate
      // `colour` produced stale/incorrect season values on Screen 08.
      if (typeof window !== "undefined") {
        // eslint-disable-next-line no-console
        console.log("[Call3-meaning] finalSeason returned by meaning API:", m.finalSeason, "— not applied to colour state");
      }
      // Call 3 (Style Meaning) must NEVER overwrite the Kibbe result.
      // The authoritative Kibbe type is set by Call 2 and any re-analysis
      // from confirmed features above. Style Meaning may explain results, not change them.
      if (typeof window !== "undefined" && m.finalType) {
        // eslint-disable-next-line no-console
        console.log("[Call3-meaning] finalType returned by meaning API:", m.finalType, "— not applied to kibbe state");
      }
    } catch (e) {
      const msg = ((e as Error).message || "Failed to generate meaning").slice(0, 200);
      setMeaningError(msg);
      toast(msg.slice(0, 100));
    } finally {
      setMeaningLoading(false);
    }
  };

  // API Call 3 — direct variant that takes colour/kibbe as args. Used when one or both
  // sides are user-provided (04b/04c/04d) and no per-feature confirmation runs.
  const runMeaningWith = async (c: ColourResult, k: KibbeResult) => {
    setMeaningLoading(true);
    setMeaningError(null);
    try {
      const m = await callClaude<StyleMeaning>({
        system: `You are a personal stylist expert in colour theory and Kibbe body typing. Write a personalised style narrative grounded in the user's colour season and Kibbe type.\n\nTEXT IS A REFERENCE CARD, NOT AN ESSAY. Be ruthlessly concise. Plain language. No styling jargon. STRICT WORD LIMITS — count words and obey them.\n\nReturn ONLY valid JSON, no other text:\n{\n  "finalSeason": string,\n  "finalType": string,\n  "headline": string (ONE sentence, MAX 10 words, ends with a period. Example: "You are bold contrast dressed with ease."),\n  "palette": { "hero": [3 hex codes], "neutrals": [3 hex codes], "avoid": [2 hex codes] },\n  "silhouette": { "lines": string (MAX 4 words, e.g. "Relaxed, flowing, unconstructed."), "fabrics": string (MAX 4 words, e.g. "Linen, jersey, soft knits."), "avoid": string (MAX 4 words, e.g. "Stiff tailoring, rigid structure.") },\n  "narrative": string (MAX 2 sentences, MAX 30 words total, plain language, no styling jargon),\n  "wearMore": [EXACTLY 3 strings, each MAX 2 words, e.g. "Relaxed fits"],\n  "avoid": [EXACTLY 2 strings, each MAX 2 words, e.g. "Rigid structure"],\n  "kibbeDescription": string (MAX 2 short sentences, STRICTLY UNDER 30 WORDS TOTAL),\n  "colourDescription": string (MAX 2 short sentences, STRICTLY UNDER 30 WORDS TOTAL),\n  "kibbeKeywords": [2 single-word tags],\n  "colourKeywords": [2 single-word tags]\n}`,
        user: `${c.confidence === "borderline" && c.alternateSeason ? `User colour season: BORDERLINE between ${c.season} and ${c.alternateSeason}. Generate style meaning that works for both seasons — focus on what they share (their common temperature, value or chroma quality) rather than what separates them.` : `Colour season: ${c.season} (confidence: ${c.confidence}).`} Kibbe type: ${k.type}${k.confidence === "borderline" && k.alternateType ? ` (BORDERLINE with ${k.alternateType})` : ` (confidence: ${k.confidence})`}. Generate style meaning.`,
      });
      setMeaning({
        ...m,
        finalSeason: normaliseSeason(m.finalSeason) || m.finalSeason,
        palette: paletteSectionsForSeason(m.finalSeason || c.season, m.palette),
      });
    } catch (e) {
      const msg = ((e as Error).message || "Failed to generate meaning").slice(0, 200);
      setMeaningError(msg);
      toast(msg.slice(0, 100));
    } finally {
      setMeaningLoading(false);
    }
  };

  // Retry handler for the loading screen — picks the right variant based on state.
  const retryMeaning = () => {
    if (colour && kibbe) {
      // Prefer the confirmed-features variant when feature data is available.
      if (finalColourFeatures && finalKibbeFeatures) void runMeaning();
      else void runMeaningWith(colour, kibbe);
    }
  };




  const patchItemById = (id: string, patch: Partial<WardrobeItem>) => {
    setWardrobe((arr) => arr.map((item) => item.id === id ? { ...item, ...patch } : item));
    setPendingItems((arr) => arr.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const imageQueueRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === "undefined") return;

    const queueableItems = [...wardrobe, ...pendingItems].filter(
      (item) => item.rendering && !item.imageFailed && Boolean(item.sourceThumb || item.thumb),
    );

    queueableItems.forEach((item) => {
      if (imageQueueRef.current.has(item.id)) return;

      imageQueueRef.current.add(item.id);
      void renderProductImage(item, (patch) => patchItemById(item.id, patch))
        .catch((error) => {
          console.warn("[imageQueue] image generation failed", error);
        })
        .finally(() => {
          imageQueueRef.current.delete(item.id);
        });
    });
  }, [pendingItems, wardrobe]);

  // Outfit generation
  const outfitRunIdRef = useRef(0);
  const runOutfitGeneration = async (
    direction: OutfitDirection = outfitDirection,
    anchorIdOverride?: string,
  ) => {
    if (wardrobe.length === 0) return;
    const runId = ++outfitRunIdRef.current;
    setOutfitStatus("loading");
    setOutfitError(null);
    try {
      // Resolve anchor: explicit override → state → lowest-scoring eligible item.
      const eligible = wardrobe.filter(isEligibleAnchor);
      if (eligible.length === 0) {
        setOutfitError("We need at least one everyday clothing item to create outfits.");
        setOutfitStatus("error");
        return;
      }
      const sortedAsc = [...eligible].sort((a, b) => (a.paletteScore || 0) - (b.paletteScore || 0));
      const chosenId = anchorIdOverride || anchorItemId || sortedAsc[0].id;
      const anchor = eligible.find((it) => it.id === chosenId) || sortedAsc[0];
      if (anchor.id !== anchorItemId) setAnchorItemId(anchor.id);

      const wardrobeForPrompt = wardrobe.map((it) => ({
        id: it.id,
        category: it.category,
        garmentType: it.garmentType || it.category,
        colour: it.colour,
        paletteScore: it.paletteScore,
        kibbeMatch: it.kibbeMatch,
      }));
      const anchorForPrompt = {
        id: anchor.id,
        name: `${anchor.colour} ${anchor.garmentType || anchor.category}`.trim(),
        garmentType: anchor.garmentType || anchor.category,
        colour: anchor.colour,
        paletteScore: anchor.paletteScore,
      };

      // ---------------------------------------------------------------
      // Determine the categories the outfit needs filled (per anchor).
      // ---------------------------------------------------------------
      const anchorCatRaw = (anchor.garmentType || anchor.category || "").toLowerCase();
      function inferAnchorSlot(): "TOP" | "BOTTOM" | "DRESS" | "OUTERWEAR" | "SHOES" | "ACCESSORY" {
        if (/\b(coat|jacket|blazer|trench|parka|puffer|cardigan|outerwear)\b/.test(anchorCatRaw)) return "OUTERWEAR";
        if (/\b(dress|gown|jumpsuit|romper|one[-\s]?piece)\b/.test(anchorCatRaw)) return "DRESS";
        if (/\b(trouser|pant|jean|skirt|short|legging|chino|bottom)\b/.test(anchorCatRaw)) return "BOTTOM";
        if (/\b(shoe|boot|sneaker|loafer|sandal|heel|pump|mule|flat)\b/.test(anchorCatRaw)) return "SHOES";
        if (/\b(bag|earring|necklace|scarf|belt|hat|accessor)\b/.test(anchorCatRaw)) return "ACCESSORY";
        return "TOP";
      }
      const anchorSlot = inferAnchorSlot();
      const NEEDED_BY_SLOT: Record<typeof anchorSlot, Array<"TOPS"|"BOTTOMS"|"DRESSES"|"OUTERWEAR"|"SHOES"|"BAGS"|"ACCESSORIES">> = {
        TOP:       ["BOTTOMS", "SHOES", "BAGS"],
        BOTTOM:    ["TOPS", "SHOES", "BAGS"],
        DRESS:     ["OUTERWEAR", "SHOES", "BAGS"],
        OUTERWEAR: ["TOPS", "BOTTOMS", "SHOES"],
        SHOES:     ["TOPS", "BOTTOMS", "BAGS"],
        ACCESSORY: ["TOPS", "BOTTOMS", "SHOES"],
      };
      const neededCategories = NEEDED_BY_SLOT[anchorSlot];

      const userSeason = colour?.season || "";
      const userKibbeFamily = kibbe?.type ? getKibbeFamily(kibbe.type) : "";

      // Build a shortlist of eligible inspiration items per needed category.
      // The AI MUST choose external suggestions from this list (by id).
      const shortlist = neededCategories.flatMap((cat) =>
        getEligibleInspirationItems({
          neededCategory: cat,
          colourSeason: userSeason,
          kibbeFamily: userKibbeFamily,
          direction,
          weatherCategory: undefined, // weather is decided by the AI; pre-filter is soft
          maxItems: 6,
        }),
      );
      console.log("[outfits] shortlist size", shortlist.length, "needed", neededCategories);

      const system = `You are a personal stylist for misfit. Build TWO meaningfully different outfit suggestions around ONE anchor item from the user's wardrobe. Your primary goal is to maximise use of items the user already owns.

RULES:
1. Both outfits use the SAME anchor item.
2. For each slot, CHECK THE USER'S WARDROBE FIRST. If a wardrobe item fills the slot well (good colour season match, appropriate Kibbe silhouette, right category), use it: set source="wardrobe" and return its id in wardrobeItemId.
3. ONLY when no wardrobe item fits a slot, fill it with an external suggestion. External suggestions MUST be chosen from the provided eligibleInspirationItems list by referencing inspirationItemId. Set source="inspiration". You may NOT invent external items, names, colours, or images. Never return source="search" — that mode is removed.
4. For every suggestion return matchReason: one sentence explaining specifically why this item raises the outfit score. Reference the user's colour season or Kibbe type explicitly.
5. OUTFIT COMPLETENESS — every outfit MUST cover the slots required by the anchor category. The required external/wardrobe slot categories for this anchor are: ${neededCategories.join(", ")}. Return exactly 3 suggested pieces (max 4). NEVER return two pieces of the same category unless the second is clearly outerwear/layering.
6. WEATHER COHERENCE — match every suggestion to weatherCategory.
   - cold → prefer outerwear, knitwear, boots, loafers, wool, leather, suede, structured bags. Avoid sandals, raffia, linen-only summer pieces.
   - warm → prefer linen, sandals, raffia, lightweight cotton, sleeveless tops. Avoid heavy wool coats, winter boots, chunky knitwear.
   - mild → seasonal staples appropriate to spring/autumn layering.
7. NEUTRAL SHOE & ACCESSORY RULE — shoes and bags stay within practical neutrals (black, ivory, cream, beige, taupe, camel, brown, chocolate, grey, gold, silver, burgundy). Only deviate for "Going out" if it strongly fits the palette.
8. The two outfits must feel meaningfully different. Give each a short vibe label (2–4 words).
9. Classify weatherCategory once: "cold", "mild", or "warm". Both outfits share it.
10. Do not duplicate suggestions across the two outfits. Do not reuse the same inspirationItemId twice.

Return ONLY valid JSON — no markdown, no explanation:
{"outfits":[{"direction":"","vibe":"","weatherCategory":"cold|mild|warm","suggestedItems":[{"category":"TOPS|BOTTOMS|DRESSES|OUTERWEAR|SHOES|BAGS|ACCESSORIES","source":"wardrobe|inspiration","wardrobeItemId":"<wardrobe id — only when source=wardrobe>","inspirationItemId":0,"matchReason":""}],"outfitScore":0}]}`;

      const user = JSON.stringify({
        colourSeason: colour?.season || "unknown",
        palette: colour?.palette || [],
        kibbeType: kibbe?.type || "unknown",
        wardrobe: wardrobeForPrompt,
        anchorItem: anchorForPrompt,
        anchorSlot,
        neededCategories,
        eligibleInspirationItems: shortlist,
        direction,
        trendEra: "2025/2026 fashion",
        avoidSuggestedNames: previousSuggestionNamesRef.current.slice(-20),
        request: `Build exactly 2 distinct outfits in the "${direction}" direction using the anchor item. Maximise wardrobe use. For each external slot, pick ONE item by inspirationItemId from eligibleInspirationItems — do not invent external items.`,
      });

      type RawOutfit = {
        direction?: string;
        vibe?: string;
        weatherCategory?: string;
        anchorItem?: { id?: string; name?: string; category?: string; colour?: string; score?: number; weatherCategory?: string };
        suggestedItems?: Array<{ name?: string; category?: string; colour?: string; source?: string; wardrobeItemId?: string; inspirationItemId?: number | string; matchReason?: string }>;
        outfitScore?: number;
      };
      const data = await callClaude<{ outfits: RawOutfit[] }>({ system, user });
      if (runId !== outfitRunIdRef.current) return;

      const parsed: Outfit[] = (data.outfits || []).slice(0, 2).map((o, idx) => {
        const weatherRaw = (o.weatherCategory || o.anchorItem?.weatherCategory) as WeatherCategory | undefined;
        const weather = (["cold", "mild", "warm"] as const).includes(weatherRaw as WeatherCategory)
          ? (weatherRaw as WeatherCategory)
          : "mild";
        const anchorCategory = anchor.garmentType || anchor.category;
        const anchorColour = anchor.colour;
        const anchorName = `${anchorColour} ${anchorCategory}`.trim();
        const suggestions: OutfitSuggestion[] = (o.suggestedItems || [])
          .slice(0, 4)
          .map((s, si): OutfitSuggestion | null => {
            // Wardrobe item path.
            if (s.source === "wardrobe" && s.wardrobeItemId) {
              const wardrobeItem = wardrobe.find((w) => w.id === s.wardrobeItemId);
              if (!wardrobeItem) return null;
              return {
                id: `sug-${Date.now()}-${idx}-${si}`,
                name: wardrobeItem.garmentType || wardrobeItem.category || "Item",
                category: wardrobeItem.category || "",
                colour: wardrobeItem.colour || "",
                source: "wardrobe",
                wardrobeItemId: wardrobeItem.id,
                matchReason: s.matchReason || "",
                imageUrl: wardrobeItem.thumb || undefined,
                rendering: false,
              };
            }
            // Inspiration item path — use exact database values.
            const insp = getInspirationItemById(s.inspirationItemId);
            if (!insp) {
              console.warn("[outfits] dropped suggestion: missing inspirationItemId", s);
              return null;
            }
            return {
              id: `sug-${Date.now()}-${idx}-${si}`,
              name: insp.name,
              category: insp.category,
              colour: insp.colour,
              source: "inspiration",
              inspirationItemId: insp.id,
              matchReason: s.matchReason || "",
              imageUrl: insp.imageUrl,
              pinterestUrl: insp.pinterestUrl,
              inspirationName: insp.name,
              rendering: false,
            };
          })
          .filter((x): x is OutfitSuggestion => x !== null);

        return {
          id: `outfit-${Date.now()}-${idx}`,
          direction: (o.direction as OutfitDirection) || direction,
          anchorItemId: anchor.id,
          anchorName,
          anchorScore: anchor.paletteScore || 0,
          weatherCategory: weather,
          vibe: o.vibe || "",
          suggestions,
          score: Math.max(0, Math.min(100, Math.round(Number(o.outfitScore) || 0))),
        };
      });

      previousSuggestionNamesRef.current = [
        ...previousSuggestionNamesRef.current,
        ...parsed.flatMap((p) => p.suggestions.map((s) => s.name)),
      ].slice(-40);

      setOutfits(parsed);
      setOutfitStatus("ready");
      setGeneratedDirections((prev) => (prev.includes(direction) ? prev : [...prev, direction]));
    } catch (e) {
      if (runId !== outfitRunIdRef.current) return;
      console.error("[outfits] generation failed", e);
      setOutfitError((e as Error).message || "Generation failed");
      setOutfitStatus("error");
    }
  };




  // ──────────────────────────────────────────────────────────────────────
  // Render
  let content: React.ReactNode = null;
  switch (screen) {
    case "01": content = <Screen01 onStart={() => goto("11")} onSkipToWardrobe={() => { setAuthMode("login"); setShowSaveProgress(true); }} />; break;
    case "01b": content = <Screen01b selected={userGender} onSelect={setUserGender} onContinue={() => { setSkipMode(false); goto("04a"); }} />; break;
    case "02": content = <Screen01b selected={userGender} onSelect={setUserGender} onContinue={() => { setSkipMode(false); goto("04a"); }} />; break;
    case "04a":
    case "04b":
    case "04c":
    case "04d":
      content = (
        <Screen04
          variant={screen}
          colourKnown={colourKnown}
          kibbeKnown={kibbeKnown}
          setColourKnown={(v) => { setColourKnown(v); updateUploadVariant(v, kibbeKnown, goto); }}
          setKibbeKnown={(v) => { setKibbeKnown(v); updateUploadVariant(colourKnown, v, goto); }}
          selfie={selfie}
          setSelfie={(v) => { setSelfie(v); setColourAnalysisComplete(false); }}
          fullbody={fullbody}
          setFullbody={(v) => { setFullbody(v); setColourAnalysisComplete(false); }}
          height={height}
          setHeight={setHeight}
          heightUnit={heightUnit}
          setHeightUnit={setHeightUnit}
          knownSeason={knownSeason}
          setKnownSeason={setKnownSeason}
          knownKibbe={knownKibbe}
          setKnownKibbe={setKnownKibbe}
          onAnalyse={fireAnalysis}
          onSkip={() => {
            // 04d — fabricate results from known values, then fire API Call 3 and go to results
            const c: ColourResult = {
              season: knownSeason,
              confidence: "clear",
              alternateSeason: null,
              features: { skinUndertone: "—", eyeColour: "—", hairColour: "—" },
              palette: paletteForSeason(knownSeason, ["#d8c2a8", "#a87560", "#5b3a2e", "#e8d5c0", "#3a2820", "#c89a7a"], "known-season-skip"),
              reasoning: "User-provided.",
            };
            const k: KibbeResult = {
              type: knownKibbe,
              confidence: "clear",
              alternateType: null,
              features: { boneStructure: "—", verticalLine: "—", bodyFlesh: "—", overallImpression: "—" },
              reasoning: "User-provided.",
            };
            setColour(c);
            setKibbe(k);
            void runMeaningWith(c, k);
            goto("meaning");
          }}
        />
      );
      break;
    case "05": content = <Screen05 mode={retakeMode} fire={fireAnalysis} ready={!!colour && !!kibbe} onContinue={() => colour && kibbe && routeAfterAnalysis(colour, kibbe)} />; break;
    case "06":
      content = colour ? (
        <Screen06 colour={colour} confirmed={colourConfirmed} setConfirmed={setColourConfirmed} overrides={colourOverrides} setOverrides={setColourOverrides} onContinue={() => {
          if (!colourKnown && selfie) { goto("06b"); return; }
          if (analysisFlow === "both" && kibbe?.confidence !== "unclear") { goto("07"); } else { void runMeaning(); goto("meaning"); }
        }} />
      ) : (
        <ScreenMeaningLoading hasMeaning={!!meaning} loading={meaningLoading} error={meaningError} onRetry={retryMeaning} onSkip={() => goto("01")} onContinue={() => goto("01")} />
      );
      break;
    case "06b":
      content = (colour && selfie) ? (
        <Screen06bDraping
          colour={colour}
          selfieUrl={selfie.url}
          selfieData={selfie.data}
          selfieMime={selfie.mime}
          confirmedUndertone={colourOverrides.skin ?? colour.features.skinUndertone}
          drapingChoice={drapingChoice}
          setDrapingChoice={setDrapingChoice}
          setAiDrapingChoice={setAiDrapingChoice}
          onContinue={() => {
            if (analysisFlow === "both" && kibbe?.confidence !== "unclear") { goto("07"); }
            else { void runMeaning(); goto("meaning"); }
          }}
        />
      ) : (
        <ScreenMeaningLoading hasMeaning={!!meaning} loading={meaningLoading} error={meaningError} onRetry={retryMeaning} onSkip={() => goto(colour ? "06" : "01")} onContinue={() => goto(colour ? "06" : "01")} />
      );
      break;
    case "07":
      content = kibbe ? (
        <Screen07 kibbe={kibbe} confirmed={kibbeConfirmed} setConfirmed={setKibbeConfirmed} overrides={kibbeOverrides} setOverrides={setKibbeOverrides} onContinue={() => { void runMeaning(); goto("meaning"); }} />
      ) : (
        <ScreenMeaningLoading hasMeaning={!!meaning} loading={meaningLoading} error={meaningError} onRetry={retryMeaning} onSkip={() => goto(colour ? "06" : "01")} onContinue={() => goto(colour ? "06" : "01")} />
      );
      break;
    case "08":
      if (isRetake && !retakeToastShownRef.current) {
        retakeToastShownRef.current = true;
        toast("Results updated.", {
          duration: 3000,
          style: { fontFamily: "var(--font-mono)", fontSize: 10, color: "#C8E600" },
        });
      }
      content = colour && kibbe ? (
        <Screen08 colour={colour} kibbe={kibbe} meaning={meaning} loading={meaningLoading} drapingChoice={drapingChoice} aiDrapingChoice={aiDrapingChoice} meaningError={meaningError} onRetryMeaning={retryMeaning} onContinue={() => goto("09")} />
      ) : (
        <ScreenMeaningLoading hasMeaning={!!meaning} loading={meaningLoading} error={meaningError} onRetry={retryMeaning} onSkip={() => goto("01")} onContinue={() => goto("01")} />
      );
      break;
    case "meaning":
      content = <ScreenMeaningLoading hasMeaning={!!meaning} loading={meaningLoading} error={meaningError} onRetry={retryMeaning} onSkip={() => { if (hasCompletedOnboarding && !isRetake) { setNavTab("results"); goto("results"); } else if (colour && kibbe) { goto("08"); } else { goto("01"); } }} onContinue={() => { if (hasCompletedOnboarding && !isRetake) { setNavTab("results"); goto("results"); } else if (colour && kibbe) { goto("08"); } else { goto("01"); } }} />;
      break;
    case "09":
      content = meaning ? <Screen09 meaning={meaning} kibbe={kibbe} colour={colour} onContinue={() => {
        // Retakes skip the disclaimer (Screen 10) and go straight to wardrobe.
        if (isRetake) {
          setIsRetake(false);
          setRetakeMode("none");
          setSkipMode(false);
          setShowAnalysisCompleteStrip(true);
          setNavTab("wardrobe");
          goto("16");
        } else {
          goto("10");
        }
      }} /> : <ScreenMeaningLoading hasMeaning={!!meaning} loading={meaningLoading} error={meaningError} onRetry={retryMeaning} onSkip={() => goto(hasCompletedOnboarding ? "results" : "08")} onContinue={() => goto(hasCompletedOnboarding ? "results" : "08")} />;
      break;
    case "10": content = <Screen10 onContinue={() => { setHasCompletedOnboarding(true); setAnalysisCompleted(true); setShowOnboardingPopup(false); setSkipMode(false); setShowAnalysisCompleteStrip(true); setNavTab("wardrobe"); goto("11"); }} />; break;
    case "11":
    case "16": {
      const shouldShowInterstitial =
        screen === "11" &&
        wardrobe.length === 0 &&
        !photoInterstitialDone &&
        (detectionStatus === "running" || (detectionStatus === "ready" && detectedItems.length > 0));
      if (shouldShowInterstitial) {
        content = (
          <ScreenPhotoInterstitial
            status={detectionStatus}
            items={detectedItems}
            setItems={setDetectedItems}
            userKibbeType={kibbe?.type}
            onTimeout={() => { setPhotoInterstitialDone(true); }}
            onSkip={() => { setPhotoInterstitialDone(true); setDetectedItems([]); }}
            onAdd={() => {
              const toAdd = detectedItems.slice(0, 10).map((it) => ({ ...it, rendering: !it.thumb && !it.imageFailed }));
              if (toAdd.length === 0) { setPhotoInterstitialDone(true); return; }
              setWardrobe((w) => [...toAdd, ...w].slice(0, 10));
              setPhotoInterstitialDone(true);
              setDetectedItems([]);
              toast(`${toAdd.length} item${toAdd.length === 1 ? "" : "s"} added from your photo. Add more anytime.`, { duration: 3000 });
              goto("16");
            }}
          />
        );
      } else {
        content = <ScreenWardrobe items={wardrobe} onAdd={() => goto("12")} userKibbeType={kibbe?.type} onUpdate={patchItemById} onDelete={(id) => setWardrobe((arr) => arr.filter((it) => it.id !== id))} hasCompletedOnboarding={hasCompletedOnboarding} skipMode={skipMode} onStartAnalysis={() => goto("01b")} onSkipOnboarding={() => { setSkipMode(true); }} completionStripText={showAnalysisCompleteStrip && colour && kibbe ? `${colour.season} · ${kibbe.type} — analysis complete` : null} hasSeenBadgeLegend={hasSeenBadgeLegend} onDismissBadgeLegend={() => setHasSeenBadgeLegend(true)} hasSeenFabPulse={hasSeenFabPulse} onSeenFabPulse={() => setHasSeenFabPulse(true)} showOnboardingPopup={showOnboardingPopup} analysisCompleted={analysisCompleted} onDismissOnboardingPopup={() => { setShowOnboardingPopup(false); setSkipMode(true); }} />;
      }
      break;
    }
    case "12": content = <Screen12 wardrobeCount={wardrobe.length} onBack={() => goto("16")} onFlatlay={() => goto("13")} onSingle={() => goto("12s")} onPhotoOfSelf={() => goto("12p")} />; break;
    case "12p": content = <Screen12Photo
      colour={colour}
      kibbe={kibbe}
      wardrobeCount={wardrobe.length}
      userKibbeType={kibbe?.type}
      onCancel={() => goto("12")}
      onAdded={(items) => {
        const remaining = Math.max(0, 10 - wardrobe.length);
        const toAdd = items.slice(0, remaining).map((it) => ({ ...it, rendering: !it.thumb && !it.imageFailed }));
        if (toAdd.length === 0) { goto("16"); return; }
        setWardrobe((w) => [...toAdd, ...w].slice(0, 10));
        toast(`${toAdd.length} item${toAdd.length === 1 ? "" : "s"} added from your photo. Add more anytime.`, { duration: 3000 });
        goto("16");
      }}
    />; break;
    case "12s": content = <Screen12Single colour={colour} kibbe={kibbe} onAdd={(item) => {
      setWardrobe((w) => [item, ...w].slice(0, 10));
      goto("16");
    }} patchItem={patchItemById} onCancel={() => goto("12")} />; break;
    case "13": content = <Screen13 onBack={() => goto("12")} onPhoto={(img) => { setFlatlayImage(img); goto("14"); }} />; break;
    case "14": content = <Screen14 image={flatlayImage} items={pendingItems} setItems={setPendingItems} colour={colour} kibbe={kibbe} onBack={() => goto("12")} onAddToWardrobe={() => {
      const remaining = Math.max(0, 10 - wardrobe.length);
      const toAdd = pendingItems.slice(0, remaining);
      setWardrobe((w) => [...toAdd, ...w]);
      setPendingItems([]);
      toast(`${toAdd.length} item${toAdd.length === 1 ? "" : "s"} added. Scoring in the background…`, { duration: 3000 });
      goto("16");
    }} />; break;
    case "17":
      content = colour && kibbe ? <Screen17 colour={colour} kibbe={kibbe} wardrobe={wardrobe} onShowSaveProgress={() => { setAuthMode("signup"); setShowSaveProgress(true); }} onShowInstall={() => { installManualOpenRef.current = true; setShowInstallPrompt(true); }} onRetakeColour={() => {
        setColourKnown(false); setKibbeKnown(true); setRetakeMode("colour");
        setIsRetake(true); retakeToastShownRef.current = false;
        // Fresh check-my-reading + draping on retake — don't carry over previous picks.
        setColourConfirmed({}); setColourOverrides({});
        setDrapingChoice(null); setAiDrapingChoice(null);
        // Clear stale colour result + derived style meaning so nothing old leaks through.
        setColour(null); setMeaning(null); setMeaningError(null);
        setColourAnalysisComplete(false);
        // Queue all existing wardrobe items for re-scoring against the new season.
        setWardrobe((arr) => arr.map((it) => ({ ...it, scored: false, paletteScore: 0 })));
        goto("04c");
      }} onRetakeKibbe={() => {
        setKibbeKnown(false); setColourKnown(true); setRetakeMode("kibbe");
        setIsRetake(true); retakeToastShownRef.current = false;
        setKibbeConfirmed({}); setKibbeOverrides({});
        // Clear stale kibbe result + derived style meaning so nothing old leaks through.
        setKibbe(null); setMeaning(null); setMeaningError(null);
        setColourAnalysisComplete(false);
        setWardrobe((arr) => arr.map((it) => ({ ...it, scored: false, paletteScore: 0 })));
        goto("04b");
      }} /> : <ScreenMeaningLoading hasMeaning={!!meaning} loading={meaningLoading} error={meaningError} onRetry={retryMeaning} onSkip={() => goto(colour ? "results" : "01")} onContinue={() => goto(colour ? "results" : "01")} />;
      break;
    case "results":
      content = (
        <ScreenResults
          colour={colour}
          kibbe={kibbe}
          meaning={meaning}
          meaningLoading={meaningLoading}
          onStartAnalysis={() => goto("01")}
        />
      );
      break;
    case "outfits":
      content = (
        <ScreenOutfits
          wardrobe={wardrobe}
          colour={colour}
          kibbe={kibbe}
          outfits={outfits}
          shoppingList={shoppingList}
          savedOutfits={savedOutfits}
          anchorItemId={anchorItemId}
          status={outfitStatus}
          error={outfitError}
          direction={outfitDirection}
          generatedDirections={generatedDirections}
          onDirectionChange={setOutfitDirection}
          onSelectAnchor={(id) => {
            setAnchorItemId(id);
            setOutfits(null);
            setOutfitStatus("idle");
            previousSuggestionNamesRef.current = [];
          }}
          onGenerate={(dir) => {
            setOutfitDirection(dir);
            previousSuggestionNamesRef.current = [];
            void runOutfitGeneration(dir);
          }}
          onRegenerate={(dir) => {
            setOutfitDirection(dir);
            void runOutfitGeneration(dir);
          }}
          onSaveOutfit={(outfitId) => {
            const outfit = (outfits || []).find((o) => o.id === outfitId);
            if (!outfit) return;
            setSavedOutfits((prev) => (prev.find((o) => o.id === outfit.id) ? prev : [...prev, outfit]));
          }}
          onRemoveSavedOutfit={(id) => setSavedOutfits((prev) => prev.filter((o) => o.id !== id))}
          onAddToShoppingList={(outfitId, suggestionId) => {
            setShoppingList((prev) => {
              if (prev.length >= 10) return prev;
              if (prev.find((it) => it.suggestionId === suggestionId)) return prev;
              const outfit = (outfits || []).find((o) => o.id === outfitId)
                || savedOutfits.find((o) => o.id === outfitId);
              const sug = outfit?.suggestions.find((s) => s.id === suggestionId);
              if (!outfit || !sug) return prev;
              return [...prev, {
                id: `shop-${Date.now()}-${suggestionId}`,
                suggestionId,
                name: sug.name,
                category: sug.category,
                colour: sug.colour,
                imageDataUrl: sug.imageDataUrl,
                imageUrl: sug.imageUrl,
                pinterestUrl: sug.pinterestUrl,
                inspirationName: sug.inspirationName,
                direction: outfit.direction,
                anchorName: outfit.anchorName,
                anchorItemId: outfit.anchorItemId,
              }];
            });
          }}
          onRemoveFromShoppingList={(id) => setShoppingList((prev) => prev.filter((it) => it.id !== id))}
          onAddItems={() => { setNavTab("wardrobe"); goto(wardrobe.length === 0 ? "11" : "16"); }}
          onViewInWardrobe={() => { setNavTab("wardrobe"); goto(wardrobe.length === 0 ? "11" : "16"); }}
        />
      );
      break;
    case "looks": {
      const userKibbeFamily = kibbe?.type ? getKibbeFamily(kibbe.type) : null;
      const userSeason = (meaning?.finalSeason || colour?.season || null) as string | null;
      content = (
        <LooksFeed
          wardrobeItems={wardrobe}
          userSeason={userSeason}
          userKibbeFamily={userKibbeFamily}
          onOpenLook={(id) => { setSelectedLookId(id); goto("look"); }}
        />
      );
      break;
    }
    case "look": {
      content = selectedLookId != null ? (
        <CompleteTheLook
          lookId={selectedLookId}
          wardrobeItems={wardrobe}
          shoppingListCount={shoppingList.length}
          shoppingListSuggestionIds={new Set(shoppingList.map((s) => s.suggestionId))}
          onBack={() => { setNavTab("looks"); goto("looks"); }}
          onViewWardrobeItem={() => { setNavTab("wardrobe"); goto(wardrobe.length === 0 ? "11" : "16"); }}
          onAddInspirationItem={(item, ctx) => {
            setShoppingList((prev) => {
              if (prev.length >= 10) return prev;
              const suggestionId = `look-item-${item.id}`;
              if (prev.find((it) => it.suggestionId === suggestionId)) return prev;
              return [...prev, {
                id: `shop-${Date.now()}-${item.id}`,
                suggestionId,
                name: `${String(item.dominant_color || "").replace(/_/g, " ")} ${String(item.primary_category || "").replace(/_/g, " ")}`.trim(),
                category: item.primary_category,
                colour: item.dominant_color,
                imageUrl: item.image_url,
                pinterestUrl: item.source_url,
                inspirationName: `look #${ctx.lookId}`,
                direction: "everyday" as OutfitDirection,
                anchorName: `look #${ctx.lookId}`,
                anchorItemId: `look-${ctx.lookId}`,
              }];
            });
          }}
        />
      ) : (
        <div style={{ minHeight: "100vh", background: "#0D0D0D", color: "#F0F0EB", padding: 24 }}>
          <button onClick={() => { setNavTab("looks"); goto("looks"); }} style={{ background: "transparent", border: "none", color: "#C8E600", fontFamily: '"Space Mono", monospace', fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer", padding: 0 }}>
            ← {tStatic("looks.detail.back")}
          </button>
        </div>
      );
      break;
    }
  }

  const showNav = ["11", "16", "17", "results", "outfits", "looks", "look"].includes(screen) || (screen === "11" && wardrobe.length === 0);
  // include nav padding on these screens
  const hasNavClass = ["11", "16", "17", "results", "outfits", "looks", "look"].includes(screen);
  const isWardrobeFlowScreen = ["11", "12", "12s", "13", "14", "15", "16"].includes(screen);
  const wardrobeRecoveryTarget: Screen = "16";

  // ── Onboarding back navigation ──────────────────────────────────────────
  const onboardingBackMap: Partial<Record<Screen, "dark" | "light">> = {
    "02": "dark",
    "04a": "light", "04b": "light", "04c": "light", "04d": "light",
    "06": "dark", "06b": "dark", "07": "dark",
    "08": "light", "09": "light", "10": "light",
  };
  const backTheme = onboardingBackMap[screen];
  const showBackButton = !!backTheme;

  const resetUploadFlowState = () => {
    setColour(null);
    setKibbe(null);
    setColourAnalysisComplete(false);
    setSelfie(null);
    setFullbody(null);
    setDrapingChoice(null);
    setAiDrapingChoice(null);
    setColourConfirmed({});
    setKibbeConfirmed({});
    setColourOverrides({});
    setKibbeOverrides({});
    setMeaning(null);
    setMeaningError(null);
  };

  const clearBackConfirm = () => {
    if (backConfirmTimerRef.current) {
      clearTimeout(backConfirmTimerRef.current);
      backConfirmTimerRef.current = null;
    }
    setBackConfirm(false);
  };

  const handleBack = () => {
    switch (screen) {
      case "02":
        goto("01");
        return;
      case "04a":
      case "04b":
      case "04c":
      case "04d":
        goto("02");
        return;
      case "05":
        goto("04a");
        return;
      case "06":
        setColour(null);
        setColourOverrides({});
        setColourConfirmed({});
        goto("04a");
        return;
      case "06b":
        goto("06");
        return;
      case "07":
        if (analysisFlow === "kibbeOnly" || !colour) goto("04a");
        else goto("06");
        return;
      case "08": {
        if (backConfirm) {
          clearBackConfirm();
          resetUploadFlowState();
          goto("04a");
          return;
        }
        setBackConfirm(true);
        if (backConfirmTimerRef.current) clearTimeout(backConfirmTimerRef.current);
        backConfirmTimerRef.current = setTimeout(() => {
          setBackConfirm(false);
          backConfirmTimerRef.current = null;
        }, 3000);
        return;
      }
      case "09":
        goto("08");
        return;
      case "10":
        goto("09");
        return;
    }
  };

  // Clear the 08 confirmation timer when leaving Screen 08
  useEffect(() => {
    if (screen !== "08" && backConfirmTimerRef.current) {
      clearTimeout(backConfirmTimerRef.current);
      backConfirmTimerRef.current = null;
      setBackConfirm(false);
    }
  }, [screen]);


  return (
    <div className={hasNavClass ? "" : ""}>
      <InstallPromptSheet
        open={showInstallPrompt}
        onClose={() => { setShowInstallPrompt(false); installManualOpenRef.current = false; }}
        persistDismiss={!installManualOpenRef.current}
      />
      <SaveProgressSheet open={showSaveProgress} mode={authMode} onOpenChange={setShowSaveProgress} />


      {isWardrobeFlowScreen ? (
        <WardrobeFlowErrorBoundary onRecover={() => goto(wardrobeRecoveryTarget)}>
          {content}
        </WardrobeFlowErrorBoundary>
      ) : (
        <ScreenErrorBoundary screenKey={screen} onRecover={() => goto("01")}>
          {content}
        </ScreenErrorBoundary>
      )}
      {showBackButton && (
        <button
          type="button"
          aria-label="Back"
          onClick={handleBack}
          style={{
            position: "fixed",
            top: 16,
            right: "max(16px, calc(50vw - 199px))",
            zIndex: 10000,
            minWidth: 44,
            minHeight: 44,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "flex-end",
            background: "transparent",
            border: 0,
            padding: 0,
            color: backTheme === "dark" ? "#F0F0EB" : "#0D0D0D",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            letterSpacing: "0.06em",
            gap: 8,
          }}
        >
          {screen === "08" && backConfirm ? (
            <span style={{ paddingRight: 4 }}>Re-upload photos? Tap again to confirm.</span>
          ) : (
            <i className="ti ti-arrow-left" style={{ fontSize: 20 }} />
          )}
        </button>
      )}
      {showNav && (
        <BottomNav
          tab={navTab}
          locked={!hasCompletedOnboarding}
          setTab={(t) => {
            if (!hasCompletedOnboarding && (t === "outfits" || t === "looks" || t === "results")) return;
            setNavTab(t);
            if (t === "wardrobe") goto(wardrobe.length === 0 ? "11" : "16");
            else if (t === "results") goto("results");
            else if (t === "profile") goto("17");
            else if (t === "outfits") goto("outfits");
            else if (t === "looks") goto("looks");
          }}
        />
      )}
      <a
        href="https://tally.so/r/xXvdWr"
        target="_blank"
        rel="noopener noreferrer"
        className="feedback-tab"
        style={{
          position: "fixed",
          bottom: 80,
          right: 0,
          zIndex: 9999,
          background: "#C8E600",
          color: "#0D0D0D",
          fontFamily: '"Space Grotesk", sans-serif',
          fontWeight: 700,
          fontSize: 10,
          letterSpacing: "0.06em",
          padding: "8px 10px",
          borderRadius: "6px 0 0 6px",
          textDecoration: "none",
          lineHeight: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 4,
          boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
        }}
      >
        <i className="ti ti-message-circle" style={{ fontSize: 14 }} />
        <span>Feedback</span>
      </a>

      {showOutfitsToast && (
        <div
          role="status"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 70,
            transform: "translateX(-50%)",
            zIndex: 50,
            background: "#1A1A1A",
            color: "#F0F0EB",
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            letterSpacing: "0.06em",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            maxWidth: "calc(100% - 32px)",
            boxShadow: "0 6px 24px rgba(0,0,0,0.35)",
          }}
        >
          <span>Outfits — coming soon.</span>
          <button
            onClick={() => setShowOutfitsToast(false)}
            aria-label="Dismiss"
            style={{ color: "#888", fontSize: 16, lineHeight: 1, padding: 0 }}
          >
            ×
          </button>
        </div>
      )}
      {hydrated && showEmailSheet && (
        <EmailCaptureSheet onClose={dismissEmailSheet} />
      )}
    </div>
  );
}

function updateUploadVariant(c: boolean, k: boolean, goto: (s: Screen) => void) {
  if (c && k) goto("04d");
  else if (c) goto("04b");
  else if (k) goto("04c");
  else goto("04a");
}

// ──────────────────────────────────────────────────────────────────────────
// Screens

function Screen01({ onStart, onSkipToWardrobe }: { onStart: () => void; onSkipToWardrobe: () => void }) {
  const { lang, setLang, t } = useI18n();

  const handleStart = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onStart();
  };

  const langBtnStyle = (isActive: boolean): React.CSSProperties => ({
    background: "transparent",
    border: "none",
    padding: "4px 6px",
    fontFamily: '"Space Grotesk", sans-serif',
    fontWeight: 700,
    fontSize: 12,
    letterSpacing: "0.08em",
    color: isActive ? "#C8E600" : "#888",
    cursor: "pointer",
    transition: "color 0.2s ease",
  });

  return (
    <div
      style={{
        position: "relative",
        minHeight: "100vh",
        background: "#0D0D0D",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 24,
          left: 24,
          width: 30,
          height: 30,
          borderRadius: "50%",
          background: "#C8E600",
          color: "#0D0D0D",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: '"Space Grotesk", sans-serif',
          fontWeight: 700,
          fontSize: 17,
          lineHeight: 1,
        }}
      >
        m
      </div>

      {/* Language selector — top-right */}
      <div
        style={{
          position: "absolute",
          top: 26,
          right: 24,
          display: "flex",
          alignItems: "center",
          gap: 2,
          zIndex: 10,
        }}
      >
        <button
          type="button"
          style={langBtnStyle(lang === "en")}
          onClick={() => setLang("en")}
        >
          EN
        </button>
        <span style={{ color: "#444", fontSize: 12, fontWeight: 700 }}>|</span>
        <button
          type="button"
          style={langBtnStyle(lang === "pt-BR")}
          onClick={() => setLang("pt-BR")}
        >
          PT
        </button>
      </div>

      <div
        style={{
          position: "absolute",
          top: "40%",
          left: 24,
          right: 24,
        }}
      >
        <h1
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: 64,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            margin: 0,
            lineHeight: 1,
            textAlign: "left",
          }}
        >
          <span style={{ color: "#FFFFFF" }}>mis</span>
          <span style={{ color: "#C8E600" }}>fit</span>
        </h1>
        <p
          style={{
            marginTop: 16,
            marginBottom: 0,
            color: "#555",
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            letterSpacing: "0.16em",
            textTransform: "lowercase",
            textAlign: "left",
          }}
        >
          dress like yourself.
        </p>
      </div>

      <div
        style={{
          position: "absolute",
          left: 24,
          right: 24,
          bottom: 24,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
          zIndex: 10,
        }}
      >
        <button
          type="button"
          onClick={handleStart}
          style={{
            width: "100%",
            padding: 16,
            background: "#C8E600",
            color: "#0D0D0D",
            fontFamily: '"Space Grotesk", sans-serif',
            fontWeight: 700,
            fontSize: 14,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            border: "none",
            borderRadius: 0,
            cursor: "pointer",
          }}
        >
          {t("splash.getStarted")}
        </button>
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onSkipToWardrobe(); }}
          style={{
            background: "transparent",
            color: "#888",
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            border: "none",
            padding: 4,
            cursor: "pointer",
          }}
        >
          {t("splash.haveAccount")}
        </button>
      </div>

    </div>
  );
}


function Screen01b({
  selected,
  onSelect,
  onContinue,
}: {
  selected: UserGender | null;
  onSelect: (g: UserGender) => void;
  onContinue: () => void;
}) {
  const t = useT();
  const cards: { id: UserGender; label: string; sub: string; available: boolean }[] = [
    { id: "woman", label: t("s01b.gender.woman"), sub: t("s01b.gender.woman.sub"), available: true },
    { id: "man", label: t("s01b.gender.man"), sub: t("s01b.gender.man.sub"), available: false },
    { id: "nonbinary", label: t("s01b.gender.nb"), sub: t("s01b.gender.nb.sub"), available: false },
  ];
  const active = selected === "woman";
  const privacy = [
    t("s01b.privacy.1"),
    t("s01b.privacy.2"),
    t("s01b.privacy.3"),
    t("s01b.privacy.4"),
  ];
  return (
    <div className="screen dark" style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "#0D0D0D" }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#C8E600", textTransform: "uppercase", letterSpacing: "0.12em" }}>
          {t("s01b.eyebrow")}
        </div>
        <h1 style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 20, color: "#F0F0EB", letterSpacing: "-0.03em", lineHeight: 1.15, margin: "10px 0 6px" }}>
          {t("s01b.title")}
        </h1>
        <p style={{ fontSize: 10, color: "#888", margin: "0 0 18px" }}>
          {t("s01b.sub")}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          {cards.map((c) => {
            const isSelected = c.available && selected === c.id;
            return (
              <button
                key={c.id}
                onClick={() => { if (c.available) onSelect(c.id); }}
                style={{
                  display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "12px 14px",
                  background: c.available ? (isSelected ? "#1A1A1A" : "#111") : "#0D0D0D",
                  border: `1px solid ${isSelected ? "#C8E600" : c.available ? "#2A2A2A" : "#1A1A1A"}`,
                  borderRadius: 0, opacity: c.available ? 1 : 0.55, cursor: c.available ? "pointer" : "default", textAlign: "left",
                }}
              >
                <span style={{ width: 13, height: 13, borderRadius: "50%", border: isSelected ? "1.5px solid #C8E600" : "1.5px solid #444", background: isSelected ? "#C8E600" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  {isSelected && <span style={{ width: 4, height: 4, borderRadius: "50%", background: "#0D0D0D" }} />}
                </span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 12, color: "#F0F0EB" }}>{c.label}</span>
                    {!c.available && (
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#666", background: "#1A1A1A", border: "1px solid #333", padding: "2px 5px", letterSpacing: "0.1em" }}>{t("s01b.soon")}</span>
                    )}
                  </span>
                  <span style={{ fontSize: 11, color: isSelected ? "#888" : "#666" }}>{c.sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "20px 0 14px" }}>
          <div style={{ flex: 1, height: 1, background: "#222" }} />
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#333", textTransform: "uppercase", letterSpacing: "0.08em" }}>{t("s01b.privacy.divider")}</span>
          <div style={{ flex: 1, height: 1, background: "#222" }} />
        </div>

        <div style={{ background: "#111", borderLeft: "2px solid #C8E600", padding: "10px 12px" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#C8E600", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 7 }}>
            {t("s01b.privacy.title")}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {privacy.map((tx, i) => (
              <div key={i} style={{ display: "flex", gap: 9, alignItems: "center", padding: "6px 0", borderTop: i === 0 ? "none" : "0.5px solid #1A1A1A" }}>
                <i className="ti ti-check" style={{ fontSize: 12, color: "#C8E600" }} />
                <div style={{ fontFamily: "var(--font-main)", fontSize: 11, color: "#aaa" }}>{tx}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <button
        disabled={!active}
        onClick={() => active && onContinue()}
        style={{
          width: "100%", padding: "18px 20px", fontFamily: "var(--font-main)", fontWeight: 700,
          textTransform: "uppercase", letterSpacing: "0.08em", fontSize: 13, borderRadius: 0,
          background: active ? "#C8E600" : "#1A1A1A", color: active ? "#0D0D0D" : "#444",
          cursor: active ? "pointer" : "not-allowed", marginTop: 20,
        }}
      >
        {active ? t("s01b.cta.ready") : t("s01b.cta.pick")}
      </button>
    </div>
  );
}


function Screen02({ onNext }: { onNext: () => void }) {
  const t = useT();
  const rows = [
    ["01", t("s02.row01.label"), t("s02.row01.sub")],
    ["02", t("s02.row02.label"), t("s02.row02.sub")],
    ["03", t("s02.row03.label"), t("s02.row03.sub")],
  ];
  const privacy: [string, string][] = [
    ["check", t("s02.privacy.1")],
    ["check", t("s02.privacy.2")],
    ["check", t("s02.privacy.3")],
    ["check", t("s02.privacy.4")],
  ];
  return (
    <div
      className="screen"
      style={{
        background: "#FFFFFF",
        padding: 0,
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        {/* Dark header block */}
        <div style={{ background: "#0D0D0D", padding: "24px 24px 28px" }}>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              color: "#C8E600",
              textTransform: "uppercase",
              letterSpacing: "0.12em",
            }}
          >
            {t("s02.eyebrow")}
          </div>
          <h1
            style={{
              fontFamily: "var(--font-serif)",
              fontStyle: "italic",
              fontWeight: 400,
              fontSize: 38,
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
              margin: "20px 0 0",
            }}
          >
            {t("s02.title.l1")}<br />{t("s02.title.l2")}
          </h1>
        </div>

        {/* White body section */}
        <div style={{ background: "#FFFFFF", padding: "24px 24px 0" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {rows.map(([n, label, sub], i) => (
              <div
                key={n}
                style={{
                  display: "flex",
                  gap: 20,
                  alignItems: "baseline",
                  padding: "16px 0",
                  borderTop: i === 0 ? "none" : "1px solid #F0F0EA",
                }}
              >
                <div
                  style={{
                    color: "#C8E600",
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    letterSpacing: "0.08em",
                  }}
                >
                  {n}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: "#0D0D0D" }}>{label}</div>
                  <div style={{ color: "#888", fontSize: 12, marginTop: 2 }}>{sub}</div>
                  {n === "02" && (
                    <div
                      style={{
                        color: "#666",
                        fontSize: 10,
                        fontStyle: "italic",
                        marginTop: 3,
                        lineHeight: 1.4,
                      }}
                    >
                      {t("s02.row02.note")}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              background: "#1A1A1A",
              borderLeft: "2px solid #C8E600",
              padding: 20,
              marginTop: 24,
              marginLeft: 16,
              marginRight: 16,
            }}
          >
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                color: "#C8E600",
                textTransform: "uppercase",
                letterSpacing: "0.12em",
                marginBottom: 12,
              }}
            >
              {t("s02.privacy")}
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {privacy.map(([icon, text], i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    gap: 12,
                    alignItems: "center",
                    padding: "12px 0",
                    borderTop: i === 0 ? "none" : "1px solid #2A2A2A",
                  }}
                >
                  <i
                    className="ti ti-check"
                    style={{ fontSize: 14, color: "#C8E600" }}
                  />
                  <div style={{ fontSize: 13, color: "#FFFFFF" }}>{text}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div style={{ background: "#FFFFFF", padding: "16px 24px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            textAlign: "center",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "#888",
          }}
        >
          {t("s02.tagline")}
        </div>
        <button className="btn btn-primary-dark" onClick={onNext}>{t("s02.cta")}</button>
      </div>
    </div>
  );
}


function Screen04(props: {
  variant: "04a" | "04b" | "04c" | "04d";
  colourKnown: boolean;
  kibbeKnown: boolean;
  setColourKnown: (v: boolean) => void;
  setKibbeKnown: (v: boolean) => void;
  selfie: { data: string; mime: string; url: string } | null;
  setSelfie: (v: { data: string; mime: string; url: string } | null) => void;
  fullbody: { data: string; mime: string; url: string } | null;
  setFullbody: (v: { data: string; mime: string; url: string } | null) => void;
  height: string;
  setHeight: (v: string) => void;
  heightUnit: "cm" | "ft";
  setHeightUnit: (v: "cm" | "ft") => void;
  knownSeason: string;
  setKnownSeason: (v: string) => void;
  knownKibbe: string;
  setKnownKibbe: (v: string) => void;
  onAnalyse: () => void;
  onSkip: () => void;
}) {
  const t = useT();
  const { variant } = props;
  const both = variant === "04d";
  const colourReady = props.colourKnown ? !!props.knownSeason : !!props.selfie;
  const kibbeReady = props.kibbeKnown ? !!props.knownKibbe : !!props.fullbody && !!props.height;
  const ready = colourReady && kibbeReady;

  const ctaLabel =
    variant === "04a" ? t("s04.cta.both")
    : variant === "04b" ? t("s04.cta.kibbe")
    : variant === "04c" ? t("s04.cta.colour")
    : t("s04.cta.skip");

  return (
    <div className="screen">
      <div className="eyebrow light">{t("s04.step")}</div>
      <h1 className="h1">{t("s04.title")}</h1>

      {/* Colour block */}
      <BlockUpload
        title={t("s04.colour.title")}
        known={props.colourKnown}
        setKnown={props.setColourKnown}
        photo={props.selfie}
        setPhoto={props.setSelfie}
        knownValue={props.knownSeason}
        setKnownValue={props.setKnownSeason}
        groups={SEASONS_BY_GROUP}
        icon="ti-face-id"
        photoLabel={t("s04.selfie")}
        tips={[
          t("s04.colour.tip.1"),
          t("s04.colour.tip.2"),
          t("s04.colour.tip.3"),
        ]}
        knownHint={t("s04.knownHint")}
      />

      <div style={{ height: 18 }} />

      {/* Kibbe block */}
      <BlockUpload
        title={t("s04.kibbe.title")}
        known={props.kibbeKnown}
        setKnown={props.setKibbeKnown}
        photo={props.fullbody}
        setPhoto={props.setFullbody}
        knownValue={props.knownKibbe}
        setKnownValue={props.setKnownKibbe}
        groups={KIBBE_BY_GROUP}
        icon="ti-camera"
        photoLabel={t("s04.fullbody")}
        tips={[
          t("s04.kibbe.tip.1"),
          t("s04.kibbe.tip.2"),
          t("s04.kibbe.tip.3"),
          t("s04.kibbe.tip.4"),
        ]}
        knownHint={t("s04.knownHint")}
        extra={!props.kibbeKnown ? (
          <div style={{ marginTop: 14 }}>
            <label style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "#666" }}>{t("s04.height")}</label>
            <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
              <input
                value={props.height}
                onChange={(e) => props.setHeight(e.target.value)}
                placeholder={props.heightUnit === "cm" ? t("s04.height.placeholder.cm") : t("s04.height.placeholder.ft")}
                style={{ flex: 1, padding: 12, border: "1px solid #d0d0c8", background: "#fff", borderRadius: 0 }}
              />
              <div className="toggle-row" style={{ width: 110 }}>
                <button className={props.heightUnit === "cm" ? "active" : ""} onClick={() => props.setHeightUnit("cm")}>cm</button>
                <button className={props.heightUnit === "ft" ? "active" : ""} onClick={() => props.setHeightUnit("ft")}>ft</button>
              </div>
            </div>
          </div>
        ) : null}
      />

      {both && (
        <div style={{ marginTop: 20, borderLeft: "3px solid var(--color-primary)", padding: "10px 14px", background: "#fafaf6", fontSize: 13 }}>
          {t("s04.noPhotos")}
        </div>
      )}

      <div style={{ marginTop: 28 }}>
        <button
          className={`btn ${ready ? "btn-primary-light" : "btn-disabled"}`}
          disabled={!ready}
          onClick={() => (both ? props.onSkip() : props.onAnalyse())}
        >
          {ctaLabel}
        </button>
      </div>
    </div>
  );
}

function BlockUpload(props: {
  title: string;
  known: boolean;
  setKnown: (v: boolean) => void;
  photo: { data: string; mime: string; url: string } | null;
  setPhoto: (v: { data: string; mime: string; url: string } | null) => void;
  knownValue: string;
  setKnownValue: (v: string) => void;
  groups: Record<string, string[]>;
  icon: string;
  photoLabel: string;
  photoSub?: string;
  tips?: string[];
  knownHint: string;
  extra?: React.ReactNode;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div style={{ border: "1px solid #d8d8d0", padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{props.title}</div>
        <div style={{ display: "flex", border: "1px solid #D8D8D0", overflow: "hidden", width: "fit-content" }}>
          <button
            onClick={() => props.setKnown(false)}
            style={{
              padding: "7px 10px",
              fontFamily: "var(--font-main)",
              fontSize: 10,
              fontWeight: !props.known ? 700 : 400,
              background: !props.known ? "#0D0D0D" : "#F5F5F0",
              color: !props.known ? "#C8E600" : "#888",
              border: "none",
              borderRadius: 0,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {t("s04.analyseFromPhoto")}
          </button>
          <button
            onClick={() => props.setKnown(true)}
            style={{
              padding: "7px 10px",
              fontFamily: "var(--font-main)",
              fontSize: 10,
              fontWeight: props.known ? 700 : 400,
              background: props.known ? "#0D0D0D" : "#F5F5F0",
              color: props.known ? "#C8E600" : "#888",
              border: "none",
              borderLeft: "1px solid #D8D8D0",
              borderRadius: 0,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {t("s04.iKnowIt")}
          </button>
        </div>
      </div>

      {!props.known ? (
        <>
          <div className="upload-zone" onClick={() => inputRef.current?.click()}>
            {props.photo ? (
              <img src={props.photo.url} alt="" style={{ maxHeight: 140, margin: "0 auto", display: "block" }} />
            ) : (
              <>
                <i className={`ti ${props.icon}`} style={{ fontSize: 32, color: "#888" }} />
                <div style={{ fontWeight: 700, marginTop: 4, fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase" }}>{props.photoLabel}</div>
                {props.tips ? (
                  <div style={{ borderTop: "0.5px solid #E8E8E2", marginTop: 8, paddingTop: 10, textAlign: "left", width: "100%" }}>
                    {props.tips.map((t, i) => (
                      <div key={i} style={{ fontSize: 10, color: "#888", lineHeight: 1.5, display: "flex", gap: 6 }}>
                        <span style={{ color: "#C8E600" }}>·</span>
                        <span>{t}</span>
                      </div>
                    ))}
                  </div>
                ) : props.photoSub ? (
                  <div style={{ color: "#888", fontSize: 12 }}>{props.photoSub}</div>
                ) : null}
                <span className="upload-tap-pill">{t("s04.tapToSelect")}</span>
              </>

            )}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) props.setPhoto(await fileToBase64(f));
              }}
            />
          </div>
          {props.extra}
        </>
      ) : (
        <>
          <select
            value={props.knownValue}
            onChange={(e) => props.setKnownValue(e.target.value)}
            style={{ width: "100%", padding: 12, border: "1px solid #d0d0c8", background: "#fff", borderRadius: 0 }}
          >
            <option value="">{t("s04.select")}</option>
            {Object.entries(props.groups).map(([g, items]) => (
              <optgroup key={g} label={g}>
                {items.map((i) => <option key={i} value={i}>{i}</option>)}
              </optgroup>
            ))}
          </select>
          <div style={{ marginTop: 10, fontSize: 12, color: "#888" }}>{props.knownHint}</div>
        </>
      )}
    </div>
  );
}

// ---- Shared building blocks ------------------------------------------------

function BackBar({ onBack, dark = false, disabled = false }: { onBack: () => void; dark?: boolean; disabled?: boolean }) {
  const t = useT();
  const colour = dark ? "#F0F0EB" : "#0D0D0D";
  return (
    <button
      onClick={disabled ? undefined : onBack}
      disabled={disabled}
      aria-label={t("common.back.aria")}
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        background: "transparent",
        border: 0,
        padding: 0,
        marginBottom: 12,
        color: colour,
        alignSelf: "flex-start",
        opacity: disabled ? 0.35 : 1,
        cursor: disabled ? "not-allowed" : "pointer",
      }}
    >
      <i className="ti ti-arrow-left" style={{ fontSize: 18, color: colour }} />
      <span style={{ fontFamily: "var(--font-main)", fontSize: 13, color: colour }}>{t("common.back")}</span>
    </button>
  );
}

type LoadingStep = { label: string; status: "pending" | "active" | "done" };

function LoadingScreen({
  eyebrow,
  title,
  steps,
  showElapsedTimer = true,
  onBack,
}: {
  eyebrow: string;
  title: string;
  steps: LoadingStep[];
  showElapsedTimer?: boolean;
  onBack?: () => void;
}) {
  const tr = useT();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!showElapsedTimer) return;
    const t = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [showElapsedTimer]);
  return (
    <div className="screen" style={{ background: "#0D0D0D", color: "#F0F0EB", minHeight: "100vh", padding: "32px 20px 24px", display: "flex", flexDirection: "column" }}>
      {onBack && <BackBar onBack={onBack} dark />}
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.12em", color: "#C8E600", textTransform: "uppercase" }}>
        {eyebrow}
      </div>
      <h1 style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 22, color: "#F0F0EB", letterSpacing: "-0.03em", margin: "10px 0 28px" }}>
        {title}
      </h1>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        {steps.map((s, i) => {
          const isActive = s.status === "active";
          const isDone = s.status === "done";
          const dotBg = isPending(s) ? "transparent" : "#C8E600";
          const dotBorder = isPending(s) ? "1px solid #333" : "0";
          return (
            <div key={`${s.label}-${i}`} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: dotBg, border: dotBorder, flexShrink: 0, display: "inline-block" }} />
                <span style={{
                  fontFamily: "var(--font-main)",
                  fontSize: 12,
                  color: isPending(s) ? "#444" : isActive ? "#F0F0EB" : "#555",
                  fontWeight: isActive ? 700 : 400,
                  textDecoration: isDone ? "line-through" : "none",
                }}>
                  {s.label}
                </span>
              </div>
              {isActive && (
                <div style={{ height: 2, width: "100%", background: "#1A1A1A", overflow: "hidden", position: "relative" }}>
                  <div className="animate-pulse" style={{ height: "100%", width: "80%", background: "#C8E600" }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {showElapsedTimer && (
        <div style={{ marginTop: "auto", paddingTop: 24, textAlign: "center", fontFamily: "var(--font-mono)", fontSize: 11, color: "#444" }}>
          {tr("load.analysing").replace("{n}", String(elapsed))}
        </div>
      )}
    </div>
  );
}
function isPending(s: LoadingStep) { return s.status === "pending"; }

function ItemReviewScreen({
  headline,
  subtext,
  items,
  setItems,
  primaryCTA,
  secondaryCTA,
  onPrimary,
  onSecondary,
  userKibbeType,
  showRemoveButton = true,
  note,
  onBack,
}: {
  headline: string;
  subtext?: string;
  items: WardrobeItem[];
  setItems?: React.Dispatch<React.SetStateAction<WardrobeItem[]>>;
  primaryCTA: string;
  secondaryCTA?: string | null;
  onPrimary: () => void;
  onSecondary?: (() => void) | null;
  userKibbeType?: string;
  showRemoveButton?: boolean;
  note?: string;
  onBack?: () => void;
}) {
  const tr = useT();
  const removeItem = (id: string) => setItems?.((arr) => arr.filter((it) => it.id !== id));
  return (
    <div className="screen" style={{ background: "#0D0D0D", color: "#F0F0EB", minHeight: "100vh", padding: "10px 12px 32px" }}>
      {onBack && <BackBar onBack={onBack} dark />}
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.12em", color: "#C8E600", textTransform: "uppercase", marginBottom: 4 }}>
        {tr("load.review.eyebrow")}
      </div>
      <h1 style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 20, color: "#F0F0EB", letterSpacing: "-0.03em", margin: 0, marginBottom: 4 }}>
        {headline}
      </h1>
      {subtext && (
        <div style={{ fontFamily: "var(--font-main)", fontSize: 12, color: "#888", marginBottom: 4 }}>{subtext}</div>
      )}
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#555", marginBottom: 8 }}>
        {tr("load.review.count").replace("{n}", String(items.length))}
      </div>
      {note && (
        <div style={{ marginTop: 4, marginBottom: 8, fontFamily: "var(--font-main)", fontSize: 12, color: "#FFC107" }}>{note}</div>
      )}
      {items.length === 0 ? (
        <div style={{ marginTop: 32, color: "#888", fontSize: 13, textAlign: "center" }}>{tr("load.review.empty")}</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {items.map((it) => {
            const tone = kibbeMatchTone(userKibbeType, it.kibbeMatch);
            const isScoring = !it.scored && (!it.paletteScore || it.paletteScore === 0);
            const cTier = scoreTier(it.paletteScore);
            const sTier = toneToTier(tone);
            return (
              <div key={it.id} style={{ background: "#111", border: "1px solid #222", borderRadius: 0, position: "relative" }}>
                {showRemoveButton && setItems && (
                  <button
                    onClick={() => removeItem(it.id)}
                    aria-label="Remove"
                    style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, background: "#222", color: "#888", fontSize: 14, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2, borderRadius: 0, padding: 0 }}
                  >×</button>
                )}
                <div style={{ background: it.colourHex || "#444", width: "100%", height: 120, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" }}>
                  {it.thumb && !it.imageFailed ? (
                    <img src={it.thumb} alt={formatItemName(it)} style={{ width: "100%", height: 120, objectFit: "cover", objectPosition: "center top", display: "block" }} />
                  ) : (
                    <i className={`ti ${(it.category || "").toLowerCase().includes("dress") ? "ti-dress" : "ti-shirt"}${it.rendering ? " animate-pulse" : ""}`} style={{ fontSize: 36, color: "#fff", opacity: 0.95 }} />
                  )}
                </div>
                <div style={{ padding: "6px 7px 7px" }}>
                  <div
                    style={{
                      fontFamily: "var(--font-main)",
                      fontWeight: 700,
                      fontSize: 10,
                      lineHeight: 1.2,
                      color: "#F0F0EB",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {formatItemName(it).split(/\s+/).slice(0, 4).join(" ")}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4, marginTop: 4 }}>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: 8, color: "#888", minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {displayGarmentType(it) || ""}
                    </div>
                    <div style={{ display: "inline-flex", gap: 3, flexShrink: 0 }}>
                      <ScoreIconBadge icon="ti-palette" tier={isScoring ? "pending" : cTier} size={22} />
                      <ScoreIconBadge icon="ti-shirt" tier={isScoring ? "pending" : sTier} size={22} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ marginTop: "auto", paddingTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <button onClick={onPrimary} style={{ width: "100%", padding: "16px 20px", background: "#C8E600", color: "#0D0D0D", fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", border: 0, borderRadius: 0 }}>
          {primaryCTA}
        </button>
        {secondaryCTA && onSecondary && (
          <button onClick={onSecondary} style={{ width: "100%", padding: "16px 20px", background: "transparent", color: "#888", border: "1px solid #333", fontFamily: "var(--font-main)", fontWeight: 400, fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", borderRadius: 0 }}>
            {secondaryCTA}
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Screen05({ mode = "none", fire, ready, onContinue }: { mode?: "none" | "colour" | "kibbe"; fire: () => void; ready: boolean; onContinue: () => void }) {
  const firedRef = useRef(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!firedRef.current) {
      firedRef.current = true;
      fire();
    }
    const t = setInterval(() => setTick((n) => n + 1), 900);
    return () => clearInterval(t);
  }, [fire]);
  useEffect(() => {
    if (ready) {
      const t = setTimeout(onContinue, 300);
      return () => clearTimeout(t);
    }
  }, [ready, onContinue]);

  const trLS = useT();
  const config = mode === "colour"
    ? { eyebrow: trLS("load.eyebrow.reAnalysing"), title: trLS("load.colour.title"), labels: [trLS("load.colour.step1"), trLS("load.colour.step2"), trLS("load.colour.step3")] }
    : mode === "kibbe"
      ? { eyebrow: trLS("load.eyebrow.reAnalysing"), title: trLS("load.kibbe.title"), labels: [trLS("load.kibbe.step1"), trLS("load.kibbe.step2"), trLS("load.kibbe.step3")] }
      : { eyebrow: trLS("load.eyebrow.analysing"), title: trLS("load.both.title"), labels: [trLS("load.both.step1"), trLS("load.both.step2"), trLS("load.both.step3")] };

  const stepCount = config.labels.length;
  const activeIdx = ready ? stepCount : Math.min(stepCount - 1, Math.floor(tick / 3));
  const steps: LoadingStep[] = config.labels.map((label, i) => ({
    label,
    status: ready ? "done" : i < activeIdx ? "done" : i === activeIdx ? "active" : "pending",
  }));

  return <LoadingScreen eyebrow={config.eyebrow} title={config.title} steps={steps} />;
}

function CheckRow({
  label,
  value,
  desc,
  swatch,
  confirmed,
  editing,
  onToggle,
  onEdit,
  options,
  onPick,
  optionDescriptors,
}: {
  label: string;
  value: string;
  desc?: string;
  swatch?: string;
  confirmed: boolean;
  editing: boolean;
  onToggle: () => void;
  onEdit: () => void;
  options?: string[];
  onPick?: (v: string) => void;
  optionDescriptors?: Record<string, string>;
}) {
  return (
    <div
      onClick={() => !editing && onEdit()}
      style={{
        borderLeft: `3px solid ${editing ? "#fff" : confirmed ? "var(--color-primary)" : "#444"}`,
        background: confirmed && !editing ? "rgba(200,230,0,0.08)" : "transparent",
        padding: "14px 14px 14px 16px",
        marginBottom: 10,
        display: "flex",
        alignItems: "flex-start",
        gap: 12,
        cursor: "pointer",
      }}
    >
      <div style={{ flex: 1 }}>
        <div className="eyebrow" style={{ color: "var(--color-grey)" }}>{label}</div>
        <div style={{ fontWeight: 700, marginTop: 4, textDecoration: editing ? "line-through" : "none", opacity: editing ? 0.5 : 1 }}>
          {value} {editing && <i className="ti ti-pencil" style={{ marginLeft: 6, fontSize: 14 }} />}
        </div>
        {desc && <div style={{ fontSize: 12, color: "var(--color-grey)", marginTop: 2 }}>{desc}</div>}
        {editing && options && (
          <div style={{ marginTop: 10 }}>
            {options.map((o) => {
              const d = optionDescriptors?.[o];
              return (
                <button
                  key={o}
                  className={`chip ${o === value ? "active" : ""}`}
                  onClick={(e) => { e.stopPropagation(); onPick?.(o); }}
                >
                  {o}
                  {d && (
                    <span style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", marginLeft: 5, opacity: 0.75 }}>
                      ({d})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {swatch && <div className="swatch" style={{ background: swatch }} />}
      {!confirmed && !editing && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "center", gap: 2 }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#555", letterSpacing: "0.04em" }}>
            Tap to correct
          </span>
        </div>
      )}
      <button
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        style={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          background: confirmed ? "var(--color-primary)" : "transparent",
          border: confirmed ? "0" : "1.5px solid #444",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#0d0d0d",
          flexShrink: 0,
        }}
      >
        {confirmed && <i className="ti ti-check" style={{ fontSize: 14 }} />}
      </button>
      {!confirmed && !editing && (
        <i className="ti ti-chevron-right" style={{ fontSize: 10, color: "#444", alignSelf: "center", marginLeft: -4 }} />
      )}
    </div>
  );
}

// Swatch lookup tables for live preview when user picks a correction
const SKIN_SWATCHES: Array<[string, string]> = [
  ["neutral-warm", "#DEB99A"],
  ["neutral warm", "#DEB99A"],
  ["neutral-cool", "#C4A090"],
  ["neutral cool", "#C4A090"],
  ["olive", "#8B9B6A"],
  ["warm", "#E8B89A"],
  ["cool", "#B8A0A0"],
  ["neutral", "#D4A88A"],
];
const EYE_SWATCHES: Array<[string, string]> = [
  ["blue-grey", "#7A90A0"],
  ["blue grey", "#7A90A0"],
  ["hazel-green", "#7A8C52"],
  ["hazel green", "#7A8C52"],
  ["hazel-brown", "#8A7A52"],
  ["hazel brown", "#8A7A52"],
  ["black-brown", "#2A1A10"],
  ["black brown", "#2A1A10"],
  ["light brown", "#9A8060"],
  ["medium brown", "#7A6040"],
  ["dark brown", "#4A3020"],
  ["blue", "#5B8DB8"],
  ["grey", "#8A9090"],
  ["gray", "#8A9090"],
  ["green", "#6A8C5A"],
  ["hazel", "#7A8C52"],
];
const HAIR_SWATCHES: Array<[string, string]> = [
  ["platinum", "#F0E8D0"],
  ["light blonde", "#E0CC90"],
  ["dark blonde", "#C8A850"],
  ["blonde", "#E0CC90"],
  ["auburn", "#802010"],
  ["red", "#A03020"],
  ["light brown", "#A07840"],
  ["medium brown", "#7B5230"],
  ["dark brown", "#4A2E18"],
  ["black", "#1A0E08"],
];
function lookupSwatch(table: Array<[string, string]>, value: string, fallback?: string): string | undefined {
  const v = (value || "").toLowerCase();
  for (const [k, c] of table) if (v.includes(k)) return c;
  return fallback;
}

function ConfirmedRow({
  label, value, translation, swatch, open, onToggleOpen, options, onPick, kind,
}: {
  label: string;
  value: string;
  translation?: string;
  swatch?: string;
  open: boolean;
  onToggleOpen: () => void;
  options?: string[];
  onPick?: (v: string) => void;
  kind?: "skin" | "eye" | "hair";
}) {
  const tr = useT();
  return (
    <div style={{ background: "#F5F5F0", marginBottom: 10, borderLeft: "3px solid var(--color-primary)" }}>
      <div style={{ padding: "12px 14px", display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
            {swatch && <span style={{ width: 12, height: 12, borderRadius: "50%", background: swatch, border: "1px solid rgba(0,0,0,0.12)", flexShrink: 0 }} />}
            <div style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 14, color: "#0D0D0D" }}>{value}</div>
          </div>
          {translation && (
            <div style={{ fontFamily: "var(--font-main)", fontStyle: "italic", fontSize: 11, color: "#aaa", marginTop: 2, lineHeight: 1.4 }}>{translation}</div>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleOpen(); }}
            style={{ fontFamily: "var(--font-main)", fontSize: 11, color: "#888", textDecoration: "underline", background: "transparent", padding: 0 }}
          >
            {tr("s06.change")}
          </button>
          <div
            aria-hidden
            style={{ width: 22, height: 22, borderRadius: "50%", background: "var(--color-primary)", display: "flex", alignItems: "center", justifyContent: "center", color: "#0D0D0D", flexShrink: 0 }}
          >
            <i className="ti ti-check" style={{ fontSize: 11 }} />
          </div>
        </div>
      </div>
      {open && options && options.length > 0 && (
        <div style={{ background: "#F0F0EA", padding: "8px 13px", borderTop: "1px solid #E5E5DC" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 5 }}>{tr("s06.selectCorrect")}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {options.map((o) => {
              const display = kind ? localizeFeatureValue(o, kind) : o;
              const selected = display === value;
              return (
                <button
                  key={o}
                  onClick={(e) => { e.stopPropagation(); onPick?.(o); }}
                  style={{
                    padding: "4px 9px",
                    background: selected ? "#0D0D0D" : "#fff",
                    border: `1px solid ${selected ? "#0D0D0D" : "#E0E0D8"}`,
                    color: selected ? "#C8E600" : "#0D0D0D",
                    fontFamily: "var(--font-main)",
                    fontSize: 11,
                  }}
                >
                  {display}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Screen06({
  colour,
  overrides,
  setOverrides,
  onContinue,
}: {
  colour: ColourResult;
  confirmed: Record<string, boolean>;
  setConfirmed: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  overrides: Record<string, string>;
  setOverrides: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onContinue: () => void;
}) {
  const [openRow, setOpenRow] = useState<string | null>(null);
  const isMissing = (v: string | null | undefined) => {
    const s = (v ?? "").toString().trim().toLowerCase();
    return s.length === 0 || s === "—" || s === "not detected";
  };
  const skinRaw = overrides.skin ?? colour.features.skinUndertone;
  const eyeRaw = overrides.eye ?? colour.features.eyeColour;
  const hairRaw = overrides.hair ?? colour.features.hairColour;
  const skinValue = skinRaw;
  const eyeMissing = isMissing(eyeRaw);
  const hairMissing = isMissing(hairRaw);
  const eyeValue = eyeMissing ? "not detected" : eyeRaw;
  const hairValue = hairMissing ? "not detected" : hairRaw;
  // Default option lists used when the colour API response does not include
  // explicit options arrays (the current prompt omits eye/hair options
  // entirely). Without these, the "change" drawer opens but renders empty.
  const DEFAULT_SKIN_OPTIONS = ["Warm", "Neutral warm", "Neutral", "Neutral cool", "Cool", "Olive"];
  const DEFAULT_EYE_OPTIONS = ["Blue", "Blue-grey", "Grey", "Green", "Hazel green", "Hazel brown", "Light brown", "Medium brown", "Dark brown", "Black-brown"];
  const DEFAULT_HAIR_OPTIONS = ["Platinum", "Light blonde", "Dark blonde", "Auburn", "Red", "Light brown", "Medium brown", "Dark brown", "Black"];
  const skinOptions = (colour.features.skinUndertoneOptions && colour.features.skinUndertoneOptions.length > 0) ? colour.features.skinUndertoneOptions : DEFAULT_SKIN_OPTIONS;
  const eyeOptions = (colour.features.eyeColourOptions && colour.features.eyeColourOptions.length > 0) ? colour.features.eyeColourOptions : DEFAULT_EYE_OPTIONS;
  const hairOptions = (colour.features.hairColourOptions && colour.features.hairColourOptions.length > 0) ? colour.features.hairColourOptions : DEFAULT_HAIR_OPTIONS;
  const tr = useT();
  const rows = [
    {
      key: "skin",
      label: tr("s06.skin"),
      value: localizeFeatureValue(skinValue, "skin"),
      translation: lookupTranslation(TR_SKIN, skinValue, "skin"),
      swatch: lookupSwatch(SKIN_SWATCHES, skinValue, colour.featureSwatches?.skinUndertone),
      options: skinOptions,
      kind: "skin" as const,
    },
    {
      key: "eye",
      label: tr("s06.eye"),
      value: eyeMissing ? tr("s06.notDetected") : localizeFeatureValue(eyeValue, "eye"),
      translation: eyeMissing ? "" : lookupTranslation(TR_EYE, eyeValue, "eye"),
      swatch: eyeMissing ? "#888" : lookupSwatch(EYE_SWATCHES, eyeValue, colour.featureSwatches?.eyeColour ?? colour.palette[0]),
      options: eyeOptions,
      kind: "eye" as const,
    },
    {
      key: "hair",
      label: tr("s06.hair"),
      value: hairMissing ? tr("s06.notDetected") : localizeFeatureValue(hairValue, "hair"),
      translation: hairMissing ? "" : lookupTranslation(TR_HAIR, hairValue, "hair"),
      swatch: hairMissing ? "#888" : lookupSwatch(HAIR_SWATCHES, hairValue, colour.featureSwatches?.hairColour ?? colour.palette[2]),
      options: hairOptions,
      kind: "hair" as const,
    },
  ];

  return (
    <div className="screen dark">
      <div className="eyebrow">{tr("s06.eyebrow")}</div>
      <h1 className="h1">{tr("s06.title")}</h1>
      <div style={{ marginTop: 20 }}>
        {rows.map((r) => (
          <ConfirmedRow
            key={r.key}
            label={r.label}
            value={r.value}
            translation={r.translation}
            swatch={r.swatch}
            open={openRow === r.key}
            onToggleOpen={() => setOpenRow((cur) => (cur === r.key ? null : r.key))}
            options={r.options}
            kind={r.kind}
            onPick={(v) => {
              setOverrides((o) => ({ ...o, [r.key]: v }));
              setOpenRow(null);
            }}
          />
        ))}
      </div>
      <div style={{ marginTop: "auto" }}>
        <button className="btn btn-primary-dark" onClick={onContinue}>
          {tr("s06.cta")}
        </button>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────
// Screen 06b — Colour halo draping
// Broad-family palettes (used as fallback when scores aren't available).
const SEASON_RAYS: Record<string, string[]> = {
  Spring: ["#F0A500", "#E17055", "#FDCB6E", "#FAB1A0", "#00B894", "#74B9FF", "#FD79A8", "#FF7675"],
  Summer: ["#A89BAE", "#B8A9A9", "#9BA8A8", "#C4B8C0", "#8A9BAA", "#B0A8B8", "#8FA3B1", "#B8A9C9"],
  Autumn: ["#B87333", "#C4956A", "#8B6914", "#A0785A", "#556B2F", "#6B4226", "#D4A76A", "#8B4513"],
  Winter: ["#1A1A2E", "#2E4057", "#C41E3A", "#FFFFFF", "#8B0000", "#1C7C54", "#4B0082", "#000033"],
  "Soft Autumn": ["#B87333", "#C4956A", "#A89BAE", "#9BA8A8", "#8B6914", "#A0785A", "#C4B8C0", "#D4A76A"],
  "Deep Autumn": ["#5C3317", "#8B4513", "#2F4F2F", "#6B3A2A", "#4A3728", "#3D2B1F", "#8B7355", "#556B2F"],
};

const SEASON_LABEL_COLOUR: Record<string, string> = {
  Spring: "#F0A500",
  Summer: "#8FA3B1",
  Autumn: "#B87333",
  Winter: "#4B0082",
  "Soft Autumn": "#B87333",
  "Deep Autumn": "#5C3317",
};

// Resolve the 8 ray colours for any draping fan label (12-season name OR broad family).
function drapingRaysFor(season: SeasonFamily): string[] {
  if (SEASON_RAYS[season]) return SEASON_RAYS[season];
  const canonical = SEASON_ALIASES[normaliseSeason(season)] ?? normaliseSeason(season);
  const p = SEASON_PALETTES[canonical];
  if (p && p.length) {
    // Pad to 8 wedges by cycling the palette.
    const out: string[] = [];
    for (let i = 0; i < 8; i++) out.push(p[i % p.length]);
    return out;
  }
  return SEASON_RAYS.Summer;
}

function drapingLabelColourFor(season: SeasonFamily): string {
  if (SEASON_LABEL_COLOUR[season]) return SEASON_LABEL_COLOUR[season];
  const rays = drapingRaysFor(season);
  return rays[0] ?? "#C8E600";
}

function pickDrapingFans(undertone: string): [SeasonFamily, SeasonFamily] {
  const u = (undertone || "").toLowerCase().replace(/\s+/g, "-");
  if (u.includes("olive")) return ["Autumn", "Deep Autumn"];
  if (u.includes("neutral-warm")) return ["Autumn", "Spring"];
  if (u.includes("neutral-cool")) return ["Summer", "Soft Autumn"];
  if (u === "neutral") return ["Summer", "Soft Autumn"];
  if (u.startsWith("warm")) return ["Spring", "Autumn"];
  if (u.startsWith("cool")) return ["Summer", "Winter"];
  return ["Summer", "Soft Autumn"];
}

// Broad family helper kept for legacy comparisons.
function seasonToBroadFamily(season: string): string | null {
  const s = (season || "").toLowerCase();
  if (!s) return null;
  if (s.includes("soft autumn")) return "Soft Autumn";
  if (s.includes("deep autumn") || s.includes("dark autumn")) return "Deep Autumn";
  if (s.includes("autumn")) return "Autumn";
  if (s.includes("winter")) return "Winter";
  if (s.includes("spring")) return "Spring";
  if (s.includes("summer")) return "Summer";
  return null;
}

// From 12-season scores, pick up to 3 specific candidate seasons to drape.
// Rules: leader sets the top; drop anything > 25 points below leader; keep canonical season names.
function pickDrapingFansFromScores(scores: Record<string, number> | undefined): SeasonFamily[] {
  if (!scores) return [];
  const entries = Object.entries(scores)
    .filter(([, v]) => Number.isFinite(v))
    .sort((a, b) => b[1] - a[1]);
  if (!entries.length) return [];
  const leader = entries[0][1];
  const kept = entries.filter(([, v]) => leader - v <= 25);
  const seasons: SeasonFamily[] = [];
  const seen = new Set<string>();
  for (const [season] of kept) {
    const canonical = SEASON_ALIASES[normaliseSeason(season)] ?? normaliseSeason(season);
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    seasons.push(canonical);
    if (seasons.length >= 3) break;
  }
  return seasons;
}



function buildHaloWedges(cx: number, cy: number, w: number, h: number, count: number): string[] {
  const startAngle = -Math.PI / 2;
  const angles = Array.from({ length: count }, (_, i) => startAngle + (i / count) * 2 * Math.PI);
  const ray = (a: number): [number, number] => {
    const dx = Math.cos(a), dy = Math.sin(a);
    const ts: number[] = [];
    if (dx > 1e-9) ts.push((w - cx) / dx);
    if (dx < -1e-9) ts.push((0 - cx) / dx);
    if (dy > 1e-9) ts.push((h - cy) / dy);
    if (dy < -1e-9) ts.push((0 - cy) / dy);
    const t = Math.min(...ts.filter((v) => v > 0));
    return [cx + dx * t, cy + dy * t];
  };
  const outer = angles.map(ray);
  const TAU = Math.PI * 2;
  const corners: Array<{ pt: [number, number]; a: number }> = [
    { pt: [0, 0], a: Math.atan2(0 - cy, 0 - cx) },
    { pt: [w, 0], a: Math.atan2(0 - cy, w - cx) },
    { pt: [w, h], a: Math.atan2(h - cy, w - cx) },
    { pt: [0, h], a: Math.atan2(h - cy, 0 - cx) },
  ];
  const rel = (a: number, from: number) => {
    let x = a - from;
    while (x <= 0) x += TAU;
    while (x > TAU) x -= TAU;
    return x;
  };
  const wedges: string[] = [];
  for (let i = 0; i < count; i++) {
    const a0 = angles[i];
    const a1 = angles[(i + 1) % count];
    const span = rel(a1, a0);
    const inside = corners
      .map((c) => ({ pt: c.pt, r: rel(c.a, a0) }))
      .filter((c) => c.r > 1e-6 && c.r < span - 1e-6)
      .sort((x, y) => x.r - y.r)
      .map((c) => c.pt);
    const pts: Array<[number, number]> = [[cx, cy], outer[i], ...inside, outer[(i + 1) % count]];
    wedges.push(pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" "));
  }
  return wedges;
}

function Screen06bDraping({
  colour, selfieUrl, selfieData, selfieMime, confirmedUndertone,
  drapingChoice, setDrapingChoice, setAiDrapingChoice, onContinue,
}: {
  colour: ColourResult;
  selfieUrl: string;
  selfieData: string;
  selfieMime: string;
  confirmedUndertone: string;
  drapingChoice: SeasonFamily | null;
  setDrapingChoice: (s: SeasonFamily | null) => void;
  setAiDrapingChoice: (s: SeasonFamily | null) => void;
  onContinue: () => void;
}) {
  const fans: SeasonFamily[] = useMemo(() => {
    const fromScores = pickDrapingFansFromScores(colour.seasonScores);
    if (fromScores.length >= 2) {
      // eslint-disable-next-line no-console
      console.log("[draping] candidates from seasonScores:", fromScores, "scores:", colour.seasonScores);
      return fromScores;
    }
    const fallback = pickDrapingFans(confirmedUndertone);
    // eslint-disable-next-line no-console
    console.log("[draping] candidates from undertone fallback:", fallback, "(no usable seasonScores)");
    return [fallback[0], fallback[1]];
  }, [colour.seasonScores, confirmedUndertone]);
  const [activeIdx, setActiveIdx] = useState(0);
  const safeIdx = Math.min(activeIdx, fans.length - 1);
  const activeSeason = fans[safeIdx];
  
  const touchStartX = useRef<number | null>(null);

  // Reset selection if not on the chosen fan
  useEffect(() => {
    if (drapingChoice && drapingChoice !== activeSeason) {
      // user is browsing — keep selection state as-is but the visible ring only shows on the selected season
    }
  }, [drapingChoice, activeSeason]);

  // Fire AI background check once
  const firedRef = useRef(false);
  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    void (async () => {
      try {
        const fanList = fans.join(", ");
        const r = await callClaude<{ aiDrapingChoice: string; confidence: "high" | "medium" | "low"; reasoning: string }>({
          system: `You are an expert colour analyst. You will be shown a person's selfie and told which colour season families are being compared for them. Based on the person's skin tone, eye colour and hair colour visible in the photo, determine which season family is the best match from the provided list. Return ONLY valid JSON:\n{\n  "aiDrapingChoice": string,\n  "confidence": "high" | "medium" | "low",\n  "reasoning": string\n}`,
          user: `This person's confirmed undertone is ${confirmedUndertone}. The season families being compared are: ${fanList}. Which one best suits this person's colouring? Pick exactly one from that list.`,
          imageBase64: selfieData,
          imageMediaType: selfieMime,
        });
        const pick = (r.aiDrapingChoice || "").trim();
        const match = fans.find((f) => pick.toLowerCase().includes(f.toLowerCase())) ?? null;
        // eslint-disable-next-line no-console
        console.log("[draping-ai] AI assessment complete:", r, "matched family:", match);
        if (match) setAiDrapingChoice(match);
      } catch (e) {
        console.warn("[draping AI] failed", e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    if (typeof window === "undefined") return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current == null) return;
    const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 40) return;
    if (dx < 0 && safeIdx < fans.length - 1) setActiveIdx(safeIdx + 1);
    if (dx > 0 && safeIdx > 0) setActiveIdx(safeIdx - 1);
  };


  const W = 220, H = 220, CX = 110, CY = 118, RX = 70, RY = 82;
  const wedges = useMemo(() => buildHaloWedges(CX, CY, W, H, 8), []);
  const rays = drapingRaysFor(activeSeason);
  const clipId = `halo-clip-${activeSeason.replace(/\s+/g, "-")}`;
  const selected = drapingChoice === activeSeason;
  const labelColour = drapingLabelColourFor(activeSeason);

  const tr = useT();
  return (
    <div className="screen dark" style={{ padding: 0, background: "#0D0D0D", color: "#F0F0EB", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "14px 13px 8px" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#C8E600", textTransform: "uppercase", letterSpacing: "0.12em" }}>
          {tr("s06b.eyebrow")}
        </div>
        <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 17, color: "#F0F0EB", margin: "6px 0 4px" }}>
          {tr("s06b.title")}
        </h1>
        <div style={{ fontFamily: "var(--font-display)", fontSize: 10, color: "#888" }}>
          {tr("s06b.swipe")}
        </div>
      </div>

      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onClick={() => { setDrapingChoice(activeSeason); console.log("[draping] User confirmed:", activeSeason); }}
        style={{ width: "100%", display: "flex", justifyContent: "center", overflow: "hidden", cursor: "pointer" }}
      >
        <div style={{ width: W, height: H, position: "relative", transition: "transform 250ms ease" }}>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block" }}>
            <defs>
              <clipPath id={clipId}>
                <ellipse cx={CX} cy={CY} rx={RX} ry={RY} />
              </clipPath>
            </defs>
            {wedges.map((pts, i) => (
              <polygon key={`w-${activeSeason}-${i}`} points={pts} fill={rays[i % rays.length]} />
            ))}
            {wedges.map((_, i) => {
              const a = -Math.PI / 2 + (i / 8) * 2 * Math.PI;
              const dx = Math.cos(a), dy = Math.sin(a);
              const ts: number[] = [];
              if (dx > 1e-9) ts.push((W - CX) / dx);
              if (dx < -1e-9) ts.push((0 - CX) / dx);
              if (dy > 1e-9) ts.push((H - CY) / dy);
              if (dy < -1e-9) ts.push((0 - CY) / dy);
              const t = Math.min(...ts.filter((v) => v > 0));
              const ex = CX + dx * t, ey = CY + dy * t;
              return <line key={`d-${i}`} x1={CX} y1={CY} x2={ex.toFixed(2)} y2={ey.toFixed(2)} stroke="#fff" strokeWidth={0.7} opacity={0.3} />;
            })}
            <image
              href={selfieUrl}
              x={CX - RX}
              y={CY - RY}
              width={RX * 2}
              height={RY * 2}
              clipPath={`url(#${clipId})`}
              preserveAspectRatio="xMidYMin slice"
            />
            <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="none" stroke="#0D0D0D" strokeWidth={1.5} opacity={0.12} />
            {selected && (
              <>
                <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="none" stroke="#C8E600" strokeWidth={3} opacity={0.9} />
                <circle cx={CX} cy={CY - RY - 4} r={6.5} fill="#C8E600" />
                <text x={CX} y={CY - RY - 1.5} textAnchor="middle" fontSize={9} fontWeight={700} fill="#0D0D0D">✓</text>
              </>
            )}
          </svg>
        </div>
      </div>

      <div style={{ padding: "8px 13px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: labelColour, textAlign: "center", letterSpacing: "0.1em" }}>
          {activeSeason}
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 6, alignItems: "center" }}>
          {fans.map((_, i) => (
            <button
              key={i}
              onClick={() => setActiveIdx(i)}
              aria-label={`Show ${fans[i]}`}
              style={{
                background: i === safeIdx ? "#C8E600" : "#333",
                width: i === safeIdx ? 16 : 6,
                height: 6,
                borderRadius: i === safeIdx ? 3 : 999,
                border: "none",
                padding: 0,
                cursor: "pointer",
                transition: "all 200ms ease",
              }}
            />
          ))}
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#444", textAlign: "center" }}>
          {fans.length > 1 ? tr("s06b.swipeCompare").replace("{n}", String(fans.length)) : tr("s06b.tapConfirm")}
        </div>
        <div style={{ background: "#111", borderLeft: "2px solid #C8E600", padding: "5px 8px", fontSize: 11, color: "#888", lineHeight: 1.5 }}>
          <span style={{ color: "#C8E600", fontWeight: 700 }}>{tr("s06b.aiChecking")}</span> {tr("s06b.aiCheckingBody")}
        </div>
        <button
          className="btn"
          onClick={() => drapingChoice && onContinue()}
          disabled={!drapingChoice}
          style={{
            background: drapingChoice ? "#C8E600" : "#1A1A1A",
            color: drapingChoice ? "#0D0D0D" : "#555",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            padding: "14px 16px",
            border: "none",
            cursor: drapingChoice ? "pointer" : "not-allowed",
            textTransform: "uppercase",
          }}
        >
          {drapingChoice ? tr("s06b.thisOne").replace("{season}", drapingChoice) : tr("s06b.swipeThenChoose")}
        </button>
      </div>
    </div>
  );
}


// ──────────────────────────────────────────────────────────────────────────
// Kibbe Check My Reading — dress form silhouettes + celebrity references
// ──────────────────────────────────────────────────────────────────────────
type KibbeFeatureKey = "bone" | "flesh" | "line";
type DressFormVariant =
  | "bone-very-delicate" | "bone-delicate" | "bone-moderate" | "bone-broad" | "bone-very-broad"
  | "flesh-very-lean" | "flesh-lean" | "flesh-soft" | "flesh-full" | "flesh-very-full"
  | "line-very-petite" | "line-petite" | "line-below-avg" | "line-average" | "line-tall" | "line-very-tall";

type KibbeOption = {
  name: string;
  celebs: string;
  match: string[];
  variant: DressFormVariant;
};

const BONE_OPTIONS: KibbeOption[] = [
  { name: "Very delicate", celebs: "Twiggy",            match: ["very delicate", "very fine", "very narrow"], variant: "bone-very-delicate" },
  { name: "Delicate",      celebs: "Audrey Hepburn",    match: ["delicate", "fine", "narrow"],               variant: "bone-delicate" },
  { name: "Moderate",      celebs: "Grace Kelly",       match: ["moderate", "balanced", "medium", "classic"], variant: "bone-moderate" },
  { name: "Broad",         celebs: "Cameron Diaz",      match: ["broad", "wide", "strong"],                  variant: "bone-broad" },
  { name: "Very broad",    celebs: "Jennifer Lawrence", match: ["very broad", "very wide"],                  variant: "bone-very-broad" },
];
const FLESH_OPTIONS: KibbeOption[] = [
  { name: "Very lean",   celebs: "Kate Moss",         match: ["very angular", "very lean", "very straight"],  variant: "flesh-very-lean" },
  { name: "Lean",        celebs: "Gwyneth Paltrow",   match: ["angular", "lean", "straight"],                  variant: "flesh-lean" },
  { name: "Soft",        celebs: "Halle Berry",       match: ["soft", "balanced", "gentle curve", "moderate"], variant: "flesh-soft" },
  { name: "Full curves", celebs: "Marilyn Monroe",    match: ["full curve", "full"],                           variant: "flesh-full" },
  { name: "Very full",   celebs: "Salma Hayek",       match: ["very full", "lush"],                            variant: "flesh-very-full" },
];
const LINE_OPTIONS: KibbeOption[] = [
  { name: "Very petite", celebs: "Dolly Parton",      match: ["very petite", "very short", "under 158"],     variant: "line-very-petite" },
  { name: "Petite",      celebs: "Salma Hayek",       match: ["petite", "short", "158", "160"],              variant: "line-petite" },
  { name: "Below avg",   celebs: "Reese Witherspoon", match: ["below average", "below avg", "163", "165"],   variant: "line-below-avg" },
  { name: "Average",     celebs: "Beyoncé",           match: ["moderate", "average", "168", "170"],          variant: "line-average" },
  { name: "Tall",        celebs: "Taylor Swift",      match: ["tall", "173", "175", "178"],                  variant: "line-tall" },
  { name: "Very tall",   celebs: "Gisele Bündchen",   match: ["very tall", "180"],                           variant: "line-very-tall" },
];

const KIBBE_OPTIONS: Record<KibbeFeatureKey, KibbeOption[]> = {
  bone: BONE_OPTIONS,
  flesh: FLESH_OPTIONS,
  line: LINE_OPTIONS,
};
const KIBBE_LABEL: Record<KibbeFeatureKey, string> = {
  bone: "Bone structure",
  flesh: "Body flesh",
  line: "Vertical line",
};

function matchKibbeOption(key: KibbeFeatureKey, value: string): KibbeOption {
  const opts = KIBBE_OPTIONS[key];
  const v = (value || "").toLowerCase();
  let best: { opt: KibbeOption; len: number } | null = null;
  for (const o of opts) {
    for (const m of o.match) {
      if (v.includes(m) && (!best || m.length > best.len)) best = { opt: o, len: m.length };
    }
  }
  return best?.opt ?? opts[Math.floor(opts.length / 2)];
}

type DressFormState = "confirmed" | "default" | "current" | "selected";

function dressColours(state: DressFormState): { body: string; stand: string; seam: string } {
  switch (state) {
    case "confirmed": return { body: "#0D0D0D", stand: "#D0D0C8", seam: "rgba(240,240,235,0.6)" };
    case "current":   return { body: "#3A7D00", stand: "#D0D0C8", seam: "rgba(240,253,224,0.6)" };
    case "selected":  return { body: "#C8E600", stand: "#D0D0C8", seam: "rgba(13,13,13,0.4)" };
    default:          return { body: "#888",    stand: "#D0D0C8", seam: "rgba(245,245,245,0.5)" };
  }
}

function ClassicTorso({ top, bottom, body, seam, sw }: { top: number; bottom: number; body: string; seam: string; sw: number }) {
  const origTop = 2, origBottom = 82;
  const k = (bottom - top) / (origBottom - origTop);
  const y = (yOrig: number) => (top + (yOrig - origTop) * k).toFixed(2);
  const path = `M11,${y(6)} C11,${y(4)} 33,${y(4)} 33,${y(6)} L36,${y(10)} C38,${y(13)} 38,${y(18)} 36,${y(20)} L33,${y(22)} C33,${y(28)} 32,${y(36)} 31,${y(44)} Q29,${y(52)} 29,${y(58)} C29,${y(62)} 27,${y(64)} 22,${y(64)} C17,${y(64)} 15,${y(62)} 15,${y(58)} Q15,${y(52)} 13,${y(44)} C12,${y(36)} 11,${y(28)} 11,${y(22)} L8,${y(20)} C6,${y(18)} 6,${y(13)} 8,${y(10)} Z`;
  return (
    <>
      <path d={path} fill={body}/>
      <rect x="18" y={y(2)} width="8" height={(5 * k).toFixed(2)} rx="1" fill={body}/>
      <path d={`M14,${y(38)} Q22,${y(35)} 30,${y(38)}`} stroke={seam} strokeWidth={sw} strokeDasharray="2,2" fill="none"/>
      <path d={`M14,${y(54)} Q22,${y(51)} 30,${y(54)}`} stroke={seam} strokeWidth={sw} strokeDasharray="2,2" fill="none"/>
    </>
  );
}

function lineVariants(body: string, stand: string, seam: string, sw: number): Record<string, { vb: string; paths: React.ReactNode }> {
  const heights: Record<string, number> = {
    "line-very-petite": 80,
    "line-petite": 84,
    "line-below-avg": 88,
    "line-average": 92,
    "line-tall": 96,
    "line-very-tall": 104,
  };
  const out: Record<string, { vb: string; paths: React.ReactNode }> = {};
  for (const [key, totalH] of Object.entries(heights)) {
    const standY = totalH - 12;
    const baseY = totalH - 6;
    out[key] = {
      vb: `0 0 44 ${totalH}`,
      paths: (
        <>
          <rect x="19" y={standY} width="6" height="12" rx="1" fill={stand}/>
          <rect x="13" y={baseY} width="18" height="5" rx="2" fill={stand}/>
          <ClassicTorso top={2} bottom={standY - 2} body={body} seam={seam} sw={sw} />
        </>
      ),
    };
  }
  return out;
}

function DressForm({ variant, state, height = 50 }: { variant: DressFormVariant; state: DressFormState; height?: number }) {
  const { body, stand, seam } = dressColours(state);
  const sw = 0.8;
  const specs: Record<string, { vb: string; paths: React.ReactNode }> = {
    "bone-very-delicate": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="76" width="6" height="12" rx="1" fill={stand}/>
      <path d="M17,6 C17,4 27,4 27,6 L28,10 C29,11 29,15 28,17 L26,19 C26,25 26,35 25,45 Q24,55 24,61 C24,64 23,65 22,65 C21,65 20,64 20,61 Q20,55 19,45 C18,35 18,25 18,19 L16,17 C15,15 15,11 16,10 Z" fill={body}/>
      <rect x="19" y="2" width="6" height="4" rx="1" fill={body}/>
    </>},
    "bone-delicate": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="76" width="6" height="12" rx="1" fill={stand}/>
      <path d="M15,6 C15,4 29,4 29,6 L31,10 C32,12 32,16 31,18 L29,20 C29,26 28,36 27,46 Q26,54 26,60 C26,63 24,65 22,65 C20,65 18,63 18,60 Q18,54 17,46 C16,36 15,26 15,20 L13,18 C12,16 12,12 13,10 Z" fill={body}/>
      <rect x="19" y="2" width="6" height="4" rx="1" fill={body}/>
    </>},
    "bone-moderate": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="76" width="6" height="12" rx="1" fill={stand}/>
      <rect x="13" y="82" width="18" height="5" rx="2" fill={stand}/>
      <path d="M11,6 C11,4 33,4 33,6 L36,10 C38,13 38,18 36,20 L33,22 C33,28 32,36 31,44 Q29,52 29,58 C29,62 27,64 22,64 C17,64 15,62 15,58 Q15,52 13,44 C12,36 11,28 11,22 L8,20 C6,18 6,13 8,10 Z" fill={body}/>
      <rect x="18" y="2" width="8" height="5" rx="1" fill={body}/>
      <path d="M14,38 Q22,35 30,38" stroke={seam} strokeWidth={sw} strokeDasharray="2,2" fill="none"/>
      <path d="M14,54 Q22,51 30,54" stroke={seam} strokeWidth={sw} strokeDasharray="2,2" fill="none"/>
    </>},
    "bone-broad": { vb: "0 0 44 88", paths: <>
      <rect x="17" y="76" width="10" height="12" rx="1" fill={stand}/>
      <rect x="11" y="82" width="22" height="5" rx="2" fill={stand}/>
      <path d="M7,6 C7,4 37,4 37,6 L40,11 C42,14 41,19 39,21 L36,23 C35,30 34,38 33,46 Q32,54 32,60 C32,63 28,65 22,65 C16,65 12,63 12,60 Q12,54 11,46 C10,38 9,30 8,23 L5,21 C3,19 2,14 4,11 Z" fill={body}/>
      <rect x="17" y="2" width="10" height="5" rx="1" fill={body}/>
    </>},
    "bone-very-broad": { vb: "0 0 44 88", paths: <>
      <rect x="17" y="76" width="10" height="12" rx="1" fill={stand}/>
      <rect x="9" y="82" width="26" height="5" rx="2" fill={stand}/>
      <path d="M4,6 C4,4 40,4 40,6 L44,12 C44,16 42,21 40,23 L37,25 C36,32 35,40 34,48 Q33,56 33,62 C33,65 28,67 22,67 C16,67 11,65 11,62 Q11,56 10,48 C9,40 8,32 7,25 L4,23 C2,21 0,16 0,12 Z" fill={body}/>
      <rect x="17" y="2" width="10" height="5" rx="1" fill={body}/>
    </>},
    "flesh-very-lean": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="76" width="6" height="12" rx="1" fill={stand}/>
      <path d="M15,6 C15,4 29,4 29,6 L31,10 C32,12 32,16 31,18 L29,20 L29,62 L25,63 L22,63 L19,63 L15,62 L15,20 L13,18 C12,16 12,12 13,10 Z" fill={body}/>
      <rect x="19" y="2" width="6" height="4" rx="1" fill={body}/>
    </>},
    "flesh-lean": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="76" width="6" height="12" rx="1" fill={stand}/>
      <path d="M13,6 C13,4 31,4 31,6 L34,10 C35,12 35,16 34,18 L31,20 C31,25 30,33 30,41 Q29,49 29,55 C29,59 26,61 22,61 C18,61 15,59 15,55 Q15,49 14,41 C14,33 13,25 13,20 L10,18 C9,16 9,12 10,10 Z" fill={body}/>
      <rect x="18" y="2" width="8" height="5" rx="1" fill={body}/>
    </>},
    "flesh-soft": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="74" width="6" height="14" rx="1" fill={stand}/>
      <rect x="12" y="82" width="20" height="5" rx="2" fill={stand}/>
      <path d="M12,6 C12,4 32,4 32,6 L35,10 C36,13 36,18 34,20 L32,22 C31,28 30,33 29,38 Q27,42 22,43 Q17,42 15,38 C14,33 13,28 12,22 L10,20 C8,18 8,13 9,10 Z" fill={body}/>
      <path d="M15,38 Q13,46 12,54 Q11,62 13,66 Q17,70 22,70 Q27,70 31,66 Q33,62 32,54 Q31,46 29,38 Q27,42 22,43 Q17,42 15,38 Z" fill={body}/>
      <rect x="18" y="2" width="8" height="5" rx="1" fill={body}/>
      <path d="M13,36 Q22,33 31,36" stroke={seam} strokeWidth={sw} strokeDasharray="2,2" fill="none"/>
      <path d="M12,56 Q22,52 32,56" stroke={seam} strokeWidth={sw} strokeDasharray="2,2" fill="none"/>
    </>},
    "flesh-full": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="74" width="6" height="14" rx="1" fill={stand}/>
      <rect x="12" y="82" width="20" height="5" rx="2" fill={stand}/>
      <path d="M12,6 C12,4 32,4 32,6 L35,10 C36,13 36,18 34,20 L32,22 C30,26 29,30 28,35 Q25,40 22,41 Q19,40 16,35 C15,30 14,26 12,22 L10,20 C8,18 8,13 9,10 Z" fill={body}/>
      <path d="M16,35 Q12,44 11,54 Q10,64 13,68 Q17,73 22,73 Q27,73 31,68 Q34,64 33,54 Q32,44 28,35 Q25,40 22,41 Q19,40 16,35Z" fill={body}/>
      <rect x="18" y="2" width="8" height="5" rx="1" fill={body}/>
    </>},
    "flesh-very-full": { vb: "0 0 44 88", paths: <>
      <rect x="19" y="72" width="6" height="16" rx="1" fill={stand}/>
      <rect x="11" y="82" width="22" height="6" rx="2" fill={stand}/>
      <path d="M13,6 C13,4 31,4 31,6 L34,10 C35,12 35,16 33,18 L31,20 C30,24 29,28 27,33 Q24,37 22,38 Q20,37 17,33 C15,28 14,24 13,20 L11,18 C9,16 9,12 10,10 Z" fill={body}/>
      <path d="M17,33 Q13,42 12,52 Q11,62 14,67 Q18,73 22,73 Q26,73 30,67 Q33,62 32,52 Q31,42 27,33 Q24,37 22,38 Q20,37 17,33Z" fill={body}/>
      <rect x="18" y="2" width="8" height="5" rx="1" fill={body}/>
    </>},
    ...lineVariants(body, stand, seam, sw),
  };
  const spec = specs[variant];
  const [, , vbW, vbH] = spec.vb.split(/\s+/).map(Number);
  const width = height * (vbW / vbH);
  return (
    <svg width={width} height={height} viewBox={spec.vb} style={{ display: "block", flexShrink: 0 }}>{spec.paths}</svg>
  );
}

function KibbeReadingRow({
  featureKey, value, aiValue, open, onToggleOpen, onPick,
}: {
  featureKey: KibbeFeatureKey;
  value: string;
  aiValue: string;
  open: boolean;
  onToggleOpen: () => void;
  onPick: (v: string) => void;
}) {
  const tr = useT();
  const options = KIBBE_OPTIONS[featureKey];
  const current = matchKibbeOption(featureKey, value);
  const aiOption = matchKibbeOption(featureKey, aiValue);
  const labelKey = featureKey === "bone" ? "s07.bone" : featureKey === "flesh" ? "s07.flesh" : "s07.line";
  return (
    <div style={{ background: "#F5F5F0", borderBottom: "1px solid #E8E8E2" }}>
      <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 12 }}>
        <DressForm variant={current.variant} state="confirmed" height={50} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em" }}>{tr(labelKey, KIBBE_LABEL[featureKey])}</div>
          <div style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 13, color: "#0D0D0D", marginTop: 2 }}>{translateAnalysisPhrase(current.name)}</div>
          <div style={{ fontFamily: "var(--font-main)", fontStyle: "italic", fontSize: 11, color: "#aaa", marginTop: 2, lineHeight: 1.3 }}>{current.celebs}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleOpen(); }}
            style={{ fontFamily: "var(--font-main)", fontSize: 11, color: "#888", textDecoration: "underline", background: "transparent", padding: 0, border: "none", cursor: "pointer" }}
          >
            {tr("s06.change")}
          </button>
          <div aria-hidden style={{ width: 20, height: 20, borderRadius: "50%", background: "#C8E600", display: "flex", alignItems: "center", justifyContent: "center", color: "#0D0D0D" }}>
            <i className="ti ti-check" style={{ fontSize: 11 }} />
          </div>
        </div>
      </div>
      {open && (
        <div style={{ background: "#F8F8F4", borderTop: "1px solid #F0F0EA", padding: "10px 11px 12px" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 7 }}>
            {tr("s07.selectClosest")}
          </div>
          <div style={{ display: "flex", flexDirection: "row", gap: 5 }}>
            {options.map((o) => {
              const isCurrent = o.variant === aiOption.variant;
              const isSelected = o.variant === current.variant && o.variant !== aiOption.variant;
              const state: DressFormState = isSelected ? "selected" : isCurrent ? "current" : "default";
              const bg = isSelected ? "#0D0D0D" : isCurrent ? "#F0FDE0" : "#F8F8F4";
              const border = isSelected ? "1px solid #C8E600" : isCurrent ? "1px solid #C8E600" : "1px solid #E0E0D8";
              const nameColor = isSelected ? "#C8E600" : isCurrent ? "#3A5200" : "#0D0D0D";
              const celebColor = isSelected ? "#555" : isCurrent ? "#888" : "#aaa";
              return (
                <button
                  key={o.name}
                  onClick={(e) => { e.stopPropagation(); onPick(o.name); }}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                    padding: "8px 5px 7px",
                    background: bg,
                    border,
                    cursor: "pointer",
                    minWidth: 0,
                  }}
                >
                  <DressForm variant={o.variant} state={state} height={36} />
                  <div style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 11, color: nameColor, textAlign: "center", lineHeight: 1.2 }}>{translateAnalysisPhrase(o.name)}</div>
                  <div style={{ fontFamily: "var(--font-main)", fontStyle: "italic", fontSize: 10, color: celebColor, textAlign: "center", lineHeight: 1.2 }}>{o.celebs}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// Verified Kibbe references — max 2 per subtype, widely accepted community consensus.
// Avoid heavily debated typings. Prefer recognizable names.
const KIBBE_KNOWN: Record<string, string[]> = {
  "Dramatic": ["Tilda Swinton", "Cate Blanchett"],
  "Soft Dramatic": ["Sophia Loren", "Catherine Zeta-Jones"],
  "Flamboyant Natural": ["Geena Davis", "Angelica Huston"],
  "Natural": ["Jennifer Aniston", "Lauren Hutton"],
  "Soft Natural": ["Brigitte Bardot", "Meg Ryan"],
  "Dramatic Classic": ["Jackie Kennedy", "Diane Sawyer"],
  "Classic": ["Grace Kelly", "Naomi Watts"],
  "Soft Classic": ["Princess Diana", "Kim Basinger"],
  "Theatrical Romantic": ["Vivien Leigh", "Elizabeth Taylor"],
  "Romantic": ["Marilyn Monroe", "Ava Gardner"],
  "Flamboyant Gamine": ["Bette Midler", "Edith Piaf"],
  "Gamine": ["Audrey Hepburn", "Leslie Caron"],
  "Soft Gamine": ["Reese Witherspoon", "Winona Ryder"],
};

function Screen07({
  kibbe, overrides, setOverrides, onContinue,
}: {
  kibbe: KibbeResult;
  confirmed: Record<string, boolean>;
  setConfirmed: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  overrides: Record<string, string>;
  setOverrides: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onContinue: () => void;
}) {
  const [openRow, setOpenRow] = useState<KibbeFeatureKey | null>(null);
  const aiValues: Record<KibbeFeatureKey, string> = {
    bone: kibbe.features.boneStructure,
    flesh: kibbe.features.bodyFlesh,
    line: kibbe.features.verticalLine,
  };
  const currentValues: Record<KibbeFeatureKey, string> = {
    bone: overrides.bone ?? aiValues.bone,
    flesh: overrides.flesh ?? aiValues.flesh,
    line: overrides.line ?? aiValues.line,
  };
  const keys: KibbeFeatureKey[] = ["bone", "flesh", "line"];
  const tr = useT();
  return (
    <div className="screen dark">
      <div className="eyebrow">{tr("s07.eyebrow")}</div>
      <h1 className="h1">{tr("s07.title")}</h1>
      <div style={{ marginTop: 20 }}>
        {keys.map((k) => (
          <KibbeReadingRow
            key={k}
            featureKey={k}
            value={currentValues[k]}
            aiValue={aiValues[k]}
            open={openRow === k}
            onToggleOpen={() => setOpenRow((cur) => (cur === k ? null : k))}
            onPick={(v) => {
              setOverrides((o) => ({ ...o, [k]: v }));
              setOpenRow(null);
            }}
          />
        ))}
      </div>
      <div style={{ marginTop: "auto" }}>
        <button className="btn btn-primary-dark" onClick={onContinue}>
          {tr("s07.cta")}
        </button>
      </div>
    </div>
  );
}

function ConfBadge({ c }: { c: Confidence }) {
  const t = useT();
  const map = { clear: "badge-clear", borderline: "badge-borderline", unclear: "badge-unclear" } as const;
  return <span className={`badge ${map[c]}`}>{t(`conf.${c}`)}</span>;
}


const SEASON_PALETTES: Record<string, string[]> = {
  "Bright Spring": ["#FF6B6B", "#FF9F43", "#FFEAA7", "#00B894", "#0984E3", "#FD79A8"],
  "True Spring": ["#F0A500", "#E17055", "#FDCB6E", "#00B894", "#74B9FF", "#FD79A8"],
  "Light Spring": ["#FAB1A0", "#FFEAA7", "#81ECEC", "#74B9FF", "#A29BFE", "#FD79A8"],
  "Light Summer": ["#B2BEC3", "#DFE6E9", "#A29BFE", "#FD79A8", "#81ECEC", "#C9B8D8"],
  "True Summer": ["#8FA3B1", "#B8A9C9", "#C4A4B0", "#9AABB8", "#B5C4CC", "#A896A8"],
  "Soft Summer": ["#A89BAE", "#B8A9A9", "#9BA8A8", "#C4B8C0", "#8A9BAA", "#B0A8B8"],
  "Soft Autumn": ["#B87333", "#C4956A", "#8B6914", "#A0785A", "#6B4226", "#D4A76A"],
  "True Autumn": ["#8B4513", "#CD853F", "#556B2F", "#8B7355", "#A0522D", "#BDB76B"],
  "Deep Autumn": ["#5C3317", "#8B4513", "#2F4F2F", "#6B3A2A", "#4A3728", "#8B7355"],
  "True Winter": ["#1A1A2E", "#C41E3A", "#2E4057", "#8B0000", "#1C7C54", "#CCCCCC"],
  "Bright Winter": ["#FF0066", "#0047AB", "#FF3300", "#00CED1", "#7B2FBE", "#FFFFFF"],
  "Deep Winter": ["#1A0A2E", "#8B0000", "#003153", "#4A0080", "#1C3A1C", "#888888"],
};

// Extended palettes used by the "What does it mean" → "Your best colours" grid.
// ~20–24 colours per season covering neutrals, hero shades and supporting tones.
const EXTENDED_SEASON_PALETTES: Record<string, string[]> = {
  "Bright Spring": ["#FFFFFF","#FFF4B8","#FFD447","#FFA630","#FF6B6B","#E63946","#FF3D8B","#D6336C","#7B2FBE","#3D5AFE","#1FA2FF","#00C2A8","#1FBF63","#A6E22E","#FFB347","#FF8C42","#F4A261","#2B2D42","#5B5F97","#C8D6E5","#EAEAEA","#000000"],
  "True Spring": ["#FFF8E7","#FFE082","#F0A500","#E17055","#D9534F","#FF7043","#F4A261","#E76F51","#74B9FF","#0984E3","#00B894","#55A630","#9CCC65","#FFCC80","#FFB300","#C9A227","#A0522D","#6D4C41","#3E2723","#F5F5DC","#D7CCC8","#000000"],
  "Light Spring": ["#FFFFFF","#FFF1E6","#FFE5D9","#FFD6A5","#FFC8A2","#FFB5A7","#FFADAD","#FFD6E0","#FFC8DD","#CDB4DB","#A0C4FF","#9BF6FF","#CAFFBF","#FDFFB6","#FFCBA4","#F9E2AE","#E4C1F9","#B5EAD7","#C7CEEA","#E8E8E8","#BFBFBF","#1F2937"],
  "Light Summer": ["#FFFFFF","#F3F3F4","#DFE6E9","#C9D6DF","#B2BEC3","#A4B0BE","#A29BFE","#C8B6FF","#FD79A8","#FFB6C1","#FFC8DD","#E0BBE4","#C9B8D8","#B8DCE0","#81ECEC","#A0E7E5","#B4F8C8","#CDEAC0","#D8E2DC","#8B9DAF","#5D6D7E","#1B2A3A"],
  "True Summer": ["#FFFFFF","#F5F5F5","#E0E1E6","#C0C5CE","#8FA3B1","#7A8FA1","#9AABB8","#B5C4CC","#B8A9C9","#A896A8","#C4A4B0","#B98EA7","#7F8FA6","#5B6E7F","#3A506B","#2E4057","#6D4C5C","#9A6F8E","#D9C2D5","#E4D5E0","#4B4B4B","#1A1A2E"],
  "Soft Summer": ["#F4F1ED","#E8E1D9","#D7CFC4","#C4B8C0","#B8A9A9","#A89BAE","#9BA8A8","#8A9BAA","#7C8C99","#6E7B8B","#5C6B73","#9D8189","#B5838D","#A78A7F","#C39EA0","#D5BDAF","#8F8389","#6D6875","#4F4A55","#3A3845","#222222","#FAF9F6"],
  "Soft Autumn": ["#FAF3E7","#EAD7B7","#D4A76A","#C4956A","#B87333","#A0785A","#8B6914","#6B4226","#5C4033","#8F6F4E","#A98561","#C8A878","#D9B382","#A39171","#6E7D52","#8B9A46","#B5B07F","#7A6F4E","#3E2C1C","#2A1F14","#EFE5D0","#1A140C"],
  "True Autumn": ["#F5EBD7","#E8C39E","#CD853F","#B87333","#8B4513","#A0522D","#6B3A2A","#5C3317","#3E2723","#8B7355","#BDB76B","#A8A23E","#6B7A2B","#556B2F","#4B5320","#2F4F2F","#D2691E","#A0421C","#7F3F1A","#4A3728","#1F1B16","#FFFDF6"],
  "Deep Autumn": ["#F0E2C8","#C9A27A","#A0522D","#8B4513","#6B3A2A","#5C3317","#3E2723","#2B1810","#1A0F08","#8B7355","#6B5B45","#4A3728","#2F4F2F","#1C3A1C","#0D1F0D","#8B0000","#6B0000","#4A0303","#2E4057","#1A2B3C","#888888","#FAF7F0"],
  "True Winter": ["#FFFFFF","#F8F8F8","#CCCCCC","#888888","#3A3A3A","#1A1A2E","#000000","#C41E3A","#8B0000","#A60018","#2E4057","#003153","#0047AB","#1C7C54","#0F5132","#7B2FBE","#4A148C","#FF1493","#E91E63","#00BFFF","#FFD700","#F0E68C"],
  "Bright Winter": ["#FFFFFF","#F5F5F5","#000000","#1A1A1A","#FF0066","#E91E63","#FF3300","#D32F2F","#0047AB","#1976D2","#00CED1","#00BCD4","#7B2FBE","#9C27B0","#00C853","#1FA84F","#FFEB3B","#FFD600","#FF6F00","#FF9100","#9E9E9E","#2C2C2C"],
  "Deep Winter": ["#FAFAFA","#CFCFCF","#888888","#3A3A3A","#1A0A2E","#0D0D0D","#000000","#8B0000","#5C0000","#3A0808","#003153","#001F3F","#4A0080","#2C0048","#1C3A1C","#0F2A0F","#6B0F4F","#4A0030","#C0392B","#B30059","#2B2D42","#E5E5E5"],
};

function extendedPaletteForSeason(name: string | null | undefined): string[] {
  const normalised = normaliseSeason(name);
  const canonical = SEASON_ALIASES[normalised] ?? normalised;
  return EXTENDED_SEASON_PALETTES[canonical] ?? SEASON_PALETTES[canonical] ?? [];
}

// Build a "shared" palette for borderline results — interleave both season
// palettes and dedupe perceptually-close hexes so the user sees colours that
// work across both. No subtype decision required.
function sharedPalette(a: string[], b: string[], targetMin = 18): string[] {
  const dist = (h1: string, h2: string) => {
    const p = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const [r1, g1, b1] = p(h1); const [r2, g2, b2] = p(h2);
    return Math.sqrt((r1-r2)**2 + (g1-g2)**2 + (b1-b2)**2);
  };
  const NEAR = 28; // perceptually similar
  const overlap: string[] = [];
  const used = new Set<string>();
  for (const c of a) {
    const match = b.find((x) => dist(c, x) <= NEAR);
    if (match && !used.has(c)) { overlap.push(c); used.add(c); }
  }
  // Top up with broader picks if overlap is thin: interleaved, dedupe near-duplicates.
  const fill = [...a, ...b];
  for (const c of fill) {
    if (overlap.length >= targetMin) break;
    if (overlap.some((x) => dist(x, c) <= 10)) continue;
    overlap.push(c);
  }
  return overlap;
}

const SEASON_ALIASES: Record<string, string> = {
  "Warm Spring": "True Spring",
  "Cool Summer": "True Summer",
  "Warm Autumn": "True Autumn",
  "Cool Winter": "True Winter",
  "Dark Autumn": "Deep Autumn",
  "Dark Winter": "Deep Winter",
  "Dark Spring": "Deep Spring",
};

function normaliseSeason(raw: string | null | undefined): string {
  if (!raw) return "";

  return raw
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function paletteForSeason(name: string | null | undefined, fallback: string[] = [], context = "palette"): string[] {
  const normalised = normaliseSeason(name);
  const canonical = SEASON_ALIASES[normalised] ?? normalised;
  const palette = SEASON_PALETTES[canonical];

  if (palette) return palette;

  if (normalised) {
    console.warn(`[season-palette] Unknown season \"${name}\" (normalised: \"${normalised}\") in ${context} — falling back to API palette`);
  }

  return fallback;
}

function lightestHex(hexes: string[]): string {
  const sum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255);
  };
  return hexes.reduce((a, b) => (sum(a) > sum(b) ? a : b));
}

function abbrSeason(name: string): string {
  if (!name) return "";
  return name
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 3);
}

function PaletteRow({
  label,
  colours,
  size,
  gap,
  opacity = 1,
}: {
  label: string;
  colours: string[];
  size: number;
  gap: number;
  opacity?: number;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", width: 18, flexShrink: 0 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "nowrap", gap, opacity }}>
        {colours.map((c, i) => (
          <div
            key={`${label}-${i}-${c}`}
            style={{ width: size, height: size, background: c, border: "1px solid rgba(0,0,0,0.1)", flexShrink: 0 }}
          />
        ))}
      </div>
    </div>
  );
}

function paletteSectionsForSeason(name: string | null | undefined, fallback?: StyleMeaning["palette"]): StyleMeaning["palette"] {
  const colours = paletteForSeason(name, fallback ? [...fallback.hero, ...fallback.neutrals].slice(0, 6) : [], "style-meaning");

  if (colours.length >= 6) {
    return {
      hero: colours.slice(0, 3),
      neutrals: colours.slice(3, 6),
      avoid: fallback?.avoid ?? [],
    };
  }

  return fallback ?? { hero: [], neutrals: [], avoid: [] };
}



function KeywordPills({ items, dark }: { items: string[]; dark?: boolean }) {
  return (
    <div style={{ marginTop: 12, display: "flex", gap: 4, flexWrap: "nowrap", overflow: "hidden" }}>
      {items.slice(0, 2).map((k) => (
        <span
          key={k}
          style={{
            display: "inline-block",
            padding: "3px 6px",
            borderRadius: 0,
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            fontWeight: 700,
            background: "transparent",
            border: `1px solid ${dark ? "#333" : "#ddd"}`,
            color: dark ? "var(--color-primary)" : "#333",
            whiteSpace: "nowrap",
          }}
        >
          {k}
        </span>
      ))}
    </div>
  );
}

function fallbackDesc(primary: string | undefined | null, secondary: string | undefined | null, kind: "kibbe" | "colour") {
  const clean = (v: string | undefined | null) => {
    const s = (v ?? "").trim();
    if (!s || s === "—") return "";
    return s;
  };
  return (
    clean(primary) ||
    clean(secondary) ||
    (kind === "kibbe"
      ? "A distinct body type with its own ideal silhouette and proportions."
      : "A colour season with a specific palette that works in harmony with your natural colouring.")
  );
}

function ScreenMeaningLoading({
  hasMeaning,
  loading,
  error = null,
  onRetry,
  onSkip,
  onContinue,
}: {
  hasMeaning: boolean;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSkip?: () => void;
  onContinue: () => void;
}) {
  const tML = useT();
  const [elapsed, setElapsed] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (hasMeaning) {
      const t = setTimeout(onContinue, 250);
      return () => clearTimeout(t);
    }
  }, [hasMeaning, onContinue]);
  // 15-second timeout — show error state if API Call 3 hasn't resolved
  useEffect(() => {
    if (hasMeaning || error) return;
    const t = setTimeout(() => setTimedOut(true), 15000);
    return () => clearTimeout(t);
  }, [hasMeaning, error]);
  // Reset timeout flag when a new retry kicks off
  useEffect(() => {
    if (loading) setTimedOut(false);
  }, [loading]);

  const showError = !!error || (timedOut && !hasMeaning && !loading);

  const steps = [
    { label: tML("s08load.step1"), status: "done" as const },
    { label: tML("s08load.step2"), status: "done" as const },
    {
      label: tML("s08load.step3"),
      status: hasMeaning ? ("done" as const) : showError ? ("error" as const) : ("active" as const),
    },
  ];

  return (
    <div style={{ background: "#0D0D0D", color: "#F0F0EB", minHeight: "100vh", padding: 24, display: "flex", flexDirection: "column" }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#C8E600", textTransform: "uppercase", letterSpacing: "0.12em" }}>
        {tML("s08load.eyebrow")}
      </div>
      <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 20, color: "#F0F0EB", letterSpacing: "-0.03em", margin: "10px 0 24px" }}>
        {showError ? tML("s08load.title.err") : tML("s08load.title.ok")}
      </h1>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {steps.map((s) => (
          <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: 999,
                background: s.status === "done" ? "#C8E600" : s.status === "error" ? "#FFC107" : "transparent",
                border: s.status === "active" ? "2px solid #C8E600" : "none",
                animation: s.status === "active" ? "pulse 1.2s ease-in-out infinite" : undefined,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 13,
                color: s.status === "done" ? "#888" : s.status === "error" ? "#FFC107" : "#F0F0EB",
                textDecoration: s.status === "done" ? "line-through" : "none",
              }}
            >
              {s.label}
            </span>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 24, fontFamily: "var(--font-mono)", fontSize: 11, color: "#444", letterSpacing: "0.1em", textTransform: "uppercase" }}>
        {tML("s08load.elapsed").replace("{n}", String(elapsed))}
      </div>

      {showError && (
        <div style={{ marginTop: 32, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "12px 14px", background: "#1A1A1A", borderLeft: "2px solid #FFC107" }}>
            <span style={{ color: "#FFC107", fontSize: 16, lineHeight: 1, marginTop: 1 }}>⚠</span>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 12, color: "#F0F0EB", lineHeight: 1.5 }}>
              {tML("s08load.errBody")}
            </div>
          </div>
          <button
            onClick={() => onRetry?.()}
            style={{
              background: "#C8E600", color: "#0D0D0D", border: "none", padding: "14px 16px",
              fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em",
              textTransform: "uppercase", cursor: "pointer",
            }}
          >
            {tML("s08load.retry")}
          </button>
          <button
            onClick={() => onSkip?.()}
            style={{
              background: "transparent", color: "#F0F0EB", border: "1px solid #333", padding: "14px 16px",
              fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em",
              textTransform: "uppercase", cursor: "pointer",
            }}
          >
            {tML("s08load.skip")}
          </button>
        </div>
      )}
    </div>
  );
}



function getSeasonFamily(subtype: string): string {
  const s = (subtype || "").trim();
  const spring = ["True Spring", "Warm Spring", "Light Spring", "Bright Spring", "Clear Spring"];
  const summer = ["True Summer", "Cool Summer", "Light Summer", "Soft Summer"];
  const autumn = ["True Autumn", "Warm Autumn", "Soft Autumn", "Deep Autumn"];
  const winter = ["True Winter", "Cool Winter", "Deep Winter", "Bright Winter", "Clear Winter"];
  if (spring.includes(s)) return "Spring";
  if (summer.includes(s)) return "Summer";
  if (autumn.includes(s)) return "Autumn";
  if (winter.includes(s)) return "Winter";
  if (/spring/i.test(s)) return "Spring";
  if (/summer/i.test(s)) return "Summer";
  if (/autumn|fall/i.test(s)) return "Autumn";
  if (/winter/i.test(s)) return "Winter";
  return s;
}

function getKibbeFamily(subtype: string): string {
  const s = (subtype || "").trim();
  const dramatic = ["Dramatic", "Soft Dramatic"];
  const natural = ["Natural", "Soft Natural", "Flamboyant Natural"];
  const classic = ["Classic", "Soft Classic", "Dramatic Classic"];
  const gamine = ["Gamine", "Soft Gamine", "Flamboyant Gamine"];
  const romantic = ["Romantic", "Theatrical Romantic"];
  if (dramatic.includes(s)) return "Dramatic";
  if (natural.includes(s)) return "Natural";
  if (classic.includes(s)) return "Classic";
  if (gamine.includes(s)) return "Gamine";
  if (romantic.includes(s)) return "Romantic";
  if (/dramatic/i.test(s)) return "Dramatic";
  if (/natural/i.test(s)) return "Natural";
  if (/classic/i.test(s)) return "Classic";
  if (/gamine/i.test(s)) return "Gamine";
  if (/romantic/i.test(s)) return "Romantic";
  return s;
}

function Screen08({
  colour,
  kibbe,
  meaning,
  loading,
  onContinue,
  hideCta = false,
  drapingChoice = null,
  aiDrapingChoice = null,
  meaningError = null,
  onRetryMeaning,
}: {
  colour: ColourResult;
  kibbe: KibbeResult;
  meaning: StyleMeaning | null;
  loading: boolean;
  onContinue: () => void;
  hideCta?: boolean;
  drapingChoice?: SeasonFamily | null;
  aiDrapingChoice?: SeasonFamily | null;
  meaningError?: string | null;
  onRetryMeaning?: () => void;
}) {
  const t = useT();
  // Guard: never render partial / intermediate results. If the style meaning
  // hasn't loaded yet (or failed), show the unified loading screen instead.
  const resultsReady = !!(
    colour?.season &&
    colour?.confidence &&
    kibbe?.type &&
    kibbe?.confidence &&
    meaning?.headline &&
    meaning?.wearMore?.length &&
    meaning?.avoid?.length
  );
  if (!hideCta && !resultsReady) {
    return (
      <ScreenMeaningLoading
        hasMeaning={!!meaning}
        loading={loading}
        error={meaningError}
        onRetry={onRetryMeaning}
        onSkip={onContinue}
        onContinue={() => { /* parent re-renders when meaning arrives */ }}
      />
    );
  }
  // Read colour result directly from `colour` state (set by Call 2 / Call 2b).
  // Do NOT fall through to meaning.finalSeason — Call 3 can return a different
  // season and would silently overwrite the authoritative Call 2 result.
  const primarySeason = normaliseSeason(colour.season);
  const alternateSeason = normaliseSeason(colour.alternateSeason);

  const bothUnclear = colour.confidence === "unclear" && kibbe.confidence === "unclear";

  if (typeof window !== "undefined") {
    // eslint-disable-next-line no-console
    console.log("[Screen08-render] confirmedSeason:", primarySeason, "alternateSeason:", alternateSeason, "confidence:", colour.confidence, "meaning.finalSeason:", meaning?.finalSeason);
    // eslint-disable-next-line no-console
    console.log("[Screen08] confidence", { colourConfidence: colour.confidence, kibbeConfidence: kibbe.confidence });
  }

  const kibbeFamily =
    kibbe.confidence === "unclear"
      ? null
      : (() => {
          const famA = getKibbeFamily(kibbe.type);
          if (kibbe.confidence === "borderline" && kibbe.alternateType) {
            const famB = getKibbeFamily(kibbe.alternateType);
            return famA === famB ? famA : `${famA} / ${famB}`;
          }
          return famA;
        })();

  const seasonFamily =
    colour.confidence === "unclear"
      ? null
      : (() => {
          const seasonA = primarySeason || colour.season;
          const seasonB = alternateSeason || colour.alternateSeason || "";
          const famA = getSeasonFamily(seasonA);
          if (
            colour.confidence === "borderline" &&
            seasonB &&
            normaliseSeason(seasonB) !== normaliseSeason(seasonA)
          ) {
            const famB = getSeasonFamily(seasonB);
            return famA === famB ? famA : `${famA} / ${famB}`;
          }
          return famA;
        })();

  const profileName =
    kibbeFamily && seasonFamily
      ? `${kibbeFamily} ${seasonFamily}`
      : kibbeFamily || seasonFamily || "Your profile";

  const overallConfidence: Confidence =
    colour.confidence === "unclear" || kibbe.confidence === "unclear"
      ? "unclear"
      : colour.confidence === "borderline" || kibbe.confidence === "borderline"
        ? "borderline"
        : "clear";

  const rawDescriptor = meaning?.narrative || meaning?.headline || "";
  const descriptor = rawDescriptor.split(".")[0].trim().slice(0, 80);

  const orConnector = t("connector.or", "or");
  const kibbeDetailValue =
    kibbe.confidence === "unclear"
      ? t("s08.unclear", "Unclear")
      : kibbe.confidence === "borderline" && kibbe.alternateType
        ? `${getKibbeFamily(kibbe.type)} ${orConnector} ${getKibbeFamily(kibbe.alternateType)}`
        : getKibbeFamily(kibbe.type);

  const colourDetailValue =
    colour.confidence === "unclear"
      ? t("s08.unclear", "Unclear")
      : colour.confidence === "borderline" && (alternateSeason || colour.alternateSeason)
        ? `${primarySeason || colour.season} ${orConnector} ${alternateSeason || colour.alternateSeason}`
        : primarySeason || colour.season;

  const paletteDots = paletteForSeason(
    primarySeason || colour.season,
    colour.palette || [],
  ).slice(0, 4);

  const borderlineNote =
    overallConfidence === "borderline"
      ? colour.confidence === "borderline" && kibbe.confidence === "borderline"
        ? t("s08.borderlineBoth")
        : colour.confidence === "borderline"
          ? t("s08.borderlineColour")
          : t("s08.borderlineKibbe")
      : null;

  const confLabel = overallConfidence.toUpperCase();
  const confColor =
    overallConfidence === "clear" ? "#C8E600" : overallConfidence === "borderline" ? "#FFC107" : "#888";

  return (
    <div
      className="screen"
      style={{
        padding: 0,
        minHeight: hideCta ? undefined : "100vh",
        display: "flex",
        flexDirection: "column",
        background: "var(--color-cream)",
      }}
    >
      {!hideCta && (
        <div style={{ padding: "18px 20px 0", background: "var(--color-cream)" }}>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 9,
              fontWeight: 500,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#888",
            }}
          >
            Your style profile
          </div>
        </div>
      )}
      <div
        style={{
          margin: "12px 16px 0",
          background: "var(--color-dark)",
          padding: "22px 20px 20px",
        }}
      >
        <div
          className="serif-italic"
          style={{
            fontSize: profileName.length > 20 ? 26 : 32,
            lineHeight: 1.1,
            color: "var(--color-cream)",
          }}
        >
          {profileName}
        </div>
        <div style={{ marginTop: 10 }}>
          <ConfBadge c={overallConfidence} />
        </div>
        {descriptor && (
          <div
            style={{
              marginTop: 14,
              fontSize: 12,
              color: "#777",
              lineHeight: 1.55,
              fontWeight: 400,
              borderTop: "1px solid #1c1c1c",
              paddingTop: 14,
            }}
          >
            {descriptor}
          </div>
        )}
      </div>
      {borderlineNote && (
        <div
          style={{
            margin: "0 16px",
            padding: "8px 12px",
            background: "#fff8e1",
            borderLeft: "2px solid #ffc107",
            fontSize: 10,
            color: "#5a4400",
            lineHeight: 1.55,
            fontFamily: "var(--font-main)",
          }}
        >
          {borderlineNote}
        </div>
      )}
      <div
        style={{
          margin: "0 16px",
          borderLeft: "1px solid #e4e4de",
          borderRight: "1px solid #e4e4de",
          background: "#fff",
        }}
      >
        <div
          style={{
            padding: "11px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid #f2f2ed",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 8,
                fontWeight: 500,
                letterSpacing: "0.13em",
                textTransform: "uppercase",
                color: "#aaa",
                marginBottom: 3,
              }}
            >
              {t("s08.kibbeFamily")}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: "#0d0d0d",
                letterSpacing: "-0.01em",
              }}
            >
              {kibbeDetailValue}
            </div>
            {kibbe.confidence === "borderline" && (
              <div style={{ fontSize: 9, color: "#bbb", marginTop: 2 }}>
                {t("s08.borderline")}
              </div>
            )}
          </div>
        </div>
        <div
          style={{
            padding: "11px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 8,
                fontWeight: 500,
                letterSpacing: "0.13em",
                textTransform: "uppercase",
                color: "#aaa",
                marginBottom: 3,
              }}
            >
              {t("s08.colourSeason")}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: "#0d0d0d",
                letterSpacing: "-0.01em",
              }}
            >
              {colourDetailValue}
            </div>
            {colour.confidence === "borderline" && (
              <div style={{ fontSize: 9, color: "#bbb", marginTop: 2 }}>
                {t("s08.borderline")}
              </div>
            )}
          </div>
          {paletteDots.length > 0 && (
            <div
              style={{
                display: "flex",
                gap: 4,
                alignItems: "center",
                flexShrink: 0,
              }}
            >
              {paletteDots.map((hex, i) => (
                <div
                  key={i}
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: hex,
                    border: "1px solid rgba(0,0,0,0.07)",
                    flexShrink: 0,
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <div style={{ flex: 1 }} />
      {!hideCta && (
        <div
          style={{
            padding: "14px 16px 24px",
            background: "var(--color-cream)",
          }}
        >
          <button
            className={`btn ${meaning ? "btn-primary-dark" : "btn-disabled"}`}
            disabled={!meaning}
            onClick={onContinue}
          >
            {meaning ? useT()("s08.cta") : useT()("s08.analysing")}
          </button>
          {meaning && (
            <div
              style={{
                marginTop: 7,
                textAlign: "center",
                fontFamily: "var(--font-mono)",
                fontSize: 9,
                color: "#aaa",
                letterSpacing: "0.04em",
              }}
            >
              exact subtype · full palette · what to wear
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Screen09({ meaning, kibbe, colour, onContinue, hideCta = false }: { meaning: StyleMeaning; kibbe?: KibbeResult | null; colour?: ColourResult | null; onContinue: () => void; hideCta?: boolean }) {
  const t = useT();

  const typeName = kibbe?.type || meaning.finalType || "";
  const primarySanitized = typeName ? sanitizeKibbeMatch(typeName) : "";
  const primaryKnown = primarySanitized ? (KIBBE_KNOWN[primarySanitized] ?? []).slice(0, 2) : [];
  const altTypeName = kibbe?.confidence === "borderline" ? (kibbe?.alternateType || "") : "";
  const altSanitized = altTypeName ? sanitizeKibbeMatch(altTypeName) : "";
  const altKnown = altSanitized && altSanitized !== primarySanitized ? (KIBBE_KNOWN[altSanitized] ?? []).slice(0, 2) : [];
  const referenceGroups: Array<{ label: string; names: string[] }> = [];
  if (primaryKnown.length) referenceGroups.push({ label: primarySanitized, names: primaryKnown });
  if (altKnown.length) referenceGroups.push({ label: altSanitized, names: altKnown });
  const hasReferences = referenceGroups.length > 0;

  // Truncate narrative to max 2 sentences
  const rawMeans = (meaning.narrative || meaning.kibbeDescription || meaning.headline || "").trim();
  const sentenceMatches = rawMeans.match(/[^.!?]+[.!?]+/g);
  const whatThisMeans = (sentenceMatches ? sentenceMatches.slice(0, 2).join(" ") : rawMeans).trim();

  const headline = (typeName || meaning.headline || "").trim();
  void headline;

  const sil = meaning.silhouette || { lines: "", fabrics: "", avoid: "" };
  const silRows: Array<[string, string]> = ([
    [t("s09.lines"), sil.lines],
    [t("s09.fabrics"), sil.fabrics],
    [t("s09.avoid"), sil.avoid],
  ] as Array<[string, string]>).filter(([, v]) => !!v);


  // Read confidence directly from API state (single source of truth, same as Screen 08)
  const kibbeState: "clear" | "borderline" | "unclear" = (kibbe?.confidence as "clear" | "borderline" | "unclear") || "clear";
  const colourState: "clear" | "borderline" | "unclear" = (colour?.confidence as "clear" | "borderline" | "unclear") || "clear";

  const kibbeSubtype = kibbe?.type || "";
  // Read colour from the same single source of truth as Screen 08 (colour state — Call 2 / Call 2b).
  // Do NOT prefer meaning.finalSeason here — Call 3 can return a different season and cause divergence.
  const colourSubtype = normaliseSeason(colour?.season || "") || colour?.season || "";

  const colourAltName = colour?.alternateSeason ? (normaliseSeason(colour.alternateSeason) || colour.alternateSeason) : "";
  const kibbeAltName = kibbe?.alternateType || "";

  const isKibbeBorderline = kibbeState === "borderline" && !!kibbeAltName && kibbeAltName !== kibbeSubtype;
  const isColourBorderlineHeader = colourState === "borderline" && !!colourAltName && normaliseSeason(colourAltName) !== normaliseSeason(colourSubtype);

  if (typeof window !== "undefined") {
    // eslint-disable-next-line no-console
    console.log("[Screen09-source] season:", colourSubtype, "alternate:", colourAltName);
    // eslint-disable-next-line no-console
    console.log("[Screen09-source] kibbe:", kibbeSubtype, "alternate:", kibbeAltName);
    // eslint-disable-next-line no-console
    console.log("[Screen09] confidence", { colourConfidence: colour?.confidence, kibbeConfidence: kibbe?.confidence });
  }

  // Unified badge/label colour by confidence. Apply per-domain (kibbe vs colour) — never mix.
  const confidenceHex = (c: "clear" | "borderline" | "unclear") =>
    c === "clear" ? "#C8E600" : c === "borderline" ? "#FFC107" : "#888";
  const kibbeBorderHex = confidenceHex(kibbeState);
  const colourBorderHex = confidenceHex(colourState);
  const colourLabelColor = colourBorderHex;
  const kibbeLabelColor = kibbeBorderHex;
  const stateLabel = (s: string) => t(`conf.${s}`, s).toUpperCase();

  return (
    <div className="screen" style={{ padding: 0, background: "#fff" }}>
      <div style={{ background: "#0D0D0D", color: "#F0F0EB", padding: 16 }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 8, textTransform: "uppercase", letterSpacing: "0.14em", color: "#C8E600", marginBottom: 12 }}>
          {t("s09.fullResult")}
        </div>

        <div style={{ borderLeft: `3px solid ${kibbeBorderHex}`, paddingLeft: 10, marginBottom: 12 }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 8, textTransform: "uppercase", letterSpacing: "0.1em", color: kibbeLabelColor }}>
            {t("s09.kibbeLabel")} · {stateLabel(kibbeState)}
          </div>
          <div className="serif-italic" style={{ fontSize: 20, lineHeight: 1.1, color: "#F0F0EB", marginTop: 4, display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 6 }}>
            {kibbeState === "unclear" ? (
              <span>—</span>
            ) : isKibbeBorderline ? (
              <>
                <span>{kibbeSubtype}</span>
                <span style={{ fontSize: 13, color: "#888", fontStyle: "normal" }}>{t("s09.or")}</span>
                <span>{kibbeAltName}</span>
              </>
            ) : (
              <span>{kibbeSubtype}</span>
            )}

          </div>
          {kibbeState === "unclear" ? (
            <div style={{ marginTop: 6, fontSize: 11, color: "#888", lineHeight: 1.4 }}>
              {t("s09.kibbe.unclear")}
            </div>
          ) : (kibbe?.photoQuality && kibbe.photoQuality.overall !== "good") ? (
            <div style={{ marginTop: 6, fontSize: 11, color: "#C8E600", lineHeight: 1.4 }}>
              {t("s09.kibbe.cautious")}
            </div>
          ) : null}
        </div>
        <div style={{ borderLeft: `3px solid ${colourBorderHex}`, paddingLeft: 10 }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 8, textTransform: "uppercase", letterSpacing: "0.1em", color: colourLabelColor }}>
            {t("s09.colourLabel")} · {stateLabel(colourState)}
          </div>
          <div className="serif-italic" style={{ fontSize: 18, lineHeight: 1.2, color: "#F0F0EB", marginTop: 4, display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 6 }}>
            {colourState === "unclear" ? (
              <span>—</span>
            ) : isColourBorderlineHeader ? (
              <>
                <span>{colourSubtype}</span>
                <span style={{ fontSize: 13, color: "#888", fontStyle: "normal" }}>{t("s09.or")}</span>
                <span>{colourAltName}</span>
              </>
            ) : (
              <span>{colourSubtype}</span>
            )}
          </div>
          {colourState === "unclear" ? (
            <div style={{ marginTop: 6, fontSize: 11, color: "#888", lineHeight: 1.4 }}>
              {t("s09.colour.unclear")}
            </div>
          ) : (colour?.photoQuality && colour.photoQuality.overall !== "good") ? (
            <div style={{ marginTop: 6, fontSize: 11, color: "#C8E600", lineHeight: 1.4 }}>
              {t("s09.colour.borderlineNote")}
            </div>
          ) : null}
        </div>

      </div>



      {(() => {
        const isColourBorderline = colourState === "borderline" && !!colourAltName && normaliseSeason(colourAltName) !== normaliseSeason(colourSubtype);
        const paletteA = extendedPaletteForSeason(colourSubtype);
        const paletteB = isColourBorderline ? extendedPaletteForSeason(colourAltName) : [];
        const colours = isColourBorderline ? sharedPalette(paletteA, paletteB, 20) : paletteA;
        if (!colours.length) return null;

        const subtitle = isColourBorderline
          ? t("s09.sharedBetween").replace("{a}", colourSubtype).replace("{b}", colourAltName)
          : colourSubtype;

        const photoNote = colour?.photoQuality && colour.photoQuality.overall !== "good"
          ? t("s09.colour.borderlineNote")
          : null;

        return (
          <div style={{ padding: "20px 22px 18px", borderBottom: "0.5px solid #E8E8E2" }}>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#0D0D0D", textTransform: "uppercase", letterSpacing: "0.12em", fontWeight: 700 }}>
              {t("s09.bestColours")}
            </div>

            <div style={{ marginTop: 4, fontFamily: "var(--font-main)", fontSize: 12, color: "#888" }}>
              {subtitle}
            </div>
            {photoNote && (
              <div style={{ marginTop: 6, fontFamily: "var(--font-main)", fontSize: 11, color: "#9A8800", lineHeight: 1.4 }}>
                {photoNote}
              </div>
            )}
            <div
              style={{
                marginTop: 14,
                display: "grid",
                gridTemplateColumns: "repeat(6, 1fr)",
                gap: 8,
              }}
            >
              {colours.slice(0, 24).map((c, i) => (
                <span
                  key={`${c}-${i}`}
                  title={c}
                  style={{
                    aspectRatio: "1 / 1",
                    width: "100%",
                    background: c,
                    border: "1px solid rgba(0,0,0,0.06)",
                    borderRadius: 4,
                    display: "block",
                  }}
                />
              ))}
            </div>
          </div>
        );
      })()}

      {whatThisMeans && (
        <div style={{ padding: "20px 22px 8px" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", textTransform: "uppercase", letterSpacing: "0.1em" }}>{t("s09.whatThisMeans")}</div>
          <div style={{ marginTop: 10, fontFamily: "var(--font-main)", fontSize: 13, color: "#0D0D0D", lineHeight: 1.5 }}>
            {whatThisMeans}
          </div>
        </div>
      )}

      {silRows.length > 0 && (
        <>
          <div style={{ height: 1, background: "#E8E8E2", margin: "16px 22px" }} />
          <div style={{ padding: "0 22px", display: "flex", flexDirection: "column", gap: 6 }}>
            {silRows.map(([label, value]) => (
              <div key={label} style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 8, color: "#888", textTransform: "uppercase", letterSpacing: "0.1em", width: 56, flexShrink: 0 }}>{label}</span>
                <span style={{ fontFamily: "var(--font-main)", fontSize: 12, color: "#0D0D0D" }}>{value}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div style={{ height: 1, background: "#E8E8E2", margin: "16px 22px" }} />

      <div style={{ padding: "0 22px" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#3A5200", textTransform: "uppercase", letterSpacing: "0.1em" }}>{t("s09.wearMore")}</div>
        <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
          {meaning.wearMore.slice(0, 3).map((w, i) => (
            <span key={i} style={{ background: "#F0F9D0", color: "#3A5200", fontFamily: "var(--font-main)", fontSize: 12, padding: "5px 10px", borderRadius: 999, lineHeight: 1.3 }}>{w}</span>
          ))}
        </div>

        <div style={{ marginTop: 14, fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", textTransform: "uppercase", letterSpacing: "0.1em" }}>{t("s09.avoid")}</div>
        <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
          {meaning.avoid.slice(0, 2).map((w, i) => (
            <span key={i} style={{ background: "#F5F5F5", color: "#888", fontFamily: "var(--font-main)", fontSize: 12, padding: "5px 10px", borderRadius: 999, lineHeight: 1.3 }}>{w}</span>
          ))}
        </div>
      </div>

      {hasReferences && (
        <>
          <div style={{ height: 1, background: "#E8E8E2", margin: "20px 22px 16px" }} />
          <div style={{ padding: "0 22px 16px" }}>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#888", textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 14 }}>{t("s09.styleReferences")}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {referenceGroups.map((group) => (
                <div key={group.label}>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#0D0D0D", textTransform: "uppercase", letterSpacing: "0.14em", marginBottom: 6 }}>{group.label}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {group.names.map((n) => (
                      <div key={n} style={{ fontFamily: "var(--font-main)", fontSize: 13, fontStyle: "italic", color: "#0D0D0D" }}>{n}</div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {!hideCta && (
        <div style={{ padding: 20 }}>
          <button className="btn btn-primary-light" onClick={onContinue}>{t("s09.continue")}</button>
        </div>
      )}
    </div>
  );
}


let lastResultsTab: "results" | "meaning" = "results";

function ScreenResults({
  colour,
  kibbe,
  meaning,
  meaningLoading,
  onStartAnalysis,
}: {
  colour: ColourResult | null;
  kibbe: KibbeResult | null;
  meaning: StyleMeaning | null;
  meaningLoading: boolean;
  onStartAnalysis: () => void;
}) {
  const t = useT();
  const [tab, setTabState] = useState<"results" | "meaning">(lastResultsTab);
  const setTab = (next: "results" | "meaning") => { lastResultsTab = next; setTabState(next); };


  if (!colour || !kibbe) {
    return (
      <div className="screen has-nav" style={{ display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24 }}>
        <div>
          <i className="ti ti-sparkles" style={{ color: "#D0D0CA", fontSize: 32 }} />
          <div style={{ color: "#888", fontSize: 13, marginTop: 12, marginBottom: 20 }}>
            {t("results.empty")}
          </div>
          <button className="btn btn-primary-dark" onClick={onStartAnalysis} style={{ maxWidth: 240, margin: "0 auto" }}>
            {t("results.startAnalysis")}
          </button>

        </div>
      </div>
    );
  }

  const tabBtn = (key: "results" | "meaning", label: string) => {
    const active = tab === key;
    return (
      <button
        key={key}
        onClick={() => setTab(key)}
        style={{
          flex: 1,
          padding: "14px 0",
          fontFamily: "var(--font-main)",
          fontSize: 13,
          fontWeight: active ? 700 : 400,
          color: active ? "#0D0D0D" : "#888",
          background: "#fff",
          borderBottom: active ? "2px solid #0D0D0D" : "2px solid transparent",
          marginBottom: -1,
        }}
      >
        {label}
      </button>
    );
  };

  return (
    <div style={{ background: "var(--color-cream)", minHeight: "100vh", paddingBottom: 84, display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "20px 20px 0", background: "#fff" }}>
        <div className="eyebrow" style={{ color: "var(--color-grey)" }}>{t("results.eyebrow")}</div>
      </div>
      <div style={{ display: "flex", background: "#fff", borderBottom: "1px solid #E8E8E2", marginTop: 12 }}>
        {tabBtn("results", t("results.tab.results"))}
        {tabBtn("meaning", t("results.tab.meaning"))}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {tab === "results" ? (
          <Screen08 colour={colour} kibbe={kibbe} meaning={meaning} loading={meaningLoading} onContinue={() => {}} hideCta />
        ) : meaning ? (
          <Screen09 meaning={meaning} kibbe={kibbe} colour={colour} onContinue={() => {}} hideCta />
        ) : (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#888", fontSize: 13 }}>
            {t("results.generating")}
          </div>
        )}

      </div>
    </div>
  );
}

function Screen10({ onContinue }: { onContinue: () => void }) {
  const t = useT();
  const rows = [t("s10.row.1"), t("s10.row.2"), t("s10.row.3"), t("s10.row.4")];
  return (
    <div className="screen" style={{ padding: 0, background: "#F0F0EB", color: "#0D0D0D", display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <div style={{ background: "#C8E600", padding: 20 }}>
        <div style={{
          fontFamily: "var(--font-mono)",
          fontSize: 10,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.14em",
          color: "#4A6600",
        }}>{t("s10.eyebrow")}</div>
        <div className="serif-italic" style={{ marginTop: 6, fontSize: 22, lineHeight: 1.2, color: "#0D0D0D" }}>
          {t("s10.quote")}
        </div>
        <hr style={{ border: 0, borderTop: "1px solid rgba(0,0,0,0.15)", margin: "12px 0" }} />
        <div style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 16, color: "#0D0D0D" }}>
          {t("s10.waiting")}
        </div>
      </div>
      <div style={{ padding: "0 16px", flex: 1, display: "flex", flexDirection: "column" }}>
        <div style={{ background: "#0D0D0D", padding: 16, margin: "0 0 16px", fontFamily: "var(--font-main)", fontSize: 14, color: "#F0F0EB", lineHeight: 1.65, borderRadius: 0 }}>
          {t("s10.intro")}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {rows.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: 12, marginBottom: 12, alignItems: "flex-start" }}>
              <span style={{ width: 6, height: 6, background: "#C8E600", flexShrink: 0, marginTop: 6 }} />
              <div style={{ fontFamily: "var(--font-main)", fontSize: 14, color: "#0D0D0D", lineHeight: 1.6 }}>{r}</div>
            </div>
          ))}
        </div>
        <div className="serif-italic" style={{ marginTop: "auto", padding: "16px 0", fontSize: 13, color: "#888" }}>
          {t("s10.footer")}
        </div>
      </div>
      <button
        onClick={onContinue}
        style={{
          display: "block",
          width: "calc(100% - 32px)",
          margin: "0 16px 16px",
          padding: 16,
          fontFamily: "var(--font-main)",
          fontWeight: 700,
          fontSize: 13,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: "#F0F0EB",
          background: "#0D0D0D",
          border: 0,
          borderRadius: 0,
          textAlign: "center",
          cursor: "pointer",
        }}
      >
        {t("s10.cta")}
      </button>
    </div>
  );
}

function stripLeadingColour(garmentType?: string, colour?: string): string {
  if (!garmentType) return "";
  let gt = garmentType.trim();
  const c = (colour || "").trim().toLowerCase();
  if (!c) return gt;
  const gtLower = gt.toLowerCase();
  if (gtLower.startsWith(c + " ")) {
    gt = gt.slice(c.length).trim();
  } else {
    const firstColourWord = c.split(/\s+/)[0];
    const gtWords = gt.split(/\s+/);
    if (gtWords[0]?.toLowerCase() === firstColourWord) {
      gt = gtWords.slice(1).join(" ");
    }
  }
  return gt.replace(/\s+/g, " ").trim();
}

function formatItemName(item: { colour?: string; garmentType?: string; category?: string }): string {
  const colour = (item.colour || "").trim();
  const gt = stripLeadingColour(item.garmentType, item.colour) || item.category || "";
  return `${colour} ${gt}`.replace(/\s+/g, " ").trim();
}

function displayGarmentType(item: { colour?: string; garmentType?: string }): string {
  return stripLeadingColour(item.garmentType, item.colour);
}

type ScoreTier = "high" | "mid" | "low" | "pending";
function scoreTier(score: number | undefined | null): ScoreTier {
  const s = score ?? 0;
  if (s >= 75) return "high";
  if (s >= 40) return "mid";
  return "low";
}
function toneToTier(tone: "match" | "adjacent" | "conflict"): ScoreTier {
  return tone === "match" ? "high" : tone === "adjacent" ? "mid" : "low";
}
function scoreTierColors(tier: ScoreTier): { bg: string; fg: string } {
  if (tier === "high") return { bg: "#E8F5D0", fg: "#3A6010" };
  if (tier === "mid") return { bg: "#FFF3C0", fg: "#7A5500" };
  if (tier === "pending") return { bg: "#F0F0F0", fg: "#BBBBBB" };
  return { bg: "#FFE8E8", fg: "#8B2020" };
}
function itemIsScoring(item: { scored?: boolean; paletteScore?: number }): boolean {
  return !item.scored && (!item.paletteScore || item.paletteScore === 0);
}
function ScoreIconBadge({ icon, tier, size = 24 }: { icon: string; tier: ScoreTier; size?: number }) {
  const { bg, fg } = scoreTierColors(tier);
  const iconSize = Math.round(size * 0.55);
  return (
    <span style={{ width: size, height: size, background: bg, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 0, flexShrink: 0 }}>
      <i className={`ti ${icon}`} style={{ fontSize: iconSize, color: fg }} />
    </span>
  );
}
function colourLabelFor(tier: ScoreTier, t?: (k: string, f?: string) => string): string {
  const key = tier === "high" ? "score.colour.high" : tier === "mid" ? "score.colour.mid" : "score.colour.low";
  const fallback = tier === "high" ? "your colour" : tier === "mid" ? "colour is neutral" : "fights your palette";
  return t ? t(key, fallback) : fallback;
}
function shapeLabelFor(tier: ScoreTier, t?: (k: string, f?: string) => string): string {
  const key = tier === "high" ? "score.shape.high" : tier === "mid" ? "score.shape.mid" : "score.shape.low";
  const fallback = tier === "high" ? "your shape" : tier === "mid" ? "shape is neutral" : "fights your type";
  return t ? t(key, fallback) : fallback;
}

function ItemDetailSheet({ item, userKibbeType, onClose, onDelete }: { item: WardrobeItem; userKibbeType?: string; onClose: () => void; onDelete?: () => void }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const tone = kibbeMatchTone(userKibbeType, item.kibbeMatch);
  const kibbeBadgeStyle =
    tone === "match" ? { background: "#f0f9d0", color: "#3a5200" }
    : tone === "adjacent" ? { background: "#fff3c0", color: "#7a5500" }
    : { background: "#f0f0ea", color: "#888" };
  const itemName = formatItemName(item);
  const gtLabel = displayGarmentType(item);
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 10000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 520, background: "#fff", borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, maxHeight: "90vh", overflowY: "auto", position: "relative" }}>
        <button onClick={onClose} aria-label={t("item.aria.close")} style={{ position: "absolute", top: 10, right: 12, width: 32, height: 32, fontSize: 22, color: "#555", background: "transparent" }}>×</button>
        <div style={{ background: item.colourHex || "#d8d8d4", aspectRatio: "3 / 4", maxHeight: 320, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", marginTop: 8 }}>
          {item.thumb && !item.imageFailed ? (
            <img src={item.thumb} alt={itemName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <i className={`ti ${(item.category || "").toLowerCase().includes("dress") ? "ti-dress" : "ti-shirt"}`} style={{ fontSize: 64, color: "#fff", opacity: 0.95 }} />
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14 }}>
          {item.colourHex && <span style={{ width: 12, height: 12, borderRadius: "50%", background: item.colourHex, border: "1px solid rgba(0,0,0,0.1)" }} />}
          <div style={{ fontWeight: 700, fontSize: 16 }}>{itemName}</div>
        </div>
        {gtLabel && (
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#888", textTransform: "lowercase", marginTop: 2 }}>{gtLabel}</div>
        )}
        {(() => {
          const pending = itemIsScoring(item);
          const cTier: ScoreTier = pending ? "pending" : scoreTier(item.paletteScore);
          const sTier: ScoreTier = pending ? "pending" : toneToTier(tone);
          return (
            <>
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid #ececeb" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <ScoreIconBadge icon="ti-palette" tier={cTier} />
                  <span style={{ fontFamily: "var(--font-main)", fontSize: 12, color: "#333" }}>{colourLabelFor(cTier, t)}</span>
                </div>
                {item.paletteNote && <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5, color: "#333" }}>{item.paletteNote}</div>}
              </div>
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #ececeb" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <ScoreIconBadge icon="ti-shirt" tier={sTier} />
                  <span style={{ fontFamily: "var(--font-main)", fontSize: 12, color: "#333" }}>{shapeLabelFor(sTier, t)}</span>
                </div>
                {item.kibbeNote && <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5, color: "#333" }}>{item.kibbeNote}</div>}
              </div>
            </>
          );
        })()}
        {onDelete && (
          <div style={{ marginTop: 22 }}>
            {!confirming ? (
              <button
                onClick={() => setConfirming(true)}
                style={{ width: "100%", background: "none", border: "1px solid #E8E8E2", padding: "12px 0", color: "#CC0000", fontFamily: "var(--font-main)", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer" }}
              >
                {t("item.remove")}
              </button>
            ) : (
              <div>
                <div style={{ fontSize: 13, color: "#333", marginBottom: 10 }}>{t("item.removeConfirm").replace("{name}", itemName)}</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => {
                      onDelete();
                      onClose();
                      toast(t("item.removed"), { duration: 2000 });
                    }}
                    style={{ flex: 1, background: "#CC0000", border: 0, padding: "12px 0", color: "#fff", fontFamily: "var(--font-main)", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer" }}
                  >
                    {t("item.yesRemove")}
                  </button>
                  <button
                    onClick={() => setConfirming(false)}
                    style={{ flex: 1, background: "#f0f0eb", border: 0, padding: "12px 0", color: "#555", fontFamily: "var(--font-main)", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer" }}
                  >
                    {t("common.cancel")}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ScreenWardrobe({ items, onAdd, userKibbeType, onUpdate, onDelete, hasCompletedOnboarding, skipMode, onStartAnalysis, onSkipOnboarding, completionStripText, hasSeenBadgeLegend, onDismissBadgeLegend, hasSeenFabPulse, onSeenFabPulse, showOnboardingPopup, analysisCompleted, onDismissOnboardingPopup }: { items: WardrobeItem[]; onAdd: () => void; userKibbeType?: string; onUpdate?: (id: string, patch: Partial<WardrobeItem>) => void; onDelete?: (id: string) => void; hasCompletedOnboarding?: boolean; skipMode?: boolean; onStartAnalysis?: () => void; onSkipOnboarding?: () => void; completionStripText?: string | null; hasSeenBadgeLegend?: boolean; onDismissBadgeLegend?: () => void; hasSeenFabPulse?: boolean; onSeenFabPulse?: () => void; showOnboardingPopup?: boolean; analysisCompleted?: boolean; onDismissOnboardingPopup?: () => void }) {
  const tr = useT();
  const [openItem, setOpenItem] = useState<WardrobeItem | null>(null);
  const openItemLive = openItem ? items.find((i) => i.id === openItem.id) || null : null;
  const [filter, setFilter] = useState("All");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [editMode, setEditMode] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [legendVisible, setLegendVisible] = useState(false);
  const [pulseFab, setPulseFab] = useState(false);
  
  const filters = ["All", "Tops", "Bottoms", "Dresses", "One-piece", "Outerwear", "Shoes", "Accessories"];
  const FILTER_TO_CATEGORY: Record<string, string> = { Tops: "Top", Bottoms: "Bottom", Dresses: "Dress", "One-piece": "One-piece", Outerwear: "Outerwear", Shoes: "Shoes", Accessories: "Accessories" };

  // One-time legend strip
  useEffect(() => {
    if (!hasSeenBadgeLegend && items.length > 0) {
      setLegendVisible(true);
      const t = setTimeout(() => { setLegendVisible(false); onDismissBadgeLegend?.(); }, 5000);
      return () => clearTimeout(t);
    }
  }, [hasSeenBadgeLegend, items.length, onDismissBadgeLegend]);

  // FAB one-time pulse after analysis completes
  useEffect(() => {
    if (!hasSeenFabPulse && hasCompletedOnboarding) {
      setPulseFab(true);
      const t = setTimeout(() => { setPulseFab(false); onSeenFabPulse?.(); }, 3 * 1400);
      return () => clearTimeout(t);
    }
  }, [hasSeenFabPulse, hasCompletedOnboarding, onSeenFabPulse]);





  const startLongPress = () => {
    if (!onDelete || editMode) return;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => setEditMode(true), 500);
  };
  const cancelLongPress = () => {
    if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null; }
  };

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  const q = query.trim().toLowerCase();
  const filtered = items.filter((i) => {
    if (filter !== "All") {
      const target = FILTER_TO_CATEGORY[filter] ?? filter;
      if (normaliseCategory(i.category).toLowerCase().trim() !== target.toLowerCase().trim()) return false;
    }
    if (q) {
      const gt = (i as any).garmentType as string | undefined;
      const name = `${i.colour ?? ""} ${gt ?? i.category ?? ""}`.trim().toLowerCase();
      return (
        name.includes(q) ||
        i.colour?.toLowerCase().includes(q) ||
        i.category?.toLowerCase().includes(q) ||
        normaliseCategory(i.category).toLowerCase().includes(q) ||
        gt?.toLowerCase().includes(q) ||
        i.kibbeMatch?.toLowerCase().includes(q) ||
        i.paletteScore?.toString().includes(q)
      );
    }
    return true;
  });

  const isFull = items.length >= 10;
  const canAddItems = hasCompletedOnboarding || skipMode;
  const addDisabled = isFull || !canAddItems;
  const searchEnabled = items.length > 0 && hasCompletedOnboarding;
  return (
    <div className="screen has-nav" onClick={() => { if (editMode) setEditMode(false); }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{tr("wardrobe.title.my")}</h1>
        <div style={{ display: "flex", gap: 14 }}>
          {editMode ? (
            <button onClick={(e) => { e.stopPropagation(); setEditMode(false); }} aria-label={tr("common.done")} style={{ fontSize: 14, fontWeight: 700, color: "#0d0d0d" }}>
              {tr("common.done")}
            </button>
          ) : (
            <>
              <button onClick={() => searchEnabled && setSearchOpen((v) => !v)} disabled={!searchEnabled} aria-label={tr("wardrobe.search.placeholder")} style={{ opacity: searchEnabled ? 1 : 0.35, cursor: searchEnabled ? "pointer" : "not-allowed" }}>
                <i className="ti ti-search" style={{ fontSize: 22 }} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd();
                }}
                aria-label={tr("wardrobe.add")}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: "#C8E600",
                  color: "#0D0D0D",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
                  padding: 0,
                  animation: pulseFab ? "fabPulse 1.4s ease-out 3" : undefined,
                }}
              >
                <i className="ti ti-plus" style={{ fontSize: 20, color: "#0D0D0D" }} />
              </button>
            </>
          )}
        </div>
      </div>

      {completionStripText && (
        <div style={{ marginTop: 10, marginLeft: -20, marginRight: -20, padding: "7px 13px", background: "#1A2A0A", borderBottom: "1px solid #2A4A0A", fontFamily: "var(--font-main)", fontSize: 11, color: "#C8E600" }}>
          {completionStripText}
        </div>
      )}

      {skipMode && !hasCompletedOnboarding && (
        <div style={{ marginTop: 10, marginLeft: -20, marginRight: -20, padding: "8px 13px", background: "#F5F5F0", borderBottom: "1px solid #E8E8E2", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <span style={{ fontFamily: "var(--font-main)", fontSize: 11, fontWeight: 700, color: "#0D0D0D" }}>{tr("wardrobe.cantScore")}</span>
            <span style={{ fontFamily: "var(--font-main)", fontSize: 11, color: "#888" }}>{tr("wardrobe.completeToUnlock")}</span>
          </div>
          <button onClick={(e) => { e.stopPropagation(); onStartAnalysis?.(); }} style={{ background: "#C8E600", color: "#0D0D0D", fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 11, letterSpacing: "0.08em", padding: "6px 10px", textTransform: "uppercase" }}>
            {tr("wardrobe.start")}
          </button>
        </div>
      )}

      {editMode && (
        <div style={{ marginTop: 10, padding: "8px 12px", background: "#F5F5F0", borderBottom: "1px solid #E8E8E2", fontFamily: "var(--font-main)", fontSize: 12, color: "#888" }}>
          {tr("wardrobe.editHint")}
        </div>
      )}

      {searchEnabled && searchOpen && !editMode && (
        <div style={{ marginTop: 12, display: "flex", alignItems: "center", background: "#F5F5F0", border: "1px solid #E0E0DA", borderRadius: 0, padding: "10px 14px", gap: 8 }}>
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("wardrobe.search.placeholder")}
            style={{ flex: 1, background: "transparent", border: 0, outline: "none", fontFamily: "var(--font-main)", fontSize: 14, color: "#0d0d0d" }}
          />
          <button
            onClick={() => { setQuery(""); setSearchOpen(false); }}
            aria-label={tr("wardrobe.clearSearch")}
            style={{ color: "#999", display: "flex", alignItems: "center" }}
          >
            <i className="ti ti-x" style={{ fontSize: 18 }} />
          </button>
        </div>
      )}

      {(() => {
        const popupVisible = !!showOnboardingPopup && !analysisCompleted;
        if (popupVisible) {
          const ghostItems: WardrobeItem[] = [
            { id: "ghost-1", thumb: "", sourceThumb: makeColourImageDataUrl("#C19A6B"), category: "Top", garmentType: "knit jumper", colour: "Camel", colourHex: "#C19A6B", paletteScore: 88, kibbeMatch: "Soft Natural", paletteNote: "In palette", kibbeNote: "On-type", rendering: false, imageFailed: false },
            { id: "ghost-2", thumb: "", sourceThumb: makeColourImageDataUrl("#6B7C4B"), category: "Bottom", garmentType: "wide-leg trousers", colour: "Olive", colourHex: "#6B7C4B", paletteScore: 82, kibbeMatch: "Soft Natural", paletteNote: "In palette", kibbeNote: "On-type", rendering: false, imageFailed: false },
            { id: "ghost-3", thumb: "", sourceThumb: makeColourImageDataUrl("#F5F0E8"), category: "Top", garmentType: "linen blouse", colour: "Cream", colourHex: "#F5F0E8", paletteScore: 91, kibbeMatch: "Soft Natural", paletteNote: "In palette", kibbeNote: "On-type", rendering: false, imageFailed: false },
            { id: "ghost-4", thumb: "", sourceThumb: makeColourImageDataUrl("#1A1A1A"), category: "Outerwear", garmentType: "structured blazer", colour: "Black", colourHex: "#1A1A1A", paletteScore: 31, kibbeMatch: "Dramatic Classic", paletteNote: "Off palette", kibbeNote: "Conflict", rendering: false, imageFailed: false },
          ];
          return (
            <>
              <div style={{ background: "#0D0D0D", border: "1.5px solid #C8E600", borderRadius: 0, margin: "10px 12px 8px", padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3, background: "#C8E600", color: "#0D0D0D", fontFamily: "var(--font-mono)", fontSize: 8, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", padding: "3px 7px" }}>
                    <i className="ti ti-plus" style={{ fontSize: 9 }} /> {tr("wardrobe.popup.startHere")}
                  </span>
                  <button
                    aria-label={tr("common.cancel")}
                    onClick={(e) => { e.stopPropagation(); onDismissOnboardingPopup?.(); }}
                    style={{ background: "transparent", padding: 0, color: "#555", display: "inline-flex" }}
                  >
                    <i className="ti ti-x" style={{ fontSize: 13 }} />
                  </button>
                </div>
                <h2 style={{ margin: "6px 0 0", fontFamily: "var(--font-serif)", fontStyle: "italic", fontWeight: 400, fontSize: 15, lineHeight: 1.2, color: "#F0F0EB" }}>
                  {tr("wardrobe.popup.title")}
                </h2>
                <div style={{ marginTop: 8 }}>
                  {[
                    tr("wardrobe.popup.bullet1"),
                    tr("wardrobe.popup.bullet2"),
                    tr("wardrobe.popup.bullet3"),
                  ].map((t) => (
                    <div key={t} style={{ display: "flex", gap: 6, marginBottom: 3 }}>
                      <span style={{ width: 5, height: 5, background: "#C8E600", flexShrink: 0, marginTop: 4 }} />
                      <span style={{ fontFamily: "var(--font-main)", fontSize: 9, color: "#888", lineHeight: 1.4 }}>{t}</span>
                    </div>
                  ))}
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); onStartAnalysis?.(); }}
                  style={{ marginTop: 10, background: "#C8E600", color: "#0D0D0D", fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 10, letterSpacing: "0.07em", textTransform: "uppercase", padding: "10px 14px", borderRadius: 0, width: "100%" }}
                >
                  {tr("wardrobe.popup.cta")}
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); onDismissOnboardingPopup?.(); }}
                  style={{ marginTop: 5, background: "transparent", color: "#555", border: "none", fontFamily: "var(--font-mono)", fontSize: 8, letterSpacing: "0.08em", textTransform: "uppercase", padding: 5, width: "100%" }}
                >
                  {tr("wardrobe.popup.skip")}
                </button>
              </div>
              <div style={{ filter: "blur(2px)", opacity: 0.3, pointerEvents: "none" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 8 }}>
                  {ghostItems.map((it) => (
                    <ItemCard key={it.id} item={it} userKibbeType={userKibbeType} />
                  ))}
                </div>
              </div>

            </>
          );
        }
        if (items.length === 0) {
          return (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
              <i className="ti ti-hanger" style={{ fontSize: 64, color: "#d0d0ca" }} />
              <div style={{ fontWeight: 700, fontSize: 18, marginTop: 18 }}>{tr("wardrobe.empty.title")}</div>
              <div style={{ color: "var(--color-grey)", maxWidth: 280, marginTop: 8, fontSize: 14 }}>
                {tr("wardrobe.empty.body")}
              </div>
              <button className="btn btn-primary-light" style={{ marginTop: 24, maxWidth: 240, opacity: isFull ? 0.6 : 1 }} onClick={onAdd} disabled={isFull}>
                {isFull ? <><i className="ti ti-lock" style={{ fontSize: 16, marginRight: 6, color: "#888" }} />{tr("wardrobe.full.short")}</> : tr("wardrobe.addFirst")}
              </button>
            </div>
          );
        }
        return (
        <>
          <div style={{ display: "flex", gap: 6, marginTop: 14, overflowX: "auto" }}>
            {filters.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "8px 14px",
                  background: filter === f ? "#0d0d0d" : "#f0f0eb",
                  color: filter === f ? "#fff" : "#555",
                  fontSize: 12,
                  whiteSpace: "nowrap",
                }}
              >
                {tr(`wardrobe.filter.${f}`, f)}
              </button>
            ))}
          </div>
          <div style={{ marginLeft: -20, marginRight: -20, marginTop: 8, background: "#F0F0EB", borderBottom: "0.5px solid #E0E0DB", padding: "6px 12px", display: "flex", alignItems: "center", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "'Space Mono', monospace", fontSize: 8, color: "#888" }}>
              <i className="ti ti-palette" style={{ fontSize: 11, color: "#888" }} />
              {tr("wardrobe.legend.colour")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "'Space Mono', monospace", fontSize: 8, color: "#888" }}>
              <i className="ti ti-shirt" style={{ fontSize: 11, color: "#888" }} />
              {tr("wardrobe.legend.shape")}
            </span>
            <span style={{ width: 1, height: 12, background: "#E0E0DB", margin: "0 4px" }} />
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "'Space Mono', monospace", fontSize: 8, color: "#888" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#7AC040", display: "inline-block" }} />
              {tr("wardrobe.legend.yours")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "'Space Mono', monospace", fontSize: 8, color: "#888" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#E6A817", display: "inline-block" }} />
              {tr("wardrobe.legend.neutral")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "'Space Mono', monospace", fontSize: 8, color: "#888" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#E24B4A", display: "inline-block" }} />
              {tr("wardrobe.legend.notForYou")}
            </span>
          </div>
          {isFull && (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #E8E8E2", fontFamily: "'Space Mono', monospace", fontSize: 11, color: "#888", textAlign: "center" }}>
              {tr("wardrobe.fullLimit")}
            </div>
          )}
          {filtered.length === 0 ? (
            <div style={{ marginTop: 40, textAlign: "center", color: "#888", fontSize: 13 }}>
              {q ? (
                <>
                  <div>
                    {filter !== "All"
                      ? tr("wardrobe.noMatch.filter").replace("{filter}", tr(`wardrobe.filter.${filter}`, filter).toLowerCase()).replace("{q}", query)
                      : tr("wardrobe.noMatch.any").replace("{q}", query)}
                  </div>
                  <button
                    onClick={() => setQuery("")}
                    style={{ marginTop: 10, color: "#C8E600", fontSize: 12, textDecoration: "underline" }}
                  >
                    {tr("wardrobe.clearSearch")}
                  </button>
                </>
              ) : tr("wardrobe.noInCategory")}
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 16 }} onClick={(e) => e.stopPropagation()}>
              {filtered.map((it) => (
                <ItemCard
                  key={it.id}
                  item={it}
                  userKibbeType={userKibbeType}
                  onCategoryChange={onUpdate ? (category) => onUpdate(it.id, { category }) : undefined}
                  onRefresh={onUpdate ? () => onUpdate(it.id, { thumb: "", rendering: true, imageFailed: false }) : undefined}
                  onOpen={editMode ? undefined : () => setOpenItem(it)}
                  editMode={editMode}
                  onRemove={onDelete ? () => onDelete(it.id) : undefined}
                  onLongPressStart={startLongPress}
                  onLongPressCancel={cancelLongPress}
                />
              ))}
            </div>
          )}
        </>
      );
      })()}
      {openItemLive && (
        <ItemDetailSheet
          item={openItemLive}
          userKibbeType={userKibbeType}
          onClose={() => setOpenItem(null)}
          onDelete={onDelete ? () => onDelete(openItemLive.id) : undefined}
        />
      )}

    </div>
  );
}

function ScreenPhotoInterstitial({
  status, items, setItems, userKibbeType, onAdd, onSkip, onTimeout, note,
}: {
  status: "running" | "ready" | "empty" | "failed" | "idle";
  items: WardrobeItem[];
  setItems: React.Dispatch<React.SetStateAction<WardrobeItem[]>>;
  userKibbeType?: string;
  onAdd: () => void;
  onSkip: () => void;
  onTimeout: () => void;
  note?: string;
}) {
  const tPhoto = useT();
  useEffect(() => {
    if (status !== "running") return;
    const t = setTimeout(onTimeout, 8000);
    return () => clearTimeout(t);
  }, [status, onTimeout]);

  if (status === "running") {
    return (
      <LoadingScreen
        eyebrow={tPhoto("s12p.load.eyebrow")}
        title={tPhoto("s12p.load.title")}
        steps={[
          { label: tPhoto("s12p.load.detecting"), status: "active" },
          { label: tPhoto("s12p.load.scoring"), status: "pending" },
          { label: tPhoto("s12p.load.saving"), status: "pending" },
        ]}
      />
    );
  }

  return (
    <ItemReviewScreen
      headline={tPhoto("s12pi.headline")}
      subtext={tPhoto("s12pi.sub")}
      items={items}
      setItems={setItems}
      primaryCTA={items.length === 0 ? tPhoto("s12pi.startFresh") : tPhoto("s12pi.add")}
      secondaryCTA={tPhoto("s12pi.skip")}
      onPrimary={items.length === 0 ? onSkip : onAdd}
      onSecondary={onSkip}
      userKibbeType={userKibbeType}
      note={note}
    />
  );
}


const CATEGORY_OPTIONS = ["Top", "Bottom", "Dress", "One-piece", "Outerwear", "Shoes", "Accessories"];

function normaliseCategory(raw?: string): string {
  const val = raw?.toLowerCase().trim();
  if (!val) return "Accessories";
  if (val.includes("jumpsuit") || val.includes("overall") || val.includes("boilersuit") || val.includes("playsuit") || val.includes("romper")) return "One-piece";
  if (val.includes("dress")) return "Dress";
  if (val.includes("coat") || val.includes("jacket") || val.includes("outerwear") || val.includes("blazer")) return "Outerwear";
  if (val.includes("shoe") || val.includes("boot") || val.includes("heel") || val.includes("sneaker")) return "Shoes";
  if (val.includes("bottom") || val.includes("trouser") || val.includes("jean") || val.includes("skirt") || val.includes("pant") || val.includes("short")) return "Bottom";
  if (val === "top" || val.includes("top") || val.includes("shirt") || val.includes("blouse") || val.includes("sweater") || val.includes("cardigan") || val.includes("tank")) return "Top";
  return "Accessories";
}

function ItemCard({ item, onRemove, userKibbeType, onCategoryChange, onRefresh, onOpen, editMode, onLongPressStart, onLongPressCancel }: { item: WardrobeItem; onRemove?: () => void; userKibbeType?: string; onCategoryChange?: (category: string) => void; onRefresh?: () => void; onOpen?: () => void; editMode?: boolean; onLongPressStart?: () => void; onLongPressCancel?: () => void }) {
  const t = useT();
  const [imgFailed, setImgFailed] = useState(false);
  const [removing, setRemoving] = useState(false);
  const showImg = Boolean(item.thumb) && !imgFailed && !item.imageFailed;
  const tone = kibbeMatchTone(userKibbeType, item.kibbeMatch);
  const kibbeBadgeStyle =
    tone === "match"
      ? { background: "#f0f9d0", color: "#3a5200" }
      : tone === "adjacent"
        ? { background: "#fff3c0", color: "#7a5500" }
        : { background: "#f0f0ea", color: "#888" };

  const showRefresh = Boolean(onRefresh) && !showImg && !editMode;
  const itemName = formatItemName(item);
  const gtLabel = displayGarmentType(item);

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onRemove) return;
    setRemoving(true);
    setTimeout(() => onRemove(), 180);
  };

  return (
    <div
      onClick={onOpen}
      onPointerDown={onLongPressStart}
      onPointerUp={onLongPressCancel}
      onPointerLeave={onLongPressCancel}
      onPointerCancel={onLongPressCancel}
      style={{
        background: "#fff",
        border: "1px solid #ececeb",
        padding: 10,
        position: "relative",
        cursor: onOpen ? "pointer" : "default",
        opacity: removing ? 0 : 1,
        transition: "opacity 180ms ease",
      }}
    >
      {editMode && onRemove ? (
        <button
          onClick={handleRemove}
          aria-label={t("item.aria.remove")}
          style={{ position: "absolute", top: 4, right: 4, width: 22, height: 22, background: "#CC0000", color: "#fff", borderRadius: "50%", zIndex: 2, display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}
        >
          <i className="ti ti-trash" style={{ fontSize: 13, color: "#fff" }} />
        </button>
      ) : onRemove ? (
        <button onClick={(e) => { e.stopPropagation(); onRemove(); }} style={{ position: "absolute", top: 4, right: 6, fontSize: 16, color: "#888", zIndex: 2, background: "rgba(255,255,255,0.8)", width: 22, height: 22, borderRadius: "50%" }}>×</button>
      ) : null}
      <div style={{ background: item.colourHex || "#d8d8d4", aspectRatio: "3 / 4", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" }}>
        {showImg ? (
          <img
            src={item.thumb}
            alt={itemName}
            onError={() => setImgFailed(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : (
          <i
            className={`ti ${
              (item.category || "").toLowerCase().includes("dress")
                ? "ti-dress"
                : (item.category || "").toLowerCase().includes("shoe")
                  ? "ti-shoe"
                  : "ti-shirt"
            }${item.rendering ? " animate-pulse" : ""}`}
            style={{ fontSize: 56, color: "#ffffff", opacity: 0.95 }}
          />
        )}
        {showRefresh && (
          <button
            onClick={(e) => { e.stopPropagation(); setImgFailed(false); onRefresh!(); }}
            aria-label={t("item.aria.regen")}
            disabled={item.rendering}
            style={{
              position: "absolute",
              bottom: 6,
              right: 6,
              width: 24,
              height: 24,
              borderRadius: "50%",
              background: "rgba(13,13,13,0.7)",
              color: "#F0F0EB",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: item.rendering ? "default" : "pointer",
              padding: 0,
            }}
          >
            <i className="ti ti-refresh" style={{ fontSize: 12, color: "#F0F0EB" }} />
          </button>
        )}
      </div>
      <div style={{ fontSize: 12, marginTop: 8, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
        {item.colourHex && (
          <span aria-label={`Detected colour ${item.colourHex}`} title={item.colourHex} style={{ width: 10, height: 10, borderRadius: "50%", background: item.colourHex, border: "1px solid rgba(0,0,0,0.1)", flexShrink: 0, display: "inline-block" }} />
        )}
        <span>{itemName}</span>
      </div>
      {gtLabel && (
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#888", textTransform: "lowercase", marginTop: 2 }}>
          {gtLabel}
        </div>
      )}
      <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center", justifyContent: "space-between" }}>
        {onCategoryChange ? (
          <span style={{ position: "relative", display: "inline-block" }}>
            <span style={{
              fontSize: 10,
              padding: "2px 14px 2px 6px",
              background: "#e8eef0",
              color: "#345",
              fontWeight: 700,
              display: "inline-block",
            }}>
              {t(`cat.${item.category}`, item.category)} ▾
            </span>
            <select
              value={item.category}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onCategoryChange(e.target.value)}
              style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%", height: "100%" }}
              aria-label={t("s12s.category")}
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c}>{t(`cat.${c}`, c)}</option>
              ))}
            </select>
          </span>
        ) : <span />}
        <span style={{ display: "inline-flex", gap: 4, flexShrink: 0 }}>
          <ScoreIconBadge icon="ti-palette" tier={itemIsScoring(item) ? "pending" : scoreTier(item.paletteScore)} />
          <ScoreIconBadge icon="ti-shirt" tier={itemIsScoring(item) ? "pending" : toneToTier(tone)} />
        </span>
      </div>
    </div>
  );
}

// Crop a region from a base64 image data URL. bbox is in 0..1 fractional coords.
async function cropFromImage(
  imageUrl: string,
  bbox: { x: number; y: number; w: number; h: number },
): Promise<string> {
  if (typeof window === "undefined") return imageUrl;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("crop image load failed"));
    i.src = imageUrl;
  });
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const pad = 0.04;
  const x = Math.max(0, (bbox.x - pad)) * W;
  const y = Math.max(0, (bbox.y - pad)) * H;
  const w = Math.min(1 - bbox.x + pad, bbox.w + pad * 2) * W;
  const h = Math.min(1 - bbox.y + pad, bbox.h + pad * 2) * H;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d");
  if (!ctx) return imageUrl;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function makeColourImageDataUrl(hex: string): string {
  if (typeof window === "undefined") return "";
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, 1024, 1024);
  return c.toDataURL("image/png");
}

async function toPngBase64(imageUrl: string): Promise<string> {
  if (typeof window === "undefined") return "";

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("png convert load failed"));
    i.src = imageUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 1024;
  canvas.height = img.naturalHeight || 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas ctx");
  ctx.drawImage(img, 0, 0);
  const url = canvas.toDataURL("image/png");
  return url.split(",")[1] || "";
}

function buildProductPrompt(item: Pick<WardrobeItem, "category" | "colour" | "garmentType" | "visualDescription">): string {
  const description = (item.visualDescription || "").trim();
  if (description) {
    return `Product photo of ${description}, flat lay on clean white background, natural studio lighting, no shadows, no props, photorealistic, sharp detail`;
  }
  const colour = (item.colour || "neutral").toLowerCase();
  const garment = (item.garmentType || item.category || "garment").toLowerCase();
  const colourTrue = item.colour || "neutral";
  return `Professional fashion e-commerce product photo of a ${colour} ${garment}. Clean white background. Soft even studio lighting. No model, no hanger, no mannequin visible. The garment is centred and fills 80% of the frame. True-to-life colour: ${colourTrue}. Photorealistic, high resolution.`;
}

// Throttle product-image generation to stay under the upstream
// gpt-image-1 rate limit (5 input-images per minute). Cap concurrency
// and retry once on 429 honouring Retry-After / parsed wait hint.
const PRODUCT_IMAGE_MAX_CONCURRENT = 2;
const PRODUCT_IMAGE_MIN_SPACING_MS = 13_000;
let productImageActive = 0;
let productImageLastStart = 0;
const productImageQueue: Array<() => void> = [];

function acquireProductImageSlot(): Promise<void> {
  return new Promise((resolve) => {
    const tryRun = () => {
      if (productImageActive >= PRODUCT_IMAGE_MAX_CONCURRENT) {
        productImageQueue.push(tryRun);
        return;
      }
      const wait = Math.max(0, productImageLastStart + PRODUCT_IMAGE_MIN_SPACING_MS - Date.now());
      if (wait > 0) {
        setTimeout(tryRun, wait);
        return;
      }
      productImageActive++;
      productImageLastStart = Date.now();
      resolve();
    };
    tryRun();
  });
}

function releaseProductImageSlot() {
  productImageActive = Math.max(0, productImageActive - 1);
  const next = productImageQueue.shift();
  if (next) next();
}

function parseRetryAfterMs(res: Response, bodyText: string): number {
  const header = res.headers.get("retry-after");
  if (header) {
    const secs = Number(header);
    if (Number.isFinite(secs) && secs > 0) return Math.min(secs * 1000, 60_000);
  }
  const m = bodyText.match(/try again in (\d+)\s*s/i);
  if (m) return Math.min(Number(m[1]) * 1000, 60_000);
  return 15_000;
}

async function renderProductImage(
  item: WardrobeItem,
  onUpdate: (patch: Partial<WardrobeItem>) => void,
): Promise<void> {
  if (typeof window === "undefined") return;

  console.log('[img-gen] START', { itemId: item.id, garmentType: item.garmentType, colour: item.colour, colourHex: item.colourHex });
  console.log('[img-gen] API key available:', !!(typeof process !== "undefined" && process.env && process.env.OPENAI_API_KEY));

  const sourceImage = item.sourceThumb || item.thumb;
  if (!sourceImage) {
    onUpdate({ rendering: false, imageFailed: true });
    return;
  }

  await acquireProductImageSlot();
  try {
    const imageBase64 = await toPngBase64(sourceImage);
    if (!imageBase64) throw new Error("empty png");

    const prompt = buildProductPrompt(item);
    // TODO: remove after confirming colour accuracy across test items
    console.log('[img-gen] visualDescription:', item.visualDescription);
    console.log('[img-gen] colour:', item.colour, item.colourHex);
    console.log('[img-gen] Prompt:', prompt);

    const body = JSON.stringify({
      imageBase64,
      prompt,
      itemName: `${item.colour} ${item.category}`,
    });

    let res = await fetch("/api/generate-product-image", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });

    if (res.status === 429 || res.status === 502 || res.status === 504) {
      const text = await res.clone().text().catch(() => "");
      const waitMs = res.status === 429 ? parseRetryAfterMs(res, text) : 1500;
      await new Promise((r) => setTimeout(r, waitMs));
      res = await fetch("/api/generate-product-image", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
    }

    console.log('[img-gen] Response status:', res.status);
    console.log('[img-gen] Response ok:', res.ok);
    const responseText = await res.clone().text();
    console.log('[img-gen] Response body (first 200 chars):', responseText.substring(0, 200));

    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = (await res.json()) as { dataUrl?: string };

    console.log('[img-gen] Image data received:', !!data.dataUrl);
    console.log('[img-gen] Image data type:', typeof data.dataUrl);
    console.log('[img-gen] Image data length:', data.dataUrl?.length);

    if (data.dataUrl) {
      console.log('[img-gen] Updating item state:', item.id, 'status: loaded');
      onUpdate({ thumb: data.dataUrl, rendering: false, imageFailed: false });
      return;
    }

    throw new Error("no dataUrl returned");
  } catch (e) {
    console.log('[img-gen] FALLBACK triggered for item:', item.id, 'reason:', (e as Error)?.message || 'unknown');
    console.warn("[renderProductImage] showing placeholder fallback", e);
    onUpdate({ rendering: false, imageFailed: true, thumb: "" });
  } finally {
    releaseProductImageSlot();
  }
}

function Screen12({ onFlatlay, onSingle, onPhotoOfSelf, onBack, wardrobeCount }: { onFlatlay: () => void; onSingle: () => void; onPhotoOfSelf: () => void; onBack: () => void; wardrobeCount: number }) {
  const t = useT();
  const BackBtn = (
    <button
      onClick={onBack}
      style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 6, background: "transparent", border: 0, padding: 0, marginBottom: 12, color: "#0D0D0D" }}
    >
      <i className="ti ti-arrow-left" style={{ fontSize: 18, color: "#0D0D0D" }} />
      <span style={{ fontFamily: "var(--font-main)", fontSize: 13, color: "#0D0D0D" }}>{t("common.back")}</span>
    </button>
  );
  if (wardrobeCount >= 10) {
    return (
      <div className="screen">
        {BackBtn}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 12 }}>
          <i className="ti ti-lock" style={{ fontSize: 28, color: "#D0D0CA" }} />
          <div style={{ fontFamily: "var(--font-display, 'Space Grotesk')", fontWeight: 700, fontSize: 16, color: "#0D0D0D" }}>{t("s12.full.title")}</div>
          <div style={{ fontSize: 12, color: "#888", maxWidth: 280 }}>{t("s12.full.body")}</div>
          <button onClick={onBack} className="btn" style={{ marginTop: 16, background: "#0D0D0D", color: "#fff", maxWidth: 240 }}>{t("s12.full.cta")}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="screen">
      {BackBtn}
      <div style={{ fontSize: 12, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em" }}>{t("s12.eyebrow")}</div>
      <h1 className="h1">{t("s12.title")}</h1>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 20 }}>
        <button
          onClick={onFlatlay}
          style={{ background: "var(--color-primary)", padding: 18, display: "flex", alignItems: "center", gap: 14, textAlign: "left" }}
        >
          <i className="ti ti-stack-2" style={{ fontSize: 26 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>{t("s12.flatlay")}</div>
            <div style={{ fontSize: 12, color: "#333" }}>{t("s12.flatlay.sub")}</div>
          </div>
          <i className="ti ti-arrow-right" style={{ fontSize: 18 }} />
        </button>
        <button
          onClick={onPhotoOfSelf}
          style={{ background: "#fff", border: "1px solid #ececeb", padding: 18, display: "flex", alignItems: "center", gap: 14, textAlign: "left" }}
        >
          <i className="ti ti-user" style={{ fontSize: 26, color: "#0D0D0D" }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 13, color: "#0D0D0D" }}>{t("s12.self")}</div>
            <div style={{ fontFamily: "var(--font-main)", fontSize: 11, color: "#555" }}>{t("s12.self.sub")}</div>
          </div>
          <i className="ti ti-arrow-right" style={{ fontSize: 18, color: "#888" }} />
        </button>
        <button
          onClick={onSingle}
          style={{ background: "#fff", border: "1px solid #ececeb", padding: 18, display: "flex", alignItems: "center", gap: 14, textAlign: "left" }}
        >
          <i className="ti ti-shirt" style={{ fontSize: 26 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>{t("s12.single")}</div>
            <div style={{ fontSize: 12, color: "#777" }}>{t("s12.single.sub")}</div>
          </div>
          <i className="ti ti-arrow-right" style={{ fontSize: 18 }} />
        </button>
        <button
          disabled
          style={{ background: "#fff", border: "1px solid #ececeb", padding: 18, display: "flex", alignItems: "center", gap: 14, textAlign: "left", opacity: 0.4 }}
        >
          <i className="ti ti-link" style={{ fontSize: 26 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>{t("s12.url")}</div>
            <div style={{ fontSize: 12, color: "#777" }}>{t("s12.url.sub")}</div>
          </div>
          <span style={{ background: "#eee", padding: "2px 8px", fontSize: 10, borderRadius: 999, textTransform: "uppercase", letterSpacing: "0.08em" }}>{t("s01b.soon").toLowerCase()}</span>
        </button>
      </div>
      <div style={{ marginTop: "auto", color: "#888", fontSize: 12, textAlign: "center" }}>
        {t("s12.enough")}
      </div>
    </div>
  );
}

function Screen13({ onPhoto, onBack }: { onPhoto: (img: { data: string; mime: string; url: string }) => void; onBack: () => void }) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const tips: [string, string, string][] = [
    ["ti-sun", t("s13.tip.light"), t("s13.tip.light.sub")],
    ["ti-layout-grid", t("s13.tip.overlap"), t("s13.tip.overlap.sub")],
    ["ti-background", t("s13.tip.surface"), t("s13.tip.surface.sub")],
    ["ti-camera", t("s13.tip.overhead"), t("s13.tip.overhead.sub")],
  ];
  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const img = await fileToBase64Flatlay(f);
    onPhoto(img);
  };
  return (
    <div className="screen">
      <button
        onClick={onBack}
        style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 6, background: "transparent", border: 0, padding: 0, marginBottom: 12, color: "#0D0D0D" }}
      >
        <i className="ti ti-arrow-left" style={{ fontSize: 18, color: "#0D0D0D" }} />
        <span style={{ fontFamily: "var(--font-main)", fontSize: 13, color: "#0D0D0D" }}>{t("common.back")}</span>
      </button>
      <h1 className="h1">{t("s13.title")}</h1>
      <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 16 }}>
        {tips.map(([icon, label, sub]) => (
          <div key={icon} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <i className={`ti ${icon}`} style={{ fontSize: 22, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 700 }}>{label}</div>
              <div style={{ fontSize: 13, color: "#666" }}>{sub}</div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ borderLeft: "3px solid var(--color-primary)", padding: "10px 14px", background: "#fafaf6", marginTop: 20, fontSize: 13 }}>
        {t("s13.maxItems")}
      </div>
      <div style={{ marginTop: "auto" }}>
        <input ref={inputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={onPick} />
        <button className="btn btn-primary-light" onClick={() => inputRef.current?.click()}>{t("s13.cta")}</button>
      </div>
    </div>
  );
}

function Screen12Photo({
  colour, kibbe, wardrobeCount, userKibbeType, onCancel, onAdded,
}: {
  colour: ColourResult | null;
  kibbe: KibbeResult | null;
  wardrobeCount: number;
  userKibbeType?: string;
  onCancel: () => void;
  onAdded: (items: WardrobeItem[]) => void;
}) {
  const tDet = useT();
  type Phase = "upload" | "running" | "ready" | "empty" | "failed" | "timeout";
  const [phase, setPhase] = useState<Phase>("upload");
  const [photo, setPhoto] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [allLowConfidence, setAllLowConfidence] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const startedRef = useRef(false);

  const BackBtn = (
    <button
      onClick={onCancel}
      style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 6, background: "transparent", border: 0, padding: 0, marginBottom: 12, color: "#0D0D0D" }}
    >
      <i className="ti ti-arrow-left" style={{ fontSize: 18, color: "#0D0D0D" }} />
      <span style={{ fontFamily: "var(--font-main)", fontSize: 13, color: "#0D0D0D" }}>{tDet("common.back")}</span>
    </button>
  );

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setPhoto(await fileToBase64(f));
  };

  const runDetection = async () => {
    if (!photo) return;
    if (startedRef.current) return;
    startedRef.current = true;
    setPhase("running");
    setItems([]);
    setAllLowConfidence(false);

    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => setPhase("timeout"), 15000);

    try {
      type Detected = {
        id: number;
        category: string;
        garmentType: string;
        colour: string;
        colourHex: string;
        description: string;
        confidence: "high" | "medium" | "low";
      };
      const r = await callClaude<{ itemCount: number; items: Detected[] }>({
        system: `You are a clothing detection specialist. Analyse this full-body photo and identify every individual clothing item the person is wearing. For each item, describe it precisely. Ignore shoes unless clearly visible. Ignore accessories unless very prominent. Focus on main garments only.\n\nReturn ONLY valid JSON:\n{\n  "itemCount": number,\n  "items": [\n    {\n      "id": number,\n      "category": "Top" | "Bottom" | "Dress" | "Outerwear" | "One-piece",\n      "garmentType": string,\n      "colour": string,\n      "colourHex": string,\n      "description": string,\n      "confidence": "high" | "medium" | "low"\n    }\n  ]\n}`,
        user: "Please detect and describe all clothing items worn in this photo.",
        imageBase64: photo.data,
        imageMediaType: photo.mime,
      });
      if (timeoutRef.current) { window.clearTimeout(timeoutRef.current); timeoutRef.current = null; }

      const all = r.items || [];
      const qualified = all.filter((d) => d.confidence === "high" || d.confidence === "medium");
      const lowOnly = qualified.length === 0 && all.length > 0;
      const finalSet = qualified.length > 0 ? qualified : all;
      if (finalSet.length === 0) { setPhase("empty"); return; }
      setAllLowConfidence(lowOnly);

      const provisional: WardrobeItem[] = finalSet.map((d) => ({
        id: crypto.randomUUID(),
        thumb: "",
        sourceThumb: makeColourImageDataUrl(d.colourHex || "#888888"),
        category: normaliseCategory(d.category),
        garmentType: d.garmentType,
        colour: d.colour,
        colourHex: d.colourHex || "#888888",
        paletteScore: 0,
        kibbeMatch: "—",
        paletteNote: "Scoring…",
        kibbeNote: "Scoring…",
        rendering: true,
        imageFailed: false,
        
      }));
      setItems(provisional);
      setPhase("ready");

      // Score each item
      if (colour && kibbe) {
        const seasonName = colour.season;
        const kibbeType = kibbe.type;
        provisional.forEach((item) => {
          void callClaude<Omit<WardrobeItem, "id" | "thumb">>({
            system: `${STRICT_SCORING_PROMPT}\n\nReturn ONLY valid JSON:\n{\n  "category": "${item.category}",\n  "garmentType": "${item.garmentType}",\n  "colour": "${item.colour}",\n  "colourHex": "${item.colourHex}",\n  "paletteScore": number (0-100),\n  "kibbeMatch": string,\n  "paletteNote": string,\n  "kibbeNote": string\n}`,
            user: `User colour season: ${seasonName}. Kibbe type: ${kibbeType} (for reference only — kibbeMatch must describe the ITEM, not the user). Item: ${item.garmentType} in ${item.colour}. Score this item.`,
          })
            .then((sr) => {
              setItems((arr) => arr.map((it) => it.id === item.id ? {
                ...it,
                paletteScore: sr.paletteScore ?? 0,
                kibbeMatch: sr.kibbeMatch || "—",
                paletteNote: trimNote(sr.paletteNote),
                kibbeNote: trimNote(sr.kibbeNote),
              } : it));
            })
            .catch((e) => console.warn("[12p score] failed", e));
        });
      }

      // Generate product image for each item
      provisional.forEach((item) => {
        console.log("[outfit-detection] Generating image for:", item.garmentType, item.colour);
        const prompt = `Professional fashion e-commerce product photo of a ${(item.colour || "neutral").toLowerCase()} ${(item.garmentType || item.category || "garment").toLowerCase()}. Clean white background. Soft even studio lighting. No model, no hanger. Centred, fills the frame. Photorealistic, high resolution.`;
        void fetch("/api/generate-product-image", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ prompt, itemName: `${item.colour} ${item.garmentType}` }),
        })
          .then(async (res) => {
            if (!res.ok) throw new Error(`status ${res.status}`);
            return res.json() as Promise<{ dataUrl?: string }>;
          })
          .then((data) => {
            if (!data.dataUrl) throw new Error("no dataUrl");
            setItems((prev) => prev.map((it) => it.id === item.id ? { ...it, thumb: data.dataUrl!, rendering: false, imageFailed: false } : it));
          })
          .catch((e) => {
            console.warn("[12p image gen] failed", e);
            setItems((prev) => prev.map((it) => it.id === item.id ? { ...it, rendering: false, imageFailed: true } : it));
          });
      });
    } catch (e) {
      if (timeoutRef.current) { window.clearTimeout(timeoutRef.current); timeoutRef.current = null; }
      console.warn("[12p detection] failed", e);
      setPhase("failed");
      toast(tDet("s12p.toast.error"), {
        action: { label: tDet("s12p.toast.retry"), onClick: () => { startedRef.current = false; void runDetection(); } },
      });
    }
  };

  const retryDetection = () => {
    startedRef.current = false;
    void runDetection();
  };

  const pickAnother = () => {
    setPhoto(null);
    setItems([]);
    setAllLowConfidence(false);
    startedRef.current = false;
    setPhase("upload");
  };

  // Upload screen
  if (phase === "upload") {
    if (wardrobeCount >= 10) {
      return (
        <div className="screen">
          {BackBtn}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 12 }}>
            <i className="ti ti-lock" style={{ fontSize: 28, color: "#D0D0CA" }} />
            <div style={{ fontFamily: "var(--font-display, 'Space Grotesk')", fontWeight: 700, fontSize: 16, color: "#0D0D0D" }}>{tDet("s12.full.title")}</div>
            <div style={{ fontSize: 12, color: "#888", maxWidth: 280 }}>{tDet("s12.full.body")}</div>
            <button onClick={onCancel} className="btn" style={{ marginTop: 16, background: "#0D0D0D", color: "#fff", maxWidth: 240 }}>{tDet("common.back")}</button>
          </div>
        </div>
      );
    }
    return (
      <div className="screen">
        {BackBtn}
        <h1 className="h1">{tDet("s12p.title")}</h1>
        <div style={{ fontFamily: "var(--font-main)", fontSize: 13, color: "#888", marginTop: 6 }}>
          {tDet("s12p.sub")}
        </div>

        <input ref={inputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={onPick} />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="upload-zone"
          style={{ marginTop: 20, minHeight: 200, width: "100%" }}
        >
          {photo ? (
            <img src={photo.url} alt="selected" style={{ maxHeight: 160, maxWidth: "100%", objectFit: "contain" }} />
          ) : (
            <>
              <i className="ti ti-user" style={{ fontSize: 32, color: "#888" }} />
              <div style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 13, color: "#0D0D0D", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                {tDet("s12p.choose")}
              </div>
              <div style={{ fontFamily: "var(--font-main)", fontSize: 12, color: "#999" }}>
                {tDet("s12p.fullBody")}
              </div>
              <span className="upload-tap-pill">{tDet("s04.tapToSelect")}</span>
            </>
          )}
        </button>


        <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            tDet("s12p.tip.1"),
            tDet("s12p.tip.2"),
            tDet("s12p.tip.3"),
          ].map((tx) => (
            <div key={tx} style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <i className="ti ti-check" style={{ fontSize: 16, color: "#C8E600" }} />
              <span style={{ fontFamily: "var(--font-main)", fontSize: 13, color: "#555" }}>{tx}</span>
            </div>
          ))}
        </div>

        <div style={{ marginTop: "auto" }}>
          <button
            className="btn"
            disabled={!photo}
            onClick={() => void runDetection()}
            style={{
              background: photo ? "#C8E600" : "#E8E8E2",
              color: photo ? "#0D0D0D" : "#999",
              cursor: photo ? "pointer" : "default",
            }}
          >
            {tDet("s12p.cta")}
          </button>
        </div>
      </div>
    );
  }

  // Loading
  if (phase === "running") {
    const scoredCount = items.filter((i) => i.scored).length;
    const detectingDone = items.length > 0;
    const scoringDone = items.length > 0 && scoredCount === items.length;
    const scoringLabel = items.length
      ? tDet("load.scoring.with").replace("{n}", String(scoredCount)).replace("{total}", String(items.length))
      : tDet("s12p.load.scoring");
    const steps: LoadingStep[] = [
      { label: tDet("s12p.load.detecting"), status: detectingDone ? "done" : "active" },
      { label: scoringLabel, status: !detectingDone ? "pending" : scoringDone ? "done" : "active" },
      { label: tDet("s12p.load.saving"), status: scoringDone ? "active" : "pending" },
    ];
    return <LoadingScreen eyebrow={tDet("s12p.load.eyebrow")} title={tDet("s12p.load.title")} steps={steps} />;
  }

  // Empty
  if (phase === "empty") {
    return (
      <div className="screen">
        {BackBtn}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 14, padding: "0 20px" }}>
          <i className="ti ti-camera-off" style={{ fontSize: 32, color: "#D0D0CA" }} />
          <div style={{ fontFamily: "var(--font-main)", fontSize: 14, color: "#888", maxWidth: 280 }}>
            {tDet("s12p.empty")}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button className="btn" onClick={pickAnother} style={{ background: "#C8E600", color: "#0D0D0D" }}>{tDet("s12p.tryDifferent")}</button>
          <button className="btn" onClick={onCancel} style={{ background: "transparent", color: "#0D0D0D", border: "1px solid #E8E8E2" }}>{tDet("s12p.addManually")}</button>
        </div>
      </div>
    );
  }

  // Timeout
  if (phase === "timeout") {
    return (
      <div className="screen">
        {BackBtn}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 14, padding: "0 20px" }}>
          <i className="ti ti-clock" style={{ fontSize: 32, color: "#D0D0CA" }} />
          <div style={{ fontFamily: "var(--font-main)", fontSize: 14, color: "#888", maxWidth: 280 }}>
            {tDet("s12p.timeout")}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button className="btn" onClick={retryDetection} style={{ background: "#C8E600", color: "#0D0D0D" }}>{tDet("s12p.retry")}</button>
          <button className="btn" onClick={onCancel} style={{ background: "transparent", color: "#0D0D0D", border: "1px solid #E8E8E2" }}>{tDet("s12p.addManually")}</button>
        </div>
      </div>
    );
  }

  // Failed (toast already shown)
  if (phase === "failed") {
    return (
      <div className="screen">
        {BackBtn}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 14, padding: "0 20px" }}>
          <i className="ti ti-alert-triangle" style={{ fontSize: 32, color: "#D0D0CA" }} />
          <div style={{ fontFamily: "var(--font-main)", fontSize: 14, color: "#888", maxWidth: 280 }}>
            {tDet("s12p.failed")}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button className="btn" onClick={retryDetection} style={{ background: "#C8E600", color: "#0D0D0D" }}>{tDet("s12p.tryAgain")}</button>
          <button className="btn" onClick={onCancel} style={{ background: "transparent", color: "#0D0D0D", border: "1px solid #E8E8E2" }}>{tDet("s12p.addManually")}</button>
        </div>
      </div>
    );
  }

  // Ready — unified review
  return (
    <ItemReviewScreen
      headline={tDet("s12p.review.title")}
      subtext={tDet("s12p.review.sub")}
      items={items}
      setItems={setItems}
      primaryCTA={items.length === 0 ? tDet("s12p.review.start") : tDet("s12p.review.add")}
      secondaryCTA={tDet("s12p.review.start")}
      onPrimary={() => (items.length === 0 ? onCancel() : onAdded(items))}
      onSecondary={onCancel}
      userKibbeType={userKibbeType}
      note={allLowConfidence ? tDet("s12p.review.low") : undefined}
      onBack={onCancel}
    />
  );
}



function Screen12Single({
  colour, kibbe, onAdd, patchItem, onCancel,
}: {
  colour: ColourResult | null;
  kibbe: KibbeResult | null;
  onAdd: (item: WardrobeItem) => void;
  patchItem: (id: string, patch: Partial<WardrobeItem>) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [img, setImg] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [category, setCategory] = useState("Top");
  const categories = ["Top", "Bottom", "Dress", "One-piece", "Outerwear", "Shoes", "Accessories"];

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImg(await fileToBase64Original(f));
  };

  const onConfirm = () => {
    if (!img || !colour || !kibbe) return;
    const id = crypto.randomUUID();
    const placeholder: WardrobeItem = {
      id,
      thumb: "",
      sourceThumb: img.url,
      category: normaliseCategory(category),
      garmentType: category.toLowerCase(),
      colour: "",
      colourHex: "#888",
      paletteScore: 0,
      kibbeMatch: "—",
      paletteNote: "Scoring…",
      kibbeNote: "Scoring…",
      visualDescription: "",
      rendering: true,
      imageFailed: false,
      scored: false,
    };
    onAdd(placeholder);
    // Background analysis — patch item in place when result resolves.
    void callClaude<Omit<WardrobeItem, "id" | "thumb">>({
      system: `You are a fashion analyst expert in colour theory and Kibbe styling. Analyse the clothing item photo in precise visual detail.\n\nCOLOUR IDENTIFICATION RULES:\n- Look at the clothing item itself only. Ignore the background, hanger, model, and any shadows.\n- Describe the dominant colour of the fabric as you actually see it — do not infer or guess. If it appears beige, say beige. If it appears grey, say grey.\n- Never describe a colour you cannot clearly see in the fabric itself.\n- If the item has multiple colours or a pattern, describe the dominant one first, then note the secondary.\n- Common mistakes to avoid:\n  · Do not read warm-toned backgrounds as warm item colours\n  · Do not read shadows as dark colours\n  · Do not read reflections as item colours\n  · Beige, cream, and sand items are often misread as coloured — look at the fabric weave, not the overall tone\n\nReturn ONLY valid JSON, no other text:\n{\n  "category": "Top" | "Bottom" | "Dress" | "Outerwear" | "Shoes" | "Accessories",\n  "colour": string (specific colour name, e.g. "camel", "dusty rose", "charcoal grey" — never just "grey"),\n  "colourHex": string,\n  "visualDescription": string (one detailed sentence describing the item's exact appearance: colour, fabric texture, cut, neckline, length, fit, any distinctive details — written as a product description, minimum 20 words),\n  "paletteScore": number (0–100),\n  "kibbeScore": number (0–100),\n  "kibbeMatch": string,\n  "paletteNote": string,\n  "kibbeNote": string\n}\n\nThe user already labelled the category as "${category}" — use it. kibbeMatch must be the Kibbe type the garment itself naturally belongs to (silhouette, structure, fabric weight) — not the user's type. paletteNote and kibbeNote: maximum 2 short sentences each.`,
      user: `User colour season: ${colour.season}. Kibbe type: ${kibbe.type} (for reference only — kibbeMatch must describe the ITEM, not the user). Category: ${category}. Analyse this item in precise visual detail and score it critically.`,
      imageBase64: img.data,
      imageMediaType: img.mime,
    })
      .then((r) => {
        patchItem(id, {
          colour: r.colour || "",
          colourHex: r.colourHex || "#888",
          garmentType: r.garmentType || category.toLowerCase(),
          visualDescription: r.visualDescription || "",
          paletteScore: r.paletteScore ?? 0,
          kibbeMatch: r.kibbeMatch || "—",
          paletteNote: trimNote(r.paletteNote),
          kibbeNote: trimNote(r.kibbeNote),
          scored: true,
        });
      })
      .catch((e) => {
        console.warn("[Screen12Single bg scoring] failed", e);
      });
  };

  return (
    <div className="screen">
      <BackBar onBack={onCancel} />
      <div className="eyebrow light">Single item</div>
      <h1 className="h1">Add one item</h1>

      <input ref={inputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={onPick} />
      <div
        onClick={() => inputRef.current?.click()}
        className="upload-zone"
        style={{ marginTop: 16, minHeight: 220, overflow: "hidden" }}
      >
        {img ? (
          <img src={img.url} alt="" style={{ maxWidth: "100%", maxHeight: 280, objectFit: "contain" }} />
        ) : (
          <div style={{ textAlign: "center", color: "#888", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <i className="ti ti-camera" style={{ fontSize: 32 }} />
            <div style={{ fontSize: 13 }}>Tap to take or choose a photo</div>
            <span className="upload-tap-pill">Tap to select photo</span>
          </div>
        )}
      </div>


      <div style={{ marginTop: 18, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#888" }}>Category</div>
      <div style={{ display: "flex", flexWrap: "wrap", marginTop: 8 }}>
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`chip ${category === c ? "active" : ""}`}
          >
            {c}
          </button>
        ))}
      </div>

      <div style={{ marginTop: "auto", paddingTop: 24 }}>
        <button
          className={`btn ${img ? "btn-primary-light" : "btn-disabled"}`}
          disabled={!img}
          onClick={onConfirm}
        >
          Add to wardrobe
        </button>
      </div>
    </div>
  );
}

function Screen14({
  image, items, setItems, colour, kibbe, onBack, onAddToWardrobe,
}: {
  image: { data: string; mime: string; url: string } | null;
  items: WardrobeItem[];
  setItems: React.Dispatch<React.SetStateAction<WardrobeItem[]>>;
  colour: ColourResult | null;
  kibbe: KibbeResult | null;
  onBack?: () => void;
  onAddToWardrobe: () => void;
}) {
  const tS14 = useT();
  type Detected = {
    id: number;
    category: string;
    colour: string;
    colourHex: string;
    description: string;
    position: string;
    bbox?: { x: number; y: number; w: number; h: number };
  };
  type Phase = "detect" | "review" | "manual";
  const [phase, setPhase] = useState<Phase>("detect");
  const [manualCount, setManualCount] = useState("");
  const startedRef = useRef(false);

  const generateThumb = (item: WardrobeItem) => {
    const prompt = `Professional fashion e-commerce product photo of a ${(item.colour || "neutral").toLowerCase()} ${(item.garmentType || item.category || "garment").toLowerCase()}. Clean white background. Soft even studio lighting. No model, no hanger. Centred, fills the frame. Photorealistic, high resolution.`;
    void fetch("/api/generate-product-image", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, itemName: `${item.colour} ${item.garmentType || item.category}` }),
    })
      .then(async (res) => { if (!res.ok) throw new Error(`status ${res.status}`); return res.json() as Promise<{ dataUrl?: string }>; })
      .then((data) => {
        if (!data.dataUrl) throw new Error("no dataUrl");
        setItems((prev) => prev.map((it) => it.id === item.id ? { ...it, thumb: data.dataUrl!, rendering: false, imageFailed: false } : it));
      })
      .catch((e) => {
        console.warn("[Screen14 image gen] failed", e);
        setItems((prev) => prev.map((it) => it.id === item.id ? { ...it, rendering: false, imageFailed: true } : it));
      });
  };

  const runDetection = async (forcedCount?: number) => {
    if (!colour || !kibbe || !image) return;
    setPhase("detect");
    try {
      const r = await callClaude<{ itemCount: number; items: Detected[] }>({
        system: `You are analysing a flat-lay photo of clothing items laid out on a surface. Your job is to identify and count EVERY individual clothing item visible in the image — do not miss any. Be thorough: scan the entire image systematically from top-left to bottom-right. Count items before responding. Each item should be a distinct piece of clothing. If items are partially overlapping, still count each one separately.\n\nFor EACH item, also return a tight bounding box around it in fractional image coordinates (0 = top/left edge, 1 = bottom/right edge). Be accurate — the box should hug the item.\n\nCategorise each clothing item using these exact definitions:\n- Top: anything worn on the upper body only — shirts, blouses, t-shirts, sweaters, cardigans, tank tops, crop tops\n- Bottom: anything worn on the lower body only — trousers, jeans, skirts, shorts\n- Dress: any single garment that covers both the upper AND lower body with a SKIRT (no separate legs) — midi dress, maxi dress, mini dress, slip dress, shirt dress, wrap dress. If it has a bodice and a skirt attached as one piece, it is a Dress.\n- One-piece: any single garment that covers both upper AND lower body but has SEPARATE LEGS (trousers/shorts) — jumpsuit, boilersuit, overall, dungarees, playsuit, romper. Distinct from Dress: a jumpsuit has legs, a dress does not.\n- Outerwear: coats, jackets, blazers worn over other clothing\n- Shoes: any footwear\n- Accessories: bags, belts, scarves, jewellery, hats\nWhen in doubt between Top and Dress — if the garment extends past the hips, categorise as Dress. When in doubt between Dress and One-piece — look for two distinct leg openings: if present, it is One-piece; if a single skirt opening, it is Dress.\n\nReturn ONLY valid JSON:\n{\n  "itemCount": number,\n  "items": [\n    {\n      "id": number,\n      "category": "Top" | "Bottom" | "Dress" | "One-piece" | "Outerwear" | "Shoes" | "Accessories",\n      "colour": string,\n      "colourHex": string,\n      "description": string (max 4 words),\n      "position": "e.g. top-left, center, bottom-right",\n      "bbox": { "x": number, "y": number, "w": number, "h": number }\n    }\n  ]\n}`,
        user: forcedCount
          ? `The user says there are ${forcedCount} items in this photo. Look more carefully and find all ${forcedCount} items.`
          : `Identify every clothing item in this flat-lay.`,
        imageBase64: image.data,
        imageMediaType: image.mime,
      });

      const detected = r.items || [];
      const provisional: WardrobeItem[] = [];
      for (const d of detected) {
        const id = crypto.randomUUID();
        let thumbSrc = makeColourImageDataUrl(d.colourHex || "#888");
        if (image && d.bbox && typeof d.bbox.x === "number" && typeof d.bbox.w === "number") {
          try { thumbSrc = await cropFromImage(image.url, d.bbox); } catch { /* keep fallback */ }
        }
        provisional.push({
          id,
          thumb: "",
          sourceThumb: thumbSrc,
          category: normaliseCategory(d.category),
          garmentType: d.description,
          colour: d.colour,
          colourHex: d.colourHex || "#888",
          paletteScore: 0,
          kibbeMatch: "—",
          paletteNote: "Scoring…",
          kibbeNote: "Scoring…",
          rendering: true,
          imageFailed: false,
          scored: false,
        });
      }
      setItems(provisional);
      setPhase("review");
      provisional.forEach(generateThumb);
    } catch (e) {
      toast(((e as Error).message || "Unknown error").slice(0, 100));
      setPhase("review");
    }
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (!colour || !kibbe || !image) {
      const t = setTimeout(onAddToWardrobe, 1200);
      return () => clearTimeout(t);
    }
    runDetection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "review") {
    const headlineKey = items.length === 1 ? "s14.review.headline.one" : "s14.review.headline.many";
    return (
      <ItemReviewScreen
        headline={tS14(headlineKey).replace("{n}", String(items.length))}
        subtext={tS14("s14.review.sub")}
        items={items}
        setItems={setItems}
        primaryCTA={tS14("s14.review.primary")}
        secondaryCTA={tS14("s14.review.secondary")}
        onPrimary={onAddToWardrobe}
        onSecondary={() => setPhase("manual")}
        userKibbeType={kibbe?.type}
        onBack={onBack}
      />
    );
  }

  if (phase === "manual") {
    return (
      <div className="screen dark">
        {onBack && <BackBar onBack={onBack} dark />}
        <div className="eyebrow">{tS14("s14.manual.eyebrow")}</div>
        <h1 className="h1">{tS14("s14.manual.title")}</h1>
        <input
          type="number"
          min={1}
          value={manualCount}
          onChange={(e) => setManualCount(e.target.value)}
          placeholder={tS14("s14.manual.placeholder")}
          style={{ marginTop: 18, width: "100%", padding: "14px 16px", background: "#1a1a1a", border: "1px solid #333", color: "#fff", fontSize: 16 }}
        />
        <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            className={`btn ${manualCount ? "btn-primary-light" : "btn-disabled"}`}
            disabled={!manualCount}
            onClick={() => { startedRef.current = true; runDetection(Number(manualCount)); }}
          >
            {tS14("s14.manual.cta")}
          </button>
          <button className="btn" style={{ background: "#1a1a1a", color: "#fff" }} onClick={() => setPhase("review")}>{tS14("common.cancel")}</button>
        </div>
      </div>
    );
  }

  // Detect phase — loading
  const steps: LoadingStep[] = [
    { label: tS14("load.detect.step1"), status: "active" },
    { label: tS14("load.detect.step2"), status: "pending" },
  ];
  return (
    <LoadingScreen eyebrow={tS14("load.detect.eyebrow")} title={tS14("load.detect.title")} steps={steps} onBack={onBack} />
  );
}

// Screen15 (post-scoring review) removed — items now land in wardrobe immediately
// after the single Review screen (Screen14), and badges update in place as
// background scoring resolves.



function Screen17({
  colour, kibbe, wardrobe, onRetakeColour, onRetakeKibbe, onShowInstall, onShowSaveProgress,
}: {
  colour: ColourResult; kibbe: KibbeResult; wardrobe: WardrobeItem[];
  onRetakeColour: () => void; onRetakeKibbe: () => void;
  onShowInstall: () => void;
  onShowSaveProgress: () => void;
}) {
  const t = useT();
  const { lang, setLang } = useI18n();
  const avg = wardrobe.length ? Math.round(wardrobe.reduce((s, i) => s + i.paletteScore, 0) / wardrobe.length) : 0;
  const above = wardrobe.filter((i) => i.paletteScore >= 75).length;
  const profileSeason = normaliseSeason(colour.season);
  const profilePalette = paletteForSeason(profileSeason, colour.palette, "profile");

  return (
    <div className="screen has-nav">
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{t("profile.title")}</h1>
      <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ background: "#fff", padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div className="eyebrow light">{t("profile.colourSeason")}</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>{profileSeason || colour.season}</div>
            {profilePalette.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <PaletteRow label="" colours={profilePalette.slice(0, 6)} size={16} gap={4} />
              </div>
            )}
          </div>
          <ConfBadge c={colour.confidence} />
        </div>
        <div style={{ background: "#fff", padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div className="eyebrow light">{t("profile.kibbeType")}</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>{kibbe.type}</div>
          </div>
          <ConfBadge c={kibbe.confidence} />
        </div>
      </div>
      <div style={{ display: "flex", marginTop: 22, background: "#fff", padding: "14px 0" }}>
        <Stat label={t("profile.items")} value={wardrobe.length} />
        <Divider />
        <Stat label={t("profile.avgMatch")} value={`${avg}%`} />
        <Divider />
        <Stat label={t("profile.above75")} value={above} />
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
        <button className="btn btn-primary-light" onClick={onRetakeColour}>{t("profile.retakeColour")}</button>
        <button className="btn btn-primary-light" onClick={onRetakeKibbe}>{t("profile.retakeKibbe")}</button>
      </div>

      <div style={{ background: "#fff", padding: 14, marginTop: 22 }}>
        <div className="eyebrow light" style={{ marginBottom: 8 }}>{t("profile.language")}</div>
        <div style={{ display: "flex", gap: 8 }}>
          {(["en", "pt-BR"] as Lang[]).map((code) => {
            const active = lang === code;
            const label = code === "en" ? t("profile.lang.en") : t("profile.lang.pt");
            return (
              <button
                key={code}
                onClick={() => setLang(code)}
                style={{
                  flex: 1,
                  padding: "10px 12px",
                  border: active ? "1px solid #111" : "1px solid #ddd",
                  background: active ? "#111" : "#fff",
                  color: active ? "#fff" : "#111",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                  borderRadius: 4,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={onShowSaveProgress}
        style={{
          background: "#fff", padding: 14, marginTop: 12,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 12, border: 0, width: "100%", textAlign: "left", cursor: "pointer",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{t("profile.saveProgress")}</div>
          <div style={{ fontSize: 12, color: "#666", marginTop: 4 }}>{t("profile.saveProgressDesc")}</div>
        </div>
        <i className="ti ti-cloud-upload" style={{ fontSize: 22, color: "#111" }} />
      </button>

      <button
        type="button"
        onClick={onShowInstall}
        style={{
          background: "#fff", padding: 14, marginTop: 12,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 12, border: 0, width: "100%", textAlign: "left", cursor: "pointer",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{t("profile.installApp")}</div>
          <div style={{ fontSize: 12, color: "#666", marginTop: 4 }}>{t("profile.installAppDesc")}</div>
        </div>
        <i className="ti ti-device-mobile-down" style={{ fontSize: 22, color: "#111" }} />
      </button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div style={{ flex: 1, textAlign: "center" }}>
      <div style={{ fontWeight: 700, fontSize: 20 }}>{value}</div>
      <div style={{ fontSize: 11, color: "#888", marginTop: 2 }}>{label}</div>
    </div>
  );
}
function Divider() {
  return <div style={{ width: 1, background: "#eee" }} />;
}

function BottomNav({
  tab, setTab, locked,
}: {
  tab: string;
  setTab: (t: "wardrobe" | "outfits" | "looks" | "results" | "profile") => void;
  locked?: boolean;
}) {
  const t = useT();
  const tabs: { k: "wardrobe" | "outfits" | "looks" | "results" | "profile"; i: string; l: string; lockable: boolean; soonBadge?: "soon" | "locked" }[] = [
    { k: "wardrobe", i: "ti-hanger", l: t("nav.wardrobe"), lockable: false },
    { k: "outfits", i: "ti-shirt-sport", l: t("nav.outfits"), lockable: true, soonBadge: "locked" },
    { k: "looks", i: "ti-photo", l: t("nav.looks"), lockable: true, soonBadge: "locked" },
    { k: "results", i: "ti-sparkles", l: t("nav.results"), lockable: true, soonBadge: "locked" },
    { k: "profile", i: "ti-user", l: t("nav.profile"), lockable: false },
  ];
  return (
    <div className="bottom-nav">
      {tabs.map(({ k, i, l, lockable, soonBadge }) => {
        const isLocked = locked && lockable;
        const badgeLabel = soonBadge === "locked" ? t("nav.locked") : t("nav.soon");
        return (
          <button key={k} className={tab === k ? "active" : ""} onClick={() => { if (!isLocked) setTab(k); }} style={{ opacity: isLocked ? 0.5 : 1, cursor: isLocked ? "not-allowed" : "pointer", position: "relative" }}>
            <i className={`ti ${i}`} />
            <div>{l}</div>
            {isLocked && soonBadge && (
              <span style={{ position: "absolute", bottom: 2, left: "50%", transform: "translateX(-50%)", fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.08em", textTransform: "uppercase", background: "#E8E8E2", color: "#aaa", padding: "1px 4px", borderRadius: 2 }}>{badgeLabel}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────
function EmailCaptureSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(r);
  }, []);
  const close = () => {
    setOpen(false);
    setTimeout(onClose, 300);
  };
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const submit = async () => {
    if (!validEmail || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/save-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      if (!response.ok) {
        console.error("[email-capture] Brevo save failed silently");
      }
    } catch (error) {
      console.error("[email-capture] Network error:", error);
    } finally {
      setIsSubmitting(false);
      setSubmitted(true);
      setTimeout(close, 2000);
    }
  };
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(13,13,13,0.7)",
        zIndex: 50,
        opacity: open ? 1 : 0,
        transition: "opacity 300ms ease-out",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
      }}
      onClick={close}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 430,
          background: "#0D0D0D",
          borderRadius: "14px 14px 0 0",
          padding: "10px 20px 28px",
          transform: open ? "translateY(0)" : "translateY(100%)",
          transition: "transform 300ms ease-out",
        }}
      >
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
          <div style={{ width: 28, height: 3, background: "#333", borderRadius: 99 }} />
        </div>
        {submitted ? (
          <div style={{ textAlign: "center", padding: "16px 0 8px" }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                background: "#C8E600",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 14,
              }}
            >
              <i className="ti ti-check" style={{ fontSize: 20, color: "#0D0D0D" }} />
            </div>
            <div style={{ fontFamily: "Space Grotesk", fontWeight: 700, fontSize: 16, color: "#F0F0EB" }}>
              {t("email.success.title")}
            </div>
            <div style={{ fontFamily: "Space Grotesk", fontSize: 11, color: "#888", marginTop: 6 }}>
              {t("email.success.sub")}
            </div>
            <div
              style={{
                fontFamily: "Space Mono",
                fontSize: 11,
                color: "#C8E600",
                marginTop: 10,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
              }}
            >
              {t("email.success.closing")}
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                fontFamily: "Space Mono",
                fontSize: 10,
                color: "#C8E600",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
              }}
            >
              {t("email.eyebrow")}
            </div>
            <h2
              style={{
                fontFamily: "Space Grotesk",
                fontWeight: 700,
                fontSize: 18,
                color: "#F0F0EB",
                letterSpacing: "-0.03em",
                lineHeight: 1.2,
                margin: "8px 0 6px",
              }}
            >
              {t("email.title")}
            </h2>
            <div style={{ fontFamily: "Space Grotesk", fontSize: 11, color: "#888", marginBottom: 14 }}>
              {t("email.sub")}
            </div>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("email.placeholder")}
              className="email-capture-input"
              disabled={isSubmitting}
              style={{
                width: "100%",
                background: "#111",
                border: "1px solid #444",
                padding: "12px 14px",
                fontFamily: "Space Grotesk",
                fontSize: 13,
                color: "#F0F0EB",
                borderRadius: 0,
                outline: "none",
                marginBottom: 14,
                opacity: isSubmitting ? 0.6 : 1,
              }}
              onFocus={(e) => (e.currentTarget.style.borderColor = "#C8E600")}
              onBlur={(e) => (e.currentTarget.style.borderColor = "#444")}
              onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
            />
            <button
              onClick={submit}
              disabled={!validEmail || isSubmitting}
              className="btn"
              style={{
                background: validEmail && !isSubmitting ? "#C8E600" : "#1A1A1A",
                color: validEmail && !isSubmitting ? "#0D0D0D" : "#444",
              }}
            >
              {isSubmitting ? t("email.saving") : t("email.notify")}
            </button>
            <button
              onClick={close}
              disabled={isSubmitting}
              style={{
                display: "block",
                margin: "10px auto 0",
                fontFamily: "Space Mono",
                fontSize: 11,
                color: "#555",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                background: "none",
                border: 0,
              }}
            >
              {t("email.skip")}
            </button>
          </>
        )}
      </div>
      <style>{`.email-capture-input::placeholder{color:#555;}`}</style>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────
const DIRECTIONS: OutfitDirection[] = ["Everyday", "Polished", "Weekend", "Going out"];

function DirectionChips({ value, onChange }: { value: OutfitDirection; onChange: (d: OutfitDirection) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
      {DIRECTIONS.map((d) => {
        const active = d === value;
        return (
          <button
            key={d}
            onClick={() => onChange(d)}
            style={{
              background: active ? "#C8E600" : "transparent",
              color: active ? "#0D0D0D" : "#F0F0EB",
              border: active ? "1px solid #C8E600" : "1px solid #555",
              fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 11,
              letterSpacing: "0.08em", textTransform: "uppercase",
              padding: "8px 12px", cursor: "pointer",
            }}
          >
            {d}
          </button>
        );
      })}
    </div>
  );
}

function OutfitCard({
  outfit, wardrobe, addedSuggestionIds, onAddSuggestion, isSaved, onSaveOutfit, onViewInWardrobe,
}: {
  outfit: Outfit;
  wardrobe: WardrobeItem[];
  addedSuggestionIds: Set<string>;
  onAddSuggestion: (outfitId: string, suggestionId: string) => void;
  isSaved?: boolean;
  onSaveOutfit?: (outfitId: string) => void;
  onViewInWardrobe?: (wardrobeItemId: string) => void;
}) {
  const { t: tr } = useI18n();
  const anchor = wardrobe.find((w) => w.id === outfit.anchorItemId);
  return (
    <div style={{ background: "#FFFFFF", display: "flex", flexDirection: "column", border: "1px solid #E8E8E2" }}>
      {/* Meta strip */}
      <div style={{ padding: "8px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{
          background: "#0D0D0D", color: "#C8E600", fontFamily: "var(--font-mono)",
          fontSize: 10, letterSpacing: "0.12em", textTransform: "uppercase", padding: "3px 7px",
        }}>{outfit.direction}</span>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: "#666" }}>
          {outfit.weatherCategory} weather
        </span>
      </div>

      {outfit.vibe && (
        <div style={{ padding: "0 12px 6px", fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 13, color: "#0D0D0D" }}>
          {outfit.vibe}
        </div>
      )}

      {/* Anchor strip */}
      <div style={{ padding: "8px 12px", borderBottom: "1px solid #E8E8E2", display: "flex", gap: 10, alignItems: "center" }}>
        <div style={{ width: 32, height: 32, background: "#F0F0EB", border: "1px solid #E8E8E2", overflow: "hidden", flexShrink: 0 }}>
          {anchor?.thumb ? (
            <img src={anchor.thumb} alt={outfit.anchorName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <i className="ti ti-shirt" style={{ fontSize: 14, color: "#999" }} />
            </div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: "#888" }}>{tr("outfits.anchor.label")}</div>
          <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12, color: "#0D0D0D", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {outfit.anchorName}
          </div>
        </div>
        <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 13, color: "#0D0D0D" }}>
          {outfit.anchorScore}%
        </div>
      </div>

      {/* Suggested pieces — vertical list */}
      <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 10 }}>
        {outfit.suggestions.map((s) => {
          const isWardrobe = s.source === "wardrobe";
          const added = addedSuggestionIds.has(s.id);
          return (
            <div
              key={s.id}
              role={isWardrobe ? "button" : undefined}
              tabIndex={isWardrobe ? 0 : undefined}
              onClick={isWardrobe ? () => { if (s.wardrobeItemId && onViewInWardrobe) onViewInWardrobe(s.wardrobeItemId); } : undefined}
              onKeyDown={isWardrobe ? (e) => { if ((e.key === "Enter" || e.key === " ") && s.wardrobeItemId && onViewInWardrobe) { e.preventDefault(); onViewInWardrobe(s.wardrobeItemId); } } : undefined}
              style={{
                display: "flex", gap: 10, padding: 8, background: "#FFFFFF",
                border: "1px solid #E8E8E2",
                borderLeft: isWardrobe ? "3px solid #C8E600" : "1px solid #E8E8E2",
                cursor: isWardrobe ? "pointer" : "default",
              }}
            >
              {/* Image area */}
              <div style={{
                width: 80, height: 90, flexShrink: 0, background: "#F0F0EB",
                border: "1px solid #E8E8E2", overflow: "hidden",
                display: "flex", alignItems: "center", justifyContent: "center",
                position: "relative",
              }}>
                {isWardrobe ? (
                  s.imageUrl ? (
                    <img src={s.imageUrl} alt={s.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <i className="ti ti-shirt" style={{ fontSize: 18, color: "#999" }} />
                  )
                ) : s.rendering ? (
                  <div style={{
                    position: "absolute", inset: 0,
                    background: "linear-gradient(90deg, #F0F0EB 0%, #E0E0DB 50%, #F0F0EB 100%)",
                    backgroundSize: "200% 100%",
                    animation: "outfit-shimmer 1.4s ease-in-out infinite",
                  }} />
                ) : s.imageUrl ? (
                  <img src={s.imageUrl} alt={s.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : s.failed ? (
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#888", textAlign: "center", padding: 4, letterSpacing: "0.04em" }}>
                    {tr("outfits.image.failed")}
                  </div>
                ) : (
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#999", textAlign: "center", padding: 4, letterSpacing: "0.04em", lineHeight: 1.3 }}>
                    {tr("outfits.image.none")}
                  </div>
                )}
              </div>

              {/* Content */}
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                {/* Source badge */}
                <div>
                  <span style={{
                    display: "inline-block",
                    fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    padding: "2px 6px",
                    background: isWardrobe ? "#C8E600" : "transparent",
                    color: "#0D0D0D",
                    border: isWardrobe ? "1px solid #C8E600" : "1px solid #D8D8D2",
                  }}>
                    {isWardrobe ? tr("outfits.source.wardrobe") : tr("outfits.source.suggestion")}
                  </span>
                </div>

                {/* Name + colour dot */}
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{
                    width: 10, height: 10, borderRadius: "50%",
                    background: getColourSwatch(s.colour),
                    border: "1px solid rgba(0,0,0,0.15)", flexShrink: 0,
                  }} />
                  <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12, color: "#0D0D0D", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.name}
                  </div>
                </div>


                {/* Action — subtle link for wardrobe, primary button for external */}
                <div style={{ marginTop: 2 }}>
                  {isWardrobe ? (
                    <span
                      style={{
                        fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.08em",
                        textTransform: "uppercase", color: "#0D0D0D",
                        textDecoration: "underline", textUnderlineOffset: 2,
                      }}
                    >
                      {tr("outfits.viewInWardrobe")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); if (!added && !s.rendering) onAddSuggestion(outfit.id, s.id); }}
                      disabled={added || s.rendering}
                      style={{
                        fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        background: added ? "#0D0D0D" : "#C8E600",
                        color: added ? "#C8E600" : "#0D0D0D",
                        border: "1px solid #0D0D0D",
                        padding: "5px 9px",
                        cursor: added || s.rendering ? "default" : "pointer",
                        opacity: s.rendering ? 0.5 : 1,
                      }}
                    >
                      {added ? tr("outfits.addedToShoppingList.short") : tr("outfits.addToShoppingList.short")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Score + Save */}
      <div style={{ padding: "0 12px 8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", color: "#666" }}>
          score
        </div>
        <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 14, color: "#0D0D0D" }}>
          {outfit.score}%
        </div>
      </div>

      {onSaveOutfit && (
        <div style={{ padding: "0 12px 12px" }}>
          <button
            type="button"
            onClick={() => { if (!isSaved) onSaveOutfit(outfit.id); }}
            disabled={isSaved}
            style={{
              width: "100%", padding: "12px 14px", cursor: isSaved ? "default" : "pointer",
              background: isSaved ? "#0D0D0D" : "#C8E600", color: isSaved ? "#C8E600" : "#0D0D0D",
              border: "1px solid #0D0D0D",
              fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 11,
              letterSpacing: "0.1em", textTransform: "uppercase",
              display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            <i className={isSaved ? "ti ti-check" : "ti ti-bookmark"} style={{ fontSize: 14 }} />
            {isSaved ? "Saved" : "Save outfit"}
          </button>
        </div>
      )}
    </div>
  );
}

function OutfitsSwipe({
  outfits, wardrobe, onShowMore, addedSuggestionIds, onAddSuggestion,
  savedOutfitIds, onSaveOutfit, allDirectionsUsed, onViewInWardrobe,
}: {
  outfits: Outfit[];
  wardrobe: WardrobeItem[];
  onShowMore: () => void;
  addedSuggestionIds: Set<string>;
  onAddSuggestion: (outfitId: string, suggestionId: string) => void;
  savedOutfitIds: Set<string>;
  onSaveOutfit: (outfitId: string) => void;
  allDirectionsUsed: boolean;
  onViewInWardrobe?: (wardrobeItemId: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const topId = outfits[0]?.id;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, behavior: "auto" });
    setIndex(0);
  }, [topId]);
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== index) setIndex(i);
  };
  const goTo = (i: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, paddingBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 14 }}>
        {outfits.map((_, i) => (
          <button
            key={i}
            onClick={() => goTo(i)}
            aria-label={`Outfit ${i + 1}`}
            style={{
              width: 8, height: 8, borderRadius: "50%",
              background: i === index ? "#C8E600" : "#C8C8C0",
              border: 0, cursor: "pointer", padding: 0, transition: "background 160ms ease",
            }}
          />
        ))}
      </div>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        style={{
          display: "flex", overflowX: "auto", scrollSnapType: "x mandatory",
          scrollbarWidth: "none", WebkitOverflowScrolling: "touch", gap: 0,
        }}
      >
        {outfits.map((outfit) => (
          <div key={outfit.id} style={{ flex: "0 0 100%", scrollSnapAlign: "center", width: "100%" }}>
            <OutfitCard
              outfit={outfit}
              wardrobe={wardrobe}
              addedSuggestionIds={addedSuggestionIds}
              onAddSuggestion={onAddSuggestion}
              isSaved={savedOutfitIds.has(outfit.id)}
              onSaveOutfit={onSaveOutfit}
              onViewInWardrobe={onViewInWardrobe}
            />
          </div>
        ))}
      </div>
      {allDirectionsUsed ? (
        <div style={{ marginTop: 14, padding: "14px 16px", border: "1px solid #D8D8D2", background: "#FFFFFF", textAlign: "center", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.06em", color: "#0D0D0D" }}>
          You've explored all four styling directions.
        </div>
      ) : (
        <button
          onClick={onShowMore}
          style={{
            background: "#C8E600", border: "1px solid #0D0D0D",
            fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 11,
            color: "#0D0D0D", letterSpacing: "0.08em", textTransform: "uppercase",
            padding: "14px 20px", cursor: "pointer", display: "block",
            width: "100%", textAlign: "center", marginTop: 14,
          }}
        >
          SHOW ME SOMETHING ELSE
        </button>
      )}
    </div>
  );
}


function AnchorPicker({
  wardrobe, currentAnchorId, onPick, onClose,
}: {
  wardrobe: WardrobeItem[];
  currentAnchorId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const eligible = wardrobe.filter(isEligibleAnchor);
  const navTop = "calc(72px + env(safe-area-inset-bottom))";
  return (
    <div role="dialog" aria-modal="true" style={{ position: "fixed", left: 0, right: 0, top: 0, bottom: navTop, zIndex: 60 }} onClick={onClose}>
      <div style={{ position: "absolute", inset: 0, background: "rgba(13,13,13,0.55)" }} />
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "absolute", left: "50%", bottom: 0, transform: "translateX(-50%)",
          width: "100%", maxWidth: 430, background: "#F0F0EB",
          padding: "16px 20px", borderTop: "4px solid #C8E600",
          boxShadow: "0 -10px 30px rgba(0,0,0,0.18)",
          maxHeight: "70vh", display: "flex", flexDirection: "column",
        }}
      >
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "#666", marginBottom: 4 }}>Styling this item</div>
        <h2 style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 18, color: "#0D0D0D", margin: "0 0 12px" }}>Pick a piece to style</h2>
        <div style={{ overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, paddingBottom: 12 }}>
          {eligible.length === 0 && (
            <p style={{ gridColumn: "1 / -1", fontFamily: '"Space Mono", monospace', fontSize: 12, color: "#666" }}>
              No eligible items. Underwear, swimwear and sleepwear can't be used as anchors.
            </p>
          )}
          {eligible.map((it) => {
            const active = it.id === currentAnchorId;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => { onPick(it.id); onClose(); }}
                style={{
                  background: "#FFFFFF", border: active ? "2px solid #0D0D0D" : "1px solid #D8D8D2",
                  padding: 4, cursor: "pointer", display: "flex", flexDirection: "column", gap: 4, textAlign: "left",
                }}
              >
                <div style={{ width: "100%", aspectRatio: "1 / 1", background: "#F0F0EB", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {it.thumb ? (
                    <img src={it.thumb} alt={it.garmentType || it.category} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <i className="ti ti-shirt" style={{ fontSize: 18, color: "#999" }} />
                  )}
                </div>
                <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 10, color: "#0D0D0D", lineHeight: 1.2, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                  {it.colour} {it.garmentType || it.category}
                </div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#666" }}>{it.paletteScore}%</div>
              </button>
            );
          })}
        </div>
        <button
          onClick={onClose}
          style={{
            background: "transparent", color: "#0D0D0D", border: "1px solid #0D0D0D",
            fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12,
            letterSpacing: "0.1em", textTransform: "uppercase", padding: "12px 16px", cursor: "pointer",
          }}
        >Cancel</button>
      </div>
    </div>
  );
}

function ScreenOutfits({
  wardrobe, colour, kibbe, outfits, shoppingList, savedOutfits, anchorItemId, status, error,
  direction, onDirectionChange,
  onGenerate, onRegenerate, onSelectAnchor,
  onSaveOutfit, onRemoveSavedOutfit,
  onAddToShoppingList, onRemoveFromShoppingList, onAddItems,
  generatedDirections, onViewInWardrobe,
}: {
  wardrobe: WardrobeItem[];
  colour: ColourResult | null;
  kibbe: KibbeResult | null;
  outfits: Outfit[] | null;
  shoppingList: ShoppingItem[];
  savedOutfits: Outfit[];
  anchorItemId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  direction: OutfitDirection;
  onDirectionChange: (d: OutfitDirection) => void;
  onGenerate: (d: OutfitDirection) => void;
  onRegenerate: (d: OutfitDirection) => void;
  onSelectAnchor: (id: string) => void;
  onSaveOutfit: (outfitId: string) => void;
  onRemoveSavedOutfit: (outfitId: string) => void;
  onAddToShoppingList: (outfitId: string, suggestionId: string) => void;
  onRemoveFromShoppingList: (id: string) => void;
  onAddItems: () => void;
  generatedDirections: OutfitDirection[];
  onViewInWardrobe?: (wardrobeItemId: string) => void;
}) {
  const { t: tr } = useI18n();
  const dirLabel = (d: OutfitDirection) => directionLabel(d, tr);
  const [tab, setTab] = useState<"generated" | "saved" | "shopping">("generated");
  const [toast, setToast] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerChoice, setPickerChoice] = useState<OutfitDirection>(direction);
  const [anchorPickerOpen, setAnchorPickerOpen] = useState(false);
  const navReserve = "calc(72px + 24px + env(safe-area-inset-bottom))";
  const navTop = "calc(72px + env(safe-area-inset-bottom))";


  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => { setPickerChoice(direction); }, [direction]);

  // Resolve the effective anchor: explicit selection → lowest-scoring eligible default.
  const eligible = wardrobe.filter(isEligibleAnchor);
  const defaultAnchor = [...eligible].sort((a, b) => (a.paletteScore || 0) - (b.paletteScore || 0))[0];
  const anchor = (anchorItemId && wardrobe.find((w) => w.id === anchorItemId)) || defaultAnchor || null;

  const addedSuggestionIds = useMemo(() => new Set(shoppingList.map((s) => s.suggestionId)), [shoppingList]);
  const savedOutfitIds = useMemo(() => new Set(savedOutfits.map((o) => o.id)), [savedOutfits]);
  const allDirectionsUsed = DIRECTIONS.every((d) => generatedDirections.includes(d));
  const remainingDirections = DIRECTIONS.filter((d) => !generatedDirections.includes(d));

  const handleAddSuggestion = (outfitId: string, suggestionId: string) => {
    if (addedSuggestionIds.has(suggestionId)) return;
    if (shoppingList.length >= 10) {
      setToast(tr("outfits.shoppingFull"));
      return;
    }
    onAddToShoppingList(outfitId, suggestionId);
    setToast(tr("outfits.addedConfirm"));
  };

  const handleSaveOutfit = (outfitId: string) => {
    if (savedOutfitIds.has(outfitId)) return;
    onSaveOutfit(outfitId);
    setToast(tr("outfits.savedConfirm"));
  };

  // Open the "show me something else" picker — default-select the first unused direction.
  const openMorePicker = () => {
    const first = remainingDirections[0] ?? direction;
    setPickerChoice(first);
    setPickerOpen(true);
  };


  // STATE 1 — no wardrobe items
  if (wardrobe.length === 0) {
    return (
      <div className="screen has-nav" style={{ background: "#F0F0EB" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: "#0D0D0D" }}>{tr("outfits.title")}</div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 20px" }}>
          <div style={{ width: 56, height: 56, background: "#0D0D0D", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 24 }}>
            <div style={{ width: 22, height: 22, border: "2px solid #C8E600" }} />
          </div>
          <h1 style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 28, lineHeight: 1.15, letterSpacing: "-0.02em", margin: "0 0 12px", color: "#0D0D0D", whiteSpace: "pre-line" }}>{tr("outfits.empty.title")}</h1>
          <p style={{ fontFamily: '"Space Mono", monospace', fontSize: 13, lineHeight: 1.55, color: "#0D0D0D", maxWidth: 280, margin: "0 0 28px" }}>
            {tr("outfits.empty.body")}
          </p>
          <button
            onClick={onAddItems}
            style={{
              background: "#0D0D0D", color: "#F0F0EB", border: 0,
              fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 13,
              letterSpacing: "0.08em", textTransform: "uppercase",
              padding: "16px 22px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 10,
            }}
          >
            {tr("outfits.empty.cta")} <span>→</span>
          </button>
        </div>
      </div>
    );
  }

  const SubTabs = (
    <div style={{ display: "flex", gap: 0, marginTop: 14, marginBottom: 16, borderBottom: "1px solid #D8D8D2" }}>
      {(["generated", "saved", "shopping"] as const).map((t) => {
        const active = tab === t;
        const label =
          t === "generated" ? tr("outfits.generated") :
          t === "saved" ? `${tr("outfits.saved")}${savedOutfits.length ? ` (${savedOutfits.length})` : ""}` :
          `${tr("outfits.shoppingList")}${shoppingList.length ? ` (${shoppingList.length})` : ""}`;
        return (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              background: "transparent", border: 0,
              fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12,
              letterSpacing: "0.08em", textTransform: "uppercase",
              padding: "10px 12px", marginRight: 2, cursor: "pointer",
              color: active ? "#0D0D0D" : "#888",
              borderBottom: active ? "2px solid #0D0D0D" : "2px solid transparent",
              marginBottom: -1,
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );

  const AnchorBar = anchor ? (
    <div style={{ background: "#FFFFFF", border: "1px solid #E8E8E2", padding: 10, marginBottom: 14, display: "flex", gap: 12, alignItems: "center" }}>
      <div style={{ width: 52, height: 52, background: "#F0F0EB", border: "1px solid #E8E8E2", overflow: "hidden", flexShrink: 0 }}>
        {anchor.thumb ? (
          <img src={anchor.thumb} alt={anchor.garmentType || anchor.category} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <i className="ti ti-shirt" style={{ fontSize: 18, color: "#999" }} />
          </div>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: "#666" }}>{tr("outfits.stylingThisItem")}</div>
        <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 13, color: "#0D0D0D", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {anchor.colour} {anchor.garmentType || anchor.category}
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#0D0D0D" }}>{anchor.paletteScore}%</div>
      </div>
      <button
        type="button"
        onClick={() => setAnchorPickerOpen(true)}
        style={{
          background: "transparent", color: "#0D0D0D", border: "1px solid #0D0D0D",
          fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 10,
          letterSpacing: "0.1em", textTransform: "uppercase", padding: "8px 10px", cursor: "pointer",
        }}
      >
        {tr("outfits.changeAnchor")}
      </button>
    </div>
  ) : null;

  // SAVED OUTFITS tab
  if (tab === "saved") {
    return (
      <div className="screen has-nav" style={{ background: "#F0F0EB" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: "#0D0D0D" }}>{tr("outfits.title")}</div>
        {SubTabs}
        {savedOutfits.length === 0 ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "40px 20px" }}>
            <h2 style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 22, margin: "0 0 10px", color: "#0D0D0D" }}>{tr("outfits.saved.empty.title")}</h2>
            <p style={{ fontFamily: '"Space Mono", monospace', fontSize: 12, lineHeight: 1.55, color: "#444", maxWidth: 280 }}>
              {tr("outfits.saved.empty.body")}
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: 20 }}>
            {savedOutfits.map((o) => (
              <div key={o.id} style={{ position: "relative" }}>
                <OutfitCard
                  outfit={o}
                  wardrobe={wardrobe}
                  addedSuggestionIds={addedSuggestionIds}
                  onAddSuggestion={handleAddSuggestion}
                  onViewInWardrobe={onViewInWardrobe}
                />
                <button
                  type="button"
                  onClick={() => onRemoveSavedOutfit(o.id)}
                  aria-label={tr("outfits.saved.removeAria")}
                  style={{
                    position: "absolute", top: 8, right: 8,
                    width: 30, height: 30, borderRadius: "50%",
                    background: "#FFFFFF", border: "1px solid #0D0D0D",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    cursor: "pointer", color: "#0D0D0D", boxShadow: "0 1px 4px rgba(0,0,0,0.12)",
                  }}
                >
                  <i className="ti ti-x" style={{ fontSize: 14 }} />
                </button>
              </div>
            ))}
          </div>
        )}
        {toast && (
          <div role="status" style={{ position: "fixed", left: "50%", bottom: 100, transform: "translateX(-50%)", background: "#0D0D0D", color: "#C8E600", fontFamily: "var(--font-mono)", fontSize: 11, padding: "10px 14px", letterSpacing: "0.06em", zIndex: 50 }}>
            ✓ {toast}
          </div>
        )}
      </div>
    );
  }

  // SHOPPING LIST tab
  if (tab === "shopping") {
    return (
      <div className="screen has-nav" style={{ background: "#F0F0EB" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: "#0D0D0D" }}>{tr("outfits.title")}</div>
        {SubTabs}
        {shoppingList.length === 0 ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "40px 20px" }}>
            <h2 style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 22, margin: "0 0 10px", color: "#0D0D0D" }}>{tr("outfits.shopping.empty.title")}</h2>
            <p style={{ fontFamily: '"Space Mono", monospace', fontSize: 12, lineHeight: 1.55, color: "#444", maxWidth: 280 }}>
              {tr("outfits.shopping.empty.body")}
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingBottom: 20 }}>
            {shoppingList.map((it) => (
              <div key={it.id} style={{ background: "#FFFFFF", border: "1px solid #E8E8E2", padding: 10, display: "flex", gap: 10, alignItems: "stretch" }}>
                <div style={{ width: 72, height: 72, background: "#F0F0EB", border: "1px solid #E8E8E2", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {it.imageDataUrl || it.imageUrl ? (
                    <img src={it.imageDataUrl || it.imageUrl} alt={it.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <i className="ti ti-shirt" style={{ fontSize: 22, color: "#999" }} />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                  <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 13, color: "#0D0D0D", lineHeight: 1.25 }}>{it.name}</div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#666" }}>
                    {it.category}{it.colour ? ` · ${it.colour}` : ""}
                  </div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#666", marginTop: 4 }}>
                    {tr("outfits.shopping.from")} {dirLabel(it.direction as OutfitDirection)} {tr("outfits.shopping.lookWith")} {it.anchorName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveFromShoppingList(it.id)}
                  aria-label={tr("outfits.shopping.removeAria")}
                  style={{
                    background: "transparent", border: "1px solid #D8D8D2",
                    width: 32, height: 32, alignSelf: "center",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    cursor: "pointer", color: "#0D0D0D",
                  }}
                >
                  <i className="ti ti-x" style={{ fontSize: 14 }} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // GENERATED tab — loading
  if (status === "loading") {
    return (
      <div className="screen has-nav" style={{ background: "#F0F0EB", pointerEvents: "none" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: "#0D0D0D" }}>{tr("outfits.title")}</div>
        {SubTabs}
        {AnchorBar}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 20px" }}>
          <div style={{ width: 36, height: 36, border: "3px solid #0D0D0D", borderTopColor: "transparent", borderRadius: "50%", animation: "outfit-spin 0.9s linear infinite", marginBottom: 24 }} />
          <h2 style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 24, margin: "0 0 12px", color: "#0D0D0D" }}>{tr("outfits.loading.title")}</h2>
          <p style={{ fontFamily: '"Space Mono", monospace', fontSize: 13, lineHeight: 1.55, color: "#0D0D0D", maxWidth: 280 }}>
            {tr("outfits.loading.body")}
          </p>
        </div>
        <style>{`@keyframes outfit-spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  // GENERATED tab — ready
  if (status === "ready" && outfits && outfits.length > 0) {
    return (
      <div className="screen has-nav" style={{ background: "#F0F0EB" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: "#0D0D0D" }}>{tr("outfits.title")}</div>
        {SubTabs}
        {AnchorBar}
        <OutfitsSwipe
          outfits={outfits}
          wardrobe={wardrobe}
          onShowMore={openMorePicker}
          addedSuggestionIds={addedSuggestionIds}
          onAddSuggestion={handleAddSuggestion}
          savedOutfitIds={savedOutfitIds}
          onSaveOutfit={handleSaveOutfit}
          allDirectionsUsed={allDirectionsUsed}
          onViewInWardrobe={onViewInWardrobe}
        />
        {toast && (
          <div role="status" style={{ position: "fixed", left: "50%", bottom: 100, transform: "translateX(-50%)", background: "#0D0D0D", color: "#C8E600", fontFamily: "var(--font-mono)", fontSize: 11, padding: "10px 14px", letterSpacing: "0.06em", zIndex: 50 }}>
            ✓ {toast}
          </div>
        )}
        {pickerOpen && (
          <div role="dialog" aria-modal="true" style={{ position: "fixed", left: 0, right: 0, top: 0, bottom: navTop, zIndex: 60 }} onClick={() => setPickerOpen(false)}>
            <div style={{ position: "absolute", inset: 0, background: "rgba(13,13,13,0.55)" }} />
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "absolute", left: "50%", bottom: 0, transform: "translateX(-50%)",
                width: "100%", maxWidth: 430, background: "#F0F0EB",
                padding: "16px 20px", borderTop: "4px solid #C8E600",
                boxShadow: "0 -10px 30px rgba(0,0,0,0.18)",
              }}
            >
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "#666", marginBottom: 4 }}>{tr("outfits.picker.eyebrow")}</div>
              <h2 style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 18, color: "#0D0D0D", margin: "0 0 10px" }}>{tr("outfits.picker.title")}</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
                {DIRECTIONS.map((d) => {
                  const used = generatedDirections.includes(d);
                  const active = d === pickerChoice && !used;
                  return (
                    <button
                      key={d}
                      onClick={() => { if (!used) setPickerChoice(d); }}
                      disabled={used}
                      style={{
                        background: active ? "#0D0D0D" : "#FFFFFF",
                        color: used ? "#999" : active ? "#C8E600" : "#0D0D0D",
                        border: active ? "1px solid #0D0D0D" : "1px solid #D8D8D2",
                        padding: "10px 14px", textAlign: "left",
                        cursor: used ? "not-allowed" : "pointer",
                        opacity: used ? 0.7 : 1,
                        fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 13,
                        letterSpacing: "0.04em", display: "flex", alignItems: "center", justifyContent: "space-between",
                      }}
                    >
                      <span>{used ? `✓ ${dirLabel(d)}` : dirLabel(d)}</span>
                      {active && <i className="ti ti-check" style={{ fontSize: 15, color: "#C8E600" }} />}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={() => setPickerOpen(false)}
                  style={{
                    flex: 1, background: "transparent", color: "#0D0D0D", border: "1px solid #0D0D0D",
                    fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12,
                    letterSpacing: "0.1em", textTransform: "uppercase", padding: "14px 16px", cursor: "pointer",
                  }}
                >{tr("common.cancel")}</button>
                <button
                  onClick={() => { if (!generatedDirections.includes(pickerChoice)) { setPickerOpen(false); onRegenerate(pickerChoice); } }}
                  disabled={generatedDirections.includes(pickerChoice)}
                  style={{
                    flex: 2,
                    background: generatedDirections.includes(pickerChoice) ? "#D8D8D2" : "#C8E600",
                    color: "#0D0D0D", border: 0,
                    fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12,
                    letterSpacing: "0.1em", textTransform: "uppercase", padding: "14px 16px",
                    cursor: generatedDirections.includes(pickerChoice) ? "not-allowed" : "pointer",
                    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
                  }}
                >{tr("outfits.generateShort")} →</button>
              </div>
            </div>
          </div>
        )}
        {anchorPickerOpen && (
          <AnchorPicker wardrobe={wardrobe} currentAnchorId={anchor?.id || null} onPick={onSelectAnchor} onClose={() => setAnchorPickerOpen(false)} />
        )}
        <style>{`@keyframes outfit-spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  // STATE 2 — items exist, not generated yet
  return (
    <div className="screen has-nav" style={{ background: "#F0F0EB", overflow: "hidden", paddingBottom: navReserve }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: "#0D0D0D" }}>{tr("outfits.title")}</div>
      {SubTabs}
      {AnchorBar}
      <div style={{ flex: 1 }} />

      <div role="dialog" aria-modal="true" style={{ position: "fixed", left: 0, right: 0, top: 0, bottom: navTop, zIndex: 45, pointerEvents: "none" }}>
        <div style={{ position: "absolute", inset: 0, background: "rgba(13,13,13,0.08)" }} />
        <div
          style={{
            position: "absolute", left: "50%", bottom: 0, transform: "translateX(-50%)",
            width: "100%", maxWidth: 430, background: "#F0F0EB",
            borderTop: "4px solid #C8E600", boxShadow: "0 -10px 30px rgba(0,0,0,0.12)",
            padding: "14px 20px 16px", pointerEvents: "auto",
          }}
        >
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "#666", marginBottom: 4 }}>{tr("outfits.picker.eyebrow")}</div>
          <h1 style={{ fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 18, lineHeight: 1.2, color: "#0D0D0D", margin: "0 0 8px" }}>
            {tr("outfits.intro.titleA")}{anchor ? ` ${tr("outfits.intro.titleYour")} ${anchor.colour} ${anchor.garmentType || anchor.category}` : ` ${tr("outfits.intro.titleThis")}`}.
          </h1>
          <p style={{ fontFamily: '"Space Mono", monospace', fontSize: 11, lineHeight: 1.45, color: "#555", margin: "0 0 12px" }}>
            {tr("outfits.intro.body")}{colour ? ` (${colour.season})` : ""}{kibbe ? ` · ${kibbe.type}` : ""}.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
            {DIRECTIONS.map((d) => {
              const used = generatedDirections.includes(d);
              const active = d === direction && !used;
              return (
                <button
                  key={d}
                  onClick={() => { if (!used) onDirectionChange(d); }}
                  disabled={used}
                  style={{
                    background: active ? "#0D0D0D" : "#FFFFFF",
                    color: used ? "#999" : active ? "#C8E600" : "#0D0D0D",
                    border: active ? "1px solid #0D0D0D" : "1px solid #D8D8D2",
                    padding: "10px 14px", textAlign: "left",
                    cursor: used ? "not-allowed" : "pointer",
                    opacity: used ? 0.7 : 1,
                    fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 13,
                    letterSpacing: "0.04em", display: "flex", alignItems: "center", justifyContent: "space-between",
                    minHeight: 44,
                  }}
                >
                  <span>{used ? `✓ ${dirLabel(d)}` : dirLabel(d)}</span>
                  {active && <i className="ti ti-check" style={{ fontSize: 15, color: "#C8E600" }} />}
                </button>
              );
            })}
          </div>

          {allDirectionsUsed && (
            <div style={{ marginBottom: 12, padding: "12px 14px", border: "1px solid #D8D8D2", background: "#FFFFFF", textAlign: "center", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.06em", color: "#0D0D0D" }}>
              {tr("outfits.allDirectionsUsed")}
            </div>
          )}

          {error && (
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#B42318", marginBottom: 10 }}>
              {error}
              {error.includes("everyday clothing item") && (
                <button
                  onClick={onAddItems}
                  style={{
                    display: "block", marginTop: 10, width: "100%",
                    background: "#0D0D0D", color: "#C8E600", border: 0,
                    fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12,
                    letterSpacing: "0.1em", textTransform: "uppercase",
                    padding: "12px 16px", cursor: "pointer",
                  }}
                >
                  {tr("outfits.goToWardrobe")} →
                </button>
              )}
            </div>
          )}

          {!allDirectionsUsed && (
            <button
              onClick={() => { if (!generatedDirections.includes(direction)) onGenerate(direction); }}
              disabled={generatedDirections.includes(direction)}
              style={{
                width: "100%",
                background: generatedDirections.includes(direction) ? "#D8D8D2" : "#C8E600",
                color: "#0D0D0D", border: 0,
                fontFamily: '"Space Grotesk", sans-serif', fontWeight: 700, fontSize: 12,
                letterSpacing: "0.1em", textTransform: "uppercase",
                padding: "14px 18px",
                cursor: generatedDirections.includes(direction) ? "not-allowed" : "pointer",
                display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
              }}
            >
              {tr("outfits.generate")} <span>→</span>
            </button>
          )}
        </div>
      </div>
      {anchorPickerOpen && (
        <AnchorPicker wardrobe={wardrobe} currentAnchorId={anchor?.id || null} onPick={onSelectAnchor} onClose={() => setAnchorPickerOpen(false)} />
      )}
    </div>
  );
}

function OutfitTile({ image, name, loading, failed }: { image?: string; name: string; loading: boolean; failed?: boolean }) {
  return (
    <div style={{ background: "#FFFFFF", border: "1px solid #E8E8E2", padding: 6, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ width: "100%", aspectRatio: "1 / 1", background: "#F0F0EB", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {loading ? (
          <div style={{ width: 18, height: 18, border: "2px solid #0D0D0D", borderTopColor: "transparent", borderRadius: "50%", animation: "outfit-spin 0.9s linear infinite" }} />
        ) : image ? (
          <img src={image} alt={name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : failed ? (
          <i className="ti ti-photo-off" style={{ fontSize: 18, color: "#999" }} />
        ) : (
          <i className="ti ti-shirt" style={{ fontSize: 18, color: "#999" }} />
        )}
      </div>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, lineHeight: 1.3, color: "#0D0D0D", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
        {name}
      </div>
    </div>
  );
}


