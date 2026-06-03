import { createFileRoute } from "@tanstack/react-router";

const MODEL = "claude-sonnet-4-5";

type Body = {
  system: string;
  user: string;
  imageBase64?: string;
  imageMediaType?: string;
};

function collectTopLevelJsonObjects(text: string): string[] {
  const matches: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === "{") {
      if (depth === 0) start = i;
      depth += 1;
      continue;
    }

    if (char === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        matches.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }

  return matches;
}

function extractJsonPayload(text: string): unknown {
  const candidates: string[] = [];

  for (const match of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const candidate = match[1]?.trim();
    if (candidate) candidates.push(candidate);
  }

  candidates.push(...collectTopLevelJsonObjects(text));

  const trimmed = text.trim();
  if (trimmed) candidates.push(trimmed);

  const seen = new Set<string>();
  for (let i = candidates.length - 1; i >= 0; i--) {
    const candidate = candidates[i];
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);

    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next candidate.
    }
  }

  throw new Error("No valid JSON object found in model response");
}

export const Route = createFileRoute("/api/claude")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey) {
          console.error("[claude] ANTHROPIC_API_KEY is not set");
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

        const content: Array<Record<string, unknown>> = [];
        if (body.imageBase64) {
          content.push({
            type: "image",
            source: {
              type: "base64",
              media_type: body.imageMediaType || "image/jpeg",
              data: body.imageBase64,
            },
          });
        }
        content.push({ type: "text", text: body.user });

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
              max_tokens: 2048,
              temperature: 0,
              system: body.system,
              messages: [{ role: "user", content }],
            }),
          });
        } catch (e) {
          console.error("[claude] fetch threw", e);
          return new Response(
            JSON.stringify({ error: `Network error contacting Anthropic: ${(e as Error).message}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        if (!res.ok) {
          const text = await res.text();
          console.error("[claude] Anthropic error", res.status, res.statusText, text);
          let detail = text;
          try {
            const parsed = JSON.parse(text);
            detail = parsed?.error?.message || JSON.stringify(parsed);
          } catch {
            /* keep raw */
          }
          return new Response(
            JSON.stringify({ error: `Anthropic ${res.status}: ${detail}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
        const text = (data.content || [])
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("");

        let json: unknown = null;
        try {
          json = extractJsonPayload(text);
        } catch (e) {
          console.error("[claude] Failed to parse model JSON", e, "raw:", text);
          return new Response(
            JSON.stringify({ error: `Could not parse model response: ${text.slice(0, 200)}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify(json), {
          headers: { "content-type": "application/json" },
        });
      },
    },
  },
});
