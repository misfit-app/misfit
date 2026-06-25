import type { Slot } from "./types";

// Single normalisation table. Any new garment type goes here, nowhere else.
const CATEGORY_TO_SLOT: Record<string, Slot> = {
  // tops
  top: "TOP", shirt: "TOP", blouse: "TOP", tee: "TOP", t_shirt: "TOP", tshirt: "TOP",
  knit: "TOP", knit_top: "TOP", sweater: "TOP", cardigan: "TOP", tank: "TOP", camisole: "TOP",
  turtleneck: "TOP", polo: "TOP",
  // bottoms
  trousers: "BOTTOM", pants: "BOTTOM", pant: "BOTTOM", wide_leg_trousers: "BOTTOM",
  barrel_trousers: "BOTTOM", jeans: "BOTTOM", denim: "BOTTOM", shorts: "BOTTOM",
  skirt: "BOTTOM", midi_skirt: "BOTTOM", maxi_skirt: "BOTTOM", mini_skirt: "BOTTOM",
  // dresses
  dress: "DRESS", midi_dress: "DRESS", maxi_dress: "DRESS", mini_dress: "DRESS",
  jumpsuit: "DRESS",
  // outerwear
  coat: "OUTERWEAR", trench: "OUTERWEAR", blazer: "OUTERWEAR", jacket: "OUTERWEAR",
  puffer: "OUTERWEAR", parka: "OUTERWEAR", overcoat: "OUTERWEAR",
  // shoes
  shoes: "SHOES", boots: "SHOES", boot: "SHOES", ankle_boots: "SHOES", loafers: "SHOES",
  flats: "SHOES", heels: "SHOES", pumps: "SHOES", sandals: "SHOES", sneakers: "SHOES",
  mules: "SHOES", mary_janes: "SHOES",
  // bags
  bag: "BAG", tote: "BAG", crossbody: "BAG", clutch: "BAG", shoulder_bag: "BAG", hobo: "BAG",
  // accessories
  belt: "ACCESSORY", scarf: "ACCESSORY", hat: "ACCESSORY", sunglasses: "ACCESSORY",
  jewellery: "ACCESSORY", jewelry: "ACCESSORY", necklace: "ACCESSORY", earrings: "ACCESSORY",
};

export function normaliseCategoryKey(cat: string | null | undefined): string {
  return String(cat ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function categoryToSlot(category: string | null | undefined): Slot | null {
  const k = normaliseCategoryKey(category);
  if (!k) return null;
  if (CATEGORY_TO_SLOT[k]) return CATEGORY_TO_SLOT[k];
  // suffix fallbacks
  if (k.includes("dress")) return "DRESS";
  if (k.includes("skirt") || k.includes("trouser") || k.includes("pant") || k.includes("jean")) return "BOTTOM";
  if (k.includes("boot") || k.includes("sneaker") || k.includes("heel") || k.includes("loafer") || k.includes("flat") || k.includes("sandal") || k.includes("mule")) return "SHOES";
  if (k.includes("bag") || k.includes("clutch") || k.includes("tote")) return "BAG";
  if (k.includes("coat") || k.includes("blazer") || k.includes("jacket") || k.includes("trench")) return "OUTERWEAR";
  if (k.includes("knit") || k.includes("sweater") || k.includes("shirt") || k.includes("top") || k.includes("tee")) return "TOP";
  return null;
}

export function slotsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const sa = categoryToSlot(a);
  const sb = categoryToSlot(b);
  return !!sa && sa === sb;
}

export function prettify(s: string | null | undefined): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}
