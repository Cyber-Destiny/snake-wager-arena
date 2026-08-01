import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Mic, Users, Plus, Zap, ArrowRight } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn, prizePool } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({
    meta: [
      { title: "Esnaked — Lobby" },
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

  const featured =
    state.matches.find((m) => m.stake >= 1000 && m.status === "open") ??
    state.matches.find((m) => m.status === "open");

  const visibleMatches = state.matches.filter((m) => {
    if (filter === "open") return m.status === "open" && m.visibility === "public";
    if (filter === "live") return m.status === "ready" || m.status === "live";
    return m.hostId === state.user.id || m.opponentId === state.user.id;
  });

  return (
    <MobileFrame>
      <div className="space-y-7 px-4 py-5">
        {/* Practice */}
        <Link
          to="/practice"
          className="flex items-center justify-between rounded-2xl border border-primary/25 bg-primary/[0.06] px-4 py-3.5 transition-transform active:scale-[0.98]"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary">
              <Zap className="size-4" />
            </span>
            <div>
              <p className="text-sm font-bold">Practice — free</p>
              <p className="text-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Warm up · no stakes
              </p>
            </div>
          </div>
          <ArrowRight className="size-4 text-primary" />
        </Link>

        {/* Featured duel */}
        {featured && (
          <section className="animate-slide-up">
            <div className="edge-glow relative overflow-hidden rounded-3xl border border-secondary/25 bg-card">
              <div
                aria-hidden
                className="animate-glow-breathe pointer-events-none absolute -top-16 left-1/2 size-52 -translate-x-1/2 rounded-full bg-secondary/25 blur-3xl"
              />
              <div className="relative p-5">
                <div className="mb-6 flex items-center justify-between">
                  <span className="rounded-md border border-secondary/30 bg-secondary/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-secondary">
                    Featured pool
                  </span>
                  <span className="flex items-center gap-1.5 text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    <span className="size-1.5 animate-pulse rounded-full bg-danger" />
                    Live lobby
                  </span>
                </div>

                <div className="flex items-center justify-around gap-3">
                  <div className="text-center">
                    <div className="mb-2 rotate-[-4deg] rounded-2xl border-2 border-primary/40 bg-muted p-1 shadow-[var(--shadow-glow-primary)]">
                      <AvatarMark seed={featured.hostAvatarSeed} size={56} className="rounded-xl" />
                    </div>
                    <p className="truncate text-xs font-bold">{featured.hostName}</p>
                  </div>

                  <div className="flex flex-col items-center gap-1.5">
                    <span className="text-display text-2xl font-black italic text-muted-foreground">VS</span>
                    <span className="flex gap-1">
                      <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                      <span className="size-1.5 animate-pulse rounded-full bg-primary [animation-delay:200ms]" />
                    </span>
                  </div>

                  <div className="text-center">
                    <div className="mb-2 grid size-16 rotate-[4deg] place-items-center rounded-2xl border-2 border-dashed border-border bg-muted/30 text-muted-foreground">
                      <Users className="size-5" />
                    </div>
                    <p className="text-xs font-bold text-muted-foreground">Open slot</p>
                  </div>
                </div>

                <div className="mt-7 flex items-center justify-between gap-3 border-t border-border pt-4">
                  <div>
                    <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Prize pool</p>
                    <p className="text-display text-2xl font-black text-naira">₦{ngn(prizePool(featured.stake))}</p>
                  </div>
                  <button
                    onClick={() => navigate({ to: "/join", search: { code: featured.id } })}
                    className="shrink-0 rounded-xl bg-primary px-5 py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground shadow-glow-primary transition-transform active:scale-95"
                  >
                    Join ₦{ngn(featured.stake)}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Quick stake */}
        <section>
          <SectionLabel
            right={
              <Link to="/create" className="text-mono text-[10px] uppercase tracking-widest text-primary">
                Custom →
              </Link>
            }
          >
            Quick stake
          </SectionLabel>
          <div className="grid grid-cols-4 gap-2">
            {stakeTiers.map((t) => (
              <Link
                key={t}
                to="/create"
                search={{ stake: t }}
                className="rounded-xl border border-border bg-muted/25 py-3.5 text-center text-mono text-sm font-bold transition-all active:scale-95 active:border-primary/50 active:bg-primary/10"
              >
                ₦{t >= 1000 ? `${t / 1000}K` : t}
              </Link>
            ))}
          </div>
        </section>

        {/* Quick actions */}
        <section className="grid grid-cols-2 gap-3">
          <Link
            to="/create"
            className="flex items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.08] p-4 transition-transform active:scale-[0.97]"
          >
            <Plus className="size-5 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="text-sm font-bold">Create</p>
              <p className="truncate text-[10px] text-muted-foreground">Host a duel</p>
            </div>
          </Link>
          <Link
            to="/join"
            className="flex items-center gap-3 rounded-2xl border border-border bg-muted/25 p-4 transition-transform active:scale-[0.97]"
          >
            <Zap className="size-5 shrink-0 text-secondary" />
            <div className="min-w-0">
              <p className="text-sm font-bold">Join code</p>
              <p className="truncate text-[10px] text-muted-foreground">Use invite</p>
            </div>
          </Link>
        </section>

        {/* Matches */}
        <section>
          <SectionLabel
            right={
              <span className="text-mono text-[10px] tabular-nums text-primary">{visibleMatches.length}</span>
            }
          >
            Matches
          </SectionLabel>

          <div className="mb-3 flex gap-2">
            {(["open", "live", "mine"] as Filter[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                className={`rounded-full px-3.5 py-2 text-mono text-[10px] uppercase tracking-widest transition-all active:scale-95 ${
                  filter === f
                    ? "bg-primary font-bold text-primary-foreground"
                    : "border border-border bg-muted/25 text-muted-foreground"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {loading && state.matches.length === 0
              ? Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-[76px] animate-pulse rounded-2xl border border-border bg-muted/10" />
                ))
              : visibleMatches.map((m) => (
                  <MatchRow
                    key={m.id}
                    m={m}
                    youId={state.user.id}
                    onClick={() => {
                      if (m.hostId === state.user.id || m.opponentId === state.user.id) {
                        if (m.status === "completed") navigate({ to: "/result/$id", params: { id: m.id } });
                        else if (m.status === "live") navigate({ to: "/play/$id", params: { id: m.id } });
                        else navigate({ to: "/match/$id", params: { id: m.id } });
                      } else {
                        navigate({ to: "/join", search: { code: m.id } });
                      }
                    }}
                  />
                ))}

            {!loading && visibleMatches.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                {filter === "open" && (
                  <>
                    No open duels.{" "}
                    <Link to="/create" className="font-bold text-primary">Host one →</Link>
                  </>
                )}
                {filter === "live" && <>No duels in play right now.</>}
                {filter === "mine" && (
                  <>
                    You haven't played yet.{" "}
                    <Link to="/create" className="font-bold text-primary">Start one →</Link>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}

function MatchRow({
  m,
  youId,
  onClick,
}: {
  m: ReturnType<typeof useStore>["state"]["matches"][number];
  youId: string;
  onClick: () => void;
}) {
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
      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 p-3.5 text-left transition-all active:scale-[0.98] active:border-primary/40"
    >
      <div className="flex min-w-0 items-center gap-3">
        <AvatarMark seed={m.hostAvatarSeed} size={40} className="shrink-0 rounded-xl" />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-bold">{m.hostName}</p>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest ${statusBadge.cls}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="mt-0.5 flex items-center gap-1 text-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            ₦{ngn(m.stake)} stake
            <span className="text-muted-foreground/40">·</span>
            <Mic className="size-2.5" /> voice
          </p>
        </div>
      </div>

      <span className="shrink-0 text-right">
        <span className="block text-mono text-[9px] uppercase tracking-widest text-muted-foreground">Pool</span>
        <span className="text-display text-sm font-black text-naira">₦{ngn(prizePool(m.stake))}</span>
      </span>

      <span className="shrink-0 rounded-lg bg-foreground px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-background">
        {cta}
      </span>
    </button>
  );
}
