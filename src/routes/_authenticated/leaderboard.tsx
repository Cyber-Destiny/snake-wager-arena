import { createFileRoute, Link } from "@tanstack/react-router";
import { Crown, Flame, Trophy, Swords } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { PageHeader, EmptyState } from "@/components/ui-kit";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({ meta: [{ title: "Leaderboard — Esnaked" }] }),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  const { state } = useStore();
  const ranked = [...state.leaderboard].sort((a, b) => b.totalWinnings - a.totalWinnings);
  const top3 = ranked.slice(0, 3);
  const rest = ranked.slice(3);

  return (
    <MobileFrame>
      <div className="space-y-7 px-4 py-5">
        <PageHeader title="Leaderboard" subtitle="All-time winnings across every duel." />

        {/* The global board is unreachable for most players; a personal
            head-to-head record is something they can actually win. */}
        <Link
          to="/rivals"
          className="flex items-center justify-between rounded-2xl border border-secondary/40 bg-secondary/10 p-4"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-secondary">
            <Swords className="size-4" /> Your rivals
          </span>
          <span className="text-xs text-muted-foreground">Head-to-head records →</span>
        </Link>

        {ranked.length === 0 ? (
          <EmptyState
            icon={<Trophy className="size-7" />}
            title="No rankings yet"
            body="Win a duel and you'll be the first name on the board."
          />
        ) : (
          <>
            {/* Podium — 2nd, 1st, 3rd so the winner sits centre and tallest. */}
            <section className="flex items-end justify-center gap-2.5">
              {[top3[1], top3[0], top3[2]].map((p, i) => {
                if (!p) return <div key={i} className="flex-1" />;
                const rank = i === 0 ? 2 : i === 1 ? 1 : 3;
                const h = rank === 1 ? "h-28" : rank === 2 ? "h-20" : "h-16";
                const first = rank === 1;
                return (
                  <div key={p.id} className="flex min-w-0 flex-1 flex-col items-center">
                    {first && <Crown className="mb-1 size-5 text-naira" />}
                    <div className={first ? "rounded-2xl ring-2 ring-naira/50" : ""}>
                      <AvatarMark seed={p.avatarSeed} size={first ? 60 : 44} className="rounded-2xl" />
                    </div>
                    <p className="mt-2 w-full truncate px-1 text-center text-xs font-bold">{p.username}</p>
                    <p className="text-mono text-[10px] tabular-nums text-naira">₦{ngn(p.totalWinnings)}</p>
                    <div
                      className={`mt-2 grid w-full place-items-center rounded-t-xl ${h} text-display text-xl font-black ${
                        first
                          ? "bg-gradient-to-t from-primary/5 to-primary/25 text-primary"
                          : "bg-muted/60 text-muted-foreground"
                      }`}
                    >
                      {rank}
                    </div>
                  </div>
                );
              })}
            </section>

            {rest.length > 0 && (
              <section>
                <SectionLabel>Rankings</SectionLabel>
                <div className="space-y-2">
                  {rest.map((p, i) => {
                    const isMe = p.id === state.user.id;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center gap-3 rounded-2xl border p-3 ${
                          isMe ? "border-primary bg-primary/10" : "border-border bg-muted/20"
                        }`}
                      >
                        <span className="w-6 shrink-0 text-center text-mono text-sm tabular-nums text-muted-foreground">
                          {i + 4}
                        </span>
                        <AvatarMark seed={p.avatarSeed} size={38} className="shrink-0 rounded-xl" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">
                            {p.username}
                            {isMe && <span className="ml-1 text-primary">(You)</span>}
                          </p>
                          <p className="flex items-center gap-1 text-mono text-[10px] text-muted-foreground">
                            {p.wins} wins
                            <span className="text-muted-foreground/40">·</span>
                            <Flame className="size-2.5 text-naira" />
                            {p.winStreak} streak
                          </p>
                        </div>
                        <span className="shrink-0 text-mono text-sm font-bold tabular-nums text-naira">
                          ₦{ngn(p.totalWinnings)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </MobileFrame>
  );
}
