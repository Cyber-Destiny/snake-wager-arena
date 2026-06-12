// Browser-only: forwards errors to our /api/public/hooks/client-error sink.
// Best-effort, fire-and-forget; never throws.
import { supabase } from "@/integrations/supabase/client";

const ENDPOINT = "/api/public/hooks/client-error";
const recent = new Set<string>();
const RECENT_TTL_MS = 10_000;

function dedupe(key: string): boolean {
  if (recent.has(key)) return false;
  recent.add(key);
  setTimeout(() => recent.delete(key), RECENT_TTL_MS);
  return true;
}

export async function postClientError(args: {
  message: string;
  stack?: string;
  route?: string;
  meta?: Record<string, unknown>;
}) {
  try {
    if (typeof window === "undefined") return;
    const key = (args.message + (args.stack ?? "")).slice(0, 200);
    if (!dedupe(key)) return;
    let userId: string | undefined;
    try {
      const { data } = await supabase.auth.getSession();
      userId = data.session?.user.id;
    } catch {}
    const body = JSON.stringify({
      message: args.message.slice(0, 2000),
      stack: args.stack?.slice(0, 8000),
      route: args.route ?? window.location.pathname,
      userId,
      meta: args.meta,
    });
    // keepalive lets the request survive page-unload
    fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* swallow */
  }
}

let installed = false;
export function installClientErrorReporter() {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  window.addEventListener("error", (e) => {
    postClientError({
      message: e.message || "window.error",
      stack: e.error instanceof Error ? e.error.stack : undefined,
      meta: { type: "onerror", filename: e.filename, lineno: e.lineno },
    });
  });
  window.addEventListener("unhandledrejection", (e) => {
    const reason: any = e.reason;
    const message =
      reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "unhandledrejection";
    postClientError({
      message,
      stack: reason instanceof Error ? reason.stack : undefined,
      meta: { type: "unhandledrejection" },
    });
  });
}
