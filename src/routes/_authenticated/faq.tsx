import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, Search, MessageCircle } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";

export const Route = createFileRoute("/_authenticated/faq")({
  head: () => ({ meta: [{ title: "Help & FAQ — Esnaked" }] }),
  component: FaqPage,
});

type QA = { q: string; a: string };
type Section = { title: string; items: QA[] };

const FAQ: Section[] = [
  {
    title: "Wallet & deposits",
    items: [
      { q: "How do I fund my wallet?", a: "Go to Wallet → Deposit, enter an amount, and pay with Paystack. Card, bank transfer, and USSD are supported." },
      { q: "I paid but my balance didn't update — what now?", a: "Most deposits reflect in seconds. If it's been more than 2 minutes, pull down to refresh the wallet screen. Your payment is verified server-side, so successful transfers always credit eventually. If it still doesn't show after 10 minutes, contact support with your Paystack reference." },
      { q: "Is there a minimum deposit?", a: "Yes — ₦100 minimum per deposit." },
      { q: "Are there deposit fees?", a: "Esnaked doesn't charge a deposit fee. Paystack may apply standard processing fees depending on your payment method." },
    ],
  },
  {
    title: "Withdrawals",
    items: [
      { q: "How do I withdraw?", a: "Open Wallet → Withdraw, add a bank account, then request a payout. Withdrawals are processed manually for security and usually settle within 24 hours on business days." },
      { q: "What's the minimum withdrawal?", a: "₦500 minimum per withdrawal." },
      { q: "Why do I need to verify my BVN?", a: "BVN verification confirms the bank account belongs to you. It's required by Nigerian financial regulations and protects your funds from unauthorized withdrawals." },
      { q: "My BVN says it doesn't match — why?", a: "Make sure the name, date of birth, and phone number on your profile exactly match what's on your BVN record with your bank. Even a small difference (middle name, hyphen, old phone) will fail." },
    ],
  },
  {
    title: "Matches & escrow",
    items: [
      { q: "Where does my stake go when I join a match?", a: "It's debited from your wallet and held in escrow by the platform. Neither player can touch it until the match ends." },
      { q: "How is the winner paid?", a: "Winner gets the full pool (both stakes) minus a 10% platform fee. The credit is automatic the moment the match finalizes." },
      { q: "What happens if a match is drawn?", a: "Both players are refunded their stake in full — no fee is charged on draws." },
      { q: "What if my opponent doesn't show up?", a: "Open matches that aren't joined within 15 minutes are auto-cancelled and your stake is refunded." },
      { q: "Can I cancel a match I created?", a: "Yes, as long as no one has joined yet. Once an opponent joins, the match must be played." },
    ],
  },
  {
    title: "Account & security",
    items: [
      { q: "How do I change my password?", a: "Settings → Account & security → Change password." },
      { q: "How do I change my email?", a: "Settings → Account & security → Change email. We'll send a verification link to the new address before switching." },
      { q: "Can I delete my account?", a: "Yes — Settings → Account & security → Delete account. Your wallet must be empty and you must have no active matches or pending withdrawals." },
      { q: "Is my data safe?", a: "We use bank-grade encryption in transit and at rest, and we never store your BVN, card details, or bank password on our servers." },
    ],
  },
  {
    title: "Fair play",
    items: [
      { q: "How do you prevent cheating?", a: "Every match uses a server-seeded RNG and we replay game inputs server-side to detect tampering. Suspicious matches are reviewed and prizes can be reversed." },
      { q: "Can I report a player?", a: "Yes — open the match result screen and tap Report, or contact support with the match ID." },
      { q: "What gets me banned?", a: "Using bots, scripts, multiple accounts, payment fraud, or harassing other players. Bans are permanent and forfeit any wallet balance tied to fraud." },
    ],
  },
];

function FaqPage() {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!q) return FAQ;
    return FAQ.map((s) => ({
      ...s,
      items: s.items.filter((it) => it.q.toLowerCase().includes(q) || it.a.toLowerCase().includes(q)),
    })).filter((s) => s.items.length > 0);
  }, [q]);

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center gap-3">
          <Link to="/settings" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Help & FAQ</h1>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value.slice(0, 100))}
            placeholder="Search the FAQ…"
            className="w-full rounded-xl border border-border bg-muted/30 py-3 pl-10 pr-4 text-sm outline-none focus:border-primary"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/10 p-6 text-center text-sm text-muted-foreground">
            No results. Try a different search or contact support.
          </p>
        ) : (
          filtered.map((section) => (
            <section key={section.title}>
              <SectionLabel>{section.title}</SectionLabel>
              <div className="space-y-2">
                {section.items.map((it) => (
                  <FaqItem key={it.q} q={it.q} a={it.a} defaultOpen={!!q} />
                ))}
              </div>
            </section>
          ))
        )}

        <Link
          to="/support"
          className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/10 p-4"
        >
          <span className="flex items-center gap-3 text-sm font-bold">
            <MessageCircle className="size-4 text-primary" /> Still need help? Contact support
          </span>
          <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
        </Link>
      </div>
    </MobileFrame>
  );
}

function FaqItem({ q, a, defaultOpen }: { q: string; a: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className="rounded-xl border border-border bg-muted/10">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left"
      >
        <span className="text-sm font-bold">{q}</span>
        <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <p className="px-4 pb-4 text-sm leading-relaxed text-muted-foreground">{a}</p>}
    </div>
  );
}
