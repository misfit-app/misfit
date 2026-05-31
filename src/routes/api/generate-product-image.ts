import { createFileRoute } from "@tanstack/react-router";

type Body = {
  imageBase64?: string; // raw base64 PNG (no data: prefix). If omitted, text-to-image is used.
  prompt: string;
  itemName?: string;
};

function sanitizeApiKey(rawValue: string | undefined): string {
  return (rawValue ?? "")
    .trim()
    .replace(/^['\"]+|['\"]+$/g, "");
}

function encodeAscii(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const merged = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return merged;
}

function buildMultipartBody(fields: Record<string, string>, imageBytes: Uint8Array, boundary: string): Uint8Array {
  const chunks: Uint8Array[] = [];

  for (const [key, value] of Object.entries(fields)) {
    chunks.push(
      encodeAscii(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
      ),
    );
  }

  chunks.push(
    encodeAscii(
      `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="image.png"\r\nContent-Type: image/png\r\n\r\n`,
    ),
  );
  chunks.push(imageBytes);
  chunks.push(encodeAscii(`\r\n--${boundary}--\r\n`));

  return concatUint8Arrays(chunks);
}

function toByteStringSafe(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function hasNonByteStringChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 255) return true;
  }
  return false;
}

export const Route = createFileRoute("/api/generate-product-image")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        console.log("[generate-product-image] Key available:", !!process.env.OPENAI_API_KEY);
        console.log("[generate-product-image] Key prefix:", process.env.OPENAI_API_KEY?.substring(0, 7));
        const apiKey = process.env.OPENAI_API_KEY?.trim();
        if (!apiKey || !apiKey.startsWith("sk-")) {
          console.error("[generate-product-image] OPENAI_API_KEY is missing or does not start with sk-");
          return new Response(JSON.stringify({ error: "Invalid API key" }), {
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

        console.log(
          `[generate-product-image] ${body.itemName || "(unnamed)"} mode=${body.imageBase64 ? "edit" : "generate"} @ ${new Date().toISOString()}`,
        );

        // Multipart text fields in this runtime must be ByteString-safe.
        const safePrompt = toByteStringSafe(body.prompt || "");

        if (!safePrompt || hasNonByteStringChars(safePrompt)) {
          return new Response(JSON.stringify({ error: "Invalid prompt" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }

        if (safePrompt !== (body.prompt || "")) {
          console.warn("[generate-product-image] prompt sanitized before upload");
        }

        let res: Response;

        if (body.imageBase64) {
          // Decode base64 -> bytes for image edit
          let bytes: Uint8Array;
          try {
            const bin = atob(body.imageBase64);
            bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          } catch {
            return new Response(JSON.stringify({ error: "Invalid base64 image" }), {
              status: 400,
              headers: { "content-type": "application/json" },
            });
          }

          const boundary = `----lovable-${crypto.randomUUID()}`;
          const multipartBody = buildMultipartBody(
            {
              model: "gpt-image-1",
              prompt: safePrompt,
              size: "1024x1024",
              quality: "medium",
            },
            bytes,
            boundary,
          );
          const requestBytes = new Uint8Array(multipartBody);

          try {
            res = await fetch("https://api.openai.com/v1/images/edits", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": `multipart/form-data; boundary=${boundary}`,
              },
              body: new Blob([requestBytes.buffer], { type: `multipart/form-data; boundary=${boundary}` }),
            });
          } catch (e) {
            console.error("[generate-product-image] fetch threw", e);
            return new Response(
              JSON.stringify({ error: `Network error: ${(e as Error).message}` }),
              { status: 502, headers: { "content-type": "application/json" } },
            );
          }
        } else {
          // Text-to-image generation
          try {
            res = await fetch("https://api.openai.com/v1/images/generations", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: "gpt-image-1",
                prompt: safePrompt,
                size: "1024x1024",
                quality: "medium",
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
        }

        if (!res.ok) {
          const text = await res.text();
          console.error("[generate-product-image] OpenAI error", res.status, text);
          return new Response(
            JSON.stringify({ error: `OpenAI ${res.status}: ${text.slice(0, 300)}` }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }

        const data = (await res.json()) as {
          data?: Array<{ b64_json?: string; url?: string }>;
        };
        const b64 = data.data?.[0]?.b64_json;
        if (!b64) {
          return new Response(
            JSON.stringify({ error: "No image returned from OpenAI" }),
            { status: 502, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ dataUrl: `data:image/png;base64,${b64}` }),
          { headers: { "content-type": "application/json" } },
        );
      },
    },
  },
});
