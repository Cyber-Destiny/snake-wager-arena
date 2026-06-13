import { DIR_VEC, GRID, OPPOSITE, type Dir, type Vec } from "./snake-engine";

const DIRS: Dir[] = ["U", "D", "L", "R"];

function occupied(cell: Vec, snakes: Vec[][]): boolean {
  for (const s of snakes) {
    for (const seg of s) if (seg.x === cell.x && seg.y === cell.y) return true;
  }
  return false;
}

function inBounds(c: Vec): boolean {
  return c.x >= 0 && c.y >= 0 && c.x < GRID && c.y < GRID;
}

/** Greedy bot: pick a non-reversing, non-colliding move that minimizes
 *  Manhattan distance to food. Falls back to any non-reversing move. */
export function pickBotDir(args: {
  currentDir: Dir;
  botSnake: Vec[];
  playerSnake: Vec[];
  food: Vec;
}): Dir {
  const { currentDir, botSnake, playerSnake, food } = args;
  const head = botSnake[0];
  // bot body excluding tail tip (it will move out unless eating)
  const botBody = botSnake.slice(0, -1);

  const candidates = DIRS.filter((d) => d !== OPPOSITE[currentDir]);
  const safe = candidates.filter((d) => {
    const v = DIR_VEC[d];
    const next = { x: head.x + v.x, y: head.y + v.y };
    if (!inBounds(next)) return false;
    return !occupied(next, [botBody, playerSnake]);
  });

  const pool = safe.length ? safe : candidates;
  let best = pool[0];
  let bestDist = Infinity;
  for (const d of pool) {
    const v = DIR_VEC[d];
    const next = { x: head.x + v.x, y: head.y + v.y };
    const dist = Math.abs(next.x - food.x) + Math.abs(next.y - food.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}
