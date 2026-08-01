import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { z } from "zod";
import { Loader2, Users } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { PageHeader, EmptyState, Btn } from "@/components/ui-kit";
import { useStore } from "@/lib/store";
import { ngn, prizePool } from "@/lib/format";

const searchSchema = z.object({ code: z.string().optional() });

export const Route = createFileRoute("/_authenticated/join")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Join Duel — Esnaked" }] }),
  component: JoinPage,
});

function JoinPage() {
  const { state, joinMatch } = useStore();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [code, setCode] = useState(search.code ?? "");
  const [error, setError] = useState<string | null>(null);
  // Guards against a double-tap firing two joins against the same balance.
  const [joining, setJoining] = useState<string | null>(null);

  useEffect(() => {
    if (search.code) setCode(search.code);
  }, [search.code]);

  const open = state.matches.filter((m) => m.status === "open" && m.hostId !== state.user.id);
  const previewMatch = state.matches.find((m) => m.id.toUpperCase() === code.toUpperCase());

  const onJoin = async (id: string) => {
    if (joining) return;
    setError(null);
    setJoining(id);
    try {
      const m = await joinMatch(id);
      if (!m) {
        setError("Could not join. Check the code or your wallet balance.");
        return;
      }
      navigate({ to: "/match/$id", params: { id: m.id } });
    } finally {
      setJoining(null);
    }
  };

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-7 px-4 py-4">
        <PageHeader title="Join duel" subtitle="Enter an invite code or pick from the open lobby." backTo="/home" />

        <section>
          <SectionLabel>Invite code</SectionLabel>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="DUEL-XXXX"
              aria-label="Invite code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="min-h-12 flex-1 px-4 text-mono uppercase tracking-widest"
            />
            <Btn
              disabled={!previewMatch || !!joining}
              onClick={() => previewMatch && onJoin(previewMatch.id)}
              className="px-5"
            >
              {joining === previewMatch?.id ? <Loader2 className="size-4 animate-spin" /> : "Join"}
            </Btn>
          </div>

          {error && (
            <p role="alert" className="mt-2.5 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
              {error}
            </p>
          )}

          {previewMatch && (
            <div className="animate-slide-up mt-3 rounded-2xl border border-primary/30 bg-primary/[0.06] p-4">
              <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Match found</p>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <AvatarMark seed={previewMatch.hostAvatarSeed} size={36} className="shrink-0 rounded-lg" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{previewMatch.hostName}</p>
                    <p className="text-mono text-[10px] text-muted-foreground">
                      Stake ₦{ngn(previewMatch.stake)}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-mono text-[9px] uppercase tracking-widest text-muted-foreground">Pool</p>
                  <p className="text-display text-base font-black text-naira">
                    ₦{ngn(prizePool(previewMatch.stake))}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        <section>
          <SectionLabel right={<span className="text-mono text-[10px] tabular-nums text-primary">{open.length}</span>}>
            Public lobby
          </SectionLabel>

          {open.length === 0 ? (
            <EmptyState
              icon={<Users className="size-7" />}
              title="No open duels"
              body="Nobody is hosting right now. Create one and someone will join."
            />
          ) : (
            <div className="space-y-2.5">
              {open.map((m) => (
                <button
                  key={m.id}
                  onClick={() => onJoin(m.id)}
                  disabled={!!joining}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 p-3.5 text-left active:border-primary/40"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <AvatarMark seed={m.hostAvatarSeed} size={40} className="shrink-0 rounded-xl" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{m.hostName}</p>
                      <p className="text-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                        {m.id} · ₦{ngn(m.stake)}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-mono text-[9px] uppercase tracking-widest text-muted-foreground">Pool</p>
                    <p className="text-display text-sm font-black text-naira">₦{ngn(prizePool(m.stake))}</p>
                  </div>
                  {joining === m.id && <Loader2 className="size-4 shrink-0 animate-spin text-primary" />}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </MobileFrame>
  );
}
