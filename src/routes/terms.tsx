import { createFileRoute, Link } from "@tanstack/react-router";
import { TOS_VERSION } from "@/lib/api.functions";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [
    { title: "Terms of Service — Snake Duel" },
    { name: "description", content: "Snake Duel terms of service for players in Nigeria." },
  ] }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-10 text-foreground">
      <Link to="/" className="text-sm text-primary underline">← Home</Link>
      <h1 className="mt-4 text-display text-3xl font-black">Terms of Service</h1>
      <p className="mt-2 text-xs text-muted-foreground">Version {TOS_VERSION}</p>

      <Section title="1. Who can play">
        Snake Duel is a skill-based wagering platform open to individuals aged <strong>18 and older</strong> who are physically present in a jurisdiction where skill-based stakes are legal. By using the platform you confirm both of these.
      </Section>
      <Section title="2. What we do">
        We host head-to-head Snake matches where two players each commit a stake. The verified higher score wins the pool less a 10% platform fee. Draws refund both stakes in full. Outcomes are determined by player skill against a deterministic, server-verified engine — not by chance.
      </Section>
      <Section title="3. Account integrity">
        You may hold only one account. Multi-accounting, collusion with other players, automation, modified clients, or any attempt to manipulate the match engine will result in forfeiture of funds, suspension, and possible legal action.
      </Section>
      <Section title="4. Wallet, deposits, withdrawals">
        Funds in your wallet are credited at the moment a payment provider confirms your deposit. Withdrawals are processed manually after KYC review and may take 1–3 business days. We may decline withdrawals that fail AML or KYC checks. We do not pay interest on wallet balances.
      </Section>
      <Section title="5. Fees and taxes">
        The platform fee is 10% of the prize pool on every completed non-draw match. Where applicable, withholding tax on winnings may be deducted at source. You are responsible for declaring any further tax owed in your jurisdiction.
      </Section>
      <Section title="6. Disputes">
        Either participant in a completed match may file a dispute within 7 days. Admins review the server replay and any submitted evidence. Decisions are final.
      </Section>
      <Section title="7. Suspension and termination">
        We may suspend or close any account that breaches these terms, including freezing the wallet pending investigation. You may close your account at any time after withdrawing your balance.
      </Section>
      <Section title="8. No warranties">
        The service is provided "as is". We are not liable for losses arising from network issues, device failure, force majeure, or your own gameplay decisions.
      </Section>
      <Section title="9. Changes">
        We may update these terms; continued use after a published change constitutes acceptance.
      </Section>
      <Section title="10. Contact">
        support@snakeduel.example — replace with your real support email before launch.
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
