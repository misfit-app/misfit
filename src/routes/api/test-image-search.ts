import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/test-image-search")({
  server: {
    handlers: {
      GET: async () => {
        const apiKey = process.env.GOOGLE_API_KEY;
        const cx = process.env.GOOGLE_CSE_ID;

        const url = new URL("https://www.googleapis.com/customsearch/v1");
        url.searchParams.set("key", apiKey!);
        url.searchParams.set("cx", cx!);
        url.searchParams.set("q", "ivory silk blouse women");
        url.searchParams.set("searchType", "image");
        url.searchParams.set("num", "5");
        url.searchParams.set("imgType", "photo");
        url.searchParams.set("safe", "active");

        const res = await fetch(url.toString());
        const data = await res.json();

        console.log("[google-test] status", res.status);
        console.log("[google-test] body", JSON.stringify(data, null, 2));

        const sanitizedUrl = new URL(url);
        sanitizedUrl.searchParams.delete("key");

        return Response.json({
          status: res.status,
          requestUrl: sanitizedUrl.toString(),
          headers: Object.fromEntries(res.headers.entries()),
          body: data,
        });
      },
    },
  },
});
