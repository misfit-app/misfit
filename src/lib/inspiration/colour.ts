// Centralised colour handling. The swatch always reads `colourHex` from the
// resolved item — so wardrobe / database / generated paths can never disagree.

const FAMILY_HEX: Record<string, string> = {
  black: "#1A1A1A", charcoal: "#2F2F2F",
  white: "#F4F1EA", ivory: "#F1ECDF", cream: "#EDE4CC",
  grey: "#9A9A9A", gray: "#9A9A9A",
  navy: "#1E2A44", dark_blue: "#1E2A44", blue: "#3F5C8C", sky_blue: "#A9C6DE",
  brown: "#6E4A2E", chocolate: "#4B2E1E", espresso: "#3A241A",
  camel: "#B68A5E", tan: "#C9A37A", taupe: "#A39082", beige: "#D9C7A7",
  red: "#9B2D2D", burgundy: "#5D1A1F", wine: "#5D1A1F",
  pink: "#E3B7BE", blush: "#E8C4C0", rose: "#C77E84",
  green: "#3E5E3B", olive: "#6B6B3F", forest: "#2E4730", sage: "#9EB39A",
  yellow: "#E0C160", gold: "#B89253", mustard: "#C28D2C",
  orange: "#C0703B", rust: "#9A4B25", terracotta: "#B86B47",
  purple: "#5D3A6B", lavender: "#B6A6C9", plum: "#5A2A4A",
  silver: "#B7B7B7",
};

const CLUSTERS: string[][] = [
  ["camel", "tan", "taupe", "beige"],
  ["ivory", "cream", "white"],
  ["black", "charcoal"],
  ["grey", "gray"],
  ["navy", "dark_blue"],
  ["chocolate", "brown", "espresso"],
  ["pink", "blush", "rose"],
  ["olive", "forest", "green", "sage"],
  ["burgundy", "wine", "red"],
  ["lavender", "plum", "purple"],
];

export function normaliseColour(c: string | null | undefined): string {
  return String(c ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function colourFamily(c: string | null | undefined): string | null {
  const k = normaliseColour(c);
  if (!k) return null;
  for (const cl of CLUSTERS) if (cl.includes(k)) return cl[0];
  return k;
}

export function colourSwatchHex(colour: string | null | undefined, hex?: string | null): string {
  if (hex && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)) return hex;
  const k = normaliseColour(colour);
  if (FAMILY_HEX[k]) return FAMILY_HEX[k];
  const family = colourFamily(colour);
  if (family && FAMILY_HEX[family]) return FAMILY_HEX[family];
  return "#9A9A9A";
}

export function coloursMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = normaliseColour(a), kb = normaliseColour(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  for (const cl of CLUSTERS) if (cl.includes(ka) && cl.includes(kb)) return true;
  return false;
}

// 0..1 — used for `findBestItem` scoring.
export function colourSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const ka = normaliseColour(a), kb = normaliseColour(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  for (const cl of CLUSTERS) if (cl.includes(ka) && cl.includes(kb)) return 0.85;
  return 0;
}
