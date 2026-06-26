import { createFileRoute, Link } from "@tanstack/react-router";
import { Settings, Trophy, Flame, Target, History } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title: "Profile — Esnaked" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const { state } = useStore();
  const winRate = state.user.wins + state.user.losses > 0
    ? Math.round((state.user.wins / (state.user.wins + state.user.losses)) * 100)
    : 0;

  const completed = state.matches.filter(
    (m) => m.status === "completed" && (m.hostId === state.user.id || m.opponentId === state.user.id),
  );

  return (
    <MobileFrame>
      <div className="space-y-6 px-5 py-6">
        <section className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <AvatarMark seed={state.user.avatarSeed} size={64} />
            <div>
              <h1 className="text-display text-2xl font-black">{state.user.username}</h1>
              <p className="text-mono text-[10px] uppercase text-muted-foreground">PLAYER ID: {state.user.id}</p>
            </div>
          </div>
          <Link to="/settings" className="grid size-10 place-items-center rounded-full border border-border">
            <Settings className="size-4" />
          </Link>
        </section>

        <section className="grid grid-cols-3 gap-2">
          <Stat icon={Trophy} label="Wins" value={state.user.wins} />
          <Stat icon={Target} label="Win rate" value={`${winRate}%`} />
          <Stat icon={Flame} label="Streak" value={state.user.winStreak} />
        </section>

        <section className="rounded-2xl border border-primary/30 bg-card p-5">
          <p className="text-mono text-[10px] uppercase text-muted-foreground">Total winnings</p>
          <p className="text-display text-3xl font-black text-primary">₦{ngn(state.user.totalWinnings)}</p>
        </section>

        <Link
          to="/affiliate/dashboard"
          className="block rounded-2xl border border-primary/40 bg-gradient-to-r from-primary/20 to-secondary/10 p-4"
        >
          <p className="text-mono text-[10px] uppercase tracking-widest text-primary">Affiliate program</p>
          <p className="mt-1 text-sm font-bold">Earn 20% revenue share →</p>
          <p className="text-xs text-muted-foreground">Refer players and earn from every wager.</p>
        </Link>

        <section>
          <SectionLabel right={<History className="size-4 text-muted-foreground" />}>Match History</SectionLabel>
          <div className="space-y-2">
            {completed.length === 0 && (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                No matches yet. <Link to="/create" className="text-primary">Play your first duel</Link>
              </div>
            )}
            {completed.map((m) => {
              const isHost = m.hostId === state.user.id;
              const my = isHost ? m.hostScore ?? 0 : m.opponentScore ?? 0;
              const opp = isHost ? m.opponentScore ?? 0 : m.hostScore ?? 0;
              const won = m.winnerId === state.user.id;
              return (
                <Link
                  key={m.id}
                  to="/result/$id"
                  params={{ id: m.id }}
                  className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
                >
                  <div>
                    <p className="text-sm font-bold">{m.id}</p>
                    <p className="text-mono text-[10px] text-muted-foreground">
                      ₦{ngn(m.stake)} stake • {my} vs {opp}
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-3 py-1 text-[10px] font-bold uppercase ${won ? "bg-primary/15 text-primary" : "bg-danger/15 text-danger"}`}
                  >
                    {won ? "Won" : "Lost"}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Trophy; label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 p-4 text-center">
      <Icon className="mx-auto size-4 text-primary" />
      <p className="mt-2 text-display text-xl font-black">{value}</p>
      <p className="text-mono text-[10px] uppercase text-muted-foreground">{label}</p>
    </div>
  );
}