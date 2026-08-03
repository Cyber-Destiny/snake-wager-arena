import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Swords, Flame, Loader2 } from "lucide-react";
import { MobileFrame } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { PageHeader, EmptyState } from "@/components/ui-kit";
import { ngn } from "@/lib/format";
import { getRivals } from "@/lib/social.functions";

export const Route = createFileRoute("/_authenticated/rivals")({
  head: () => ({ meta: [{ title: "Rivals — Esnaked" }] }),
  component: RivalsPage,
});

function record(wins: number, losses: number, draws: number) {
  return draws > 0 ? `${wins}–${losses}–${draws}` : `${wins}–${losses}`;
}

function RivalsPage() {
  const rivalsFn = useServerFn(getRivals);
  const rivalsQ = useQuery({ queryKey: ["rivals"], queryFn: () => rivalsFn() });

  return (
    <MobileFrame>
      <div className="space-y-7 px-4 py-5">
        <PageHeader title="Rivals" subtitle="Your head-to-head record against everyone you've duelled." />

        {rivalsQ.isLoading && (
          <div className="grid h-40 place-items-center">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        )}

        {rivalsQ.data?.length === 0 && (
          <EmptyState
            icon={<Swords className="size-7" />}
            title="No rivals yet"
            body="Play someone twice and they'll show up here with a running score."
          />
        )}

        <div className="space-y-2.5">
          {(rivalsQ.data ?? []).map((r) => {
            const leading = r.wins > r.losses;
            const level = r.wins === r.losses;

            return (
              <div key={r.opponentId} className="rounded-2xl border border-border bg-muted/20 p-4">
                <div className="flex items-center gap-3">
                  <AvatarMark seed={r.avatarSeed} size={38} className="shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">@{r.username}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.played} {r.played === 1 ? "duel" : "duels"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`text-mono text-lg font-black ${
                        level ? "text-muted-foreground" : leading ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {record(r.wins, r.losses, r.draws)}
                    </p>
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                      {level ? "level" : leading ? "you lead" : "you trail"}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-xs">
                    <span className={r.netNaira >= 0 ? "text-primary" : "text-destructive"}>
                      {r.netNaira >= 0 ? "+" : "−"}
                      {ngn(Math.abs(r.netNaira))}
                    </span>
                    {Math.abs(r.streak) >= 2 && (
                      <span
                        className={`flex items-center gap-1 ${r.streak > 0 ? "text-secondary" : "text-muted-foreground"}`}
                      >
                        <Flame className="size-3" />
                        {Math.abs(r.streak)} {r.streak > 0 ? "in a row" : "lost in a row"}
                      </span>
                    )}
                  </div>

                  {/* No way to address an invite at a specific player without a
                      schema change, so this reuses the normal create flow at the
                      stake they last played for. */}
                  <Link
                    to="/create"
                    search={{ stake: r.lastStakeNaira }}
                    className="rounded-lg border border-secondary/40 bg-secondary/10 px-3 py-1.5 text-xs font-bold text-secondary"
                  >
                    Challenge
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </MobileFrame>
  );
}
