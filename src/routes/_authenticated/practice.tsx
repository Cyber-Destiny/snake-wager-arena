import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, HelpCircle, RotateCcw } from "lucide-react";
import {
  GRID,
  TICK_MS,
  createGame,
  seedFromString,
  type Dir,
} from "@/lib/snake-engine";

export const Route = createFileRoute("/_authenticated/practice")({
  head: () => ({
    meta: [
      { title: "Practice — Snake Duel" },
      {
        name: "description",
        content:
          "Free solo practice mode. No stakes, no wallet changes — just play.",
      },
    ],
  }),
  component: PracticePage,
});

const TUTORIAL_KEY = "practice_tutorial_seen_v1";

function PracticePage() {
  const [seedStr, setSeedStr] = useState(() => `practice-${Date.now()}`);
  const seed = useMemo(() => seedFromString(seedStr), [seedStr]);

  const playerRef = useRef(createGame(seed));
  const [, force] = useState(0);
  const rerender = useCallback(() => force((n) => n + 1), []);

  const [playerScore, setPlayerScore] = useState(0);

  const [showTutorial, setShowTutorial] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.localStorage.getItem(TUTORIAL_KEY)) setShowTutorial(true);
  }, []);
  const dismissTutorial = () => {
    try {
      window.localStorage.setItem(TUTORIAL_KEY, "1");
    } catch {}
    setShowTutorial(false);
  };

  const queueDir = useCallback((d: Dir) => {
    playerRef.current.setDir(d);
  }, []);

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

  useEffect(() => {
    if (showTutorial) return;
    const player = playerRef.current;
    if (!player.state.alive) return;

    const id = setInterval(() => {
      const p = playerRef.current;
      p.step();
      setPlayerScore(p.state.score);
      rerender();
    }, TICK_MS);
    return () => clearInterval(id);
  }, [showTutorial, rerender, seed]);

  const playAgain = () => {
    const next = `practice-${Date.now()}`;
    setSeedStr(next);
    playerRef.current = createGame(seedFromString(next));
    setPlayerScore(0);
    rerender();
  };

  const player = playerRef.current.state;

  return (
    <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border bg-background/80 px-4 py-3 backdrop-blur-md">
        <Link to="/home" className="grid size-9 place-items-center rounded-full border border-border">
          <ArrowLeft className="size-4" />
        </Link>
        <div className="flex items-center gap-2">
          <span className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-primary">
            Practice • Free
          </span>
        </div>
        <button
          onClick={() => setShowTutorial(true)}
          className="grid size-9 place-items-center rounded-full border border-border text-muted-foreground"
          aria-label="How to play"
        >
          <HelpCircle className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 items-center gap-2 px-5 py-4">
        <div>
          <p className="text-mono text-[10px] uppercase text-muted-foreground">Score</p>
          <p className="text-display text-2xl font-black text-primary">{playerScore}</p>
        </div>
        <div className="text-right">
          <p className="text-mono text-[10px] uppercase text-muted-foreground">Mode</p>
          <p className="text-mono text-sm font-bold">Endless</p>
        </div>
      </div>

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

        {player.snake.map((s, i) => (
          <div
            key={`p${i}`}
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
          className="absolute animate-pulse rounded-full"
          style={{
            left: `${(player.food.x / GRID) * 100}%`,
            top: `${(player.food.y / GRID) * 100}%`,
            width: `${100 / GRID}%`,
            height: `${100 / GRID}%`,
            background: "#facc15",
            boxShadow: "0 0 14px #facc15",
          }}
        />

        {!player.alive && (
          <div className="absolute inset-0 grid place-items-center bg-background/85 backdrop-blur-sm">
            <div className="space-y-4 px-6 text-center">
              <p className="text-display text-3xl font-black text-danger">GAME OVER</p>
              <p className="text-mono text-xs text-muted-foreground">
                Score: {playerScore}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  onClick={playAgain}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
                >
                  <RotateCcw className="size-4" /> Play again
                </button>
                <Link
                  to="/home"
                  className="rounded-xl border border-border px-5 py-2 text-sm text-muted-foreground"
                >
                  Back to lobby
                </Link>
              </div>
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
        Swipe or use arrow keys • Practice is free — no wallet or stats change
      </p>

      {showTutorial && <TutorialOverlay onDismiss={dismissTutorial} />}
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

function TutorialOverlay({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/85 px-5 backdrop-blur-md">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div>
          <p className="text-mono text-[10px] uppercase tracking-widest text-primary">
            Practice mode
          </p>
          <h2 className="mt-1 text-display text-2xl font-black">How to play</h2>
        </div>
        <ul className="space-y-3 text-sm text-muted-foreground">
          <li>
            <span className="font-bold text-foreground">Controls.</span> Swipe on the board
            (mobile), or use arrow keys / WASD (desktop).
          </li>
          <li>
            <span className="font-bold text-foreground">Scoring.</span> +10 for every piece of
            food. You lose if you hit a wall or your own tail.
          </li>
          <li>
            <span className="font-bold text-foreground">Goal.</span> Survive as long as you can
            and beat your last score.
          </li>
          <li>
            <span className="font-bold text-foreground">Free.</span> Practice never affects your
            wallet, wins, or leaderboard.
          </li>
        </ul>
        <button
          onClick={onDismiss}
          className="w-full rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
