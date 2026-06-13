import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Mic, ArrowLeft } from "lucide-react";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";
import { VoiceRoom } from "@/components/voice-room";
import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  GRID,
  TICK_MS,
  MATCH_SECONDS,
  TOTAL_TICKS,
  createGame,
  seedFromString,
  type Dir,
  type Input,
} from "@/lib/snake-engine";

export const Route = createFileRoute("/_authenticated/play/$id")({
  head: ({ params }) => ({ meta: [{ title: `Playing ${params.id}` }] }),
  component: PlayPage,
});

function PlayPage() {
  const { id } = Route.useParams();
  const { state } = useStore();
  const match = state.matches.find((m) => m.id === id);
  const navigate = useNavigate();

  // Bail if seed isn't available yet (RQ still loading or not a participant).
  if (!match || !match.serverSeed) {
    return (
      <div className="grid min-h-screen place-items-center bg-background p-6 text-center">
        <div>
          <p className="text-mono text-xs uppercase text-muted-foreground">Loading match…</p>
          <Link to="/home" className="mt-4 inline-block text-sm text-primary underline">
            Back to lobby
          </Link>
        </div>
      </div>
    );
  }

  return <PlayInner matchId={id} seedStr={match.serverSeed} stake={match.stake} />;
}

function PlayInner({ matchId, seedStr, stake }: { matchId: string; seedStr: string; stake: number }) {
  const { state, submitMatchResult } = useStore();
  const navigate = useNavigate();
  const match = state.matches.find((m) => m.id === matchId);

  const seed = useMemo(() => seedFromString(seedStr), [seedStr]);
  const gameRef = useRef(createGame(seed));
  const inputsRef = useRef<Input[]>([]);
  const submittedRef = useRef(false);

  // Render shadow of engine state.
  const [, force] = useState(0);
  const rerender = useCallback(() => force((n) => n + 1), []);

  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [voiceOn, setVoiceOn] = useState(false);
  const [oppLive, setOppLive] = useState<{ score: number; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const channelRef = useRef<RealtimeChannel | null>(null);

  const game = gameRef.current;
  const meIsHost = match?.hostId === state.user.id;
  const myVerifiedScore = meIsHost ? match?.hostScore : match?.opponentScore;
  const oppVerifiedScore = meIsHost ? match?.opponentScore : match?.hostScore;
  const oppSubmitted = meIsHost ? match?.opponentSubmitted : match?.hostSubmitted;

  const queueDir = useCallback((d: Dir) => {
    if (!game.state.alive) return;
    // Record only direction *changes* (server replays apply per tick).
    const lastInput = inputsRef.current[inputsRef.current.length - 1];
    const lastDir = lastInput?.d ?? "R";
    if (d === lastDir) return;
    inputsRef.current.push({ t: game.state.tick, d });
    game.setDir(d);
  }, [game]);

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "w") queueDir("U");
      if (e.key === "ArrowDown" || e.key === "s") queueDir("D");
      if (e.key === "ArrowLeft" || e.key === "a") queueDir("L");
      if (e.key === "ArrowRight" || e.key === "d") queueDir("R");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [queueDir]);

  // Touch swipe
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? "R" : "L");
    else queueDir(dy > 0 ? "D" : "U");
    touchStart.current = null;
  };

  // Tick loop
  useEffect(() => {
    if (!game.state.alive || timeLeft <= 0) return;
    const t = setInterval(() => {
      game.step();
      if (game.state.tick >= TOTAL_TICKS) {
        game.state.alive = false;
      }
      rerender();
    }, TICK_MS);
    return () => clearInterval(t);
  }, [game, timeLeft, rerender]);

  // Timer
  useEffect(() => {
    if (timeLeft <= 0) return;
    const t = setInterval(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [timeLeft]);

  // Realtime broadcast channel for opponent's live score (display-only;
  // payouts use server-side replay verification).
  useEffect(() => {
    const channel = supabase.channel(`match:${matchId}`, {
      config: { broadcast: { self: false } },
    });
    channel.on("broadcast", { event: "score" }, ({ payload }) => {
      if (typeof payload?.score === "number") {
        setOppLive({ score: payload.score, at: Date.now() });
      }
    });
    channel.subscribe();
    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [matchId]);

  // Broadcast our score ~2x/sec while alive
  useEffect(() => {
    const i = setInterval(() => {
      const ch = channelRef.current;
      if (!ch) return;
      ch.send({
        type: "broadcast",
        event: "score",
        payload: { score: game.state.score, alive: game.state.alive },
      });
    }, 500);
    return () => clearInterval(i);
  }, [game]);

  // Tick a "now" so the LIVE freshness indicator re-evaluates
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 750);
    return () => clearInterval(t);
  }, []);

  // Submit when over
  useEffect(() => {
    if (submittedRef.current) return;
    const over = !game.state.alive || timeLeft <= 0;
    if (!over) return;
    submittedRef.current = true;
    (async () => {
      await submitMatchResult(matchId, inputsRef.current);
    })();
  }, [game.state.alive, timeLeft, matchId, submitMatchResult]);

  // Navigate to results once finalized
  useEffect(() => {
    if (match?.status === "completed") {
      const t = setTimeout(() => navigate({ to: "/result/$id", params: { id: matchId } }), 400);
      return () => clearTimeout(t);
    }
  }, [match?.status, matchId, navigate]);

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, "0");
  const ss = String(timeLeft % 60).padStart(2, "0");
  const myLive = myVerifiedScore ?? game.state.score;
  const oppFresh = !!oppLive && now - oppLive.at < 2000;
  const oppDisplay =
    oppVerifiedScore ??
    (oppSubmitted ? "—" : oppLive ? oppLive.score : 0);

  return (
    <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border bg-background/80 px-4 py-3 backdrop-blur-md">
        <Link to="/home" className="grid size-9 place-items-center rounded-full border border-border">
          <ArrowLeft className="size-4" />
        </Link>
        <div className="flex items-center gap-2">
          <span className="size-2 animate-pulse rounded-full bg-danger" />
          <span className="text-mono text-xs uppercase">{matchId}</span>
        </div>
        <button
          onClick={() => setVoiceOn((v) => !v)}
          className={`grid size-9 place-items-center rounded-full border ${voiceOn ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
          aria-label="Toggle voice chat"
        >
          <Mic className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 items-center gap-2 px-5 py-4">
        <div>
          <p className="text-mono text-[10px] uppercase text-muted-foreground">You</p>
          <p className="text-display text-2xl font-black text-primary">{myLive}</p>
        </div>
        <div className="text-center">
          <p className="text-mono text-[10px] uppercase text-muted-foreground">Time</p>
          <p className={`text-mono text-2xl font-bold ${timeLeft < 15 ? "text-danger" : ""}`}>
            {mm}:{ss}
          </p>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-1.5">
            <p className="text-mono text-[10px] uppercase text-muted-foreground">Opponent</p>
            {oppFresh && !oppSubmitted && oppVerifiedScore == null && (
              <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-danger">
                <span className="size-1.5 animate-pulse rounded-full bg-danger" />
                Live
              </span>
            )}
          </div>
          <p
            className={`text-display text-2xl font-black text-danger transition-opacity ${
              oppVerifiedScore == null && !oppFresh && oppLive ? "opacity-50" : "opacity-100"
            }`}
          >
            {oppDisplay}
          </p>
        </div>
      </div>

      {voiceOn && (
        <div className="px-5 pb-2">
          <VoiceRoom matchId={matchId} onLeave={() => setVoiceOn(false)} />
        </div>
      )}


      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="relative mx-auto aspect-square w-[min(100vw-2rem,420px)] touch-none overflow-hidden rounded-2xl border border-border bg-zinc-950"
      >
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage: "radial-gradient(circle, #32ff7e 1px, transparent 1px)",
            backgroundSize: `${100 / GRID}% ${100 / GRID}%`,
          }}
        />
        {game.state.snake.map((s, i) => (
          <div
            key={i}
            className="absolute rounded-[2px]"
            style={{
              left: `${(s.x / GRID) * 100}%`,
              top: `${(s.y / GRID) * 100}%`,
              width: `${100 / GRID}%`,
              height: `${100 / GRID}%`,
              background: i === 0 ? "#32ff7e" : "rgba(50,255,126,0.85)",
              boxShadow: i === 0 ? "0 0 12px #32ff7e" : undefined,
              outline: i === 0 ? "2px solid white" : undefined,
              outlineOffset: -2,
            }}
          />
        ))}
        <div
          className="absolute rounded-full animate-pulse"
          style={{
            left: `${(game.state.food.x / GRID) * 100}%`,
            top: `${(game.state.food.y / GRID) * 100}%`,
            width: `${100 / GRID}%`,
            height: `${100 / GRID}%`,
            background: "#facc15",
            boxShadow: "0 0 14px #facc15",
          }}
        />
        {!game.state.alive && (
          <div className="absolute inset-0 grid place-items-center bg-background/80 backdrop-blur-sm">
            <div className="text-center">
              <p className="text-display text-3xl font-black text-danger">GAME OVER</p>
              <p className="mt-1 text-mono text-xs text-muted-foreground">
                {match?.status === "completed"
                  ? "Finalising…"
                  : oppSubmitted
                    ? "Verifying scores…"
                    : "Waiting for opponent…"}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="mx-auto mt-6 grid w-44 grid-cols-3 gap-2">
        <span />
        <PadBtn onPress={() => queueDir("U")}>▲</PadBtn>
        <span />
        <PadBtn onPress={() => queueDir("L")}>◀</PadBtn>
        <span />
        <PadBtn onPress={() => queueDir("R")}>▶</PadBtn>
        <span />
        <PadBtn onPress={() => queueDir("D")}>▼</PadBtn>
        <span />
      </div>

      <p className="mt-4 px-5 pb-8 text-center text-mono text-[10px] text-muted-foreground">
        Swipe or use arrow keys • Stake ₦{ngn(stake)} • Live scores indicative — final result server-verified
      </p>
    </div>
  );
}

function PadBtn({ children, onPress }: { children: React.ReactNode; onPress: () => void }) {
  return (
    <button
      onTouchStart={(e) => {
        e.preventDefault();
        onPress();
      }}
      onClick={onPress}
      className="grid aspect-square place-items-center rounded-xl border border-border bg-muted/40 text-xl text-primary"
    >
      {children}
    </button>
  );
}
