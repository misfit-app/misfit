# Project architecture
- The new styling experience lives in a focused client component with pure domain helpers; keep the existing route and legacy state available to preserve saved data and public URLs.
- Garment attributes are explicit typed fields; manual look analysis and organization calculations live in pure testable functions, independent of presentation.
- Reuse existing scoped Cloud persistence and optional authentication; local storage is a failure-tolerant mirror, never overwrite cloud data before hydration.
- Category targets are editable starter settings, not claims about universally healthy wardrobe proportions.