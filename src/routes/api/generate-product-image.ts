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
        const apiKey = process.env.OPENAI_API_KEY?.trim();
        console.log("[generate-product-image] OpenAI key available:", !!apiKey);
        if (!apiKey) {
          console.error("[generate-product-image] OPENAI_API_KEY is missing");
          return new Response(JSON.stringify({ error: "Missing OPENAI_API_KEY" }), {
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
          `[generate-product-image] ${body.itemName || "(unnamed)"} via OpenAI @ ${new Date().toISOString()}`,
        );

        let res: Response;
        try {
          res = await fetch("https://api.openai.com/v1/images/generations", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "gpt-image-1.5",
              prompt,
              n: 1,
              size: "1024x1024",
              quality: "low",
              output_format: "jpeg",
            }),
          });
        } catch (e) {
          console.error("[generate-product-image] fetch threw", e);
          return new Response(
            JSON.stringify({ error: `Network error: ${(e as Error).message}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        console.log("[generate-product-image] OpenAI status:", res.status, "ok:", res.ok);

        if (!res.ok) {
          const text = await res.text();
          console.error("[generate-product-image] OpenAI error", res.status, text);
          return new Response(
            JSON.stringify({ error: `OpenAI ${res.status}: ${text.slice(0, 300)}` }),
            { status: res.status === 429 || res.status === 402 ? res.status : 502, headers: { "content-type": "application/json" } },
          );
        }

        const data = (await res.json()) as {
          data?: Array<{ b64_json?: string; url?: string }>;
        };
        const b64 = data.data?.[0]?.b64_json;
        if (!b64) {
          console.error("[generate-product-image] No image in OpenAI response");
          return new Response(
            JSON.stringify({ error: "No image returned" }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }
        console.log("[generate-product-image] image data received: true");
        return new Response(
          JSON.stringify({ dataUrl: `data:image/jpeg;base64,${b64}` }),
          { headers: { "content-type": "application/json" } },
        );
      },
    },
  },
});
