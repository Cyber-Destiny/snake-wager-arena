import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, Loader2, AlertTriangle, Users } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { ngn } from "@/lib/format";
import { adminListCollusionSignals, adminListSharedBankAccounts } from "@/lib/integrity.functions";
import { getMyAdminStatus } from "@/lib/api.functions";

export const Route = createFileRoute("/_authenticated/admin/integrity")({
  head: () => ({ meta: [{ title: "Integrity — Esnaked" }] }),
  component: AdminIntegrityPage,
});

function AdminIntegrityPage() {
  const getStatus = useServerFn(getMyAdminStatus);
  const statusQ = useQuery({ queryKey: ["isAdmin"], queryFn: () => getStatus() });

  if (statusQ.isLoading)
    return (
      <MobileFrame>
        <div className="grid h-64 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      </MobileFrame>
    );

  if (!statusQ.data?.isAdmin)
    return (
      <MobileFrame>
        <div className="px-5 pt-6">
          <h1 className="text-display text-2xl font-black">Admin only</h1>
          <p className="mt-2 text-sm text-muted-foreground">You need the admin role to view this page.</p>
          <Link to="/admin" className="mt-4 inline-block rounded-lg border border-border px-3 py-2 text-xs">
            Go to admin
          </Link>
        </div>
      </MobileFrame>
    );

  return <Integrity />;
}

/** Red above this, amber above the lower bound, otherwise muted. */
function riskTone(score: number) {
  if (score >= 0.75) return "text-destructive border-destructive/40 bg-destructive/10";
  if (score >= 0.5) return "text-amber-500 border-amber-500/40 bg-amber-500/10";
  return "text-muted-foreground border-border bg-muted/30";
}

function Integrity() {
  const [days, setDays] = useState(90);
  const [minMatches, setMinMatches] = useState(4);

  const signalsFn = useServerFn(adminListCollusionSignals);
  const banksFn = useServerFn(adminListSharedBankAccounts);

  const signalsQ = useQuery({
    queryKey: ["collusionSignals", days, minMatches],
    queryFn: () => signalsFn({ data: { days, minMatches } }),
  });
  const banksQ = useQuery({ queryKey: ["sharedBanks"], queryFn: () => banksFn() });

  return (
    <MobileFrame>
      <div className="flex items-center gap-3 px-5 pt-6">
        <Link to="/admin" className="grid size-10 place-items-center rounded-full border border-border">
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="text-display text-2xl font-black">Integrity</h1>
      </div>

      <p className="px-5 pt-2 text-xs text-muted-foreground">
        Signals only — nothing here is proof, and nothing is blocked automatically. Review before acting.
      </p>

      {/* Shared bank accounts: the strongest signal, so it leads. */}
      <div className="px-5 pt-6">
        <SectionLabel>Shared bank accounts</SectionLabel>
      </div>
      <div className="px-5">
        {banksQ.isLoading && <Loader2 className="size-4 animate-spin text-primary" />}
        {banksQ.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">No bank account is registered to more than one player.</p>
        )}
        {(banksQ.data ?? []).map((row) => (
          <div key={`${row.bankName}-${row.accountLast4}`} className="mb-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-destructive" />
              <span className="text-sm font-bold">
                {row.bankName} ••••{row.accountLast4}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{row.accountName}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {row.users.map((u) => (
                <span key={u.id} className="rounded-full border border-border px-2 py-1 text-xs">
                  @{u.username}
                  {u.suspended && <span className="ml-1 text-destructive">(suspended)</span>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Repeat opponents. */}
      <div className="px-5 pt-6">
        <SectionLabel>Repeat opponents</SectionLabel>
      </div>
      <div className="flex gap-2 px-5">
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="rounded-lg border border-border bg-background px-2 py-1 text-xs"
        >
          {[7, 30, 90, 180, 365].map((d) => (
            <option key={d} value={d}>
              Last {d} days
            </option>
          ))}
        </select>
        <select
          value={minMatches}
          onChange={(e) => setMinMatches(Number(e.target.value))}
          className="rounded-lg border border-border bg-background px-2 py-1 text-xs"
        >
          {[2, 4, 6, 10, 20].map((m) => (
            <option key={m} value={m}>
              {m}+ matches
            </option>
          ))}
        </select>
      </div>

      <div className="px-5 pt-3 pb-10">
        {signalsQ.isLoading && <Loader2 className="size-4 animate-spin text-primary" />}

        {signalsQ.data && (
          <p className="pb-2 text-xs text-muted-foreground">
            {signalsQ.data.matchesAnalysed} matches analysed · {signalsQ.data.pairs.length} pairs flagged
            {signalsQ.data.truncated && " · result capped at 5000 matches"}
          </p>
        )}

        {signalsQ.data?.pairs.length === 0 && (
          <p className="text-sm text-muted-foreground">No pair meets the threshold in this window.</p>
        )}

        {(signalsQ.data?.pairs ?? []).map((p) => (
          <div key={`${p.aId}-${p.bId}`} className={`mb-2 rounded-2xl border p-4 ${riskTone(p.riskScore)}`}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold">
                <Users className="size-4" />
                @{p.aUsername} vs @{p.bUsername}
              </span>
              <span className="text-mono text-xs">risk {p.riskScore}</span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-foreground/80">
              <span>Matches</span>
              <span className="text-right text-mono">{p.matches}</span>
              <span>Win split</span>
              <span className="text-right text-mono">
                {p.aWins}–{p.bWins}
              </span>
              <span>Total staked</span>
              <span className="text-right text-mono">{ngn(p.totalStakeNaira)}</span>
              <span>Net flow</span>
              <span className="text-right text-mono">
                {p.netNairaToA >= 0
                  ? `${ngn(p.netNairaToA)} → @${p.aUsername}`
                  : `${ngn(Math.abs(p.netNairaToA))} → @${p.bUsername}`}
              </span>
              <span>One-sidedness</span>
              <span className="text-right text-mono">{p.lopsidedness}</span>
              <span>Exclusivity</span>
              <span className="text-right text-mono">{p.exclusivity}</span>
            </div>

            {p.sharedReferrer && (
              <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-500">
                Both recruited by referral code {p.sharedReferrer} — possible commission farming
              </p>
            )}

            {(p.aSuspended || p.bSuspended) && (
              <p className="mt-2 text-xs text-muted-foreground">
                Already suspended: {[p.aSuspended && `@${p.aUsername}`, p.bSuspended && `@${p.bUsername}`].filter(Boolean).join(", ")}
              </p>
            )}
          </div>
        ))}
      </div>
    </MobileFrame>
  );
}
