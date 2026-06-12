// Server-only helpers for rate limiting + error logging.
// Imported only from server function handlers / server route handlers.
import type { SupabaseClient } from "@supabase/supabase-js";
import { RATE_LIMITS, type RateLimitBucket } from "./rate-limits";

export async function enforceRateLimit(
  supabase: SupabaseClient,
  userId: string,
  bucket: RateLimitBucket,
) {
  const cfg = RATE_LIMITS[bucket];
  const { error } = await supabase.rpc("rate_limit_check", {
    _uid: userId,
    _bucket: bucket,
    _max: cfg.max,
    _window_secs: cfg.windowSecs,
  });
  if (error) {
    if (/rate limit/i.test(error.message)) {
      throw new Error("Slow down — try again in a moment.");
    }
    // Non-fatal infra error: log and allow through rather than blocking users.
    console.error("rate_limit_check failed:", error.message);
  }
}

type ErrorSource = "client" | "server" | "webhook";

export async function logServerError(args: {
  source: ErrorSource;
  route?: string;
  userId?: string | null;
  message: string;
  stack?: string | null;
  meta?: Record<string, unknown>;
}) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("error_log").insert({
      source: args.source,
      route: args.route ?? null,
      user_id: args.userId ?? null,
      message: args.message.slice(0, 2000),
      stack: args.stack ? args.stack.slice(0, 8000) : null,
      meta: args.meta ?? null,
    } as any);
  } catch (e) {
    console.error("logServerError failed:", e);
  }
}
