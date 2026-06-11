import { createFileRoute } from "@tanstack/react-router";
import { Crown, Flame } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({ meta: [{ title: "Leaderboard — Snake Duel" }] }),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  const { state } = useStore();
  const ranked = [...state.leaderboard].sort((a, b) => b.totalWinnings - a.totalWinnings);
  const top3 = ranked.slice(0, 3);
  const rest = ranked.slice(3);

  return (
    <MobileFrame>
      <div className="space-y-6 px-5 py-6">
        <div>
          <h1 className="text-display text-3xl font-black">Leaderboard</h1>
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">All time winnings</p>
        </div>

        {/* Podium */}
        <section className="flex items-end justify-center gap-3">
          {[top3[1], top3[0], top3[2]].map((p, i) => {
            if (!p) return <div key={i} className="w-1/4" />;
            const rank = i === 0 ? 2 : i === 1 ? 1 : 3;
            const h = rank === 1 ? "h-32" : rank === 2 ? "h-24" : "h-20";
            return (
              <div key={p.id} className="flex flex-1 flex-col items-center">
                {rank === 1 && <Crown className="mb-1 size-5 text-naira" />}
                <AvatarMark seed={p.avatarSeed} size={rank === 1 ? 64 : 48} />
                <p className="mt-2 truncate text-xs font-bold">{p.username}</p>
                <p className="text-mono text-[10px] text-primary">₦{ngn(p.totalWinnings)}</p>
                <div className={`mt-2 w-full rounded-t-lg ${h} ${rank === 1 ? "bg-primary/20" : "bg-muted"} grid place-items-center text-display text-xl font-black`}>
                  {rank}
                </div>
              </div>
            );
          })}
        </section>

        <section>
          <SectionLabel>Rankings</SectionLabel>
          <div className="space-y-2">
            {rest.map((p, i) => {
              const isMe = p.id === state.user.id;
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-3 rounded-xl border p-3 ${isMe ? "border-primary bg-primary/10" : "border-border bg-muted/20"}`}
                >
                  <span className="w-6 text-center text-mono text-sm text-muted-foreground">{i + 4}</span>
                  <AvatarMark seed={p.avatarSeed} size={36} />
                  <div className="flex-1">
                    <p className="text-sm font-bold">
                      {p.username} {isMe && <span className="text-primary">(You)</span>}
                    </p>
                    <p className="text-mono text-[10px] text-muted-foreground">
                      {p.wins} wins • <Flame className="inline size-2.5 text-naira" /> {p.winStreak} streak
                    </p>
                  </div>
                  <span className="text-mono text-sm font-bold text-primary">₦{ngn(p.totalWinnings)}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}