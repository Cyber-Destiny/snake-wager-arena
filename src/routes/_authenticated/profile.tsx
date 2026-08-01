import { createFileRoute, Link } from "@tanstack/react-router";
import { Settings, Trophy, Flame, Target, History } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { Panel, EmptyState, Badge } from "@/components/ui-kit";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title: "Profile — Esnaked" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const { state } = useStore();
  const played = state.user.wins + state.user.losses;
  const winRate = played > 0 ? Math.round((state.user.wins / played) * 100) : 0;

  const completed = state.matches.filter(
    (m) => m.status === "completed" && (m.hostId === state.user.id || m.opponentId === state.user.id),
  );

  return (
    <MobileFrame>
      <div className="space-y-6 px-4 py-5">
        <section className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <AvatarMark seed={state.user.avatarSeed} size={64} className="shrink-0 rounded-2xl" />
            <div className="min-w-0">
              <h1 className="text-display truncate text-2xl font-black">{state.user.username}</h1>
              <p className="truncate text-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Player ID: {state.user.id}
              </p>
            </div>
          </div>
          <Link
            to="/settings"
            aria-label="Settings"
            className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-muted/30"
          >
            <Settings className="size-4" />
          </Link>
        </section>

        <section className="grid grid-cols-3 gap-2">
          <Stat icon={Trophy} label="Wins" value={state.user.wins} />
          <Stat icon={Target} label="Win rate" value={`${winRate}%`} />
          <Stat icon={Flame} label="Streak" value={state.user.winStreak} />
        </section>

        <Panel glow className="p-5">
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Total winnings</p>
          <p className="text-display mt-1 text-3xl font-black tabular-nums text-naira">
            ₦{ngn(state.user.totalWinnings)}
          </p>
        </Panel>

        <Link
          to="/affiliate/dashboard"
          className="block rounded-2xl border border-primary/40 bg-gradient-to-br from-primary/20 to-secondary/10 p-4"
        >
          <p className="text-mono text-[10px] uppercase tracking-widest text-primary">Affiliate program</p>
          <p className="mt-1 text-sm font-bold">Earn 20% revenue share →</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Refer players and earn from every wager.</p>
        </Link>

        <section>
          <SectionLabel right={<History className="size-4 text-muted-foreground" />}>Match history</SectionLabel>

          {completed.length === 0 ? (
            <EmptyState
              title="No matches yet"
              body="Your completed duels and their results will show up here."
              action={
                <Link to="/create" className="text-sm font-bold text-primary">
                  Play your first duel →
                </Link>
              }
            />
          ) : (
            <div className="space-y-2">
              {completed.map((m) => {
                const isHost = m.hostId === state.user.id;
                const my = (isHost ? m.hostScore : m.opponentScore) ?? 0;
                const opp = (isHost ? m.opponentScore : m.hostScore) ?? 0;
                // A null winnerId is a draw — both stakes refunded, not a loss.
                const draw = !m.winnerId;
                const won = m.winnerId === state.user.id;
                return (
                  <Link
                    key={m.id}
                    to="/result/$id"
                    params={{ id: m.id }}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{m.id}</p>
                      <p className="text-mono text-[10px] tabular-nums text-muted-foreground">
                        ₦{ngn(m.stake)} stake · {my} vs {opp}
                      </p>
                    </div>
                    <Badge tone={draw ? "muted" : won ? "primary" : "danger"}>
                      {draw ? "Draw" : won ? "Won" : "Lost"}
                    </Badge>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </MobileFrame>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Trophy; label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/20 p-4 text-center">
      <Icon className="mx-auto size-4 text-primary" />
      <p className="text-display mt-2 text-xl font-black tabular-nums">{value}</p>
      <p className="text-mono text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
    </div>
  );
}
