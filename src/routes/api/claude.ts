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
          return new Response(JSON.stringify({ error: "Missing API key" }), {
            status: 500,
            headers: { "content-type": "application/json" },
          });
        }
        let body: Body;
        try {
          body = (await request.json()) as Body;
        } catch {
          return new Response(JSON.stringify({ error: "bad request" }), { status: 400 });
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

        const res = await fetch("https://api.anthropic.com/v1/messages", {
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

        if (!res.ok) {
          const text = await res.text();
          console.error("anthropic error", res.status, text);
          return new Response(JSON.stringify({ error: "upstream" }), { status: 502 });
        }
        const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
        const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
        // strip code fences and find JSON
        let json: unknown = null;
        try {
          const cleaned = text.replace(/```json\s*|\s*```/g, "").trim();
          const start = cleaned.indexOf("{");
          const end = cleaned.lastIndexOf("}");
          json = JSON.parse(cleaned.slice(start, end + 1));
        } catch (e) {
          console.error("parse fail", text);
          return new Response(JSON.stringify({ error: "parse" }), { status: 502 });
        }
        return new Response(JSON.stringify(json), {
          headers: { "content-type": "application/json" },
        });
      },
    },
  },
});
