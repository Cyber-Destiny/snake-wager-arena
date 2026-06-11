import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Plus, X } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { useStore } from "@/lib/store";
import { ngn, ngnFull } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/wallet")({
  head: () => ({ meta: [{ title: "Wallet — Snake Duel" }] }),
  component: WalletPage,
});

type Sheet = "deposit" | "withdraw" | null;

function WalletPage() {
  const { state, deposit, withdraw } = useStore();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [amount, setAmount] = useState("");

  const submit = () => {
    const a = Math.floor(Number(amount) || 0);
    if (a <= 0) return;
    if (sheet === "deposit") deposit(a, "Paystack card");
    if (sheet === "withdraw") withdraw(a, "GTBank ****1234");
    setAmount("");
    setSheet(null);
  };

  return (
    <MobileFrame>
      <div className="space-y-6 px-5 py-6">
        <section className="relative overflow-hidden rounded-2xl border border-primary/30 bg-card p-6">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-secondary to-primary" />
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Wallet Balance</p>
          <p className="mt-2 text-display text-5xl font-black">
            <span className="text-primary">₦</span>
            {ngnFull(state.user.walletBalance)}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              onClick={() => setSheet("deposit")}
              className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold uppercase text-primary-foreground"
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
          <SectionLabel>Transactions</SectionLabel>
          <div className="space-y-2">
            {state.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4">
                <div>
                  <p className="text-sm font-bold capitalize">{t.type}</p>
                  <p className="text-mono text-[10px] text-muted-foreground">
                    {t.note ?? "—"} • {t.status}
                  </p>
                </div>
                <span className={`text-mono text-sm font-bold ${t.amount >= 0 ? "text-primary" : "text-foreground"}`}>
                  {t.amount >= 0 ? "+" : "−"}₦{ngn(Math.abs(t.amount))}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-background/70 backdrop-blur-md">
          <div className="w-full max-w-[480px] rounded-t-3xl border-t border-border bg-card p-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] animate-slide-up">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-display text-xl font-black capitalize">{sheet}</h2>
              <button onClick={() => setSheet(null)} className="grid size-9 place-items-center rounded-full border border-border">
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
              {sheet === "deposit" ? "Paystack • Card / Bank Transfer / USSD" : "GTBank ****1234 • 1–3 business hours"}
            </p>
            <button
              onClick={submit}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 text-base font-bold uppercase text-primary-foreground"
            >
              <Plus className="size-4" /> Confirm
            </button>
          </div>
        </div>
      )}
    </MobileFrame>
  );
}