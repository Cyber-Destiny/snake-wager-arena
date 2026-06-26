import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, Check, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { ngn } from "@/lib/format";
import {
  adminAffiliateOverview,
  adminListAffiliates,
  adminUpdateAffiliate,
  adminDeleteAffiliate,
  adminListAffiliateWithdrawals,
  adminProcessAffiliateWithdrawal,
} from "@/lib/affiliate.functions";
import { getMyAdminStatus } from "@/lib/api.functions";

export const Route = createFileRoute("/_authenticated/admin/affiliates")({
  head: () => ({ meta: [{ title: "Affiliate admin — Esnaked" }] }),
  component: AdminAffiliatesPage,
});

function AdminAffiliatesPage() {
  const getStatus = useServerFn(getMyAdminStatus);
  const statusQ = useQuery({ queryKey: ["isAdmin"], queryFn: () => getStatus() });
  const isAdmin = !!statusQ.data?.isAdmin;

  if (statusQ.isLoading) return <MobileFrame><div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div></MobileFrame>;
  if (!isAdmin) return (
    <MobileFrame>
      <div className="px-5 pt-6">
        <h1 className="text-display text-2xl font-black">Admin only</h1>
        <p className="mt-2 text-sm text-muted-foreground">You need the admin role to view this page.</p>
        <Link to="/admin" className="mt-4 inline-block rounded-lg border border-border px-3 py-2 text-xs">Go to admin</Link>
      </div>
    </MobileFrame>
  );

  return <Admin />;
}

function Admin() {
  const overview = useServerFn(adminAffiliateOverview);
  const list = useServerFn(adminListAffiliates);
  const wlist = useServerFn(adminListAffiliateWithdrawals);

  const ovQ = useQuery({ queryKey: ["aff-admin", "overview"], queryFn: () => overview() });
  const listQ = useQuery({ queryKey: ["aff-admin", "list"], queryFn: () => list() });
  const wQ = useQuery({ queryKey: ["aff-admin", "withdrawals"], queryFn: () => wlist() });

  return (
    <MobileFrame>
      <div className="space-y-6 px-5 pt-4 pb-6">
        <div className="flex items-center gap-3">
          <Link to="/admin" className="grid size-9 place-items-center rounded-full border border-border"><ArrowLeft className="size-4" /></Link>
          <h1 className="text-display text-2xl font-black">Affiliates</h1>
        </div>

        {ovQ.data && (
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Affiliates" value={`${ovQ.data.activeAffiliates}/${ovQ.data.totalAffiliates}`} />
            <Stat label="Pending apps" value={ovQ.data.pendingApplications} highlight={ovQ.data.pendingApplications > 0} />
            <Stat label="Total signups" value={ovQ.data.totalSignups} />
            <Stat label="Platform revenue" value={ngn(ovQ.data.totalPlatformRevenue / 100)} />
            <Stat label="Commission owed" value={ngn((ovQ.data.totalCommissionEarned - ovQ.data.totalCommissionPaid) / 100)} highlight />
            <Stat label="Pending payouts" value={ovQ.data.pendingWithdrawals} highlight={ovQ.data.pendingWithdrawals > 0} />
          </div>
        )}

        <PendingApplications affiliates={(listQ.data ?? []) as any[]} />
        <AffiliatesTable affiliates={(listQ.data ?? []) as any[]} />
        <WithdrawalsQueue withdrawals={(wQ.data ?? []) as any[]} />
      </div>
    </MobileFrame>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string | number; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border p-3 ${highlight ? "border-primary/40 bg-primary/10" : "border-border bg-card"}`}>
      <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`mt-1 text-lg font-bold ${highlight ? "text-primary" : ""}`}>{value}</p>
    </div>
  );
}

function PendingApplications({ affiliates }: { affiliates: any[] }) {
  const qc = useQueryClient();
  const update = useServerFn(adminUpdateAffiliate);
  const pending = affiliates.filter((a) => a.status === "pending");
  const m = useMutation({
    mutationFn: (vars: { id: string; status: "active" | "rejected"; reason?: string }) =>
      update({ data: { id: vars.id, status: vars.status, denied_reason: vars.reason } }),
    onSuccess: () => { toast.success("Updated"); qc.invalidateQueries({ queryKey: ["aff-admin"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (pending.length === 0) return null;
  return (
    <div>
      <SectionLabel>Pending applications ({pending.length})</SectionLabel>
      <div className="space-y-2">
        {pending.map((a) => (
          <div key={a.id} className="space-y-2 rounded-2xl border border-warning/40 bg-card p-3 text-xs">
            <div className="flex justify-between">
              <div>
                <p className="font-bold">{a.full_name}</p>
                <p className="text-muted-foreground">{a.email}</p>
              </div>
              <code className="rounded bg-muted/40 px-2 py-1 text-primary">{a.code}</code>
            </div>
            {a.social_handle && <p className="text-muted-foreground">Social: {a.social_handle}</p>}
            {a.audience_size && <p className="text-muted-foreground">Audience: {a.audience_size}</p>}
            {a.application_notes && <p className="rounded bg-muted/30 p-2">{a.application_notes}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => m.mutate({ id: a.id, status: "active" })}
                className="flex-1 rounded-lg bg-primary py-2 text-[11px] font-bold uppercase text-primary-foreground"
              >
                <Check className="mr-1 inline size-3" /> Approve
              </button>
              <button
                onClick={() => {
                  const reason = window.prompt("Reason for denial?") ?? undefined;
                  if (reason !== undefined) m.mutate({ id: a.id, status: "rejected", reason });
                }}
                className="flex-1 rounded-lg border border-danger/50 py-2 text-[11px] font-bold uppercase text-danger"
              >
                <X className="mr-1 inline size-3" /> Deny
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AffiliatesTable({ affiliates }: { affiliates: any[] }) {
  const qc = useQueryClient();
  const update = useServerFn(adminUpdateAffiliate);
  const del = useServerFn(adminDeleteAffiliate);
  const updateM = useMutation({
    mutationFn: (v: any) => update({ data: v }),
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["aff-admin"] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const delM = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Deleted"); qc.invalidateQueries({ queryKey: ["aff-admin"] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const active = affiliates.filter((a) => a.status !== "pending");
  return (
    <div>
      <SectionLabel>All affiliates ({active.length})</SectionLabel>
      <div className="space-y-2">
        {active.length === 0 && <p className="rounded-2xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">No affiliates yet</p>}
        {active.map((a) => (
          <div key={a.id} className="rounded-2xl border border-border bg-card p-3 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold">{a.full_name} <code className="ml-2 rounded bg-muted/40 px-1 text-primary">{a.code}</code></p>
                <p className="text-muted-foreground">{a.email}</p>
              </div>
              <StatusBadge status={a.status} />
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1 text-[10px] text-muted-foreground">
              <span>Signups<br /><span className="text-foreground">{a.signups}</span></span>
              <span>Depositors<br /><span className="text-foreground">{a.depositors}</span></span>
              <span>Revenue<br /><span className="text-foreground">{ngn(a.revenue / 100)}</span></span>
              <span>Earned<br /><span className="text-primary">{ngn(a.commission / 100)}</span></span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              <button onClick={() => {
                const pct = Number(window.prompt("Commission %?", String(a.commission_pct)));
                if (!isNaN(pct)) updateM.mutate({ id: a.id, commission_pct: pct });
              }} className="rounded border border-border px-2 py-1 text-[10px]">{a.commission_pct}%</button>
              {a.status !== "suspended" ? (
                <button onClick={() => updateM.mutate({ id: a.id, status: "suspended" })} className="rounded border border-warning/50 px-2 py-1 text-[10px] text-warning">Suspend</button>
              ) : (
                <button onClick={() => updateM.mutate({ id: a.id, status: "active" })} className="rounded border border-secondary/50 px-2 py-1 text-[10px] text-secondary">Reactivate</button>
              )}
              <button onClick={() => { if (window.confirm("Delete affiliate?")) delM.mutate(a.id); }} className="rounded border border-danger/50 px-2 py-1 text-[10px] text-danger">Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function WithdrawalsQueue({ withdrawals }: { withdrawals: any[] }) {
  const qc = useQueryClient();
  const process = useServerFn(adminProcessAffiliateWithdrawal);
  const m = useMutation({
    mutationFn: (v: any) => process({ data: v }),
    onSuccess: () => { toast.success("Done"); qc.invalidateQueries({ queryKey: ["aff-admin"] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const pending = withdrawals.filter((w) => w.status === "pending");
  return (
    <div>
      <SectionLabel>Withdrawal requests</SectionLabel>
      <div className="space-y-2">
        {pending.length === 0 && <p className="rounded-2xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">No pending requests</p>}
        {pending.map((w) => (
          <div key={w.id} className="rounded-2xl border border-warning/40 bg-card p-3 text-xs">
            <p className="font-bold">{ngn(w.amount_kobo / 100)} — {w.affiliates?.full_name}</p>
            <p className="text-[10px] text-muted-foreground">{w.bank_name} · {w.account_number} · {w.account_name}</p>
            <p className="text-[10px] text-muted-foreground">{new Date(w.created_at).toLocaleString()}</p>
            <div className="mt-2 flex gap-2">
              <button onClick={() => {
                const ref = window.prompt("Transaction ref?") ?? "";
                m.mutate({ id: w.id, approve: true, transactionRef: ref });
              }} className="flex-1 rounded-lg bg-primary py-2 text-[11px] font-bold uppercase text-primary-foreground">Mark paid</button>
              <button onClick={() => {
                const note = window.prompt("Reason?") ?? "";
                m.mutate({ id: w.id, approve: false, note });
              }} className="flex-1 rounded-lg border border-danger/50 py-2 text-[11px] font-bold uppercase text-danger">Reject</button>
            </div>
          </div>
        ))}
      </div>
      <SectionLabel>Recent payouts</SectionLabel>
      <div className="space-y-1">
        {withdrawals.filter((w) => w.status !== "pending").slice(0, 10).map((w) => (
          <div key={w.id} className="flex justify-between rounded-xl border border-border bg-card p-2 text-[11px]">
            <span>{w.affiliates?.full_name} · {ngn(w.amount_kobo / 100)}</span>
            <StatusBadge status={w.status} />
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending: "bg-warning/20 text-warning",
    active: "bg-primary/20 text-primary",
    approved: "bg-secondary/20 text-secondary",
    paid: "bg-primary/20 text-primary",
    rejected: "bg-danger/20 text-danger",
    suspended: "bg-danger/20 text-danger",
  };
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${map[status] ?? "bg-muted/40"}`}>{status}</span>;
}
