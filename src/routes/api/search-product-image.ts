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
        console.log("[image-search] query received:", query);

        if (!query) {
          return new Response(JSON.stringify({ error: "query required" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }

        const apiKey = process.env.GOOGLE_API_KEY;
        const cx = process.env.GOOGLE_CSE_ID;
        console.log("GOOGLE_API_KEY present", !!process.env.GOOGLE_API_KEY);
        console.log("GOOGLE_CSE_ID present", !!process.env.GOOGLE_CSE_ID);

        if (!apiKey || !cx) {
          console.error("[image-search] missing env vars — GOOGLE_API_KEY or GOOGLE_CSE_ID not set");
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

        console.log("[image-search] calling Google API with cx:", cx);

        try {
          const res = await fetch(url.toString());
          const data = await res.json() as {
            items?: Array<{ link?: string; image?: { width?: number; height?: number } }>;
            error?: unknown;
          };

          console.log("[image-search] Google API status:", res.status);
          console.log("[image-search] items returned:", data.items?.length ?? 0);
          if (data.error) console.error("[image-search] Google API error:", JSON.stringify(data.error));

          const items = data.items || [];
          console.log("Google items returned", items.length);
          console.log("First Google result", items[0]);
          const best = items.find((it) => {
            const w = it.image?.width || 0;
            const h = it.image?.height || 0;
            return w >= 300 && h >= 300;
          });

          console.log("[image-search] best image url:", best?.link ?? "none");
          return new Response(
            JSON.stringify({ imageUrl: best?.link || items[0]?.link || null }),
            { headers: { "content-type": "application/json" } },
          );
        } catch (e) {
          console.error("[image-search] fetch exception:", (e as Error).message);
          return new Response(
            JSON.stringify({ error: `Search failed: ${(e as Error).message}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }
      },
    },
  },
});
