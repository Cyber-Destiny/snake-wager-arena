import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback } from "react";
import { Mic, MicOff, ArrowLeft } from "lucide-react";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/play/$id")({
  head: ({ params }) => ({ meta: [{ title: `Playing ${params.id}` }] }),
  component: PlayPage,
});

const GRID = 20;
const TICK_MS = 130;
const MATCH_SECONDS = 90;

type Vec = { x: number; y: number };
type Dir = "U" | "D" | "L" | "R";

const DIR: Record<Dir, Vec> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

const OPPOSITE: Record<Dir, Dir> = { U: "D", D: "U", L: "R", R: "L" };

function randFood(snake: Vec[]): Vec {
  while (true) {
    const f = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
    if (!snake.some((s) => s.x === f.x && s.y === f.y)) return f;
  }
}

function PlayPage() {
  const { id } = Route.useParams();
  const { state, finishMatch } = useStore();
  const match = state.matches.find((m) => m.id === id);
  const navigate = useNavigate();

  const [snake, setSnake] = useState<Vec[]>([{ x: 5, y: 10 }, { x: 4, y: 10 }, { x: 3, y: 10 }]);
  const [food, setFood] = useState<Vec>({ x: 12, y: 10 });
  const [dir, setDir] = useState<Dir>("R");
  const dirRef = useRef<Dir>("R");
  const nextDirRef = useRef<Dir>("R");
  const [score, setScore] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);
  const [alive, setAlive] = useState(true);
  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [muted, setMuted] = useState(false);
  const startedRef = useRef(false);

  const setDirSafe = useCallback((d: Dir) => {
    if (OPPOSITE[d] === dirRef.current) return;
    nextDirRef.current = d;
  }, []);

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "w") setDirSafe("U");
      if (e.key === "ArrowDown" || e.key === "s") setDirSafe("D");
      if (e.key === "ArrowLeft" || e.key === "a") setDirSafe("L");
      if (e.key === "ArrowRight" || e.key === "d") setDirSafe("R");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDirSafe]);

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
    if (Math.abs(dx) > Math.abs(dy)) setDirSafe(dx > 0 ? "R" : "L");
    else setDirSafe(dy > 0 ? "D" : "U");
    touchStart.current = null;
  };

  // Game tick
  useEffect(() => {
    if (!alive || timeLeft <= 0) return;
    const t = setInterval(() => {
      dirRef.current = nextDirRef.current;
      setDir(dirRef.current);
      setSnake((cur) => {
        const head = cur[0];
        const v = DIR[dirRef.current];
        const next: Vec = { x: head.x + v.x, y: head.y + v.y };
        // Wall collision
        if (next.x < 0 || next.y < 0 || next.x >= GRID || next.y >= GRID) {
          setAlive(false);
          return cur;
        }
        // Self collision
        if (cur.some((s) => s.x === next.x && s.y === next.y)) {
          setAlive(false);
          return cur;
        }
        const ate = next.x === food.x && next.y === food.y;
        const nextSnake = [next, ...cur];
        if (ate) {
          setScore((s) => s + 10);
          setFood(randFood(nextSnake));
        } else {
          nextSnake.pop();
        }
        return nextSnake;
      });
    }, TICK_MS);
    return () => clearInterval(t);
  }, [alive, timeLeft, food]);

  // Opponent simulated score
  useEffect(() => {
    if (timeLeft <= 0) return;
    const t = setInterval(() => {
      setOpponentScore((s) => s + Math.floor(Math.random() * 12));
    }, 1800);
    return () => clearInterval(t);
  }, [timeLeft]);

  // Timer
  useEffect(() => {
    if (timeLeft <= 0) return;
    const t = setInterval(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [timeLeft]);

  // End of match
  useEffect(() => {
    if (timeLeft > 0 && alive) return;
    if (startedRef.current) return;
    if (timeLeft > 0 && !alive) {
      // dead, wait for timer? we end immediately
    }
    if (timeLeft <= 0 || !alive) {
      startedRef.current = true;
      if (match) {
        const isHost = match.hostId === state.user.id;
        const myScore = score;
        const oppScore = opponentScore;
        const hostScore = isHost ? myScore : oppScore;
        const opScore = isHost ? oppScore : myScore;
        finishMatch(match.id, hostScore, opScore);
      }
      setTimeout(() => navigate({ to: "/result/$id", params: { id } }), 600);
    }
  }, [timeLeft, alive, match, score, opponentScore, finishMatch, navigate, id, state.user.id]);

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, "0");
  const ss = String(timeLeft % 60).padStart(2, "0");

  return (
    <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background">
      {/* HUD */}
      <div className="flex items-center justify-between border-b border-border bg-background/80 px-4 py-3 backdrop-blur-md">
        <Link to="/" className="grid size-9 place-items-center rounded-full border border-border">
          <ArrowLeft className="size-4" />
        </Link>
        <div className="flex items-center gap-2">
          <span className="size-2 animate-pulse rounded-full bg-danger" />
          <span className="text-mono text-xs uppercase">{id}</span>
        </div>
        <button
          onClick={() => setMuted((m) => !m)}
          className={`grid size-9 place-items-center rounded-full border ${muted ? "border-danger bg-danger/10 text-danger" : "border-primary bg-primary/10 text-primary"}`}
        >
          {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
        </button>
      </div>

      <div className="grid grid-cols-3 items-center gap-2 px-5 py-4">
        <div>
          <p className="text-mono text-[10px] uppercase text-muted-foreground">You</p>
          <p className="text-display text-2xl font-black text-primary">{score}</p>
        </div>
        <div className="text-center">
          <p className="text-mono text-[10px] uppercase text-muted-foreground">Time</p>
          <p className={`text-mono text-2xl font-bold ${timeLeft < 15 ? "text-danger" : ""}`}>
            {mm}:{ss}
          </p>
        </div>
        <div className="text-right">
          <p className="text-mono text-[10px] uppercase text-muted-foreground">Opponent</p>
          <p className="text-display text-2xl font-black text-danger">{opponentScore}</p>
        </div>
      </div>

      {/* Board */}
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
        {snake.map((s, i) => (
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
            left: `${(food.x / GRID) * 100}%`,
            top: `${(food.y / GRID) * 100}%`,
            width: `${100 / GRID}%`,
            height: `${100 / GRID}%`,
            background: "#facc15",
            boxShadow: "0 0 14px #facc15",
          }}
        />
        {!alive && (
          <div className="absolute inset-0 grid place-items-center bg-background/80 backdrop-blur-sm">
            <div className="text-center">
              <p className="text-display text-3xl font-black text-danger">GAME OVER</p>
              <p className="mt-1 text-mono text-xs text-muted-foreground">Tallying scores…</p>
            </div>
          </div>
        )}
      </div>

      {/* D-pad */}
      <div className="mx-auto mt-6 grid w-44 grid-cols-3 gap-2">
        <span />
        <PadBtn onPress={() => setDirSafe("U")}>▲</PadBtn>
        <span />
        <PadBtn onPress={() => setDirSafe("L")}>◀</PadBtn>
        <span />
        <PadBtn onPress={() => setDirSafe("R")}>▶</PadBtn>
        <span />
        <PadBtn onPress={() => setDirSafe("D")}>▼</PadBtn>
        <span />
      </div>

      <p className="mt-4 px-5 pb-8 text-center text-mono text-[10px] text-muted-foreground">
        Swipe or use arrow keys • Stake ₦{ngn(match?.stake ?? 0)} • {dir}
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