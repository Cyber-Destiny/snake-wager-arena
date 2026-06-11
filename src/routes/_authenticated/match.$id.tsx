import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Mic, MicOff, PhoneOff, Share2, Flag, Ban, Copy, Check } from "lucide-react";
import { MobileFrame } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn, prizePool } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/match/$id")({
  head: ({ params }) => ({ meta: [{ title: `Match ${params.id} — Snake Duel` }] }),
  component: MatchReady,
});

function MatchReady() {
  const { id } = Route.useParams();
  const { state } = useStore();
  const navigate = useNavigate();
  const match = state.matches.find((m) => m.id === id);
  const [muted, setMuted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Fake opponent joining if still open after 3s
  useEffect(() => {
    if (!match || match.status !== "open") return;
    const t = setTimeout(() => {
      // mock opponent — mutate via store would be ideal, but for demo just navigate to play with placeholder
    }, 1500);
    return () => clearTimeout(t);
  }, [match]);

  useEffect(() => {
    if (countdown == null) return;
    if (countdown <= 0) {
      navigate({ to: "/play/$id", params: { id } });
      return;
    }
    const t = setTimeout(() => setCountdown((c) => (c == null ? c : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown, navigate, id]);

  if (!match) {
    return (
      <MobileFrame withNav={false}>
        <div className="px-5 py-10 text-center">
          <p className="text-muted-foreground">Match not found.</p>
          <Link to="/" className="mt-4 inline-block text-primary">Back to lobby</Link>
        </div>
      </MobileFrame>
    );
  }

  const inviteLink = typeof window !== "undefined" ? `${window.location.origin}/join?code=${match.id}` : "";
  const copy = () => {
    if (!inviteLink) return;
    navigator.clipboard?.writeText(inviteLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const awaitingOpponent = match.status === "open";
  const opponentName = match.opponentName ?? "Awaiting…";
  const opponentSeed = match.opponentAvatarSeed ?? "?";

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center justify-between">
          <Link to="/" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            {match.id}
          </span>
        </div>

        {/* Versus Card */}
        <section className="relative overflow-hidden rounded-2xl border border-secondary/30 bg-card p-6 shadow-[var(--shadow-glow-secondary)]">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-secondary via-primary to-secondary" />
          <div className="mb-6 flex items-center justify-between">
            <span className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-primary">
              {awaitingOpponent ? "Waiting" : "Match Ready"}
            </span>
            <div className="flex items-center gap-2">
              <span className="size-2 animate-pulse rounded-full bg-danger" />
              <span className="text-mono text-xs">VOICE ROOM</span>
            </div>
          </div>

          <div className="flex items-center justify-around gap-4">
            <Side name={match.hostName} seed={match.hostAvatarSeed} />
            <div className="flex flex-col items-center">
              <span className="text-display text-3xl italic text-muted-foreground">VS</span>
              <span className="mt-2 rounded bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                ₦{ngn(match.stake)}
              </span>
            </div>
            <Side name={opponentName} seed={opponentSeed} pending={awaitingOpponent} />
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-white/5 pt-4">
            <div>
              <p className="text-mono text-[10px] uppercase text-muted-foreground">Prize Pool</p>
              <p className="text-display text-2xl text-primary">₦{ngn(prizePool(match.stake))}</p>
            </div>
            <div className="flex -space-x-2">
              <div className="grid size-8 place-items-center rounded-full border-2 border-card bg-secondary">
                <Mic className="size-3 text-background" />
              </div>
              <div className="grid size-8 place-items-center rounded-full border-2 border-card bg-primary">
                <Mic className="size-3 text-background" />
              </div>
            </div>
          </div>
        </section>

        {/* Invite */}
        {awaitingOpponent && (
          <section className="rounded-2xl border border-border bg-muted/20 p-4">
            <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Invite link</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg bg-background px-3 py-2 text-mono text-xs">{inviteLink}</code>
              <button onClick={copy} className="grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
            <button className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-sm font-bold">
              <Share2 className="size-4" /> Share Duel
            </button>
          </section>
        )}

        {/* Voice controls */}
        <section>
          <div className="grid grid-cols-4 gap-2">
            <VoiceBtn label={muted ? "Unmute" : "Mute"} active={!muted} onClick={() => setMuted((m) => !m)}>
              {muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </VoiceBtn>
            <VoiceBtn label="End">
              <PhoneOff className="size-5" />
            </VoiceBtn>
            <VoiceBtn label="Report">
              <Flag className="size-5" />
            </VoiceBtn>
            <VoiceBtn label="Block">
              <Ban className="size-5" />
            </VoiceBtn>
          </div>
        </section>

        {/* Start */}
        <button
          onClick={() => setCountdown(3)}
          disabled={countdown !== null}
          className="w-full rounded-2xl bg-primary py-5 text-lg font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-60"
        >
          {countdown !== null ? `Starting in ${countdown}…` : awaitingOpponent ? "Start Solo (Demo)" : "Begin Duel"}
        </button>
      </div>
    </MobileFrame>
  );
}

function Side({ name, seed, pending }: { name: string; seed: string; pending?: boolean }) {
  return (
    <div className="text-center">
      <div className={`mb-2 rounded-2xl border-2 p-1 ${pending ? "border-dashed border-border" : "border-primary/40 bg-muted"}`}>
        {pending ? (
          <div className="grid size-14 place-items-center text-muted-foreground">…</div>
        ) : (
          <AvatarMark seed={seed} size={56} className="rounded-xl" />
        )}
      </div>
      <p className="text-xs font-bold">{name}</p>
    </div>
  );
}

function VoiceBtn({ children, label, active, onClick }: { children: React.ReactNode; label: string; active?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-1 rounded-xl border py-3 ${active ? "border-primary bg-primary/10 text-primary" : "border-border bg-muted/30 text-muted-foreground"}`}
    >
      {children}
      <span className="text-[10px] font-bold uppercase">{label}</span>
    </button>
  );
}