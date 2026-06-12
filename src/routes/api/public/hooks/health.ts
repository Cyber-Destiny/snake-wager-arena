import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/health")({
  server: {
    handlers: {
      GET: async () => {
        const started = Date.now();
        let dbMs: number | null = null;
        let ok = true;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const t0 = Date.now();
          const { error } = await supabaseAdmin.from("cron_heartbeat").select("job").limit(1);
          if (error) ok = false;
          dbMs = Date.now() - t0;
        } catch {
          ok = false;
        }
        return new Response(
          JSON.stringify({ ok, dbMs, totalMs: Date.now() - started, ts: new Date().toISOString() }),
          {
            status: ok ? 200 : 503,
            headers: { "content-type": "application/json", "cache-control": "no-store" },
          },
        );
      },
    },
  },
});
