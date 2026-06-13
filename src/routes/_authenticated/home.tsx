import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Mic, Users, Plus, Zap } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn, prizePool } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({
    meta: [
      { title: "Snake Duel — Lobby" },
      { name: "description", content: "Find a duel, set your stake, and play Snake for real cash." },
    ],
  }),
  component: Lobby,
});

const stakeTiers = [100, 500, 1000, 5000] as const;

type Filter = "open" | "mine" | "live";

function Lobby() {
  const { state, loading } = useStore();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("open");

  const featured = state.matches.find((m) => m.stake >= 1000 && m.status === "open") ?? state.matches.find((m) => m.status === "open");

  const visibleMatches = state.matches.filter((m) => {
    if (filter === "open") return m.status === "open" && m.visibility === "public";
    if (filter === "live") return m.status === "ready" || m.status === "live";
    return m.hostId === state.user.id || m.opponentId === state.user.id;
  });

  return (
    <MobileFrame>
      <div className="space-y-8 px-5 py-6">
        {/* Practice mode entry */}
        <Link
          to="/practice"
          className="flex items-center justify-between rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 transition hover:bg-primary/10"
        >
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-xl bg-primary/15 text-primary">
              <Zap className="size-4" />
            </div>
            <div>
              <p className="text-sm font-bold">Practice (Free)</p>
              <p className="text-mono text-[10px] uppercase text-muted-foreground">
                Warm up vs a bot • No stakes
              </p>
            </div>
          </div>
          <span className="text-mono text-xs text-primary">PLAY →</span>
        </Link>

        {/* Featured Duel */}
        {featured && (
          <section className="animate-slide-up">
            <div className="relative overflow-hidden rounded-2xl border border-secondary/30 bg-card shadow-[var(--shadow-glow-secondary)]">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-secondary via-primary to-secondary" />
              <div className="p-5">
                <div className="mb-6 flex items-center justify-between">
                  <span className="rounded border border-secondary/30 bg-secondary/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-secondary">
                    Featured Pool
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="size-2 animate-pulse rounded-full bg-danger" />
                    <span className="text-mono text-xs">LIVE LOBBY</span>
                  </div>
                </div>
                <div className="flex items-center justify-around gap-4">
                  <div className="text-center">
                    <div className="mb-2 rotate-[-4deg] rounded-2xl border-2 border-primary/40 bg-muted p-1">
                      <AvatarMark seed={featured.hostAvatarSeed} size={56} className="rounded-xl" />
                    </div>
                    <p className="text-xs font-bold">{featured.hostName}</p>
                  </div>
                  <div className="flex flex-col items-center">
                    <span className="text-display text-2xl italic text-muted-foreground">VS</span>
                    <div className="mt-1 flex gap-1">
                      <span className="size-1.5 rounded-full bg-primary" />
                      <span className="size-1.5 rounded-full bg-primary" />
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="mb-2 grid size-[64px] rotate-[4deg] place-items-center rounded-2xl border-2 border-dashed border-border bg-muted/40 p-1 text-muted-foreground">
                      <Users className="size-5" />
                    </div>
                    <p className="text-xs font-bold text-muted-foreground">OPEN SLOT</p>
                  </div>
                </div>
                <div className="mt-8 flex items-center justify-between border-t border-white/5 pt-4">
                  <div>
                    <p className="text-mono text-[10px] uppercase tracking-tighter text-muted-foreground">Prize Pool</p>
                    <p className="text-display text-xl text-primary">₦{ngn(prizePool(featured.stake))}</p>
                  </div>
                  <button
                    onClick={() => navigate({ to: "/join", search: { code: featured.id } })}
                    className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold uppercase tracking-wider text-primary-foreground transition-transform active:scale-95"
                  >
                    Join ₦{ngn(featured.stake)}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Stake Tiers */}
        <section className="animate-slide-up">
          <SectionLabel right={<Link to="/create" className="text-mono text-[10px] text-primary">Custom →</Link>}>
            Quick Stake
          </SectionLabel>
          <div className="grid grid-cols-4 gap-2">
            {stakeTiers.map((t) => (
              <Link
                key={t}
                to="/create"
                search={{ stake: t }}
                className="rounded-xl border border-border bg-muted/30 py-3 text-center text-mono text-sm transition-colors hover:border-primary/50"
              >
                ₦{t >= 1000 ? `${t / 1000}K` : t}
              </Link>
            ))}
          </div>
        </section>

        {/* Quick actions */}
        <section className="grid grid-cols-2 gap-3">
          <Link to="/create" className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4">
            <Plus className="size-5 text-primary" />
            <div>
              <p className="text-sm font-bold">Create</p>
              <p className="text-[10px] text-muted-foreground">Host a duel</p>
            </div>
          </Link>
          <Link to="/join" className="flex items-center gap-3 rounded-2xl border border-border bg-muted/30 p-4">
            <Zap className="size-5 text-secondary" />
            <div>
              <p className="text-sm font-bold">Join Code</p>
              <p className="text-[10px] text-muted-foreground">Use invite</p>
            </div>
          </Link>
        </section>

        {/* Filter pills */}
        <section className="animate-slide-up">
          <SectionLabel right={<span className="text-mono text-[10px] text-primary">{visibleMatches.length}</span>}>
            Matches
          </SectionLabel>
          <div className="mb-3 flex gap-2">
            {(["open", "live", "mine"] as Filter[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1.5 text-mono text-[10px] uppercase tracking-widest transition-colors ${
                  filter === f
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-muted/30 text-muted-foreground hover:text-foreground"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="space-y-3">
            {loading && state.matches.length === 0
              ? Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-[72px] animate-pulse rounded-xl border border-border bg-muted/10" />
                ))
              : visibleMatches.map((m) => (
                  <MatchRow key={m.id} m={m} youId={state.user.id} onClick={() => {
                    if (m.hostId === state.user.id || m.opponentId === state.user.id) {
                      if (m.status === "completed") navigate({ to: "/result/$id", params: { id: m.id } });
                      else if (m.status === "live") navigate({ to: "/play/$id", params: { id: m.id } });
                      else navigate({ to: "/match/$id", params: { id: m.id } });
                    } else {
                      navigate({ to: "/join", search: { code: m.id } });
                    }
                  }} />
                ))}
            {!loading && visibleMatches.length === 0 && (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                {filter === "open" && <>No open duels. <Link to="/create" className="text-primary">Host one →</Link></>}
                {filter === "live" && <>No duels in play right now.</>}
                {filter === "mine" && <>You haven't played yet. <Link to="/create" className="text-primary">Start one →</Link></>}
              </div>
            )}
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}

function MatchRow({ m, youId, onClick }: { m: ReturnType<typeof useStore>["state"]["matches"][number]; youId: string; onClick: () => void }) {
  const youIn = m.hostId === youId || m.opponentId === youId;
  const statusBadge =
    m.status === "open"
      ? { label: "Open", cls: "bg-secondary/15 text-secondary" }
      : m.status === "ready" || m.status === "live"
        ? { label: "Live", cls: "bg-danger/15 text-danger" }
        : m.status === "completed"
          ? { label: "Done", cls: "bg-muted text-muted-foreground" }
          : { label: m.status, cls: "bg-muted text-muted-foreground" };

  const cta = youIn
    ? m.status === "completed"
      ? "View"
      : m.status === "open"
        ? "Lobby"
        : "Resume"
    : "Join";

  return (
    <button
      onClick={onClick}
      className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4 text-left transition-colors hover:border-primary/40"
    >
      <div className="flex items-center gap-3">
        <AvatarMark seed={m.hostAvatarSeed} size={36} className="rounded-lg" />
        <div>
          <div className="flex items-center gap-2">
            <p className="text-sm font-bold">{m.hostName}</p>
            <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest ${statusBadge.cls}`}>
              {statusBadge.label}
            </span>
          </div>
          <p className="text-mono text-[10px] uppercase text-muted-foreground">
            ₦{ngn(m.stake)} stake • <Mic className="inline size-2.5" /> voice
          </p>
        </div>
      </div>
      <span className="rounded-lg bg-foreground px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-background">
        {cta}
      </span>
    </button>
  );
}
