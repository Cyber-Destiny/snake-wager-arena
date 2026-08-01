import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Shield, Trophy, Zap, Mic, Lock, Gavel, ArrowRight, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SnakeCanvas } from "@/components/snake-canvas";
import { BrandMark } from "@/components/brand-mark";
import { useReveal, useCountUp } from "@/hooks/use-reveal";
import { MATCH_SECONDS, GRID, TICK_MS } from "@/lib/snake-engine";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: "/home" });
  },
  head: () => ({
    meta: [
      { title: "Esnaked — Play Snake for real cash, head-to-head" },
      { name: "description", content: "Stake. Duel. Win. Server-authoritative replay, atomic wallet, transparent fees. 18+ only — play responsibly." },
      { property: "og:title", content: "Esnaked — Play Snake for real cash" },
      { property: "og:description", content: "PvP Snake with verified scoring. Sign up, pick a stake, win the pool." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const pageRef = useReveal<HTMLDivElement>();
  const [scrolled, setScrolled] = useState(false);

  // Affiliate attribution — unchanged behaviour, just relocated.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref");
      if (ref && /^[a-zA-Z0-9_]{2,40}$/.test(ref)) {
        document.cookie = `esnaked_ref=${encodeURIComponent(ref)}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`;
        localStorage.setItem("esnaked_ref", ref);
        fetch("/api/public/hooks/affiliate-click", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: ref, referer: document.referrer || undefined }),
        }).catch(() => {});
      }
    } catch {}
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div ref={pageRef} className="min-h-screen overflow-x-clip bg-background text-foreground">
      <Nav scrolled={scrolled} />
      <Hero />
      <Ticker />
      <Stats />
      <HowItWorks />
      <FairPlay />
      <Stakes />
      <FinalCta />
      <Footer />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function Nav({ scrolled }: { scrolled: boolean }) {
  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled ? "border-b border-border/70 bg-background/80 backdrop-blur-xl" : "border-b border-transparent"
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandMark className="size-9" />
          <span className="text-display text-lg font-black tracking-tight">Esnaked</span>
        </Link>
        <nav className="flex items-center gap-1.5 sm:gap-3">
          <a href="#fair" className="hidden px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:block">
            Fair play
          </a>
          <a href="#stakes" className="hidden px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:block">
            Stakes
          </a>
          <Link to="/auth" className="px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
            Sign in
          </Link>
          <Link
            to="/auth"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground shadow-glow-primary transition-transform duration-200 hover:scale-[1.03] active:scale-95"
          >
            Get started
          </Link>
        </nav>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */

function Hero() {
  return (
    <section className="grain relative overflow-hidden px-5 pb-20 pt-28 sm:pt-36">
      {/* Aurora field */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="animate-aurora absolute -left-[15%] top-[-18%] size-[46rem] rounded-full bg-primary/16 blur-[130px]" />
        <div
          className="animate-aurora absolute -right-[18%] top-[6%] size-[40rem] rounded-full bg-secondary/18 blur-[130px]"
          style={{ animationDelay: "-9s" }}
        />
        <div
          className="animate-aurora absolute bottom-[-24%] left-[26%] size-[34rem] rounded-full bg-naira/10 blur-[130px]"
          style={{ animationDelay: "-17s" }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_28%,var(--background)_88%)]" />
      </div>

      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[1.05fr_0.95fr]">
        <div>
          <span className="reveal inline-flex items-center gap-2 rounded-full border border-secondary/30 bg-secondary/10 px-3 py-1.5 text-mono text-[10px] uppercase tracking-[0.18em] text-secondary">
            <span className="animate-pulse-neon size-1.5 rounded-full bg-secondary" />
            Skill-based · 18+ · Provably fair
          </span>

          <h1 className="reveal text-display mt-6 text-[clamp(2.75rem,7vw,4.75rem)] font-black leading-[0.96] tracking-tight" style={{ "--d": "80ms" } as React.CSSProperties}>
            <span className="text-shimmer">Play Snake.</span>
            <br />
            <span className="text-primary">Win real cash.</span>
          </h1>

          <p className="reveal mt-6 max-w-xl text-[1.0625rem] leading-relaxed text-muted-foreground" style={{ "--d": "160ms" } as React.CSSProperties}>
            Stake ₦100–₦100,000 against a real opponent. You both play the{" "}
            <span className="text-foreground">exact same food sequence</span> for {MATCH_SECONDS} seconds. Higher score takes
            the pool — minus a flat 10% platform fee.
          </p>

          <div className="reveal mt-9 flex flex-wrap gap-3" style={{ "--d": "240ms" } as React.CSSProperties}>
            <Link
              to="/auth"
              className="group inline-flex items-center gap-2 rounded-xl bg-primary px-7 py-3.5 text-sm font-bold uppercase tracking-wider text-primary-foreground shadow-glow-primary transition-transform duration-200 hover:scale-[1.03] active:scale-95"
            >
              Create account
              <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
            <Link
              to="/auth"
              className="rounded-xl border border-border bg-muted/25 px-7 py-3.5 text-sm font-bold uppercase tracking-wider backdrop-blur transition-colors duration-200 hover:bg-muted/50"
            >
              Sign in
            </Link>
          </div>

          <ul className="reveal mt-8 flex flex-wrap gap-x-6 gap-y-2.5" style={{ "--d": "320ms" } as React.CSSProperties}>
            {["Server-verified scoring", "Instant Paystack payouts", "No house opponent"].map((t) => (
              <li key={t} className="flex items-center gap-2 text-sm text-muted-foreground">
                <Check className="size-3.5 text-primary" />
                {t}
              </li>
            ))}
          </ul>

          <p className="reveal mt-7 text-xs text-muted-foreground" style={{ "--d": "380ms" } as React.CSSProperties}>
            By signing up you agree to our{" "}
            <Link to="/terms" className="underline underline-offset-2 hover:text-foreground">Terms</Link> and{" "}
            <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground">Privacy</Link>.
          </p>
        </div>

        <LiveBoard />
      </div>
    </section>
  );
}

/** The real engine, autopiloted, rendered at display rate. Not a video. */
function LiveBoard() {
  const [score, setScore] = useState(0);

  return (
    <div className="reveal animate-float relative mx-auto w-full max-w-[440px]" style={{ "--d": "200ms" } as React.CSSProperties}>
      <div className="edge-glow relative overflow-hidden rounded-3xl border border-border/80 bg-card/70 p-3.5 shadow-2xl backdrop-blur-xl">
        <div className="mb-3 flex items-center justify-between px-1.5">
          <span className="flex items-center gap-2 text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            <span className="size-1.5 animate-pulse rounded-full bg-danger" />
            Live demo
          </span>
          <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            {GRID}×{GRID} · {TICK_MS}ms tick
          </span>
        </div>

        <div className="relative overflow-hidden rounded-2xl bg-[#05070a] ring-1 ring-inset ring-primary/12">
          <SnakeCanvas
            autopilot
            autoRestart
            seed={20260731}
            intensity={1}
            onTick={(s) => setScore(s.score)}
            className="block aspect-square w-full"
          />
          <div aria-hidden className="animate-scan pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
        </div>

        <div className="mt-3.5 grid grid-cols-3 items-center gap-2 px-1.5 pb-1">
          <div>
            <p className="text-mono text-[9px] uppercase tracking-widest text-muted-foreground">Score</p>
            <p className="text-display text-2xl font-black tabular-nums text-primary">{score}</p>
          </div>
          <div className="text-center">
            <p className="text-mono text-[9px] uppercase tracking-widest text-muted-foreground">Match</p>
            <p className="text-mono text-2xl font-bold">{MATCH_SECONDS}s</p>
          </div>
          <div className="text-right">
            <p className="text-mono text-[9px] uppercase tracking-widest text-muted-foreground">To winner</p>
            <p className="text-display text-2xl font-black text-naira">90%</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Product facts, not payout claims. Inventing "₦40,000 won by A***u 2m ago"
 * on a real-money site would be fabricated social proof — wire this to the
 * matches table when you want a genuine feed.
 */
const TICKER = [
  "Same seed for both players",
  "Server replays every input log",
  "90% of the pool to the winner",
  "Draws refund both stakes",
  "Row-locked wallet ledger",
  "Auto-refund if no one joins in 15 min",
  "Voice chat in every match",
  "Disputes reviewed against server replay",
];

function Ticker() {
  return (
    <div className="marquee-mask relative border-y border-border/60 bg-card/25 py-3.5">
      <div className="marquee-track gap-8">
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0 items-center gap-8 pr-8" aria-hidden={copy === 1}>
            {TICKER.map((t) => (
              <span key={t} className="flex items-center gap-2.5 whitespace-nowrap text-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                <span className="size-1 rounded-full bg-primary/70" />
                {t}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function Stat({ value, suffix = "", prefix = "", label, decimals = 0 }: { value: number; suffix?: string; prefix?: string; label: string; decimals?: number }) {
  const { ref, value: v } = useCountUp(value);
  return (
    <div className="reveal text-center">
      <p className="text-display text-[clamp(2rem,5vw,3rem)] font-black tabular-nums">
        <span className="text-primary">{prefix}</span>
        <span ref={ref}>{v.toFixed(decimals)}</span>
        <span className="text-primary">{suffix}</span>
      </p>
      <p className="mt-1.5 text-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
    </div>
  );
}

function Stats() {
  return (
    <section className="mx-auto grid max-w-5xl grid-cols-2 gap-y-10 px-5 py-20 md:grid-cols-4">
      <Stat value={MATCH_SECONDS} suffix="s" label="Per match" />
      <Stat value={90} suffix="%" label="To the winner" />
      <Stat value={100} prefix="₦" label="Minimum stake" />
      <Stat value={100} suffix="%" label="Scores verified" />
    </section>
  );
}

/* -------------------------------------------------------------------------- */

const STEPS = [
  { n: "01", title: "Fund your wallet", body: "Top up with Paystack. Balances are held in a row-locked Postgres ledger — no double-spend, no race conditions." },
  { n: "02", title: "Set your stake", body: "Host a duel from ₦100 to ₦100,000, or join one with a code. Nobody joins in 15 minutes? Auto-refunded." },
  { n: "03", title: "Play the same board", body: `Both players get an identical food sequence for ${MATCH_SECONDS} seconds. Pure execution — no luck, no house edge.` },
  { n: "04", title: "Get paid", body: "Your input log is replayed server-side. Higher verified score takes 90% of the pool, straight back to your wallet." },
];

function HowItWorks() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <div className="reveal mx-auto max-w-2xl text-center">
        <p className="text-mono text-[10px] uppercase tracking-[0.2em] text-secondary">How it works</p>
        <h2 className="text-display mt-3 text-[clamp(1.9rem,4.5vw,2.9rem)] font-black leading-tight">
          Four steps from signup to payout.
        </h2>
      </div>

      <div className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <div
            key={s.n}
            className="reveal group relative overflow-hidden rounded-2xl border border-border bg-card/50 p-6 transition-colors duration-300 hover:border-primary/40"
            style={{ "--d": `${i * 90}ms` } as React.CSSProperties}
          >
            <div className="absolute -right-3 -top-4 text-display text-7xl font-black text-primary/[0.07] transition-colors duration-300 group-hover:text-primary/[0.13]">
              {s.n}
            </div>
            <p className="text-mono text-[10px] uppercase tracking-widest text-primary">Step {s.n}</p>
            <h3 className="text-display mt-3 text-lg font-bold">{s.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

const FEATURES = [
  { icon: Shield, title: "Server-verified scores", body: "Every match is replayed on the server from your input log. No client-side trust." },
  { icon: Zap, title: "Instant matchmaking", body: "Host a duel or join with a code. Refunded automatically if no one joins in 15 minutes." },
  { icon: Trophy, title: "Transparent payouts", body: "Winner takes 90% of the pool; 10% platform fee. Draws refund both sides." },
  { icon: Mic, title: "Voice chat in-match", body: "Smack-talk your opponent in real time. Mute anytime." },
  { icon: Lock, title: "Atomic wallet", body: "Money moves are row-locked in Postgres. No double-spend, no race conditions." },
  { icon: Gavel, title: "Disputes panel", body: "Flag a result with evidence. Admins review the server replay before deciding." },
];

const FAIR = [
  { k: "Same seed", v: "Both players get an identical food sequence derived from the match's secret seed." },
  { k: "Same engine", v: "Your browser and our server run the exact same Snake engine, tick for tick." },
  { k: "Server is authoritative", v: "Your input log is replayed on our side — the score that counts is the verified one." },
  { k: "Tie-breakers", v: "Equal scores fall to the longer-surviving player. True ties refund both stakes." },
];

function FairPlay() {
  return (
    <section id="fair" className="relative mx-auto max-w-6xl px-5 py-20">
      <div className="reveal mx-auto max-w-2xl text-center">
        <p className="text-mono text-[10px] uppercase tracking-[0.2em] text-secondary">Why it's fair</p>
        <h2 className="text-display mt-3 text-[clamp(1.9rem,4.5vw,2.9rem)] font-black leading-tight">
          You can't beat the board. Only the player.
        </h2>
        <p className="mt-4 text-muted-foreground">
          There is no house opponent and no random advantage. Two players, one identical board, one verified winner.
        </p>
      </div>

      <div className="mt-14 grid gap-4 lg:grid-cols-3">
        {FEATURES.map((f, i) => (
          <div
            key={f.title}
            className="reveal group rounded-2xl border border-border bg-card/50 p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary/40"
            style={{ "--d": `${i * 70}ms` } as React.CSSProperties}
          >
            <span className="inline-grid size-11 place-items-center rounded-xl bg-primary/10 ring-1 ring-primary/25 transition-colors duration-300 group-hover:bg-primary/18">
              <f.icon className="size-5 text-primary" />
            </span>
            <h3 className="text-display mt-4 text-lg font-bold">{f.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
          </div>
        ))}
      </div>

      <div className="edge-glow reveal mt-4 overflow-hidden rounded-3xl border border-primary/25 bg-card/60 p-7 sm:p-10">
        <h3 className="text-display text-xl font-black sm:text-2xl">How fair play works</h3>
        <ol className="mt-7 grid gap-6 sm:grid-cols-2">
          {FAIR.map((f, i) => (
            <li key={f.k} className="flex gap-4">
              <span className="text-mono mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-primary/12 text-[11px] font-bold text-primary ring-1 ring-primary/25">
                {i + 1}
              </span>
              <div>
                <p className="text-display font-bold">{f.k}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{f.v}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

const TIERS = [
  { name: "Casual", stake: "₦100 – ₦1,000", pool: "up to ₦1,800", note: "Learn the board. Low risk." },
  { name: "Contender", stake: "₦1,000 – ₦10,000", pool: "up to ₦18,000", note: "The main arena.", featured: true },
  { name: "High roller", stake: "₦10,000 – ₦100,000", pool: "up to ₦180,000", note: "Verified accounts only." },
];

function Stakes() {
  return (
    <section id="stakes" className="mx-auto max-w-6xl px-5 py-20">
      <div className="reveal mx-auto max-w-2xl text-center">
        <p className="text-mono text-[10px] uppercase tracking-[0.2em] text-secondary">Stakes</p>
        <h2 className="text-display mt-3 text-[clamp(1.9rem,4.5vw,2.9rem)] font-black leading-tight">Pick your weight class.</h2>
        <p className="mt-4 text-muted-foreground">
          Both players stake the same amount. The pool is the two stakes combined, less the 10% platform fee.
        </p>
      </div>

      <div className="mt-14 grid gap-4 md:grid-cols-3">
        {TIERS.map((t, i) => (
          <div
            key={t.name}
            className={`reveal relative rounded-2xl border p-7 transition-transform duration-300 hover:-translate-y-1 ${
              t.featured ? "edge-glow border-primary/40 bg-card" : "border-border bg-card/50"
            }`}
            style={{ "--d": `${i * 90}ms` } as React.CSSProperties}
          >
            {t.featured && (
              <span className="absolute -top-2.5 left-7 rounded-full bg-primary px-2.5 py-0.5 text-mono text-[9px] font-bold uppercase tracking-widest text-primary-foreground">
                Most played
              </span>
            )}
            <h3 className="text-display text-lg font-bold">{t.name}</h3>
            <p className="text-display mt-3 text-2xl font-black text-primary">{t.stake}</p>
            <p className="mt-1 text-mono text-[11px] uppercase tracking-widest text-naira">Pool {t.pool}</p>
            <p className="mt-4 text-sm text-muted-foreground">{t.note}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

function FinalCta() {
  return (
    <section className="grain relative overflow-hidden px-5 py-24">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="animate-glow-breathe absolute left-1/2 top-1/2 size-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/12 blur-[120px]" />
      </div>
      <div className="reveal mx-auto max-w-2xl text-center">
        <h2 className="text-display text-[clamp(2.1rem,5.5vw,3.4rem)] font-black leading-[1.02]">
          Your move.
        </h2>
        <p className="mx-auto mt-5 max-w-md text-muted-foreground">
          Create an account, fund your wallet, and host your first duel in under two minutes.
        </p>
        <Link
          to="/auth"
          className="group mt-9 inline-flex items-center gap-2 rounded-xl bg-primary px-9 py-4 text-sm font-bold uppercase tracking-wider text-primary-foreground shadow-glow-primary transition-transform duration-200 hover:scale-[1.03] active:scale-95"
        >
          Create account
          <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
        </Link>
        <p className="mt-5 text-xs text-muted-foreground">18+ only · Play responsibly · Skill-based wagering</p>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border bg-card/30 px-5 py-12">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark className="size-8" />
            <span className="text-display font-black">Esnaked</span>
          </Link>
          <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <Link to="/terms" className="transition-colors hover:text-foreground">Terms of Service</Link>
            <Link to="/privacy" className="transition-colors hover:text-foreground">Privacy Policy</Link>
            <Link to="/responsible-gaming" className="transition-colors hover:text-foreground">Responsible Gaming</Link>
          </nav>
        </div>
        <p className="mt-8 border-t border-border/60 pt-6 text-center text-xs leading-relaxed text-muted-foreground">
          © Esnaked. 18+ only. Play responsibly. Skill-based wagering, not a game of chance.
          <br className="sm:hidden" />{" "}
          Gambling can be addictive — never stake more than you can afford to lose.
        </p>
      </div>
    </footer>
  );
}
