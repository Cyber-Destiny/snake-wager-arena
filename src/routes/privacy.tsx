import { createFileRoute, Link } from "@tanstack/react-router";
import { PRIVACY_VERSION } from "@/lib/api.functions";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [
    { title: "Privacy Policy — Snake Duel" },
    { name: "description", content: "How Snake Duel collects, uses, and stores your data." },
  ] }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-10 text-foreground">
      <Link to="/" className="text-sm text-primary underline">← Home</Link>
      <h1 className="mt-4 text-display text-3xl font-black">Privacy Policy</h1>
      <p className="mt-2 text-xs text-muted-foreground">Version {PRIVACY_VERSION}</p>

      <Section title="What we collect">
        Email and (optionally) phone number you sign up with; your chosen username and avatar seed; date of birth (for age verification); IP address and device metadata on each request; your match history and wallet ledger; KYC documents when you request a withdrawal.
      </Section>
      <Section title="Why we collect it">
        To run the service: accounts, matchmaking, payouts, fraud detection, and to comply with AML and Nigerian regulatory obligations on wagering platforms.
      </Section>
      <Section title="Who we share it with">
        Our infrastructure provider (Supabase / Lovable Cloud) hosts the database. Payment providers see only the deposit/withdrawal details required to process your transaction. KYC providers see only the identity information required to verify you. We do not sell your data.
      </Section>
      <Section title="How long we keep it">
        Wallet ledgers are kept for at least 5 years to satisfy AML record-keeping. Account data is anonymized when you delete your account; the ledger reference remains for audit.
      </Section>
      <Section title="Your rights">
        You can change your email, request a copy of your data, or delete your account from the Account screen. Some data may persist in the ledger after deletion for compliance reasons.
      </Section>
      <Section title="Contact">
        privacy@snakeduel.example — replace with your real DPO contact before launch.
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-display text-lg font-bold">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</p>
    </section>
  );
}
