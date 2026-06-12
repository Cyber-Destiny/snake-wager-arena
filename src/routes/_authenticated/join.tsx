import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn, prizePool } from "@/lib/format";

const searchSchema = z.object({ code: z.string().optional() });

export const Route = createFileRoute("/_authenticated/join")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Join Duel — Snake Duel" }] }),
  component: JoinPage,
});

function JoinPage() {
  const { state, joinMatch } = useStore();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [code, setCode] = useState(search.code ?? "");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (search.code) setCode(search.code);
  }, [search.code]);

  const open = state.matches.filter((m) => m.status === "open" && m.hostId !== state.user.id);
  const previewMatch = state.matches.find((m) => m.id.toUpperCase() === code.toUpperCase());

  const onJoin = async (id: string) => {
    setError(null);
    const m = await joinMatch(id);
    if (!m) {
      setError("Could not join. Check the code or your wallet balance.");
      return;
    }
    navigate({ to: "/match/$id", params: { id: m.id } });
  };

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center gap-3">
          <Link to="/home" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Join Duel</h1>
        </div>

        <section>
          <SectionLabel>Invite Code</SectionLabel>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="DUEL-XXXX"
              className="flex-1 rounded-xl border border-border bg-muted/30 px-4 py-3 text-mono text-sm uppercase tracking-widest outline-none focus:border-primary"
            />
            <button
              onClick={() => previewMatch && onJoin(previewMatch.id)}
              disabled={!previewMatch}
              className="rounded-xl bg-primary px-5 text-sm font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-40"
            >
              Join
            </button>
          </div>
          {error && <p className="mt-2 text-xs text-danger">{error}</p>}
          {previewMatch && (
            <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <p className="text-mono text-[10px] uppercase text-muted-foreground">Match found</p>
              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AvatarMark seed={previewMatch.hostAvatarSeed} size={32} />
                  <div>
                    <p className="text-sm font-bold">{previewMatch.hostName}</p>
                    <p className="text-mono text-[10px] text-muted-foreground">Stake ₦{ngn(previewMatch.stake)}</p>
                  </div>
                </div>
                <span className="text-display text-base text-primary">₦{ngn(prizePool(previewMatch.stake))}</span>
              </div>
            </div>
          )}
        </section>

        <section>
          <SectionLabel>Public Lobby</SectionLabel>
          <div className="space-y-3">
            {open.map((m) => (
              <button
                key={m.id}
                onClick={() => onJoin(m.id)}
                className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4 text-left"
              >
                <div className="flex items-center gap-3">
                  <AvatarMark seed={m.hostAvatarSeed} size={36} className="rounded-lg" />
                  <div>
                    <p className="text-sm font-bold">{m.hostName}</p>
                    <p className="text-mono text-[10px] text-muted-foreground">{m.id} • ₦{ngn(m.stake)}</p>
                  </div>
                </div>
                <span className="text-display text-sm text-primary">₦{ngn(prizePool(m.stake))}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}