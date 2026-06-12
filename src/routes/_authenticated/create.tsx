import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, Lock, Globe2, Share2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { useStore } from "@/lib/store";
import { ngn, prizePool, SERVICE_FEE } from "@/lib/format";

const searchSchema = z.object({ stake: z.number().optional() });

export const Route = createFileRoute("/_authenticated/create")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Create Duel — Snake Duel" }] }),
  component: CreatePage,
});

const tiers = [100, 500, 1000, 5000] as const;

function CreatePage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { state, createMatch } = useStore();
  const [stake, setStake] = useState<number>(search.stake ?? 500);
  const [custom, setCustom] = useState<string>("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");

  const finalStake = custom ? Math.max(50, Math.min(1000000, Number(custom) || 0)) : stake;
  const insufficient = finalStake > state.user.walletBalance;

  const [busy, setBusy] = useState(false);
  const onCreate = async () => {
    if (insufficient || finalStake < 50 || busy) return;
    setBusy(true);
    try {
      const m = await createMatch(finalStake, visibility);
      navigate({ to: "/match/$id", params: { id: m.id } });
    } catch (e: any) {
      alert(e?.message ?? "Could not create duel");
      setBusy(false);
    }
  };

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center gap-3">
          <Link to="/home" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Create Duel</h1>
        </div>

        <section>
          <SectionLabel>Stake Amount</SectionLabel>
          <div className="grid grid-cols-4 gap-2">
            {tiers.map((t) => (
              <button
                key={t}
                onClick={() => {
                  setStake(t);
                  setCustom("");
                }}
                className={`rounded-xl border py-3 text-mono text-sm transition-colors ${
                  finalStake === t && !custom
                    ? "border-primary bg-primary/10 text-primary shadow-[0_0_15px_rgba(50,255,126,0.15)]"
                    : "border-border bg-muted/30"
                }`}
              >
                ₦{t >= 1000 ? `${t / 1000}K` : t}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-4">
            <span className="text-mono text-sm text-muted-foreground">₦</span>
            <input
              type="number"
              inputMode="numeric"
              placeholder="Custom amount"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className="w-full bg-transparent py-3 text-mono text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
        </section>

        <section>
          <SectionLabel>Visibility</SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setVisibility("public")}
              className={`flex items-center gap-2 rounded-xl border p-4 text-left ${visibility === "public" ? "border-primary bg-primary/10" : "border-border bg-muted/30"}`}
            >
              <Globe2 className="size-5" />
              <div>
                <p className="text-sm font-bold">Public</p>
                <p className="text-[10px] text-muted-foreground">Anyone can join</p>
              </div>
            </button>
            <button
              onClick={() => setVisibility("private")}
              className={`flex items-center gap-2 rounded-xl border p-4 text-left ${visibility === "private" ? "border-primary bg-primary/10" : "border-border bg-muted/30"}`}
            >
              <Lock className="size-5" />
              <div>
                <p className="text-sm font-bold">Invite Only</p>
                <p className="text-[10px] text-muted-foreground">Share link</p>
              </div>
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Prize Breakdown</p>
          <div className="mt-3 space-y-2 text-sm">
            <Row label="Your stake" value={`₦${ngn(finalStake)}`} />
            <Row label="Opponent stake" value={`₦${ngn(finalStake)}`} />
            <Row label={`Platform fee (${Math.round(SERVICE_FEE * 100)}%)`} value={`−₦${ngn(finalStake * 2 * SERVICE_FEE)}`} muted />
            <div className="my-2 border-t border-border" />
            <Row label="Winner takes" value={`₦${ngn(prizePool(finalStake))}`} accent />
          </div>
          {insufficient && (
            <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
              Insufficient balance. Top up wallet.
            </p>
          )}
          <button
            onClick={onCreate}
            disabled={insufficient || finalStake < 50}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 text-base font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-40"
          >
            <Share2 className="size-4" /> Create Duel
          </button>
        </section>
      </div>
    </MobileFrame>
  );
}

function Row({ label, value, muted, accent }: { label: string; value: string; muted?: boolean; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={muted ? "text-muted-foreground" : "text-foreground/80"}>{label}</span>
      <span className={`text-mono ${accent ? "text-display text-lg text-primary" : "text-sm"}`}>{value}</span>
    </div>
  );
}