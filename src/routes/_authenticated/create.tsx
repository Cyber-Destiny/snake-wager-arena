import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { Lock, Globe2, Share2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { PageHeader, Panel, Btn } from "@/components/ui-kit";
import { useStore } from "@/lib/store";
import { ngn, prizePool, SERVICE_FEE } from "@/lib/format";

const searchSchema = z.object({ stake: z.number().optional() });

export const Route = createFileRoute("/_authenticated/create")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Create Duel — Esnaked" }] }),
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
  const [busy, setBusy] = useState(false);

  const finalStake = custom ? Math.max(50, Math.min(1000000, Number(custom) || 0)) : stake;
  const insufficient = finalStake > state.user.walletBalance;
  const tooSmall = finalStake < 50;
  const blocked = insufficient || tooSmall || busy;

  const onCreate = async () => {
    if (blocked) return;
    setBusy(true);
    try {
      const m = await createMatch(finalStake, visibility);
      navigate({ to: "/match/$id", params: { id: m.id } });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not create duel");
      setBusy(false);
    }
  };

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-7 px-4 py-4">
        <PageHeader title="Create duel" subtitle="Set your stake — your opponent matches it." backTo="/home" />

        <section>
          <SectionLabel
            right={
              <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Balance ₦{ngn(state.user.walletBalance)}
              </span>
            }
          >
            Stake amount
          </SectionLabel>

          <div className="grid grid-cols-4 gap-2">
            {tiers.map((t) => {
              const active = finalStake === t && !custom;
              return (
                <button
                  key={t}
                  onClick={() => {
                    setStake(t);
                    setCustom("");
                  }}
                  aria-pressed={active}
                  className={`min-h-12 rounded-xl border text-mono text-sm font-bold ${
                    active
                      ? "border-primary bg-primary/10 text-primary shadow-glow-primary"
                      : "border-border bg-muted/25"
                  }`}
                >
                  ₦{t >= 1000 ? `${t / 1000}K` : t}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-4">
            <span className="text-mono text-sm text-muted-foreground">₦</span>
            <input
              type="number"
              inputMode="numeric"
              placeholder="Custom amount"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              aria-label="Custom stake amount"
              className="w-full border-0 bg-transparent py-3.5 text-mono shadow-none outline-none focus:shadow-none"
            />
          </div>
        </section>

        <section>
          <SectionLabel>Visibility</SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <VisBtn
              active={visibility === "public"}
              onClick={() => setVisibility("public")}
              icon={<Globe2 className="size-5" />}
              title="Public"
              body="Anyone can join"
            />
            <VisBtn
              active={visibility === "private"}
              onClick={() => setVisibility("private")}
              icon={<Lock className="size-5" />}
              title="Invite only"
              body="Share a link"
            />
          </div>
        </section>

        <Panel glow className="p-5">
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Prize breakdown</p>
          <div className="mt-3.5 space-y-2.5 text-sm">
            <Row label="Your stake" value={`₦${ngn(finalStake)}`} />
            <Row label="Opponent stake" value={`₦${ngn(finalStake)}`} />
            <Row
              label={`Platform fee (${Math.round(SERVICE_FEE * 100)}%)`}
              value={`−₦${ngn(finalStake * 2 * SERVICE_FEE)}`}
              muted
            />
            <div className="my-1 border-t border-border" />
            <Row label="Winner takes" value={`₦${ngn(prizePool(finalStake))}`} accent />
          </div>

          {insufficient && (
            <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2.5 text-xs text-danger">
              Insufficient balance — top up your wallet to stake this much.
            </p>
          )}
          {tooSmall && !insufficient && (
            <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2.5 text-xs text-danger">
              Minimum stake is ₦50.
            </p>
          )}

          <Btn full disabled={blocked} onClick={onCreate} className="mt-5">
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Creating…
              </>
            ) : (
              <>
                <Share2 className="size-4" /> Create duel
              </>
            )}
          </Btn>
        </Panel>
      </div>
    </MobileFrame>
  );
}

function VisBtn({
  active,
  onClick,
  icon,
  title,
  body,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-2.5 rounded-xl border p-4 text-left ${
        active ? "border-primary bg-primary/10 text-primary" : "border-border bg-muted/25"
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-foreground">{title}</span>
        <span className="block truncate text-[10px] text-muted-foreground">{body}</span>
      </span>
    </button>
  );
}

function Row({ label, value, muted, accent }: { label: string; value: string; muted?: boolean; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={muted ? "text-muted-foreground" : "text-foreground/80"}>{label}</span>
      <span className={`text-mono tabular-nums ${accent ? "text-display text-lg font-black text-naira" : "text-sm"}`}>
        {value}
      </span>
    </div>
  );
}
