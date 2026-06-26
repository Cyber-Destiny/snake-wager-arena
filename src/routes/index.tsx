import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { Shield, Trophy, Zap, Mic, Lock, Gavel } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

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
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <div className="text-display text-2xl font-black">🐍 Esnaked</div>
        <nav className="flex items-center gap-3 text-sm">
          <Link to="/auth" className="text-muted-foreground hover:text-foreground">Sign in</Link>
          <Link to="/auth" className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground">Get started</Link>
        </nav>
      </header>

      <section className="mx-auto max-w-5xl px-5 pb-16 pt-10 text-center">
        <span className="inline-block rounded-full border border-secondary/30 bg-secondary/15 px-3 py-1 text-mono text-[10px] uppercase tracking-widest text-secondary">
          Skill-based · 18+ · Provably fair
        </span>
        <h1 className="mt-4 text-display text-5xl font-black leading-[1.05] md:text-6xl">
          Play Snake. <span className="text-primary">Win real cash.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground">
          Stake ₦100–₦100,000. Both players play the exact same food sequence. The higher score wins the pool — minus a 10% platform fee.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/auth" className="rounded-xl bg-primary px-6 py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground">
            Create account
          </Link>
          <Link to="/auth" className="rounded-xl border border-border bg-muted/30 px-6 py-3 text-sm font-bold uppercase tracking-wider">
            Sign in
          </Link>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">
          By signing up you agree to our <Link to="/terms" className="underline">Terms</Link> and <Link to="/privacy" className="underline">Privacy</Link>.
        </p>
      </section>

      <section className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-5 pb-16 md:grid-cols-3">
        <Card icon={Shield} title="Server-verified scores">Every match is replayed on the server from your input log. No client-side trust.</Card>
        <Card icon={Zap} title="Instant matchmaking">Host a duel or join with a code. Refunded automatically if no one joins in 15 minutes.</Card>
        <Card icon={Trophy} title="Transparent payouts">Winner takes 90% of the pool; 10% platform fee. Draws refund both sides.</Card>
        <Card icon={Mic} title="Voice chat in-match">Smack-talk your opponent in real-time. Mute anytime.</Card>
        <Card icon={Lock} title="Atomic wallet">Money moves are row-locked in Postgres. No double-spend, no race conditions.</Card>
        <Card icon={Gavel} title="Disputes panel">Flag a result with evidence. Admins review server replay before deciding.</Card>
      </section>

      <section className="mx-auto max-w-5xl px-5 pb-20">
        <div className="rounded-2xl border border-primary/30 bg-card p-6">
          <h2 className="text-display text-2xl font-black">How fair play works</h2>
          <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
            <li><span className="text-foreground font-bold">1. Same seed.</span> Both players get an identical food sequence derived from the match's secret seed.</li>
            <li><span className="text-foreground font-bold">2. Same engine.</span> Your browser and our server run the exact same Snake engine, tick-for-tick.</li>
            <li><span className="text-foreground font-bold">3. Server is authoritative.</span> Your input log is replayed on the server — the score that counts is the verified one.</li>
            <li><span className="text-foreground font-bold">4. Tie-breakers.</span> Equal scores fall to the longer-survival player. True ties refund both stakes.</li>
          </ol>
        </div>
      </section>

      <footer className="border-t border-border bg-card/40 py-8 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-5xl flex-wrap justify-center gap-4 px-5">
          <Link to="/terms" className="underline">Terms of Service</Link>
          <Link to="/privacy" className="underline">Privacy Policy</Link>
          <Link to="/responsible-gaming" className="underline">Responsible Gaming</Link>
        </div>
        <p className="mt-3">© Esnaked. 18+ only. Play responsibly. Skill-based wagering, not a game of chance.</p>
      </footer>
    </div>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof Shield; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <Icon className="size-5 text-primary" />
      <h3 className="mt-3 text-display text-lg font-bold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
