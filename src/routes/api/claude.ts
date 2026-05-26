import { createFileRoute } from "@tanstack/react-router";

const MODEL = "claude-sonnet-4-20250514";

type Body = {
  system: string;
  user: string;
  imageBase64?: string;
  imageMediaType?: string;
};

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
          const cleaned = text.replace(/```json\s*|\s*```/g, "").trim();
          const start = cleaned.indexOf("{");
          const end = cleaned.lastIndexOf("}");
          json = JSON.parse(cleaned.slice(start, end + 1));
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
