# Outfit Generation Refactor

A structural refactor of the styling/outfit feature only. Onboarding, analyses, translations, wardrobe, shopping list, profile, persistence, and navigation are untouched. User-facing experience (Looks feed + Complete-the-Look + Style-this from a wardrobe item) is preserved; the internals are rebuilt.

## Goals

- One inspiration database, one service, one matcher, one renderer.
- Wardrobe first → inspiration database second → AI generation only as a true last resort.
- AI never invents items independently; it picks from a shortlist of real DB items, or triggers a single missing-item generation that is then cached as a first-class inspiration record.
- Image, name, colour swatch, and Pinterest URL on a suggestion card always come from the same resolved record.

## New module layout

```text
src/lib/inspiration/
  types.ts              InspirationItem (canonical), OutfitSlot, ResolvedSuggestion
  categories.ts         normalizeCategory() → TOP|BOTTOM|DRESS|OUTERWEAR|SHOES|BAG|ACCESSORY
  colour.ts             colour similarity + season compatibility helpers
  inspirationEngine.ts  THE service: getEligibleItems / findBestItem /
                        generateMissingItem / cacheGeneratedItem / resolveSuggestion
  outfitEngine.ts       Orchestrator: anchor → structure → slots → resolve each slot
  generatedCache.ts     In-memory + localStorage cache of AI-generated inspiration items,
                        shaped identically to DB items so they merge into the pool
```

`src/data/inspiration_library.json` becomes the single source of truth, normalized once on load into `InspirationItem[]`. `src/data/inspiration_database.json` and `src/lib/inspirationData.ts`, `src/lib/inspirationMatcher.ts`, `src/lib/lookMatcher.ts`, `src/lib/stylingEngine.ts` are removed.

API routes: `src/routes/api/illustrate-piece.ts` is replaced by `src/routes/api/generate-inspiration-item.ts` (single item, fashion-inspiration aesthetic, returns a full `InspirationItem` shape). `src/routes/api/style-recipe.ts` is replaced by `src/routes/api/style-outfit.ts` which receives the anchor + a shortlist of eligible DB items per slot and returns chosen `inspirationItemId`s plus a vibe — never free-form pieces.

## Pipeline (outfitEngine)

```text
anchor wardrobe item
  → determineStructure(anchor, season, weather)   // which slots the outfit needs
  → for each missing slot:
       1. search wardrobe (category + season + kibbe + weather)
       2. if none, getEligibleItems(slot, anchor, season, kibbe, weather, styleTags)
       3. if shortlist non-empty → ask AI to pick (style-outfit) → resolve by id
       4. if shortlist empty OR best score < 0.75 → generateMissingItem(slot)
       5. cacheGeneratedItem(result) → resolveSuggestion(id)
  → return ResolvedOutfit { anchor, slots: ResolvedSuggestion[], vibe }
```

`ResolvedSuggestion` always carries `{ source: 'wardrobe'|'inspiration'|'generated', itemId, name, imageUrl, colour, pinterestUrl? }`. The renderer reads only this shape — no post-resolution matching, ever.

## Matching rules (single matcher)

`findBestItem(slot, context)` scores candidates on:
- normalized category equality (hard gate)
- colour-season compatibility (hard gate)
- Kibbe family compatibility (hard gate)
- weather appropriateness (hard gate)
- colour similarity to requested colour (soft, weighted)
- style/trend tag overlap with anchor (soft, weighted)

Returns the top item only if score ≥ 0.75; otherwise returns `null` so the engine falls through to generation. No "least-bad" fallback.

## AI generation (last resort only)

`POST /api/generate-inspiration-item` body: `{ slot, colour, season, kibbe, styleTags }`. Uses Lovable AI Gateway image model with the premium fashion-inspiration prompt spec from the brief (one garment, neutral background, no text/logos). Returns one `InspirationItem` with `source: 'generated'`, a stable hash id, and full metadata so the swatch/name/image are coherent. The result is cached via `cacheGeneratedItem` (localStorage now, ready to swap to a Supabase `generated_inspiration_items` table later) and merged into `getEligibleItems` results on subsequent calls.

## UI changes (presentation only, no logic)

- `LooksFeed.tsx` and `CompleteTheLook.tsx` reduced to dumb renderers over `ResolvedOutfit` / `ResolvedSuggestion[]`.
- Card layout: image, badge (Own / From library / Generated), item name, colour swatch from the resolved item, optional one-line subtitle, action button. No reasoning paragraphs, no mid-sentence truncation.
- Swatch colour is always `suggestion.colour` from the resolved record — impossible to disagree with the image.
- "Add to shopping list" works for inspiration and generated items alike (generated items keep their illustration/source badge).

## Removals

- `src/lib/stylingEngine.ts`, `src/lib/lookMatcher.ts`, `src/lib/inspirationMatcher.ts`, `src/lib/inspirationData.ts`
- `src/routes/api/illustrate-piece.ts`, `src/routes/api/style-recipe.ts`, `src/routes/api/search-product-image.ts` (Google CSE path), and the `GOOGLE_CSE_ID` / `GOOGLE_API_KEY` reads from the outfit path (secrets remain in the vault, just unused)
- `src/data/inspiration_database.json` (legacy duplicate)
- Any post-AI matching code paths in `src/routes/index.tsx`

## Out of scope (explicitly untouched)

Onboarding, colour/Kibbe analysis flows, wardrobe CRUD + thumbnail generation, shopping list data model, Supabase persistence, profile, auth, navigation, i18n strings (existing keys reused; no copy changes beyond card layout).

## Acceptance check after build

- `rg "stylingEngine|lookMatcher|inspirationMatcher|inspiration_database\.json|illustrate-piece|style-recipe|search-product-image"` returns no hits.
- Style-this on a wardrobe item produces an outfit whose every card's image, name, swatch, and Pinterest link come from the same resolved record.
- AI generation fires only when shortlist is empty or top score < 0.75; generated items reappear from cache on the next run instead of regenerating.
