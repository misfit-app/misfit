// Last-resort generation of a single missing inspiration item.
// Called by `inspirationEngine.generateMissingItem` only when the database
// has no acceptable candidate (score < QUALITY_THRESHOLD). The image is
// cached by the engine so future outfits reuse it.
import { createFileRoute } from "@tanstack/react-router";

type Body = {
  slot?: string;
  colour?: string;
  season?: string;
  kibbe?: string;
};

function prettify(s: string | undefined | null): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

export const Route = createFileRoute("/api/generate-inspiration-item")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = process.env.LOVABLE_API_KEY;
        if (!key) {
          return new Response(JSON.stringify({ error: "missing_api_key" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }

        let body: Body = {};
        try { body = (await request.json()) as Body; } catch {
          return new Response(JSON.stringify({ error: "invalid_json" }), {
            status: 400, headers: { "Content-Type": "application/json" },
          });
        }

        const slot = prettify(body.slot).toLowerCase();
        const colour = prettify(body.colour);
        if (!slot || !colour) {
          return new Response(
            JSON.stringify({ error: "slot_and_colour_required" }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }

        const prompt = [
          `Premium contemporary fashion inspiration photograph of a single ${colour} ${slot}.`,
          "Luxury retailer aesthetic. Neutral background. Professional studio lighting.",
          "One clothing item only. No text, no logos, no watermark, no model.",
          "Editorial quality, true-to-colour, sharp focus.",
        ].join(" ");

        const upstream = await fetch(
          "https://ai.gateway.lovable.dev/v1/images/generations",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${key}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "openai/gpt-image-1-mini",
              prompt,
              size: "1024x1024",
              quality: "low",
              n: 1,
            }),
          },
        );

        if (!upstream.ok) {
          const text = await upstream.text().catch(() => "");
          return new Response(
            JSON.stringify({ error: "upstream_error", status: upstream.status, detail: text }),
            { status: upstream.status, headers: { "Content-Type": "application/json" } },
          );
        }

        const json = (await upstream.json()) as { data?: Array<{ b64_json?: string }> };
        const b64 = json.data?.[0]?.b64_json;
        if (!b64) {
          return new Response(JSON.stringify({ error: "no_image_returned" }), {
            status: 502, headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(
          JSON.stringify({ imageUrl: `data:image/png;base64,${b64}` }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
