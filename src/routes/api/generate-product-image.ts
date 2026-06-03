import { createFileRoute } from "@tanstack/react-router";

type Body = {
  imageBase64?: string; // accepted for backwards-compat; ignored — we use text-to-image
  prompt: string;
  itemName?: string;
};

export const Route = createFileRoute("/api/generate-product-image")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.LOVABLE_API_KEY?.trim();
        console.log("[generate-product-image] Lovable key available:", !!apiKey);
        if (!apiKey) {
          console.error("[generate-product-image] LOVABLE_API_KEY is missing");
          return new Response(JSON.stringify({ error: "Missing LOVABLE_API_KEY" }), {
            status: 500,
            headers: { "content-type": "application/json" },
          });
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

        const prompt = (body.prompt || "").trim();
        if (!prompt) {
          return new Response(JSON.stringify({ error: "Invalid prompt" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }

        console.log(
          `[generate-product-image] ${body.itemName || "(unnamed)"} via Lovable AI Gateway @ ${new Date().toISOString()}`,
        );

        let res: Response;
        try {
          res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "openai/gpt-image-2",
              prompt,
              size: "1024x1024",
              quality: "low",
              n: 1,
            }),
          });
        } catch (e) {
          console.error("[generate-product-image] fetch threw", e);
          return new Response(
            JSON.stringify({ error: `Network error: ${(e as Error).message}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        console.log("[generate-product-image] gateway status:", res.status, "ok:", res.ok);

        if (!res.ok) {
          const text = await res.text();
          console.error("[generate-product-image] Gateway error", res.status, text);
          // Surface 429 / 402 verbatim so the client can react.
          return new Response(
            JSON.stringify({ error: `Gateway ${res.status}: ${text.slice(0, 300)}` }),
            { status: res.status === 429 || res.status === 402 ? res.status : 502, headers: { "content-type": "application/json" } },
          );
        }

        const data = (await res.json()) as {
          data?: Array<{ b64_json?: string; url?: string }>;
        };
        const b64 = data.data?.[0]?.b64_json;
        if (!b64) {
          console.error("[generate-product-image] No image in gateway response");
          return new Response(
            JSON.stringify({ error: "No image returned" }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }
        console.log("[generate-product-image] image data received: true");
        return new Response(
          JSON.stringify({ dataUrl: `data:image/png;base64,${b64}` }),
          { headers: { "content-type": "application/json" } },
        );
      },
    },
  },
});
