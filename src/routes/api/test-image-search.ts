import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/test-image-search")({
  server: {
    handlers: {
      GET: async () => {
        const apiKey = process.env.GOOGLE_API_KEY;
        const cx = process.env.GOOGLE_CSE_ID;

        if (!apiKey || !cx) {
          return Response.json({
            status: "missing_env",
            apiKeyPresent: !!apiKey,
            cxPresent: !!cx,
          });
        }

        const url = new URL("https://www.googleapis.com/customsearch/v1");
        url.searchParams.set("key", apiKey);
        url.searchParams.set("cx", cx);
        url.searchParams.set("q", "ivory silk blouse women");
        url.searchParams.set("searchType", "image");
        url.searchParams.set("num", "3");

        const res = await fetch(url.toString());
        const data = await res.json();

        return Response.json({
          status: res.status,
          itemCount: data.items?.length ?? 0,
          firstImageUrl: data.items?.[0]?.link ?? null,
          error: data.error ?? null,
        });
      },
    },
  },
});
