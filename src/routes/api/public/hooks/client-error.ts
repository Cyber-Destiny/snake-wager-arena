import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Best-effort in-memory per-IP throttle. Workers are stateless so this only
// caps bursts within a single isolate; combined with payload-size + Zod limits
// it's enough to keep the endpoint from being abused into a write-amplifier.
const HITS = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;

function rateOk(ip: string): boolean {
  const now = Date.now();
  const arr = (HITS.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= MAX_PER_WINDOW) {
    HITS.set(ip, arr);
    return false;
  }
  arr.push(now);
  HITS.set(ip, arr);
  return true;
}

const Body = z.object({
  message: z.string().min(1).max(2000),
  stack: z.string().max(8000).optional(),
  route: z.string().max(500).optional(),
  userId: z.string().uuid().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export const Route = createFileRoute("/api/public/hooks/client-error")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip =
          request.headers.get("cf-connecting-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "unknown";
        if (!rateOk(ip)) {
          return new Response("Too many reports", { status: 429 });
        }
        let payload: z.infer<typeof Body>;
        try {
          const raw = await request.json();
          payload = Body.parse(raw);
        } catch {
          return new Response("Bad payload", { status: 400 });
        }
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.from("error_log").insert({
            source: "client",
            route: payload.route ?? null,
            user_id: payload.userId ?? null,
            message: payload.message,
            stack: payload.stack ?? null,
            meta: { ...(payload.meta ?? {}), ip },
          } as any);
        } catch (e) {
          console.error("client-error insert failed", e);
        }
        return new Response(null, { status: 204 });
      },
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "POST, OPTIONS",
            "access-control-allow-headers": "content-type",
          },
        }),
    },
  },
});
