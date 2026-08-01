import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, useCallback, lazy, Suspense } from "react";
import { Mic, ArrowLeft } from "lucide-react";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";
import { SnakeCanvas } from "@/components/snake-canvas";

// LiveKit is ~226 kB gzipped — the heaviest thing in the app. Most players
// never turn voice on, so it must not be part of the match screen's download.
const VoiceRoom = lazy(() =>
  import("@/components/voice-room").then((m) => ({ default: m.VoiceRoom })),
);
import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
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

  // Bail if seed isn't available yet (RQ still loading or not a participant).
  if (!match || !match.serverSeed) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-background p-6 text-center">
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
  const game = gameRef.current;

  // The canvas owns the tick loop now, so React only re-renders when a value
  // the HUD actually shows changes — not 7.7 times a second.
  const [score, setScore] = useState(0);
  const [alive, setAlive] = useState(true);
  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [voiceOn, setVoiceOn] = useState(false);
  const [oppLive, setOppLive] = useState<{ score: number; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const channelRef = useRef<RealtimeChannel | null>(null);

  const meIsHost = match?.hostId === state.user.id;
  const myVerifiedScore = meIsHost ? match?.hostScore : match?.opponentScore;
  const oppVerifiedScore = meIsHost ? match?.opponentScore : match?.hostScore;
  const oppSubmitted = meIsHost ? match?.opponentSubmitted : match?.hostSubmitted;
  const over = !alive || timeLeft <= 0;

  const queueDir = useCallback(
    (d: Dir) => {
      if (!game.state.alive) return;
      // Record only direction *changes* (server replays apply per tick).
      const lastInput = inputsRef.current[inputsRef.current.length - 1];
      const lastDir = lastInput?.d ?? "R";
      if (d === lastDir) return;
      inputsRef.current.push({ t: game.state.tick, d });
      game.setDir(d);
      // Tiny haptic tick — most of this audience is on Android.
      navigator.vibrate?.(8);
    },
    [game],
  );

  // Mirror engine state into the HUD, only on change.
  const handleTick = useCallback(
    (s: { score: number; alive: boolean; tick: number }) => {
      setScore((prev) => (prev === s.score ? prev : s.score));
      if (!s.alive || s.tick >= TOTAL_TICKS) setAlive(false);
    },
    [],
  );

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === "ArrowUp" || k === "w") queueDir("U");
      else if (k === "ArrowDown" || k === "s") queueDir("D");
      else if (k === "ArrowLeft" || k === "a") queueDir("L");
      else if (k === "ArrowRight" || k === "d") queueDir("R");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, { passive: false });
    return () => window.removeEventListener("keydown", onKey);
  }, [queueDir]);

  // Touch swipe — resolves on move so a flick registers before the finger lifts.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swipeHandled = useRef(false);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
    swipeHandled.current = false;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!touchStart.current || swipeHandled.current) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? "R" : "L");
    else queueDir(dy > 0 ? "D" : "U");
    swipeHandled.current = true;
    touchStart.current = { x: t.clientX, y: t.clientY };
  };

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
    if (submittedRef.current || !over) return;
    submittedRef.current = true;
    void submitMatchResult(matchId, inputsRef.current);
  }, [over, matchId, submitMatchResult]);

  // Navigate to results once finalized
  useEffect(() => {
    if (match?.status === "completed") {
      const t = setTimeout(() => navigate({ to: "/result/$id", params: { id: matchId } }), 400);
      return () => clearTimeout(t);
    }
  }, [match?.status, matchId, navigate]);

  const mm = String(Math.floor(Math.max(0, timeLeft) / 60)).padStart(2, "0");
  const ss = String(Math.max(0, timeLeft) % 60).padStart(2, "0");
  const myLive = myVerifiedScore ?? score;
  const oppFresh = !!oppLive && now - oppLive.at < 2000;
  const oppDisplay = oppVerifiedScore ?? (oppSubmitted ? "—" : oppLive ? oppLive.score : 0);
  const urgent = timeLeft <= 15 && timeLeft > 0;

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-[520px] flex-col bg-background">
      {/* Top bar */}
      <div className="flex items-center justify-between border-b border-border bg-background/85 px-4 py-3 backdrop-blur-md">
        <Link
          to="/home"
          className="grid size-10 place-items-center rounded-full border border-border transition-colors active:bg-muted/60"
          aria-label="Back to lobby"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <div className="flex items-center gap-2">
          <span className="size-2 animate-pulse rounded-full bg-danger" />
          <span className="text-mono text-xs uppercase tracking-wider">{matchId}</span>
        </div>
        <button
          onClick={() => setVoiceOn((v) => !v)}
          className={`grid size-10 place-items-center rounded-full border transition-colors ${
            voiceOn ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
          }`}
          aria-label="Toggle voice chat"
          aria-pressed={voiceOn}
        >
          <Mic className="size-4" />
        </button>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-3 items-center gap-2 px-5 py-4">
        <div>
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">You</p>
          <p className="text-display text-3xl font-black tabular-nums text-primary">{myLive}</p>
        </div>
        <div className="text-center">
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Time</p>
          <p
            className={`text-mono text-3xl font-bold tabular-nums transition-colors ${
              urgent ? "animate-pulse-neon text-danger" : ""
            }`}
          >
            {mm}:{ss}
          </p>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-1.5">
            <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Opponent</p>
            {oppFresh && !oppSubmitted && oppVerifiedScore == null && (
              <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-danger">
                <span className="size-1.5 animate-pulse rounded-full bg-danger" />
                Live
              </span>
            )}
          </div>
          <p
            className={`text-display text-3xl font-black tabular-nums text-danger transition-opacity ${
              oppVerifiedScore == null && !oppFresh && oppLive ? "opacity-50" : "opacity-100"
            }`}
          >
            {oppDisplay}
          </p>
        </div>
      </div>

      {voiceOn && (
        <div className="px-5 pb-2">
          <Suspense
            fallback={
              <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-center text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Connecting voice…
              </div>
            }
          >
            <VoiceRoom matchId={matchId} onLeave={() => setVoiceOn(false)} />
          </Suspense>
        </div>
      )}

      {/* Board */}
      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        className="relative mx-auto aspect-square w-[min(100vw-2rem,460px)] touch-none select-none overflow-hidden rounded-2xl border border-border bg-[#05070a] ring-1 ring-inset ring-primary/10"
      >
        <SnakeCanvas
          game={game}
          running={!over}
          onTick={handleTick}
          className="block size-full"
        />

        {over && (
          <div className="absolute inset-0 grid place-items-center bg-background/85 backdrop-blur-sm">
            <div className="animate-slide-up text-center">
              <p className="text-display text-3xl font-black text-danger">
                {timeLeft <= 0 && alive ? "TIME" : "GAME OVER"}
              </p>
              <p className="text-display mt-1 text-5xl font-black tabular-nums text-primary">{myLive}</p>
              <p className="mt-2 text-mono text-xs text-muted-foreground">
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

      {/* Thumb controls — sized for one-handed play, pinned toward the bottom. */}
      <div className="mt-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
        <div className="mx-auto grid w-56 grid-cols-3 gap-2.5">
          <span />
          <PadBtn label="Up" onPress={() => queueDir("U")}>▲</PadBtn>
          <span />
          <PadBtn label="Left" onPress={() => queueDir("L")}>◀</PadBtn>
          <span />
          <PadBtn label="Right" onPress={() => queueDir("R")}>▶</PadBtn>
          <span />
          <PadBtn label="Down" onPress={() => queueDir("D")}>▼</PadBtn>
          <span />
        </div>

        <p className="mt-5 text-center text-mono text-[10px] leading-relaxed text-muted-foreground">
          Swipe the board or use the pad · Stake ₦{ngn(stake)}
          <br />
          Live scores are indicative — the final result is server-verified
        </p>
      </div>
    </div>
  );
}

function PadBtn({ children, onPress, label }: { children: React.ReactNode; onPress: () => void; label: string }) {
  return (
    <button
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      aria-label={label}
      className="grid aspect-square touch-none select-none place-items-center rounded-2xl border border-border bg-muted/40 text-xl text-primary transition-transform duration-100 active:scale-90 active:border-primary/50 active:bg-primary/15"
    >
      {children}
    </button>
  );
}
