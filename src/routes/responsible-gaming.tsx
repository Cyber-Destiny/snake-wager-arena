import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/responsible-gaming")({
  head: () => ({ meta: [
    { title: "Responsible Gaming — Snake Duel" },
    { name: "description", content: "Play within your limits. Tools and helplines for responsible play on Snake Duel." },
  ] }),
  component: ResponsibleGaming,
});

function ResponsibleGaming() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-10 text-foreground">
      <Link to="/" className="text-sm text-primary underline">← Home</Link>
      <h1 className="mt-4 text-display text-3xl font-black">Responsible Gaming</h1>

      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        Snake Duel is a skill-based platform — but it still involves real money. If staking starts to affect your finances, mood, sleep, or relationships, it's time to take a break.
      </p>

      <Section title="Set your own limits">
        Decide a fixed amount you're prepared to stake each week. Never stake money you cannot afford to lose. Treat any winnings as a bonus, not as income.
      </Section>
      <Section title="Signs to watch for">
        Chasing losses with bigger stakes. Playing to escape stress. Hiding play time or losses from people close to you. Borrowing to keep playing. Any of these means stop and seek support.
      </Section>
      <Section title="Self-exclusion">
        From your account screen you can request a 24-hour, 7-day, 30-day, or permanent self-exclusion. During the exclusion period you can't create or join matches. Permanent exclusion is irreversible.
      </Section>
      <Section title="Get support (Nigeria)">
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Mental Health Nigeria: 0800-MIND-NIG</li>
          <li>Lagos State Domestic and Sexual Violence Response Team: 08137960048</li>
          <li>Your local hospital's mental health unit</li>
        </ul>
        <p className="mt-2 text-xs">Replace these placeholders with current verified helplines before going live.</p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-display text-lg font-bold">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}
