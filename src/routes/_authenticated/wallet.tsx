import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownToLine, ArrowUpFromLine, Plus, X, Wallet as WalletIcon, Shield, Landmark, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { useStore } from "@/lib/store";
import { ngn, ngnFull } from "@/lib/format";
import {
  paystackInitDeposit,
  paystackVerifyDeposit,
  paystackRequestWithdrawal,
  reconcilePendingDeposits,
  getPaymentsStatus,
} from "@/lib/paystack.functions";

export const Route = createFileRoute("/_authenticated/wallet")({
  head: () => ({ meta: [{ title: "Wallet — Esnaked" }] }),
  // Both params only ever arrive on the Paystack redirect, so they must be
  // declared optional — otherwise every internal Link to /wallet is forced to
  // pass a `search` prop.
  validateSearch: (search: Record<string, unknown>): { reference?: string; trxref?: string } => ({
    reference: typeof search.reference === "string" ? search.reference : undefined,
    trxref: typeof search.trxref === "string" ? search.trxref : undefined,
  }),
  component: WalletPage,
});

type Sheet = "deposit" | "withdraw" | null;
type Filter = "all" | "in" | "out";

function WalletPage() {
  const qc = useQueryClient();
  const { state, loading } = useStore();
  const search = useSearch({ from: "/_authenticated/wallet" });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [amount, setAmount] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [submitting, setSubmitting] = useState(false);

  const initFn = useServerFn(paystackInitDeposit);
  const verifyFn = useServerFn(paystackVerifyDeposit);
  const withdrawFn = useServerFn(paystackRequestWithdrawal);
  const reconcileFn = useServerFn(reconcilePendingDeposits);
  const statusFn = useServerFn(getPaymentsStatus);

  const statusQ = useQuery({ queryKey: ["paymentsStatus"], queryFn: () => statusFn() });
  const banks = statusQ.data?.banks ?? [];
  const kycVerified = statusQ.data?.kycStatus === "verified";
  const defaultBank = banks.find((b: any) => b.is_default) ?? banks[0];

  const [checking, setChecking] = useState(false);

  const runReconcile = async (showToast = false) => {
    try {
      setChecking(true);
      const res = await reconcileFn({ data: {} as any });
      if (res.credited > 0) {
        toast.success(`Deposit confirmed — wallet updated`);
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["transactions"] });
      } else if (showToast && res.checked === 0) {
        toast.message("No pending deposits found");
      } else if (showToast) {
        toast.message("Still waiting on Paystack — try again in a moment");
      }
      return res;
    } catch {
      return { credited: 0, stillPending: 1, checked: 0 };
    } finally {
      setChecking(false);
    }
  };

  // Handle Paystack callback (?reference=...)
  useEffect(() => {
    const ref = search.reference ?? search.trxref;
    if (!ref) return;
    (async () => {
      try {
        const res = await verifyFn({ data: { reference: ref } });
        if (res.ok && res.status === "success") {
          toast.success("Deposit confirmed");
        } else {
          toast.error(`Payment ${res.status ?? "incomplete"}`);
        }
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["transactions"] });
        window.history.replaceState({}, "", "/wallet");
      } catch (e: any) {
        toast.error(e?.message ?? "Verification failed");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-reconcile pending deposits: once on mount, then every 5s for ~2 min.
  // Catches the case where Paystack's bank-transfer page never redirects back.
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 24; // 24 * 5s = 2 min
    (async () => {
      const first = await runReconcile(false);
      if (cancelled || first.stillPending === 0) return;
      const id = setInterval(async () => {
        attempts++;
        const r = await runReconcile(false);
        if (cancelled || r.stillPending === 0 || attempts >= maxAttempts) {
          clearInterval(id);
        }
      }, 5000);
      return () => clearInterval(id);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escape closes the sheet, and the body stops scrolling behind it.
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheet(null);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [sheet]);

  const filtered = useMemo(() => {
    if (filter === "all") return state.transactions;
    return state.transactions.filter((t) => (filter === "in" ? t.amount > 0 : t.amount < 0));
  }, [state.transactions, filter]);

  const submit = async () => {
    const a = Math.floor(Number(amount) || 0);
    if (a <= 0) {
      toast.error("Enter a valid amount");
      return;
    }
    setSubmitting(true);
    try {
      if (sheet === "deposit") {
        const res = await initFn({ data: { amount: a } });
        // Redirect to Paystack hosted checkout
        window.location.href = res.authorizationUrl;
        return;
      }
      if (sheet === "withdraw") {
        if (!kycVerified) {
          toast.error("Complete identity verification first");
          return;
        }
        if (!defaultBank) {
          toast.error("Add a bank account first");
          return;
        }
        // Server is authoritative, but catching this here saves a round trip
        // and a confusing failure on a money action.
        if (a > state.user.walletBalance) {
          toast.error(`You only have ₦${ngn(state.user.walletBalance)} available`);
          return;
        }
        await withdrawFn({ data: { amount: a, bankAccountId: defaultBank.id } });
        toast.success(`Withdrawal of ₦${ngn(a)} initiated`);
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["transactions"] });
      }
      setAmount("");
      setSheet(null);
    } catch (e: any) {
      toast.error(e?.message ?? "Transaction failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MobileFrame>
      <div className="space-y-6 px-5 py-6">
        <section className="edge-glow relative overflow-hidden rounded-3xl border border-primary/25 bg-card p-6">
          <div
            aria-hidden
            className="animate-glow-breathe pointer-events-none absolute -top-24 left-1/2 size-56 -translate-x-1/2 rounded-full bg-primary/20 blur-3xl"
          />
          <div className="relative">
            <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Wallet balance</p>
            {loading ? (
              <div className="mt-3 h-12 w-44 animate-pulse rounded-lg bg-muted/40" />
            ) : (
              <p className="text-display mt-2 text-[clamp(2.25rem,11vw,3.25rem)] font-black leading-none tabular-nums">
                <span className="text-primary">₦</span>
                {ngnFull(state.user.walletBalance)}
              </p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-2">
              <button
                onClick={() => setSheet("deposit")}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold uppercase tracking-wider text-primary-foreground shadow-glow-primary"
              >
                <ArrowDownToLine className="size-4" /> Deposit
              </button>
              <button
                onClick={() => setSheet("withdraw")}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-muted/30 text-sm font-bold uppercase tracking-wider"
              >
                <ArrowUpFromLine className="size-4" /> Withdraw
              </button>
            </div>

            <button
              onClick={() => runReconcile(true)}
              disabled={checking}
              className="mt-2.5 min-h-11 w-full rounded-lg border border-border bg-muted/20 text-mono text-[11px] uppercase tracking-wide text-muted-foreground"
            >
              {checking ? "Checking Paystack…" : "I've paid — check for transfer"}
            </button>
          </div>
        </section>

        <Link
          to="/banking"
          className="flex items-center justify-between rounded-2xl border border-border bg-muted/20 p-4"
        >
          <div className="flex items-center gap-3">
            <Landmark className="size-5 text-primary" />
            <div>
              <p className="text-sm font-bold">Banking & KYC</p>
              <p className="text-mono text-[10px] text-muted-foreground">
                {kycVerified ? "Verified" : "Not verified"} · {banks.length} bank{banks.length === 1 ? "" : "s"} saved
              </p>
            </div>
          </div>
          <ChevronRight className="size-5 text-muted-foreground" />
        </Link>

        <section>
          <SectionLabel
            right={
              <div className="flex gap-1.5">
                {(["all", "in", "out"] as Filter[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`rounded px-2 py-0.5 text-mono text-[10px] uppercase ${
                      filter === f ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            }
          >
            Transactions
          </SectionLabel>
          <div className="space-y-2">
            {loading && filtered.length === 0
              ? Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-[60px] animate-pulse rounded-xl border border-border bg-muted/10" />
                ))
              : filtered.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`grid size-9 shrink-0 place-items-center rounded-full ${
                          t.amount >= 0 ? "bg-primary/12 text-primary" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {t.amount >= 0 ? (
                          <ArrowDownToLine className="size-4" />
                        ) : (
                          <ArrowUpFromLine className="size-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold capitalize">{t.type}</p>
                        <p className="truncate text-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                          {t.note ?? "—"} · {t.status}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-mono text-sm font-bold tabular-nums ${
                        t.amount >= 0 ? "text-primary" : "text-foreground"
                      }`}
                    >
                      {t.amount >= 0 ? "+" : "−"}₦{ngn(Math.abs(t.amount))}
                    </span>
                  </div>
                ))}
            {!loading && filtered.length === 0 && (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                <WalletIcon className="mx-auto mb-2 size-6 opacity-50" />
                No transactions in this view yet.
              </div>
            )}
          </div>
        </section>
      </div>

      {sheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-background/70 backdrop-blur-md"
          onClick={() => setSheet(null)}
          role="presentation"
        >
          <div
            className="animate-slide-up w-full max-w-[520px] rounded-t-3xl border-t border-border bg-card p-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={sheet === "deposit" ? "Deposit funds" : "Withdraw funds"}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" aria-hidden />
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-display text-xl font-black capitalize">{sheet}</h2>
                <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  Available ₦{ngn(state.user.walletBalance)}
                </p>
              </div>
              <button
                onClick={() => setSheet(null)}
                aria-label="Close"
                className="grid size-10 place-items-center rounded-full border border-border"
              >
                <X className="size-4" />
              </button>
            </div>

            {sheet === "withdraw" && !kycVerified && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-xs">
                <Shield className="size-4 shrink-0 text-danger" />
                <div>
                  <p className="font-bold">Verify identity first</p>
                  <Link to="/banking" className="text-primary underline">Open Banking & KYC →</Link>
                </div>
              </div>
            )}
            {sheet === "withdraw" && kycVerified && !defaultBank && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-border bg-muted/20 p-3 text-xs">
                <Landmark className="size-4 shrink-0 text-primary" />
                <div>
                  <p className="font-bold">Add a bank account</p>
                  <Link to="/banking" className="text-primary underline">Open Banking & KYC →</Link>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/30 px-4">
              <span className="text-mono text-lg text-primary">₦</span>
              <input
                autoFocus
                type="number"
                inputMode="numeric"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-transparent py-4 text-display text-2xl outline-none"
              />
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {[500, 2000, 5000, 10000].map((p) => (
                <button
                  key={p}
                  onClick={() => setAmount(String(p))}
                  className="rounded-lg border border-border bg-muted/30 py-2 text-mono text-xs"
                >
                  ₦{p / 1000 >= 1 ? `${p / 1000}K` : p}
                </button>
              ))}
            </div>
            <p className="mt-3 text-mono text-[10px] text-muted-foreground">
              {sheet === "deposit"
                ? "Paystack • Card / Bank Transfer / USSD"
                : defaultBank
                  ? `${defaultBank.bank_name} ****${defaultBank.account_number.slice(-4)} • 1–15 min`
                  : "No bank account on file"}
            </p>
            <button
              onClick={submit}
              disabled={submitting || (sheet === "withdraw" && (!kycVerified || !defaultBank))}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 text-base font-bold uppercase text-primary-foreground disabled:opacity-60"
            >
              <Plus className="size-4" /> {submitting ? "Processing…" : sheet === "deposit" ? "Pay with Paystack" : "Confirm"}
            </button>
          </div>
        </div>
      )}
    </MobileFrame>
  );
}
