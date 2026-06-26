import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { ngn } from "@/lib/format";
import {
  getMyAffiliate,
  applyAsAffiliate,
  getAffiliateStats,
  getMyReferredUsers,
  requestAffiliateWithdrawal,
  listMyAffiliateWithdrawals,
  updateMyAffiliateBank,
} from "@/lib/affiliate.functions";

export const Route = createFileRoute("/_authenticated/affiliate/dashboard")({
  head: () => ({ meta: [{ title: "Affiliate — Esnaked" }] }),
  component: AffiliatePage,
});

function AffiliatePage() {
  const getMine = useServerFn(getMyAffiliate);
  const mineQ = useQuery({ queryKey: ["affiliate", "me"], queryFn: () => getMine() });

  if (mineQ.isLoading) {
    return <MobileFrame><div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div></MobileFrame>;
  }

  const aff = mineQ.data;
  if (!aff) return <ApplyView />;
  if ((aff as any).status === "pending") return <StatusView status="pending" reason={null} />;
  if ((aff as any).status === "rejected") return <StatusView status="rejected" reason={(aff as any).denied_reason} />;
  if ((aff as any).status === "suspended") return <StatusView status="suspended" reason={(aff as any).denied_reason} />;
  return <Dashboard />;
}

function ApplyView() {
  const navigate = useNavigate();
  return (
    <MobileFrame>
      <div className="px-5 pt-4">
        <button onClick={() => navigate({ to: "/home" })} className="mb-4 grid size-9 place-items-center rounded-full border border-border">
          <ArrowLeft className="size-4" />
        </button>
        <h1 className="text-display text-3xl font-black">Join the affiliate program</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Earn 20% of platform revenue from every player you refer. Apply below — we usually approve within 24 hours.
        </p>
        <ApplyForm />
      </div>
    </MobileFrame>
  );
}

function ApplyForm() {
  const qc = useQueryClient();
  const apply = useServerFn(applyAsAffiliate);
  const [form, setForm] = useState({
    fullName: "", email: "", socialHandle: "", audienceSize: "",
    code: "", bankName: "", accountNumber: "", accountName: "", applicationNotes: "",
  });
  const m = useMutation({
    mutationFn: (d: typeof form) => apply({ data: d }),
    onSuccess: () => { toast.success("Application submitted!"); qc.invalidateQueries({ queryKey: ["affiliate", "me"] }); },
    onError: (e: any) => toast.error(e.message ?? "Failed"),
  });

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); m.mutate(form); }}
      className="mt-6 space-y-3"
    >
      <Field label="Full name" value={form.fullName} onChange={(v) => setForm({ ...form, fullName: v })} required />
      <Field label="Email" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} required />
      <Field label="Social handle (TikTok, IG, YouTube)" value={form.socialHandle} onChange={(v) => setForm({ ...form, socialHandle: v })} placeholder="@yourhandle" />
      <Field label="Audience size" value={form.audienceSize} onChange={(v) => setForm({ ...form, audienceSize: v })} placeholder="e.g. 50k followers" />
      <Field label="Desired referral code" value={form.code} onChange={(v) => setForm({ ...form, code: v.toUpperCase() })} required placeholder="JOSHUA" />
      <Field label="Bank name (optional, for payouts)" value={form.bankName} onChange={(v) => setForm({ ...form, bankName: v })} />
      <Field label="Account number" value={form.accountNumber} onChange={(v) => setForm({ ...form, accountNumber: v.replace(/\D/g, "").slice(0, 10) })} />
      <Field label="Account name" value={form.accountName} onChange={(v) => setForm({ ...form, accountName: v })} />
      <label className="block">
        <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Why should we approve you?</span>
        <textarea
          value={form.applicationNotes}
          onChange={(e) => setForm({ ...form, applicationNotes: e.target.value })}
          rows={4}
          className="mt-1 w-full rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm"
        />
      </label>
      <button
        type="submit"
        disabled={m.isPending}
        className="w-full rounded-xl bg-primary py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-60"
      >
        {m.isPending ? "Submitting…" : "Submit application"}
      </button>
    </form>
  );
}

function Field({ label, value, onChange, required, type = "text", placeholder }: {
  label: string; value: string; onChange: (v: string) => void; required?: boolean; type?: string; placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</span>
      <input
        type={type}
        value={value}
        required={required}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm"
      />
    </label>
  );
}

function StatusView({ status, reason }: { status: string; reason: string | null }) {
  const navigate = useNavigate();
  const labels: Record<string, { title: string; body: string }> = {
    pending: { title: "Application under review", body: "We'll email you within 24 hours." },
    rejected: { title: "Application denied", body: reason ?? "Please contact support." },
    suspended: { title: "Account suspended", body: reason ?? "Please contact support." },
  };
  const info = labels[status];
  return (
    <MobileFrame>
      <div className="px-5 pt-4">
        <button onClick={() => navigate({ to: "/home" })} className="mb-4 grid size-9 place-items-center rounded-full border border-border">
          <ArrowLeft className="size-4" />
        </button>
        <h1 className="text-display text-3xl font-black">{info.title}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{info.body}</p>
      </div>
    </MobileFrame>
  );
}

function Dashboard() {
  const getStats = useServerFn(getAffiliateStats);
  const statsQ = useQuery({ queryKey: ["affiliate", "stats"], queryFn: () => getStats() });

  if (statsQ.isLoading || !statsQ.data) {
    return <MobileFrame><div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div></MobileFrame>;
  }
  const { affiliate, cards, series } = statsQ.data as any;
  const link = `${typeof window !== "undefined" ? window.location.origin : "https://esnaked.com"}?ref=${affiliate.code}`;

  return (
    <MobileFrame>
      <div className="space-y-6 px-5 pt-4 pb-6">
        <div>
          <p className="text-mono text-[10px] uppercase tracking-widest text-primary">Affiliate dashboard</p>
          <h1 className="mt-1 text-display text-3xl font-black">Welcome, {affiliate.full_name.split(" ")[0]}</h1>
          <p className="text-xs text-muted-foreground">Commission: {Number(affiliate.commission_pct)}% of platform revenue</p>
        </div>

        <div className="rounded-2xl border border-primary/30 bg-card p-4">
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Your referral link</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-muted/40 px-3 py-2 text-xs">{link}</code>
            <button onClick={() => { navigator.clipboard.writeText(link); toast.success("Copied"); }} className="rounded-lg border border-border bg-muted/40 p-2"><Copy className="size-4" /></button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 rounded-lg bg-muted/40 px-3 py-2 text-center text-lg font-bold tracking-widest text-primary">{affiliate.code}</code>
            <button onClick={() => { navigator.clipboard.writeText(String(affiliate.code)); toast.success("Code copied"); }} className="rounded-lg border border-border bg-muted/40 p-2"><Copy className="size-4" /></button>
          </div>
        </div>

        <SectionLabel>Overview</SectionLabel>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Clicks" value={cards.totalClicks} />
          <Stat label="Signups" value={cards.totalSignups} />
          <Stat label="Depositors" value={cards.depositors} />
          <Stat label="Total wagered" value={ngn(cards.totalWagered / 100)} />
          <Stat label="Platform revenue" value={ngn(cards.totalRevenue / 100)} />
          <Stat label="Total earned" value={ngn(cards.totalCommission / 100)} highlight />
          <Stat label="Paid out" value={ngn(cards.totalPaid / 100)} />
          <Stat label="Available" value={ngn(cards.availableBalance / 100)} highlight />
        </div>

        <SectionLabel>30-day activity</SectionLabel>
        <div className="grid grid-cols-1 gap-3">
          <MiniChart title="Clicks" data={series.seriesClicks} />
          <MiniChart title="Signups" data={series.seriesSignups} />
          <MiniChart title="Commission (₦)" data={series.seriesCommission} />
        </div>

        <ReferredUsersTable />
        <WithdrawalsSection available={cards.availableBalance} hasBank={!!affiliate.bank_name} />
      </div>
    </MobileFrame>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string | number; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border p-3 ${highlight ? "border-primary/40 bg-primary/10" : "border-border bg-card"}`}>
      <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-bold ${highlight ? "text-primary" : ""}`}>{value}</p>
    </div>
  );
}

function MiniChart({ title, data }: { title: string; data: { day: string; value: number }[] }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <p className="mb-2 text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{title}</p>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <XAxis dataKey="day" tick={{ fontSize: 9 }} interval={5} stroke="hsl(var(--muted-foreground))" />
            <YAxis tick={{ fontSize: 9 }} width={28} stroke="hsl(var(--muted-foreground))" />
            <Tooltip contentStyle={{ background: "hsl(var(--background))", border: "1px solid hsl(var(--border))", fontSize: 11 }} />
            <Line type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ReferredUsersTable() {
  const getRefs = useServerFn(getMyReferredUsers);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["affiliate", "refs", page, search], queryFn: () => getRefs({ data: { page, search } }) });
  const rows = (q.data?.rows ?? []) as any[];
  const total = q.data?.total ?? 0;
  return (
    <div>
      <SectionLabel>Referred users ({total})</SectionLabel>
      <input
        placeholder="Search username"
        value={search}
        onChange={(e) => { setSearch(e.target.value); setPage(0); }}
        className="mb-3 w-full rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm"
      />
      <div className="space-y-2">
        {rows.length === 0 && <p className="rounded-2xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">No referrals yet</p>}
        {rows.map((r) => (
          <div key={r.userId} className="rounded-2xl border border-border bg-card p-3 text-xs">
            <div className="flex justify-between">
              <span className="font-bold">{r.username}</span>
              <span className="text-muted-foreground">{new Date(r.joined).toLocaleDateString()}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-muted-foreground">
              <span>Deposited: {ngn(r.deposited / 100)}</span>
              <span>Wagered: {ngn(r.wagered / 100)}</span>
              <span>Revenue: {ngn(r.revenue / 100)}</span>
              <span className="text-primary">Earned: {ngn(r.commission / 100)}</span>
            </div>
          </div>
        ))}
      </div>
      {total > 20 && (
        <div className="mt-3 flex justify-between text-xs">
          <button disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-lg border border-border px-3 py-1 disabled:opacity-40">Prev</button>
          <button disabled={(page + 1) * 20 >= total} onClick={() => setPage(page + 1)} className="rounded-lg border border-border px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}

function WithdrawalsSection({ available, hasBank }: { available: number; hasBank: boolean }) {
  const qc = useQueryClient();
  const req = useServerFn(requestAffiliateWithdrawal);
  const listFn = useServerFn(listMyAffiliateWithdrawals);
  const updateBank = useServerFn(updateMyAffiliateBank);
  const [amount, setAmount] = useState("");
  const [bank, setBank] = useState({ bankName: "", accountNumber: "", accountName: "" });
  const listQ = useQuery({ queryKey: ["affiliate", "withdrawals"], queryFn: () => listFn() });

  const reqM = useMutation({
    mutationFn: () => req({ data: { amount: Number(amount) } }),
    onSuccess: () => {
      toast.success("Withdrawal requested");
      setAmount("");
      qc.invalidateQueries({ queryKey: ["affiliate"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed"),
  });
  const bankM = useMutation({
    mutationFn: () => updateBank({ data: bank }),
    onSuccess: () => { toast.success("Bank saved"); qc.invalidateQueries({ queryKey: ["affiliate", "me"] }); },
    onError: (e: any) => toast.error(e.message ?? "Failed"),
  });

  return (
    <div>
      <SectionLabel>Withdrawals</SectionLabel>
      {!hasBank ? (
        <div className="space-y-2 rounded-2xl border border-warning/40 bg-card p-4">
          <p className="text-xs text-muted-foreground">Add your bank details before withdrawing.</p>
          <Field label="Bank name" value={bank.bankName} onChange={(v) => setBank({ ...bank, bankName: v })} />
          <Field label="Account number" value={bank.accountNumber} onChange={(v) => setBank({ ...bank, accountNumber: v.replace(/\D/g, "").slice(0, 10) })} />
          <Field label="Account name" value={bank.accountName} onChange={(v) => setBank({ ...bank, accountName: v })} />
          <button onClick={() => bankM.mutate()} disabled={bankM.isPending} className="w-full rounded-xl bg-primary py-2 text-xs font-bold uppercase text-primary-foreground disabled:opacity-60">
            Save bank
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Available: <span className="font-bold text-primary">{ngn(available / 100)}</span></p>
          <div className="mt-2 flex gap-2">
            <input
              type="number"
              placeholder="Amount (₦)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="flex-1 rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm"
            />
            <button onClick={() => reqM.mutate()} disabled={reqM.isPending || !amount} className="rounded-xl bg-primary px-4 py-2 text-xs font-bold uppercase text-primary-foreground disabled:opacity-60">
              Request
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 space-y-2">
        {(listQ.data ?? []).map((w: any) => (
          <div key={w.id} className="flex items-center justify-between rounded-xl border border-border bg-card p-3 text-xs">
            <div>
              <p className="font-bold">{ngn(w.amount_kobo / 100)}</p>
              <p className="text-[10px] text-muted-foreground">{new Date(w.created_at).toLocaleString()}</p>
            </div>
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
    approved: "bg-secondary/20 text-secondary",
    paid: "bg-primary/20 text-primary",
    rejected: "bg-danger/20 text-danger",
  };
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${map[status] ?? "bg-muted/40"}`}>{status}</span>;
}
