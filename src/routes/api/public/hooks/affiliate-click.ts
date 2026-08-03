import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { createHash } from "crypto";

const HITS = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;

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
  // Hyphens are permitted: rejecting them silently dropped clicks for any
  // affiliate whose code contained one.
  code: z.string().min(2).max(40).regex(/^[a-zA-Z0-9_-]+$/),
  referer: z.string().max(500).optional(),
});

export const Route = createFileRoute("/api/public/hooks/affiliate-click")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip =
          request.headers.get("cf-connecting-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "unknown";
        if (!rateOk(ip)) return new Response("Too many", { status: 429 });
        let payload: z.infer<typeof Body>;
        try {
          payload = Body.parse(await request.json());
        } catch {
          return new Response("Bad payload", { status: 400 });
        }
        try {
          const ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 32);
          const ua = (request.headers.get("user-agent") ?? "").slice(0, 500);
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.rpc("affiliate_record_click", {
            _code: payload.code,
            _ip_hash: ipHash,
            _ua: ua,
            _ref: payload.referer ?? "",
          });
        } catch (e) {
          console.error("affiliate-click failed", e);
        }
        // Mirror to the affiliate portal, which is the system of record for
        // payouts. Awaited rather than fired-and-forgotten because serverless
        // may kill the invocation the moment this response is returned; the
        // client sends this as a keepalive beacon and never reads the reply.
        const { reportClick } = await import("@/lib/partners-bridge.server");
        await reportClick(payload.code);
        return new Response(null, {
          status: 204,
          headers: { "access-control-allow-origin": "*" },
        });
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
