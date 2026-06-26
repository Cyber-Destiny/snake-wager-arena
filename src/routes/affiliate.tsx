import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { TrendingUp, Users, Coins, Share2, ArrowRight, Shield } from "lucide-react";

export const Route = createFileRoute("/affiliate")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Affiliate Program — Esnaked" },
      { name: "description", content: "Earn 20% of platform revenue from every player you refer. Real-time stats, monthly payouts." },
      { property: "og:title", content: "Earn with Esnaked — Affiliate Program" },
      { property: "og:description", content: "20% revenue share on every referred player. Built for creators, streamers and TikTokers." },
    ],
  }),
  component: AffiliateLanding,
});

function AffiliateLanding() {
  // Capture ?ref=CODE on page load (covers /affiliate?ref=…) so creators can share this page.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref");
      if (ref) {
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
        <Link to="/" className="text-display text-2xl font-black">🐍 Esnaked</Link>
        <nav className="flex items-center gap-3 text-sm">
          <Link to="/auth" className="text-muted-foreground hover:text-foreground">Sign in</Link>
          <Link to="/affiliate/dashboard" className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground">
            Become an affiliate
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-5xl px-5 pb-12 pt-6 text-center">
        <span className="inline-block rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-mono text-[10px] uppercase tracking-widest text-primary">
          Creator Program · 20% revenue share
        </span>
        <h1 className="mt-4 text-display text-5xl font-black leading-[1.05] md:text-6xl">
          Earn cash for every <span className="text-primary">player you bring</span>.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground">
          Get 20% of all platform revenue from your referred players — forever.
          Real-time dashboard, monthly payouts to any Nigerian bank.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/affiliate/dashboard" className="rounded-xl bg-primary px-6 py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground">
            Apply now
          </Link>
          <Link to="/auth" className="rounded-xl border border-border bg-muted/30 px-6 py-3 text-sm font-bold uppercase tracking-wider">
            Sign in
          </Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-5 pb-12 md:grid-cols-3">
        <Card icon={Coins} title="20% revenue share">
          Earn 20% of every naira Esnaked makes from your referred players. Lifetime, no cap.
        </Card>
        <Card icon={TrendingUp} title="Live dashboard">
          Track clicks, signups, deposits, wagers and commissions in real time.
        </Card>
        <Card icon={Share2} title="One link, one code">
          Custom referral code. Share anywhere — TikTok, IG, YouTube, WhatsApp groups.
        </Card>
        <Card icon={Users} title="No cap on referrals">
          Bring 5 friends or 5,000. Every player you bring keeps earning for you.
        </Card>
        <Card icon={Shield} title="Transparent & fair">
          Commission is based on Esnaked's 10% platform fee — never your players' stakes.
        </Card>
        <Card icon={ArrowRight} title="Fast payouts">
          Request a withdrawal anytime your balance is above ₦1,000. Paid to your bank.
        </Card>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-20">
        <div className="rounded-2xl border border-primary/30 bg-card p-6">
          <h2 className="text-display text-2xl font-black">How it works</h2>
          <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
            <li><span className="font-bold text-foreground">1. Apply.</span> Tell us about your audience.</li>
            <li><span className="font-bold text-foreground">2. Get your link.</span> Once approved you get <code>esnaked.com?ref=YOURCODE</code>.</li>
            <li><span className="font-bold text-foreground">3. Share.</span> Drop it in your bio, videos, group chats.</li>
            <li><span className="font-bold text-foreground">4. Earn.</span> Every time a referred player wagers, 20% of the 10% rake credits to you.</li>
            <li><span className="font-bold text-foreground">5. Withdraw.</span> Request payouts to your bank anytime.</li>
          </ol>
        </div>
      </section>
    </div>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof Coins; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <Icon className="size-5 text-primary" />
      <h3 className="mt-3 text-display text-lg font-bold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
