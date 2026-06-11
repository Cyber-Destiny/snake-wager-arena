// Deterministic snake engine shared by client (live play) and server (replay verification).
// Same seed + same input log => same final score. This is the basis for anti-cheat.

export const GRID = 20;
export const TICK_MS = 130;
export const MATCH_SECONDS = 90;
export const TOTAL_TICKS = Math.floor((MATCH_SECONDS * 1000) / TICK_MS);

export type Dir = "U" | "D" | "L" | "R";
export type Vec = { x: number; y: number };
export type Input = { t: number; d: Dir };

export const DIR_VEC: Record<Dir, Vec> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

export const OPPOSITE: Record<Dir, Dir> = { U: "D", D: "U", L: "R", R: "L" };

export function seedFromString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type GameState = {
  snake: Vec[];
  dir: Dir;
  food: Vec;
  score: number;
  alive: boolean;
  tick: number;
};

export function createGame(seed: number) {
  const rng = mulberry32(seed);
  const snake: Vec[] = [
    { x: 5, y: 10 },
    { x: 4, y: 10 },
    { x: 3, y: 10 },
  ];
  const placeFood = (currentSnake: Vec[]): Vec => {
    // Bounded loop guards against pathological RNG.
    for (let i = 0; i < 1000; i++) {
      const f = { x: Math.floor(rng() * GRID), y: Math.floor(rng() * GRID) };
      if (!currentSnake.some((s) => s.x === f.x && s.y === f.y)) return f;
    }
    return { x: 0, y: 0 };
  };
  const state: GameState = {
    snake,
    dir: "R",
    food: placeFood(snake),
    score: 0,
    alive: true,
    tick: 0,
  };

  function setDir(d: Dir) {
    if (!state.alive) return;
    if (OPPOSITE[d] === state.dir) return; // no instant reverse
    state.dir = d;
  }

  function step() {
    if (!state.alive) return;
    const head = state.snake[0];
    const v = DIR_VEC[state.dir];
    const next: Vec = { x: head.x + v.x, y: head.y + v.y };
    if (next.x < 0 || next.y < 0 || next.x >= GRID || next.y >= GRID) {
      state.alive = false;
      return;
    }
    if (state.snake.some((s) => s.x === next.x && s.y === next.y)) {
      state.alive = false;
      return;
    }
    const eats = next.x === state.food.x && next.y === state.food.y;
    const nextSnake = [next, ...state.snake];
    if (eats) {
      state.score += 10;
      state.snake = nextSnake;
      state.food = placeFood(nextSnake);
    } else {
      nextSnake.pop();
      state.snake = nextSnake;
    }
    state.tick++;
  }

  return { state, setDir, step };
}

export type ReplayResult = { score: number; ticks: number; alive: boolean };

export function replay(seed: number, inputs: Input[]): ReplayResult {
  const g = createGame(seed);
  let idx = 0;
  for (let t = 0; t < TOTAL_TICKS; t++) {
    while (idx < inputs.length && inputs[idx].t === t) {
      g.setDir(inputs[idx].d);
      idx++;
    }
    g.step();
    if (!g.state.alive) break;
  }
  return { score: g.state.score, ticks: g.state.tick, alive: g.state.alive };
}

export function validateInputShape(inputs: unknown): inputs is Input[] {
  if (!Array.isArray(inputs)) return false;
  if (inputs.length > TOTAL_TICKS + 4) return false;
  let lastT = -1;
  for (const i of inputs) {
    if (!i || typeof i !== "object") return false;
    const t = (i as any).t;
    const d = (i as any).d;
    if (!Number.isInteger(t) || t < 0 || t >= TOTAL_TICKS) return false;
    if (t < lastT) return false;
    if (d !== "U" && d !== "D" && d !== "L" && d !== "R") return false;
    lastT = t;
  }
  return true;
}
