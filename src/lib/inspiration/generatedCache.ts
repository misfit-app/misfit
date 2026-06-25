// Local cache for AI-generated inspiration items.
// Backed by localStorage so generated images persist across sessions and
// future outfits reuse them before triggering another generation call.

import type { InspirationItem, Slot } from "./types";

const STORAGE_KEY = "misfit:generated_inspiration_items";

let inMemory: InspirationItem[] | null = null;

function readStore(): InspirationItem[] {
  if (inMemory) return inMemory;
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    inMemory = raw ? (JSON.parse(raw) as InspirationItem[]) : [];
  } catch {
    inMemory = [];
  }
  return inMemory!;
}

function writeStore(items: InspirationItem[]) {
  inMemory = items;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    /* quota — keep in memory only */
  }
}

export function cacheKey(slot: Slot, colour: string, season: string, kibbe: string): string {
  return `${slot}|${colour}|${season}|${kibbe}`.toLowerCase();
}

export function getCachedGeneratedItem(key: string): InspirationItem | null {
  return readStore().find((it) => it.id === `gen-${key}`) ?? null;
}

export function getAllGeneratedItems(): InspirationItem[] {
  return readStore();
}

export function cacheGeneratedItem(item: InspirationItem): InspirationItem {
  const all = readStore().filter((it) => it.id !== item.id);
  all.push(item);
  writeStore(all);
  return item;
}
