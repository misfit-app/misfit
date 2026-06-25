// Tier 3 fallback: when neither the inspiration database nor the inspiration
// item library can supply a real product image for a gap piece, generate a
// clearly-labelled flat-lay illustration. Always returned with an
// `isIllustration: true` flag so the UI can mark it as non-real.
import { createFileRoute } from "@tanstack/react-router";

type Body = {
  category?: string;
  colour?: string;
  season?: string;
};

function prettify(s: string | undefined | null): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

export const Route = createFileRoute("/api/illustrate-piece")({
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
        try {
          body = (await request.json()) as Body;
        } catch {
          return new Response(JSON.stringify({ error: "invalid_json" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const category = prettify(body.category);
        const colour = prettify(body.colour);
        if (!category || !colour) {
          return new Response(
            JSON.stringify({ error: "category_and_colour_required" }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          );
        }

        const prompt = `A clean, simple flat-lay product illustration of a single ${colour} ${category}, plain neutral background, minimal, catalogue style. No text, no logos, no people, no shadows.`;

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
          }
        );

        if (!upstream.ok) {
          const text = await upstream.text().catch(() => "");
          return new Response(
            JSON.stringify({ error: "upstream_error", status: upstream.status, detail: text }),
            { status: upstream.status, headers: { "Content-Type": "application/json" } }
          );
        }

        const json = (await upstream.json()) as {
          data?: Array<{ b64_json?: string }>;
        };
        const b64 = json.data?.[0]?.b64_json;
        if (!b64) {
          return new Response(JSON.stringify({ error: "no_image_returned" }), {
            status: 502,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(
          JSON.stringify({
            imageUrl: `data:image/png;base64,${b64}`,
            isIllustration: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    },
  },
});
