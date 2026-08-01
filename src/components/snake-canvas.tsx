// Canvas renderer for the Snake engine.
//
// The engine is the anti-cheat basis: the server replays a player's input log
// through the exact same code and that verified score is what pays out. So the
// simulation here is left completely alone — still one discrete step every
// TICK_MS, still the same RNG. Smoothness comes from decoupling *rendering*
// from *simulation*: we run a rAF loop at display rate and interpolate segment
// positions between the previous and current tick. Determinism is untouched.
//
// Target device is a cheap Android phone, so the renderer self-tunes: it starts
// at a tier picked from device hints, watches its own frame time, and drops
// effects before it drops frames. Nothing here allocates per-frame.

import { useEffect, useRef } from "react";
import { GRID, TICK_MS, createGame, type Dir, type GameState, type Vec } from "@/lib/snake-engine";
import { chooseDir } from "@/lib/snake-autopilot";

type Game = ReturnType<typeof createGame>;

const GREEN = [50, 255, 126] as const;
const GOLD = [250, 204, 21] as const;

const rgba = (c: readonly [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; on: boolean };

/** Effect budget. `lite` is the floor: no shadowBlur, no particles, DPR 1. */
type Tier = "high" | "mid" | "lite";

const TIERS: Record<Tier, { dpr: number; glow: boolean; particles: number; grain: boolean }> = {
  high: { dpr: 2, glow: true, particles: 16, grain: true },
  mid: { dpr: 1.5, glow: true, particles: 8, grain: false },
  lite: { dpr: 1, glow: false, particles: 0, grain: false },
};

/**
 * Opening guess only — the frame-time loop corrects it within a few seconds.
 * Both signals have to look weak before we start in `lite`, since plenty of
 * capable laptops and mid-range phones report just 4 cores.
 */
function initialTier(): Tier {
  if (typeof navigator === "undefined") return "mid";
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  if (cores <= 4 && mem <= 4) return "lite";
  if (cores <= 6 || mem <= 6) return "mid";
  return "high";
}

export type SnakeCanvasProps = {
  /** Supply a game to drive it externally (live match). Omit for a self-running demo. */
  game?: Game;
  /** Let the cosmetic autopilot play. Used by the marketing hero. */
  autopilot?: boolean;
  /** Restart with a fresh seed a moment after dying. Demo only. */
  autoRestart?: boolean;
  /** Pause the tick loop without unmounting. */
  running?: boolean;
  /** Seed for the self-managed game. Ignored when `game` is supplied. */
  seed?: number;
  /** Called after each simulation step, for score/HUD wiring. */
  onTick?: (state: GameState) => void;
  /** Scales bloom and particle density. 1 = full, lower for background use. */
  intensity?: number;
  showGrid?: boolean;
  className?: string;
};

export function SnakeCanvas({
  game: externalGame,
  autopilot = false,
  autoRestart = false,
  running = true,
  seed = 1,
  onTick,
  intensity = 1,
  showGrid = true,
  className,
}: SnakeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(externalGame ?? null);
  const rafRef = useRef<number | null>(null);

  // Latest props without restarting the loop on every render.
  const propsRef = useRef({ autopilot, autoRestart, running, onTick, intensity, showGrid });
  propsRef.current = { autopilot, autoRestart, running, onTick, intensity, showGrid };

  useEffect(() => {
    if (externalGame) gameRef.current = externalGame;
    else if (!gameRef.current) gameRef.current = createGame(seed);
  }, [externalGame, seed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let tier: Tier = reduceMotion ? "lite" : initialTier();
    let budget = TIERS[tier];

    // --- sizing -------------------------------------------------------------
    let cssSize = 0;
    let cell = 0;
    const gridLayer = document.createElement("canvas");
    const gridCtx = gridLayer.getContext("2d");

    /** 400 arc() calls per frame is real money on a budget GPU — bake it once. */
    const bakeGrid = (dpr: number) => {
      if (!gridCtx) return;
      gridLayer.width = Math.max(1, Math.round(cssSize * dpr));
      gridLayer.height = gridLayer.width;
      gridCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gridCtx.clearRect(0, 0, cssSize, cssSize);
      gridCtx.fillStyle = rgba(GREEN, 0.09 * propsRef.current.intensity);
      const r = Math.max(0.7, cell * 0.045);
      for (let y = 0; y < GRID; y++) {
        for (let x = 0; x < GRID; x++) {
          gridCtx.beginPath();
          gridCtx.arc((x + 0.5) * cell, (y + 0.5) * cell, r, 0, Math.PI * 2);
          gridCtx.fill();
        }
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, budget.dpr);
      const rect = canvas.getBoundingClientRect();
      cssSize = Math.max(rect.width, 1);
      canvas.width = Math.round(cssSize * dpr);
      canvas.height = Math.round(cssSize * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = cssSize / GRID;
      bakeGrid(dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // --- state --------------------------------------------------------------
    let prevSnake: Vec[] = gameRef.current?.state.snake ?? [];
    let acc = 0;
    let last = performance.now();
    let deadAt: number | null = null;
    let flash = 0;

    // Fixed-size particle pool: no allocation, no GC pauses mid-match.
    const POOL = 24;
    const particles: Particle[] = Array.from({ length: POOL }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, on: false }));

    const spawnBurst = (cx: number, cy: number) => {
      const n = Math.round(budget.particles * propsRef.current.intensity);
      if (!n) return;
      let spawned = 0;
      for (let i = 0; i < POOL && spawned < n; i++) {
        const p = particles[i];
        if (p.on) continue;
        const a = (Math.PI * 2 * spawned) / n + Math.random() * 0.4;
        const sp = 0.4 + Math.random() * 1.5;
        p.x = cx; p.y = cy;
        p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
        p.life = 0; p.max = 380 + Math.random() * 260; p.on = true;
        spawned++;
      }
    };

    // --- adaptive quality ---------------------------------------------------
    const startedAt = performance.now();
    let windowStart = startedAt;
    let windowFrames = 0;
    let goodWindows = 0;

    const retune = (now: number) => {
      // Ignore the first stretch: hydration and asset decode tank frame times
      // on every device, and judging quality there downgrades good phones.
      if (now - startedAt < 1800) {
        windowStart = now;
        windowFrames = 0;
        return;
      }
      windowFrames++;
      const elapsed = now - windowStart;
      if (elapsed < 1000) return;
      const fps = (windowFrames * 1000) / elapsed;
      windowFrames = 0;
      windowStart = now;

      if (fps < 45 && tier !== "lite") {
        tier = tier === "high" ? "mid" : "lite";
        budget = TIERS[tier];
        goodWindows = 0;
        resize();
      } else if (fps > 56 && tier !== "high" && !reduceMotion) {
        // Only climb back after sustained headroom, so we don't oscillate.
        if (++goodWindows >= 4) {
          tier = tier === "lite" ? "mid" : "high";
          budget = TIERS[tier];
          goodWindows = 0;
          resize();
        }
      } else {
        goodWindows = 0;
      }
    };

    // --- simulation ---------------------------------------------------------
    const doTick = () => {
      const g = gameRef.current;
      if (!g) return;

      if (!g.state.alive) {
        if (deadAt === null) {
          deadAt = performance.now();
          flash = 1;
        }
        if (propsRef.current.autoRestart && performance.now() - deadAt > 1100) {
          const fresh = createGame((Math.random() * 0xffffffff) >>> 0);
          gameRef.current = fresh;
          prevSnake = fresh.state.snake;
          deadAt = null;
        }
        return;
      }

      if (propsRef.current.autopilot) g.setDir(chooseDir(g.state));

      // `step()` assigns brand-new arrays/objects, so holding the old
      // references is a safe zero-copy snapshot for interpolation.
      prevSnake = g.state.snake;
      const foodBefore = g.state.food;
      g.step();
      if (g.state.food !== foodBefore && g.state.alive) {
        spawnBurst((foodBefore.x + 0.5) * cell, (foodBefore.y + 0.5) * cell);
      }
      propsRef.current.onTick?.(g.state);
    };

    // --- render -------------------------------------------------------------
    const draw = (a: number, dt: number) => {
      const g = gameRef.current;
      if (!g) return;
      const I = propsRef.current.intensity;
      const s = g.state;

      ctx.clearRect(0, 0, cssSize, cssSize);

      let shake = 0;
      if (deadAt !== null && budget.glow) {
        shake = Math.max(0, 1 - (performance.now() - deadAt) / 320) * 6 * I;
      }
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

      if (propsRef.current.showGrid && gridLayer.width) {
        ctx.drawImage(gridLayer, 0, 0, cssSize, cssSize);
      }

      // Food.
      const pulse = reduceMotion ? 1 : 0.82 + Math.sin(performance.now() / 260) * 0.18;
      const fx = (s.food.x + 0.5) * cell;
      const fy = (s.food.y + 0.5) * cell;
      if (budget.glow) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const halo = ctx.createRadialGradient(fx, fy, 0, fx, fy, cell * 1.9 * pulse);
        halo.addColorStop(0, rgba(GOLD, 0.5 * I));
        halo.addColorStop(1, rgba(GOLD, 0));
        ctx.fillStyle = halo;
        ctx.fillRect(fx - cell * 2, fy - cell * 2, cell * 4, cell * 4);
        ctx.restore();
      }
      ctx.fillStyle = rgba(GOLD, 1);
      ctx.beginPath();
      ctx.arc(fx, fy, cell * 0.3 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Snake: interpolated polyline, tapered head-to-tail.
      const n = s.snake.length;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (budget.glow && n > 1) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = rgba(GREEN, 0.16 * I);
        ctx.shadowColor = rgba(GREEN, 0.9);
        ctx.shadowBlur = 22 * I;
        ctx.lineWidth = cell * 0.9;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const c = s.snake[i];
          const p = prevSnake[i] ?? prevSnake[prevSnake.length - 1] ?? c;
          const x = (p.x + (c.x - p.x) * a + 0.5) * cell;
          const y = (p.y + (c.y - p.y) * a + 0.5) * cell;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      let hx = 0;
      let hy = 0;
      for (let i = 0; i < n; i++) {
        const c = s.snake[i];
        const p = prevSnake[i] ?? prevSnake[prevSnake.length - 1] ?? c;
        const x = (p.x + (c.x - p.x) * a + 0.5) * cell;
        const y = (p.y + (c.y - p.y) * a + 0.5) * cell;
        if (i === 0) {
          hx = x;
          hy = y;
          continue;
        }
        const cPrev = s.snake[i - 1];
        const pPrev = prevSnake[i - 1] ?? cPrev;
        const px = (pPrev.x + (cPrev.x - pPrev.x) * a + 0.5) * cell;
        const py = (pPrev.y + (cPrev.y - pPrev.y) * a + 0.5) * cell;
        const t = i / Math.max(1, n - 1);
        ctx.strokeStyle = `rgba(${(120 - 70 * t) | 0},255,${(160 - 40 * t) | 0},${0.95 - t * 0.35})`;
        ctx.lineWidth = cell * (0.78 - t * 0.4);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      // Head.
      if (n > 0) {
        if (budget.glow) {
          ctx.save();
          ctx.shadowColor = rgba(GREEN, 1);
          ctx.shadowBlur = 18 * I;
        }
        ctx.fillStyle = "#eafff2";
        ctx.beginPath();
        ctx.arc(hx, hy, cell * 0.4, 0, Math.PI * 2);
        ctx.fill();
        if (budget.glow) ctx.restore();

        const dv: Record<Dir, [number, number]> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
        const [dx, dy] = dv[s.dir];
        const ox = -dy * cell * 0.15;
        const oy = dx * cell * 0.15;
        ctx.fillStyle = "#04140b";
        for (const sgn of [1, -1]) {
          ctx.beginPath();
          ctx.arc(hx + dx * cell * 0.12 + ox * sgn, hy + dy * cell * 0.12 + oy * sgn, cell * 0.075, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Particles.
      if (budget.particles) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < POOL; i++) {
          const p = particles[i];
          if (!p.on) continue;
          p.life += dt;
          if (p.life >= p.max) {
            p.on = false;
            continue;
          }
          p.x += p.vx * (dt / 16);
          p.y += p.vy * (dt / 16);
          p.vx *= 0.97;
          p.vy *= 0.97;
          const k = 1 - p.life / p.max;
          ctx.fillStyle = rgba(GOLD, k * 0.85);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, cell * 0.09 * k), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (flash > 0) {
        ctx.fillStyle = `rgba(255,64,64,${flash * 0.22})`;
        ctx.fillRect(0, 0, cssSize, cssSize);
        flash = Math.max(0, flash - dt / 300);
      }

      ctx.restore();
    };

    const frame = (now: number) => {
      const dt = Math.min(now - last, 250); // clamp after tab-away
      last = now;
      retune(now);

      if (propsRef.current.running) {
        acc += dt;
        let guard = 0;
        while (acc >= TICK_MS && guard++ < 5) {
          doTick();
          acc -= TICK_MS;
        }
      }
      draw(propsRef.current.running ? acc / TICK_MS : 0, dt);
      rafRef.current = requestAnimationFrame(frame);
    };
    rafRef.current = requestAnimationFrame(frame);

    // Don't burn battery simulating a match nobody is looking at.
    const onVisibility = () => {
      if (document.hidden) {
        last = performance.now();
        acc = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      document.removeEventListener("visibilitychange", onVisibility);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
