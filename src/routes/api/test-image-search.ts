import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/test-image-search")({
  server: {
    handlers: {
      GET: async () => {
        const apiKey = process.env.GOOGLE_API_KEY;
        const cx = process.env.GOOGLE_CSE_ID;

        return Response.json({
          apiKeyPresent: !!apiKey,
          apiKeyLength: apiKey?.length ?? 0,
          apiKeyPreview: apiKey ? `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}` : null,
          cxPresent: !!cx,
          cxValue: cx ?? null,
        });
      },
    },
  },
});
