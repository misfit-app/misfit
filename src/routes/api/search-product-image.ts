import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/search-product-image")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: { query?: string };
        try {
          body = (await request.json()) as { query?: string };
        } catch {
          return new Response(JSON.stringify({ error: "Bad request body" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }
        const query = (body.query || "").trim();
        if (!query) {
          return new Response(JSON.stringify({ error: "query required" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }

        const apiKey = process.env.GOOGLE_API_KEY;
        const cx = process.env.GOOGLE_CSE_ID;
        if (!apiKey || !cx) {
          return new Response(
            JSON.stringify({ error: "Google search not configured" }),
            { status: 500, headers: { "content-type": "application/json" } },
          );
        }

        const url = new URL("https://www.googleapis.com/customsearch/v1");
        url.searchParams.set("key", apiKey);
        url.searchParams.set("cx", cx);
        url.searchParams.set("q", query);
        url.searchParams.set("searchType", "image");
        url.searchParams.set("num", "5");
        url.searchParams.set("imgType", "photo");
        url.searchParams.set("safe", "active");

        try {
          const res = await fetch(url.toString());
          const data = (await res.json()) as {
            items?: Array<{ link?: string; image?: { width?: number; height?: number } }>;
          };
          const items = data.items || [];
          const best = items.find((it) => {
            const w = it.image?.width || 0;
            const h = it.image?.height || 0;
            return w >= 300 && h >= 300;
          });
          return new Response(
            JSON.stringify({ imageUrl: best?.link || items[0]?.link || null }),
            { headers: { "content-type": "application/json" } },
          );
        } catch (e) {
          return new Response(
            JSON.stringify({ error: `Search failed: ${(e as Error).message}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }
      },
    },
  },
});
