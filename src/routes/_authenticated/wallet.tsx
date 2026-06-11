import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Plus, X, Wallet as WalletIcon } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { useStore } from "@/lib/store";
import { ngn, ngnFull } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/wallet")({
  head: () => ({ meta: [{ title: "Wallet — Snake Duel" }] }),
  component: WalletPage,
});

type Sheet = "deposit" | "withdraw" | null;
type Filter = "all" | "in" | "out";

function WalletPage() {
  const { state, deposit, withdraw, loading } = useStore();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [amount, setAmount] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [submitting, setSubmitting] = useState(false);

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
        await deposit(a, "Paystack card");
        toast.success(`Deposited ₦${ngn(a)}`);
      }
      if (sheet === "withdraw") {
        await withdraw(a, "GTBank ****1234");
        toast.success(`Withdrawal of ₦${ngn(a)} queued`);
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
        <section className="relative overflow-hidden rounded-2xl border border-primary/30 bg-card p-6">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-secondary to-primary" />
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Wallet Balance</p>
          {loading ? (
            <div className="mt-3 h-12 w-40 animate-pulse rounded-lg bg-muted/40" />
          ) : (
            <p className="mt-2 text-display text-5xl font-black">
              <span className="text-primary">₦</span>
              {ngnFull(state.user.walletBalance)}
            </p>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              onClick={() => setSheet("deposit")}
              className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold uppercase text-primary-foreground transition-transform active:scale-95"
            >
              <ArrowDownToLine className="size-4" /> Deposit
            </button>
            <button
              onClick={() => setSheet("withdraw")}
              className="flex items-center justify-center gap-2 rounded-xl border border-border bg-muted/30 py-3 text-sm font-bold uppercase"
            >
              <ArrowUpFromLine className="size-4" /> Withdraw
            </button>
          </div>
        </section>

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
                    className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold capitalize">{t.type}</p>
                      <p className="truncate text-mono text-[10px] text-muted-foreground">
                        {t.note ?? "—"} • {t.status}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-mono text-sm font-bold ${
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
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-background/70 backdrop-blur-md">
          <div className="w-full max-w-[480px] rounded-t-3xl border-t border-border bg-card p-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] animate-slide-up">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-display text-xl font-black capitalize">{sheet}</h2>
              <button
                onClick={() => setSheet(null)}
                className="grid size-9 place-items-center rounded-full border border-border"
              >
                <X className="size-4" />
              </button>
            </div>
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
                : "GTBank ****1234 • 1–3 business hours"}
            </p>
            <button
              onClick={submit}
              disabled={submitting}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 text-base font-bold uppercase text-primary-foreground disabled:opacity-60"
            >
              <Plus className="size-4" /> {submitting ? "Processing…" : "Confirm"}
            </button>
          </div>
        </div>
      )}
    </MobileFrame>
  );
}
