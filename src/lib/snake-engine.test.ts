import { describe, it, expect } from "vitest";
import {
  replay,
  seedFromString,
  createGame,
  validateInputShape,
  GRID,
  TICK_MS,
  MATCH_SECONDS,
  TOTAL_TICKS,
  type Input,
} from "./snake-engine";

// These tests exist because this engine decides who gets paid.
//
// The server replays each player's input log through it and the resulting score
// settles the wager. That makes any behavioural change to the engine a change to
// match outcomes — including matches already in flight, whose inputs were
// recorded under the old behaviour and will be re-scored under the new one.
//
// So the values below are deliberately hard-coded rather than derived. They were
// captured from the engine as it shipped. If a change makes one of them fail,
// that is the point: the failure is asking whether you meant to alter payouts,
// not telling you to update the number.

const CASES: Record<string, Input[]> = {
  empty: [],
  singleRight: [{ t: 0, d: "R" }],
  square: [
    { t: 0, d: "R" },
    { t: 5, d: "D" },
    { t: 10, d: "L" },
    { t: 15, d: "U" },
  ],
  zigzag: Array.from({ length: 40 }, (_, i) => ({
    t: i * 3,
    d: (["R", "D", "L", "U"] as const)[i % 4],
  })),
  // Head starts at (5,10); for seed "match-alpha" the first food is (18,2).
  // Eight ticks up then right along row 2 lands on it.
  eatsFood: [
    { t: 0, d: "U" },
    { t: 8, d: "R" },
  ],
  survives: Array.from({ length: 60 }, (_, i) => ({
    t: 2 + i * 4,
    d: (["D", "L", "U", "R"] as const)[i % 4],
  })),
};

const GOLDEN = {
  "match-alpha": {
    empty: { score: 0, ticks: 14, alive: false },
    singleRight: { score: 0, ticks: 14, alive: false },
    square: { score: 0, ticks: 30, alive: false },
    zigzag: { score: 0, ticks: 130, alive: false },
    eatsFood: { score: 10, ticks: 22, alive: false },
    survives: { score: 0, ticks: 254, alive: false },
  },
  "match-beta": {
    empty: { score: 0, ticks: 14, alive: false },
    singleRight: { score: 0, ticks: 14, alive: false },
    square: { score: 0, ticks: 30, alive: false },
    zigzag: { score: 0, ticks: 130, alive: false },
    eatsFood: { score: 0, ticks: 22, alive: false },
    survives: { score: 0, ticks: 254, alive: false },
  },
} as const;

describe("engine constants", () => {
  // Timing and geometry are baked into every recorded input log. Changing any of
  // these silently re-interprets logs captured under the old values.
  it("are unchanged", () => {
    expect(GRID).toBe(20);
    expect(TICK_MS).toBe(130);
    expect(MATCH_SECONDS).toBe(90);
    expect(TOTAL_TICKS).toBe(692);
  });

  it("derives TOTAL_TICKS from the match length", () => {
    expect(TOTAL_TICKS).toBe(Math.floor((MATCH_SECONDS * 1000) / TICK_MS));
  });
});

describe("seedFromString", () => {
  // The seed is derived from the stored server_seed string, so this hash is part
  // of the replay contract just as much as the RNG is.
  it("is stable for known inputs", () => {
    expect(seedFromString("match-alpha")).toBe(2894356935);
    expect(seedFromString("match-beta")).toBe(1451761811);
    expect(seedFromString("0")).toBe(890022063);
  });

  it("returns an unsigned 32-bit integer", () => {
    for (const s of ["", "a", "a longer seed string", "🙂"]) {
      const h = seedFromString(s);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(0xffffffff);
    }
  });

  it("separates similar strings", () => {
    expect(seedFromString("seed-1")).not.toBe(seedFromString("seed-2"));
  });
});

describe("replay produces the recorded results", () => {
  for (const [seedStr, expected] of Object.entries(GOLDEN)) {
    for (const [name, want] of Object.entries(expected)) {
      it(`${seedStr} / ${name}`, () => {
        expect(replay(seedFromString(seedStr), CASES[name])).toEqual(want);
      });
    }
  }
});

describe("determinism", () => {
  it("returns an identical result across many replays", () => {
    const seed = seedFromString("match-alpha");
    const first = replay(seed, CASES.zigzag);
    for (let i = 0; i < 200; i++) {
      expect(replay(seed, CASES.zigzag)).toEqual(first);
    }
  });

  it("does not mutate the caller's input array", () => {
    const inputs = structuredClone(CASES.square);
    const before = JSON.stringify(inputs);
    replay(seedFromString("match-alpha"), inputs);
    expect(JSON.stringify(inputs)).toBe(before);
  });

  it("is unaffected by replay order of different seeds", () => {
    const a = seedFromString("match-alpha");
    const b = seedFromString("match-beta");
    const aFirst = [replay(a, CASES.eatsFood), replay(b, CASES.eatsFood)];
    const bFirst = [replay(b, CASES.eatsFood), replay(a, CASES.eatsFood)];
    expect(aFirst[0]).toEqual(bFirst[1]);
    expect(aFirst[1]).toEqual(bFirst[0]);
  });
});

describe("the seed actually drives the game", () => {
  it("places food differently for different seeds", () => {
    // Same inputs, different seed: one eats, the other does not. If this ever
    // passes trivially, food placement has stopped depending on the seed and
    // the server seed no longer protects against a predictable board.
    expect(replay(seedFromString("match-alpha"), CASES.eatsFood).score).toBe(10);
    expect(replay(seedFromString("match-beta"), CASES.eatsFood).score).toBe(0);
  });

  it("starts from a known board", () => {
    const g = createGame(seedFromString("match-alpha"));
    expect(g.state.score).toBe(0);
    expect(g.state.tick).toBe(0);
    expect(g.state.alive).toBe(true);
    expect(g.state.food).toEqual({ x: 18, y: 2 });
    expect(g.state.snake[0]).toEqual({ x: 5, y: 10 });
  });
});

describe("replay bounds", () => {
  it("never runs past TOTAL_TICKS", () => {
    // A player who survives the whole match must stop exactly at the limit.
    const inputs: Input[] = Array.from({ length: 300 }, (_, i) => ({
      t: i * 2,
      d: (["U", "R", "D", "L"] as const)[i % 4],
    }));
    const r = replay(seedFromString("match-alpha"), inputs);
    expect(r.ticks).toBeLessThanOrEqual(TOTAL_TICKS);
  });

  it("ignores trailing inputs once the snake is dead", () => {
    const seed = seedFromString("match-alpha");
    const short = replay(seed, CASES.empty);
    const padded = replay(seed, [
      ...CASES.empty,
      ...Array.from({ length: 50 }, (_, i) => ({
        t: 100 + i,
        d: "U" as const,
      })),
    ]);
    expect(padded).toEqual(short);
  });
});

describe("validateInputShape", () => {
  it("accepts well-formed logs", () => {
    expect(validateInputShape([])).toBe(true);
    expect(validateInputShape(CASES.square)).toBe(true);
    expect(validateInputShape(CASES.zigzag)).toBe(true);
    // Several inputs on the same tick are legal; only going backwards is not.
    expect(validateInputShape([{ t: 3, d: "U" }, { t: 3, d: "R" }])).toBe(true);
  });

  it("rejects anything that is not an array of inputs", () => {
    for (const bad of [null, undefined, {}, "x", 5, [null], [{}], [{ t: 0 }]]) {
      expect(validateInputShape(bad)).toBe(false);
    }
  });

  it("rejects ticks that are out of range or out of order", () => {
    expect(validateInputShape([{ t: -1, d: "U" }])).toBe(false);
    expect(validateInputShape([{ t: TOTAL_TICKS, d: "U" }])).toBe(false);
    expect(validateInputShape([{ t: 1.5, d: "U" }])).toBe(false);
    expect(validateInputShape([{ t: 5, d: "U" }, { t: 4, d: "U" }])).toBe(false);
  });

  it("rejects unknown directions", () => {
    expect(validateInputShape([{ t: 0, d: "X" }])).toBe(false);
    expect(validateInputShape([{ t: 0, d: "u" }])).toBe(false);
  });

  it("rejects logs longer than a match could produce", () => {
    const tooMany = Array.from({ length: TOTAL_TICKS + 5 }, () => ({ t: 0, d: "U" as const }));
    expect(validateInputShape(tooMany)).toBe(false);
  });
});
