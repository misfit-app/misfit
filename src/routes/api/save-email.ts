import { createFileRoute } from "@tanstack/react-router";

const isValidEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

export const Route = createFileRoute("/api/save-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json().catch(() => null);
          const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

          if (!email || !isValidEmail(email) || email.length > 255) {
            return new Response(JSON.stringify({ error: "Invalid email" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          const apiKey = process.env.BREVO_API_KEY;
          if (!apiKey) {
            console.error("[save-email] BREVO_API_KEY not configured");
            return new Response(JSON.stringify({ error: "Failed to save email" }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            });
          }

          const brevoRes = await fetch("https://api.brevo.com/v3/contacts", {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              "api-key": apiKey,
            },
            body: JSON.stringify({
              email,
              listIds: [2],
              updateEnabled: true,
              attributes: {
                SOURCE: "misfit_prototype",
                SIGNUP_DATE: new Date().toISOString().split("T")[0],
              },
            }),
          });

          // 2xx success, or 400 (often "contact already exists") = success
          if (brevoRes.ok || brevoRes.status === 204 || brevoRes.status === 400) {
            return new Response(JSON.stringify({ success: true }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }

          const text = await brevoRes.text().catch(() => "");
          console.error("[save-email] Brevo error", brevoRes.status, text);
          return new Response(JSON.stringify({ error: "Failed to save email" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err) {
          console.error("[save-email] Exception", err);
          return new Response(JSON.stringify({ error: "Failed to save email" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
