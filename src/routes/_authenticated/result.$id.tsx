import { createFileRoute, Link } from "@tanstack/react-router";
import { Trophy, Repeat, Home } from "lucide-react";
import { MobileFrame } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn, prizePool } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/result/$id")({
  head: ({ params }) => ({ meta: [{ title: `Result ${params.id}` }] }),
  component: ResultPage,
});

function ResultPage() {
  const { id } = Route.useParams();
  const { state } = useStore();
  const match = state.matches.find((m) => m.id === id);

  if (!match) {
    return (
      <MobileFrame withNav={false}>
        <div className="p-10 text-center text-muted-foreground">Match not found</div>
      </MobileFrame>
    );
  }

  const isHost = match.hostId === state.user.id;
  const myScore = isHost ? match.hostScore ?? 0 : match.opponentScore ?? 0;
  const oppScore = isHost ? match.opponentScore ?? 0 : match.hostScore ?? 0;
  const won = match.winnerId === state.user.id;
  const draw = !match.winnerId;
  const prize = draw ? match.stake : prizePool(match.stake);

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-6">
        <div className="text-center">
          <div
            className={`mx-auto grid size-20 place-items-center rounded-full ${
              won ? "bg-primary/15 text-primary" : draw ? "bg-muted text-muted-foreground" : "bg-danger/15 text-danger"
            }`}
            style={won ? { boxShadow: "var(--shadow-glow-primary)" } : undefined}
          >
            <Trophy className="size-10" />
          </div>
          <h1 className="mt-4 text-display text-4xl font-black uppercase">
            {won ? "Victory" : draw ? "Draw" : "Defeat"}
          </h1>
          <p className="mt-1 text-mono text-xs text-muted-foreground">{match.id}</p>
        </div>

        {/* Score card */}
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-around">
            <PlayerScore
              name={isHost ? match.hostName : match.opponentName ?? "Opponent"}
              seed={isHost ? match.hostAvatarSeed : match.opponentAvatarSeed ?? "x"}
              score={myScore}
              you
              winner={won}
            />
            <span className="text-display text-2xl italic text-muted-foreground">VS</span>
            <PlayerScore
              name={isHost ? match.opponentName ?? "Opponent" : match.hostName}
              seed={isHost ? match.opponentAvatarSeed ?? "x" : match.hostAvatarSeed}
              score={oppScore}
              winner={!won && !draw}
            />
          </div>

          <div className="mt-6 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{won ? "Prize won" : draw ? "Stake refunded" : "Stake lost"}</span>
              <span className={`text-display text-2xl ${won || draw ? "text-primary" : "text-danger"}`}>
                {won || draw ? "+" : "−"}₦{ngn(prize)}
              </span>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/create"
            className="flex items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-bold"
          >
            <Repeat className="size-4" /> Rematch
          </Link>
          <Link
            to="/"
            className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
          >
            <Home className="size-4" /> Lobby
          </Link>
        </div>
      </div>
    </MobileFrame>
  );
}

function PlayerScore({
  name,
  seed,
  score,
  you,
  winner,
}: {
  name: string;
  seed: string;
  score: number;
  you?: boolean;
  winner?: boolean;
}) {
  return (
    <div className="text-center">
      <div className={`mb-2 rounded-2xl border-2 p-1 ${winner ? "border-primary" : "border-border"}`}>
        <AvatarMark seed={seed} size={56} className="rounded-xl" />
      </div>
      <p className="text-xs font-bold">{name}{you ? " (You)" : ""}</p>
      <p className={`text-display text-3xl font-black ${winner ? "text-primary" : "text-foreground"}`}>{score}</p>
    </div>
  );
}