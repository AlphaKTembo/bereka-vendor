import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { MAX_PHOTOS, type ReadMenuError, type ReadMenuResult } from "@/lib/menu-import";
import { createLimiter } from "@/lib/rate-limit";

// Reads photos of a printed menu and returns the sections, items and prices.
// The photos are sent to the Claude API; nothing is stored here.

const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
// The API accepts images up to 5 MB; base64 is about 4/3 the size of the bytes.
const MAX_BASE64_CHARS = Math.floor((5 * 1024 * 1024 * 4) / 3);

const RequestSchema = z.object({
  images: z
    .array(
      z.object({
        mediaType: z.enum(MEDIA_TYPES),
        data: z.string().min(1).max(MAX_BASE64_CHARS),
      }),
    )
    .min(1)
    .max(MAX_PHOTOS),
});

const MenuSchema = z.object({
  sections: z.array(
    z.object({
      name: z.string(),
      items: z.array(
        z.object({
          name: z.string(),
          description: z.string(),
          price: z.number().nullable(),
          unsure: z.boolean(),
        }),
      ),
    }),
  ),
});

const INSTRUCTIONS = `These are photos of a restaurant's printed or handwritten menu. A restaurant owner will use your reading to set up their menu in an ordering app, and will check every line before accepting it, so accuracy matters more than completeness.

Read the menu and return its sections and items.

- Use the section headings printed on the menu (for example "Burgers" or "Drinks"). If items appear under no heading, put them in a section called "Other".
- Copy item names and descriptions as written, fixing only obvious capitalisation. Leave the description empty when the menu gives none. Do not write descriptions of your own.
- Give each price as a plain number in the menu's currency, without the symbol (8.5 for "$8.50"). Use null when no price is printed for an item.
- When one item lists several sizes or variants with different prices, return one item per variant with the variant in the name, for example "Fries (Large)".
- Set "unsure" to true for any item where part of the name or price was hard to read, cut off, or a guess. Set it to false when you read it clearly.
- Only include things a customer can order. Skip addresses, phone numbers, opening hours, slogans and decorative text.
- If the same item appears in more than one photo, include it once.
- If the photos do not show a menu, or nothing on them can be read, return an empty list of sections.`;

// Whole request: the photos plus a little room for the JSON around them.
const MAX_BODY_BYTES = MAX_PHOTOS * MAX_BASE64_CHARS + 64 * 1024;

// Each reading is a paid call to the Claude API, and until sign-in arrives
// with the backend this route is open to anyone who can reach the portal.
// These limits keep one person or script from running up the bill. A
// restaurant reads its menu a handful of times, so they never get in the way.
const perClient = createLimiter(5, 10 * 60_000);
const overall = createLimiter(60, 60 * 60_000);

function fail(error: ReadMenuError, status: number) {
  return Response.json({ error }, { status });
}

/** Only the portal's own pages may call this route, not other websites. */
function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  if (process.env.BEREKA_PORTAL_MODE !== "practice") {
    return Response.json({ error: "read_only" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  if (!fromThisSite(request)) return fail("bad_request", 403);

  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0 || length > MAX_BODY_BYTES) {
    return fail("bad_request", 413);
  }

  if (!perClient.take(clientKey(request)) || !overall.take("all")) {
    return fail("busy", 429);
  }

  let body: z.infer<typeof RequestSchema>;
  try {
    body = RequestSchema.parse(await request.json());
  } catch {
    return fail("bad_request", 400);
  }

  let client: Anthropic;
  try {
    client = new Anthropic();
  } catch {
    // No API key or stored login on this machine.
    return fail("not_configured", 503);
  }

  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // If a safety filter declines the request, retry on another model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { format: zodOutputFormat(MenuSchema) },
      messages: [
        {
          role: "user",
          content: [
            ...body.images.map((image) => ({
              type: "image" as const,
              source: { type: "base64" as const, media_type: image.mediaType, data: image.data },
            })),
            { type: "text" as const, text: INSTRUCTIONS },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return fail("unreadable", 422);
    }

    const result: ReadMenuResult = {
      sections: response.parsed_output.sections
        .map((section) => ({
          name: section.name.trim() || "Other",
          items: section.items
            .filter((item) => item.name.trim() !== "")
            .map((item) => ({
              name: item.name.trim(),
              description: item.description.trim(),
              price: item.price !== null && item.price >= 0 ? item.price : null,
              unsure: item.unsure,
            })),
        }))
        .filter((section) => section.items.length > 0),
    };
    if (result.sections.length === 0) return fail("unreadable", 422);
    return Response.json(result);
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      return fail("not_configured", 503);
    }
    if (error instanceof Anthropic.BadRequestError) {
      // Most often an image the API cannot decode.
      return fail("unreadable", 422);
    }
    if (error instanceof Anthropic.RateLimitError) {
      return fail("busy", 429);
    }
    if (error instanceof Anthropic.APIError) {
      console.error("menu-import: API error", error.status, error.message);
      return fail("failed", 502);
    }
    // The SDK throws before sending anything when it finds no credential at all
    // (no key, no token, no stored login). With nothing set in the environment,
    // that is the cause, so report it as "not switched on" rather than a failure.
    if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
      return fail("not_configured", 503);
    }
    console.error("menu-import: unexpected error", error);
    return fail("failed", 500);
  }
}
