// POST /api/style-recipe — Tier 2 fallback for the styling engine.
// Asks the LLM to describe ONE complete outfit as structured pieces.
// No image generation at this tier. Uses Lovable AI Gateway.
import { createFileRoute } from "@tanstack/react-router";

const MODEL = "google/gemini-2.5-flash";

type AnchorItem = {
  category?: string;
  colour?: string;
};

type Body = {
  anchorItem?: AnchorItem | null;
  season: string;
  kibbe: string;
};

type Recipe = {
  vibe: string;
  pieces: { category: string; colour: string }[];
};

const SYSTEM_PROMPT =
  `You are a stylist for misfit. Build ONE complete, wearable outfit. If an anchor item is given, the outfit must include and be built around it. Every piece you suggest MUST sit within the user's colour season palette and suit their Kibbe silhouette — this is strict, no off-palette or off-silhouette pieces. Favour 2025/2026 styling: relaxed tailoring, wide/barrel-leg trousers, longline coats, suede bags, refined sneakers, ballet flats, elevated basics. Cover top, bottom, shoes, and one optional layer or accessory. Give the look a 2-4 word vibe name. Return ONLY JSON: {"vibe":"","pieces":[{"category":"","colour":""}]} — categories must use precise single-garment names (blouse, wide_leg_trousers, loafers, tote_bag, etc.), colours must be specific and in-palette.`;

function collectTopLevelJsonObjects(text: string): string[] {
  const matches: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === "{") { if (depth === 0) start = i; depth++; continue; }
    if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0 && start !== -1) {
        matches.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return matches;
}

function extractJson(text: string): unknown {
  const candidates: string[] = [];
  for (const m of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const c = m[1]?.trim();
    if (c) candidates.push(c);
  }
  candidates.push(...collectTopLevelJsonObjects(text));
  const trimmed = text.trim();
  if (trimmed) candidates.push(trimmed);
  const seen = new Set<string>();
  for (let i = candidates.length - 1; i >= 0; i--) {
    const c = candidates[i];
    if (!c || seen.has(c)) continue;
    seen.add(c);
    try { return JSON.parse(c); } catch { /* try next */ }
  }
  throw new Error("No valid JSON object found in model response");
}

function buildUserPrompt(body: Body): string {
  const anchor = body.anchorItem;
  const anchorLine = anchor && anchor.category
    ? `Anchor item (MUST be included and built around): ${anchor.colour ?? "unspecified colour"} ${anchor.category}.`
    : `No anchor item — build a complete look from scratch.`;
  return [
    anchorLine,
    `Colour season: ${body.season}.`,
    `Kibbe silhouette: ${body.kibbe}.`,
    `Build the outfit around the anchor (when present), staying strictly within the season palette and Kibbe silhouette.`,
    `Return ONLY the JSON object specified in the system prompt.`,
  ].join("\n");
}

function normaliseRecipe(raw: unknown): Recipe {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const vibe = typeof obj.vibe === "string" ? obj.vibe.trim() : "";
  const piecesRaw = Array.isArray(obj.pieces) ? obj.pieces : [];
  const pieces = piecesRaw
    .map((p) => {
      const pp = (p ?? {}) as Record<string, unknown>;
      const category = typeof pp.category === "string" ? pp.category.trim() : "";
      const colour = typeof pp.colour === "string"
        ? pp.colour.trim()
        : typeof (pp as { color?: unknown }).color === "string"
          ? String((pp as { color?: unknown }).color).trim()
          : "";
      return { category, colour };
    })
    .filter((p) => p.category.length > 0);
  return { vibe, pieces };
}

export const Route = createFileRoute("/api/style-recipe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey) {
          console.error("[style-recipe] ANTHROPIC_API_KEY is not set");
          return new Response(
            JSON.stringify({ error: "Server is missing ANTHROPIC_API_KEY" }),
            { status: 500, headers: { "content-type": "application/json" } },
          );
        }

        let body: Body;
        try {
          body = (await request.json()) as Body;
        } catch {
          return new Response(JSON.stringify({ error: "Bad request body" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }

        if (!body.season || !body.kibbe) {
          return new Response(
            JSON.stringify({ error: "season and kibbe are required" }),
            { status: 400, headers: { "content-type": "application/json" } },
          );
        }

        let res: Response;
        try {
          res = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-api-key": apiKey,
              "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
              model: MODEL,
              max_tokens: 800,
              temperature: 0.4,
              system: SYSTEM_PROMPT,
              messages: [
                { role: "user", content: [{ type: "text", text: buildUserPrompt(body) }] },
              ],
            }),
          });
        } catch (e) {
          console.error("[style-recipe] fetch threw", e);
          return new Response(
            JSON.stringify({ error: `Network error contacting Anthropic: ${(e as Error).message}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          console.error("[style-recipe] Anthropic error", res.status, text);
          let detail = text;
          try {
            const parsed = JSON.parse(text);
            detail = parsed?.error?.message || JSON.stringify(parsed);
          } catch { /* keep raw */ }
          return new Response(
            JSON.stringify({ error: `Anthropic ${res.status}: ${detail || res.statusText}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        const data = (await res.json()) as {
          content?: Array<{ type?: string; text?: string }>;
        };
        const text = (data.content ?? [])
          .filter((b) => b.type === "text")
          .map((b) => b.text ?? "")
          .join("");

        let parsed: unknown;
        try {
          parsed = extractJson(text);
        } catch (e) {
          console.error("[style-recipe] Failed to parse JSON", e, "raw:", text);
          return new Response(
            JSON.stringify({ error: `Could not parse model response: ${text.slice(0, 200)}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        const recipe = normaliseRecipe(parsed);
        if (recipe.pieces.length === 0) {
          return new Response(
            JSON.stringify({ error: "Model returned no pieces" }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        return new Response(JSON.stringify(recipe), {
          headers: { "content-type": "application/json" },
        });
      },
    },
  },
});
