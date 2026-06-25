import { createFileRoute } from "@tanstack/react-router";

const MODEL = "google/gemini-2.5-flash";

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
        const apiKey = process.env.LOVABLE_API_KEY;
        if (!apiKey) {
          console.error("[claude] LOVABLE_API_KEY is not set");
          return new Response(
            JSON.stringify({ error: "Server is missing LOVABLE_API_KEY" }),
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

        const userContent: Array<Record<string, unknown>> = [];
        if (body.imageBase64) {
          const mediaType = body.imageMediaType || "image/jpeg";
          userContent.push({
            type: "image_url",
            image_url: { url: `data:${mediaType};base64,${body.imageBase64}` },
          });
        }
        userContent.push({ type: "text", text: body.user });

        let res: Response;
        try {
          res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: MODEL,
              temperature: 0,
              messages: [
                { role: "system", content: body.system },
                { role: "user", content: userContent },
              ],
            }),
          });
        } catch (e) {
          console.error("[claude] fetch threw", e);
          return new Response(
            JSON.stringify({ error: `Network error contacting AI gateway: ${(e as Error).message}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.error("[claude] gateway error", res.status, res.statusText, errText);
          let detail = errText;
          try {
            const parsed = JSON.parse(errText);
            detail = parsed?.error?.message || JSON.stringify(parsed);
          } catch {
            /* keep raw */
          }
          return new Response(
            JSON.stringify({ error: `Gateway ${res.status}: ${detail || res.statusText}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content ?? "";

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
