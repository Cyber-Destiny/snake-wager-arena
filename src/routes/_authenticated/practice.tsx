import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, HelpCircle, RotateCcw } from "lucide-react";
import { SnakeCanvas } from "@/components/snake-canvas";
import { createGame, seedFromString, type Dir } from "@/lib/snake-engine";

export const Route = createFileRoute("/_authenticated/practice")({
  head: () => ({
    meta: [
      { title: "Practice — Esnaked" },
      {
        name: "description",
        content: "Free solo practice mode. No stakes, no wallet changes — just play.",
      },
    ],
  }),
  component: PracticePage,
});

const TUTORIAL_KEY = "practice_tutorial_seen_v1";
const BEST_KEY = "practice_best_v1";

function PracticePage() {
  const [seedStr, setSeedStr] = useState(() => `practice-${Date.now()}`);
  const seed = useMemo(() => seedFromString(seedStr), [seedStr]);

  // Recreated on replay; the canvas reads it through this ref.
  const [game, setGame] = useState(() => createGame(seed));

  const [score, setScore] = useState(0);
  const [alive, setAlive] = useState(true);
  const [best, setBest] = useState(0);

  const [showTutorial, setShowTutorial] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.localStorage.getItem(TUTORIAL_KEY)) setShowTutorial(true);
    setBest(Number(window.localStorage.getItem(BEST_KEY) ?? 0));
  }, []);

  const dismissTutorial = () => {
    try {
      window.localStorage.setItem(TUTORIAL_KEY, "1");
    } catch {}
    setShowTutorial(false);
  };

  // Persist a personal best so practice has something to chase.
  useEffect(() => {
    if (alive || score <= best) return;
    setBest(score);
    try {
      window.localStorage.setItem(BEST_KEY, String(score));
    } catch {}
  }, [alive, score, best]);

  const queueDir = useCallback(
    (d: Dir) => {
      game.setDir(d);
      navigator.vibrate?.(8);
    },
    [game],
  );

  const handleTick = useCallback((s: { score: number; alive: boolean }) => {
    setScore((prev) => (prev === s.score ? prev : s.score));
    if (!s.alive) setAlive(false);
  }, []);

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

  // Swipe resolves on move so a flick registers before the finger lifts.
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

  const playAgain = () => {
    const next = `practice-${Date.now()}`;
    setSeedStr(next);
    setGame(createGame(seedFromString(next)));
    setScore(0);
    setAlive(true);
  };

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-[520px] flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border bg-background/85 px-4 py-3 backdrop-blur-md">
        <Link
          to="/home"
          aria-label="Back to lobby"
          className="grid size-10 place-items-center rounded-full border border-border bg-muted/30"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-primary">
          Practice · Free
        </span>
        <button
          onClick={() => setShowTutorial(true)}
          className="grid size-10 place-items-center rounded-full border border-border text-muted-foreground"
          aria-label="How to play"
        >
          <HelpCircle className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 items-center gap-2 px-5 py-4">
        <div>
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Score</p>
          <p className="text-display text-3xl font-black tabular-nums text-primary">{score}</p>
        </div>
        <div className="text-center">
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Best</p>
          <p className="text-display text-3xl font-black tabular-nums text-naira">{best}</p>
        </div>
        <div className="text-right">
          <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Mode</p>
          <p className="text-mono text-sm font-bold">Endless</p>
        </div>
      </div>

      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        className="relative mx-auto aspect-square w-[min(100vw-2rem,460px)] touch-none select-none overflow-hidden rounded-2xl border border-border bg-[#05070a] ring-1 ring-inset ring-primary/10"
      >
        {/* Keyed on seed so a replay mounts a fresh renderer. */}
        <SnakeCanvas
          key={seedStr}
          game={game}
          running={!showTutorial && alive}
          onTick={handleTick}
          className="block size-full"
        />

        {!alive && (
          <div className="absolute inset-0 grid place-items-center bg-background/85 backdrop-blur-sm">
            <div className="animate-slide-up space-y-4 px-6 text-center">
              <p className="text-display text-3xl font-black text-danger">GAME OVER</p>
              <p className="text-display text-5xl font-black tabular-nums text-primary">{score}</p>
              {score > 0 && score >= best && (
                <p className="text-mono text-[10px] uppercase tracking-widest text-naira">New personal best</p>
              )}
              <div className="flex flex-col gap-2 pt-1">
                <button
                  onClick={playAgain}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold uppercase tracking-wider text-primary-foreground shadow-glow-primary"
                >
                  <RotateCcw className="size-4" /> Play again
                </button>
                <Link
                  to="/home"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-5 text-sm text-muted-foreground"
                >
                  Back to lobby
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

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
          Swipe the board or use the pad
          <br />
          Practice is free — no wallet, stats, or leaderboard changes
        </p>
      </div>

      {showTutorial && <TutorialOverlay onDismiss={dismissTutorial} />}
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
      className="grid aspect-square touch-none select-none place-items-center rounded-2xl border border-border bg-muted/40 text-xl text-primary active:scale-90 active:border-primary/50 active:bg-primary/15"
    >
      {children}
    </button>
  );
}

function TutorialOverlay({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-background/85 px-5 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="How to play"
    >
      <div className="animate-slide-up w-full max-w-sm space-y-5 rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div>
          <p className="text-mono text-[10px] uppercase tracking-widest text-primary">Practice mode</p>
          <h2 className="text-display mt-1 text-2xl font-black">How to play</h2>
        </div>
        <ul className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <li>
            <span className="font-bold text-foreground">Controls.</span> Swipe the board on mobile, or use arrow
            keys / WASD on desktop.
          </li>
          <li>
            <span className="font-bold text-foreground">Scoring.</span> +10 for every piece of food. You lose if
            you hit a wall or your own tail.
          </li>
          <li>
            <span className="font-bold text-foreground">Goal.</span> Survive as long as you can and beat your
            best score.
          </li>
          <li>
            <span className="font-bold text-foreground">Free.</span> Practice never affects your wallet, wins, or
            leaderboard.
          </li>
        </ul>
        <button
          onClick={onDismiss}
          className="min-h-12 w-full rounded-xl bg-primary px-5 text-sm font-bold uppercase tracking-wider text-primary-foreground"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
