// Cosmetic autopilot used by the marketing hero so the landing page shows a
// real match instead of a screenshot. It only ever picks a direction — exactly
// what a human does — so the deterministic engine stays untouched.

import { GRID, DIR_VEC, OPPOSITE, type Dir, type Vec, type GameState } from "./snake-engine";

const DIRS: Dir[] = ["U", "D", "L", "R"];

const key = (x: number, y: number) => y * GRID + x;
const inBounds = (v: Vec) => v.x >= 0 && v.y >= 0 && v.x < GRID && v.y < GRID;
const stepFrom = (v: Vec, d: Dir): Vec => ({ x: v.x + DIR_VEC[d].x, y: v.y + DIR_VEC[d].y });
const head = (state: GameState) => state.snake[0];

/** Cells the snake occupies next tick. The tail vacates, so it is fair game. */
function occupied(state: GameState): Set<number> {
  const blocked = new Set<number>();
  for (let i = 0; i < state.snake.length - 1; i++) {
    blocked.add(key(state.snake[i].x, state.snake[i].y));
  }
  return blocked;
}

/** Breadth-first search from the head to the food; returns the first move. */
function routeToFood(state: GameState, blocked: Set<number>): Dir | null {
  const head = state.snake[0];
  const seen = new Set<number>([key(head.x, head.y)]);
  const queue: { at: Vec; first: Dir }[] = [];

  for (const d of DIRS) {
    if (OPPOSITE[d] === state.dir) continue;
    const next = stepFrom(head, d);
    if (!inBounds(next) || blocked.has(key(next.x, next.y))) continue;
    seen.add(key(next.x, next.y));
    queue.push({ at: next, first: d });
  }

  while (queue.length) {
    const node = queue.shift()!;
    if (node.at.x === state.food.x && node.at.y === state.food.y) return node.first;
    for (const d of DIRS) {
      const next = stepFrom(node.at, d);
      const k = key(next.x, next.y);
      if (!inBounds(next) || blocked.has(k) || seen.has(k)) continue;
      seen.add(k);
      queue.push({ at: next, first: node.first });
    }
  }
  return null;
}

/** How many cells are reachable from here — used to avoid boxing ourselves in. */
function openSpace(from: Vec, blocked: Set<number>): number {
  const seen = new Set<number>([key(from.x, from.y)]);
  const stack = [from];
  let count = 0;
  while (stack.length && count < GRID * GRID) {
    const at = stack.pop()!;
    count++;
    for (const d of DIRS) {
      const next = stepFrom(at, d);
      const k = key(next.x, next.y);
      if (!inBounds(next) || blocked.has(k) || seen.has(k)) continue;
      seen.add(k);
      stack.push(next);
    }
  }
  return count;
}

/**
 * Pick a direction: head for the food when there is a route, otherwise take
 * whichever legal move leaves the most room to keep surviving.
 */
export function chooseDir(state: GameState): Dir {
  const blocked = occupied(state);
  const toFood = routeToFood(state, blocked);
  if (toFood) return toFood;

  let best: Dir = state.dir;
  let bestSpace = -1;
  for (const d of DIRS) {
    if (OPPOSITE[d] === state.dir) continue;
    const next = stepFrom(head(state), d);
    if (!inBounds(next) || blocked.has(key(next.x, next.y))) continue;
    const space = openSpace(next, blocked);
    if (space > bestSpace) {
      bestSpace = space;
      best = d;
    }
  }
  return best;
}
