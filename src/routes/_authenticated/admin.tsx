import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, Shield, Check, X, RefreshCw, AlertTriangle, CircleAlert, CircleCheck } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import {
  getMyAdminStatus,
  claimFirstAdmin,
  adminListDisputes,
  adminResolveDispute,
  adminListMatches,
  adminOps,
} from "@/lib/api.functions";
import { adminListIntents, adminPaystackRefund } from "@/lib/paystack.functions";
import { claimSupportAdmin } from "@/lib/affiliate.functions";

import { ngn } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Admin — Esnaked" }] }),
  component: AdminPage,
});

function AdminPage() {
  const qc = useQueryClient();
  const getStatus = useServerFn(getMyAdminStatus);
  const claim = useServerFn(claimFirstAdmin);
  const listDisp = useServerFn(adminListDisputes);
  const listM = useServerFn(adminListMatches);
  const resolveFn = useServerFn(adminResolveDispute);
  const opsFn = useServerFn(adminOps);

  const statusQ = useQuery({ queryKey: ["isAdmin"], queryFn: () => getStatus() });
  const isAdmin = !!statusQ.data?.isAdmin;
  const currentRoles = statusQ.data?.roles?.length ? statusQ.data.roles.join(", ") : "No role assigned";

  const dispQ = useQuery({
    queryKey: ["admin", "disputes"],
    queryFn: () => listDisp(),
    enabled: isAdmin,
    refetchInterval: 8000,
  });
  const matchQ = useQuery({
    queryKey: ["admin", "matches"],
    queryFn: () => listM(),
    enabled: isAdmin,
    refetchInterval: 8000,
  });
  const opsQ = useQuery({
    queryKey: ["admin", "ops"],
    queryFn: () => opsFn(),
    enabled: isAdmin,
    refetchInterval: 15000,
  });

  const resolveMut = useMutation({
    mutationFn: (vars: { disputeId: string; decision: "upheld" | "rejected" | "refunded"; note?: string }) =>
      resolveFn({ data: vars }),
    onSuccess: () => {
      toast.success("Dispute resolved");
      qc.invalidateQueries({ queryKey: ["admin", "disputes"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to resolve"),
  });

  const claimSupport = useServerFn(claimSupportAdmin);
  const claimMut = useMutation({
    mutationFn: async () => {
      // Try support-email auto-claim first (support@esnaked.com), then fall back to first-admin.
      const s = await claimSupport().catch(() => null);
      if (s?.granted) return { granted: true, via: "support" as const };
      const r = await claim();
      return { ...r, via: "first" as const };
    },
    onSuccess: async (res: any) => {
      if (res?.granted) {
        toast.success("Admin role granted");
        await qc.invalidateQueries({ queryKey: ["isAdmin"] });
        await statusQ.refetch();
      } else {
        await statusQ.refetch();
        toast.error("Admin already exists. Sign in as support@esnaked.com (confirmed email) to get admin.");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to claim admin"),
  });

  if (statusQ.isLoading) {
    return (
      <MobileFrame withNav={false}>
        <div className="p-10 text-center text-mono text-xs text-muted-foreground">Loading…</div>
      </MobileFrame>
    );
  }

  if (!isAdmin) {
    return (
      <MobileFrame withNav={false}>
        <div className="space-y-6 px-5 py-6">
          <Header />
          <div className="rounded-2xl border border-border bg-card p-6 text-center">
            <Shield className="mx-auto mb-3 size-10 text-muted-foreground" />
            <p className="text-display text-lg font-bold">Admin access required</p>
            <p className="mt-2 text-sm text-muted-foreground">
              You don't have admin privileges. If no admin exists yet, you can claim the role as the first user.
            </p>
            <RoleStatus status={statusQ.data} claimError={claimMut.error} claimResult={claimMut.data} isClaiming={claimMut.isPending} />
            <button
              onClick={() => claimMut.mutate()}
              disabled={claimMut.isPending}
              className="mt-4 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {claimMut.isPending ? "Claiming…" : "Claim first admin"}
            </button>
          </div>
        </div>
      </MobileFrame>
    );
  }

  const pending = (dispQ.data ?? []).filter((d: any) => d.status === "pending");
  const resolved = (dispQ.data ?? []).filter((d: any) => d.status !== "pending");

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-6">
        <Header />

        <div className="rounded-2xl border border-primary/25 bg-primary/10 p-4">
          <div className="flex items-center gap-2 text-primary">
            <CircleCheck className="size-4" />
            <p className="text-sm font-bold">Admin access active</p>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Current role state: {currentRoles} · @{statusQ.data?.username ?? "player"}
          </p>
        </div>

        <Link to="/admin/affiliates" className="block rounded-2xl border border-primary/40 bg-primary/10 p-4">
          <p className="text-sm font-bold text-primary">Affiliate program →</p>
          <p className="text-xs text-muted-foreground">Review applications, manage affiliates, approve payouts.</p>
        </Link>

        <Link to="/admin/integrity" className="block rounded-2xl border border-primary/40 bg-primary/10 p-4">
          <p className="text-sm font-bold text-primary">Integrity →</p>
          <p className="text-xs text-muted-foreground">Repeat opponents, shared bank accounts, possible collusion.</p>
        </Link>



        <section>
          <SectionLabel>Pending disputes ({pending.length})</SectionLabel>
          {pending.length === 0 ? (
            <p className="rounded-xl border border-border bg-muted/20 p-4 text-center text-sm text-muted-foreground">
              No disputes awaiting review.
            </p>
          ) : (
            <div className="space-y-3">
              {pending.map((d: any) => (
                <DisputeCard
                  key={d.id}
                  d={d}
                  busy={resolveMut.isPending}
                  onResolve={(decision, note) =>
                    resolveMut.mutate({ disputeId: d.id, decision, note })
                  }
                />
              ))}
            </div>
          )}
        </section>

        <section>
          <SectionLabel>Recent matches</SectionLabel>
          <div className="space-y-2">
            {(matchQ.data ?? []).slice(0, 15).map((m: any) => (
              <Link
                key={m.id}
                to="/result/$id"
                params={{ id: m.id }}
                className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-3"
              >
                <div>
                  <p className="text-mono text-xs">{m.id}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {m.hostName} vs {m.opponentName ?? "—"} • ₦{ngn(m.stake)}
                  </p>
                </div>
                <div className="text-right">
                  <span className="rounded-full bg-muted/40 px-2 py-0.5 text-[10px] uppercase">{m.status}</span>
                  <p className="mt-1 text-display text-sm font-bold">
                    {m.hostScore ?? "—"}–{m.opponentScore ?? "—"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {resolved.length > 0 && (
          <section>
            <SectionLabel>Resolved ({resolved.length})</SectionLabel>
            <div className="space-y-2">
              {resolved.slice(0, 10).map((d: any) => (
                <div key={d.id} className="rounded-xl border border-border bg-muted/10 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-mono text-xs">{d.match_id}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${
                        d.status === "upheld" || d.status === "refunded"
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">@{d.reporter_username}: {d.reason}</p>
                  {d.admin_note && (
                    <p className="mt-1 text-[11px] italic text-muted-foreground">— {d.admin_note}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <IntentsPanel />

        <OpsPanel data={opsQ.data} loading={opsQ.isLoading} />

      </div>
    </MobileFrame>
  );
}

function OpsPanel({ data, loading }: { data: any; loading: boolean }) {
  if (loading && !data) {
    return (
      <section>
        <SectionLabel>Ops</SectionLabel>
        <div className="h-24 animate-pulse rounded-xl border border-border bg-muted/10" />
      </section>
    );
  }
  if (!data) return null;
  const integrityOk = data.walletIntegrity.deltaKobo === 0;
  const stuckCount = (data.stuckMatches ?? []).length;
  const lastHeartbeat = (data.heartbeat ?? []).find((h: any) => h.job === "match_auto_cancel_stale");
  const heartbeatStale =
    !lastHeartbeat ||
    Date.now() - new Date(lastHeartbeat.last_run_at).getTime() > 30 * 60 * 1000;

  return (
    <section className="space-y-4">
      <SectionLabel>Ops</SectionLabel>

      <div className="grid grid-cols-2 gap-2">
        <OpsStat label="Stuck matches" value={String(stuckCount)} bad={stuckCount > 0} />
        <OpsStat label="Pending payouts" value={String(data.pendingWithdrawals)} />
        <OpsStat label="Failed payouts" value={String(data.failedWithdrawals)} bad={data.failedWithdrawals > 0} />
        <OpsStat
          label="Wallet vs ledger"
          value={`₦${ngn(Math.abs(data.walletIntegrity.deltaKobo) / 100)}`}
          bad={!integrityOk}
          hint={integrityOk ? "balanced" : "mismatch"}
        />
      </div>

      <div className="rounded-xl border border-border bg-muted/10 p-3">
        <p className="text-mono text-[10px] uppercase text-muted-foreground">Cron heartbeat</p>
        <p className={`mt-1 text-xs ${heartbeatStale ? "text-danger" : "text-foreground"}`}>
          {lastHeartbeat
            ? `match_auto_cancel_stale · ${new Date(lastHeartbeat.last_run_at).toLocaleString()}`
            : "No heartbeat recorded yet"}
          {heartbeatStale && " (stale)"}
        </p>
      </div>

      {stuckCount > 0 && (
        <div>
          <p className="mb-2 text-mono text-[10px] uppercase text-muted-foreground">Stuck matches ({stuckCount})</p>
          <div className="space-y-1">
            {(data.stuckMatches as any[]).slice(0, 8).map((m) => (
              <Link
                key={m.id}
                to="/result/$id"
                params={{ id: m.id }}
                className="flex items-center justify-between rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-mono text-[11px]"
              >
                <span>{m.id}</span>
                <span className="text-muted-foreground">
                  {m.status} · {new Date(m.created_at).toLocaleTimeString()}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 text-mono text-[10px] uppercase text-muted-foreground">
          Recent errors ({(data.errors ?? []).length})
        </p>
        {(data.errors ?? []).length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/10 p-3 text-center text-xs text-muted-foreground">
            No errors logged.
          </p>
        ) : (
          <div className="space-y-1">
            {(data.errors as any[]).slice(0, 15).map((e) => (
              <div key={e.id} className="rounded-lg border border-border bg-muted/10 px-3 py-2">
                <div className="flex items-center justify-between text-mono text-[10px] uppercase text-muted-foreground">
                  <span>{e.source} · {e.route ?? "—"}</span>
                  <span>{new Date(e.created_at).toLocaleTimeString()}</span>
                </div>
                <p className="mt-1 break-words text-xs">{e.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function OpsStat({ label, value, bad, hint }: { label: string; value: string; bad?: boolean; hint?: string }) {
  return (
    <div
      className={`rounded-xl border p-3 ${
        bad ? "border-danger/40 bg-danger/5" : "border-border bg-muted/10"
      }`}
    >
      <p className="text-mono text-[10px] uppercase text-muted-foreground">{label}</p>
      <p className={`mt-1 text-display text-lg font-black ${bad ? "text-danger" : ""}`}>{value}</p>
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function IntentsPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(adminListIntents);
  const refundFn = useServerFn(adminPaystackRefund);
  const q = useQuery({ queryKey: ["admin", "intents"], queryFn: () => listFn(), refetchInterval: 15000 });
  const refundMut = useMutation({
    mutationFn: (vars: { paymentIntentId: string; reason: string }) => refundFn({ data: vars }),
    onSuccess: () => { toast.success("Refund processed"); qc.invalidateQueries({ queryKey: ["admin", "intents"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Refund failed"),
  });
  const rows = (q.data as any[]) ?? [];
  if (!rows.length) return null;
  const refundable = (r: any) => r.type === "deposit" && r.status === "success";
  return (
    <section className="space-y-2">
      <SectionLabel>Paystack intents</SectionLabel>
      <div className="space-y-1">
        {rows.slice(0, 15).map((r) => (
          <div key={r.id} className="flex items-center justify-between rounded-lg border border-border bg-muted/10 px-3 py-2">
            <div className="min-w-0">
              <p className="text-mono text-[10px] uppercase text-muted-foreground">
                {r.type} · {r.status} · ₦{ngn(r.amount_kobo / 100)}
              </p>
              <p className="truncate text-[11px]">{r.provider_ref ?? r.id}</p>
            </div>
            {refundable(r) && (
              <button
                disabled={refundMut.isPending}
                onClick={() => {
                  const reason = prompt("Refund reason?") ?? "";
                  if (!reason.trim()) return;
                  refundMut.mutate({ paymentIntentId: r.id, reason: reason.trim() });
                }}
                className="rounded-full border border-danger/40 px-3 py-1 text-[10px] uppercase text-danger disabled:opacity-50"
              >
                Refund
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}


function RoleStatus({
  status,
  claimError,
  claimResult,
  isClaiming,
}: {
  status: any;
  claimError: unknown;
  claimResult: any;
  isClaiming: boolean;
}) {
  const roles = status?.roles?.length ? status.roles.join(", ") : "No role assigned";
  const claimMessage = isClaiming
    ? "Claim request is running…"
    : claimError
      ? claimError instanceof Error
        ? claimError.message
        : "Claim failed"
      : claimResult?.granted === false
        ? "Claim failed: an admin already exists."
        : status?.adminExists
          ? "An admin account already exists."
          : "No admin exists yet; this account can claim it.";
  const isFailure = !!claimError || claimResult?.granted === false;

  return (
    <div className="mt-4 rounded-xl border border-border bg-muted/20 p-3 text-left">
      <div className="flex items-start gap-2">
        {isFailure ? <CircleAlert className="mt-0.5 size-4 text-danger" /> : <CircleCheck className="mt-0.5 size-4 text-primary" />}
        <div>
          <p className="text-xs font-bold">Current role: {roles}</p>
          <p className="mt-1 break-words text-[11px] text-muted-foreground">
            Signed in as @{status?.username ?? "player"}{status?.email ? ` · ${status.email}` : ""}
          </p>
          <p className={`mt-2 text-[11px] font-semibold ${isFailure ? "text-danger" : "text-primary"}`}>{claimMessage}</p>
        </div>
      </div>
    </div>
  );
}

function Header() {
  return (
    <div className="flex items-center gap-3">
      <Link to="/settings" className="grid size-10 place-items-center rounded-full border border-border">
        <ArrowLeft className="size-4" />
      </Link>
      <h1 className="text-display text-2xl font-black">Admin</h1>
    </div>
  );
}

function DisputeCard({
  d,
  busy,
  onResolve,
}: {
  d: any;
  busy: boolean;
  onResolve: (decision: "upheld" | "rejected" | "refunded", note?: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <div className="rounded-2xl border border-danger/30 bg-danger/5 p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-danger" />
          <Link to="/result/$id" params={{ id: d.match_id }} className="text-mono text-xs underline">
            {d.match_id}
          </Link>
        </div>
        <span className="text-[10px] text-muted-foreground">@{d.reporter_username}</span>
      </div>
      <p className="text-sm">{d.reason}</p>
      {d.evidence && (
        <p className="mt-2 break-words rounded-lg bg-muted/30 p-2 text-[11px] text-muted-foreground">
          Evidence: {d.evidence}
        </p>
      )}
      {d.match && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Score on file: {d.match.host_score ?? "—"}–{d.match.opponent_score ?? "—"} •{" "}
          Stake ₦{ngn((d.match.stake_kobo ?? 0) / 100)}
        </p>
      )}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note to reporter"
        className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
      />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          disabled={busy}
          onClick={() => onResolve("rejected", note || undefined)}
          className="flex items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs font-bold disabled:opacity-50"
        >
          <X className="size-3" /> Reject
        </button>
        <button
          disabled={busy}
          onClick={() => onResolve("upheld", note || undefined)}
          className="flex items-center justify-center gap-1 rounded-lg border border-primary/40 bg-primary/10 py-2 text-xs font-bold text-primary disabled:opacity-50"
        >
          <Check className="size-3" /> Uphold
        </button>
        <button
          disabled={busy}
          onClick={() => onResolve("refunded", note || undefined)}
          className="flex items-center justify-center gap-1 rounded-lg border border-secondary/40 bg-secondary/10 py-2 text-xs font-bold text-secondary disabled:opacity-50"
        >
          <RefreshCw className="size-3" /> Refund
        </button>
      </div>
    </div>
  );
}
