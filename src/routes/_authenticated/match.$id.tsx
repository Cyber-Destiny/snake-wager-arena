import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Mic, MicOff, Share2, Copy, Check, X } from "lucide-react";
import { toast } from "sonner";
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
  const { state, cancelMatch } = useStore();
  const navigate = useNavigate();
  const match = state.matches.find((m) => m.id === id);
  const [muted, setMuted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Auto-start countdown the moment the opponent joins.
  useEffect(() => {
    if (!match) return;
    if (match.status === "ready" && countdown === null) setCountdown(3);
    if (match.status === "live") navigate({ to: "/play/$id", params: { id } });
    if (match.status === "cancelled") navigate({ to: "/home" });
    if (match.status === "completed") navigate({ to: "/result/$id", params: { id } });
  }, [match, countdown, navigate, id]);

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
          <Link to="/home" className="mt-4 inline-block text-primary">Back to lobby</Link>
        </div>
      </MobileFrame>
    );
  }

  const inviteLink = typeof window !== "undefined" ? `${window.location.origin}/join?code=${match.id}` : "";
  const copy = () => {
    if (!inviteLink) return;
    navigator.clipboard?.writeText(inviteLink).then(() => {
      setCopied(true);
      toast.success("Invite copied");
      setTimeout(() => setCopied(false), 1500);
    });
  };
  const share = async () => {
    if (typeof navigator === "undefined" || !navigator.share) return copy();
    try {
      await navigator.share({ title: `Snake Duel ${match.id}`, text: `Join my ₦${ngn(match.stake)} duel`, url: inviteLink });
    } catch {
      /* user cancelled */
    }
  };
  const onCancel = async () => {
    setCancelling(true);
    const ok = await cancelMatch(match.id);
    if (ok) {
      toast.success("Match cancelled — stake refunded");
      navigate({ to: "/home" });
    } else {
      toast.error("Could not cancel match");
      setCancelling(false);
    }
  };

  const awaitingOpponent = match.status === "open";
  const isHost = match.hostId === state.user.id;
  const opponentName = match.opponentName ?? "Awaiting opponent…";
  const opponentSeed = match.opponentAvatarSeed ?? "?";

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center justify-between">
          <Link to="/home" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            {match.id}
          </span>
        </div>

        <section className="relative overflow-hidden rounded-2xl border border-secondary/30 bg-card p-6 shadow-[var(--shadow-glow-secondary)]">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-secondary via-primary to-secondary" />
          <div className="mb-6 flex items-center justify-between">
            <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest ${
              awaitingOpponent
                ? "border-secondary/40 bg-secondary/10 text-secondary"
                : "border-primary/40 bg-primary/10 text-primary"
            }`}>
              {awaitingOpponent ? "Waiting for opponent" : "Match Ready"}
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
            <button
              onClick={() => setMuted((m) => !m)}
              className={`grid size-10 place-items-center rounded-full border ${muted ? "border-danger bg-danger/10 text-danger" : "border-primary bg-primary/10 text-primary"}`}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </button>
          </div>
        </section>

        {awaitingOpponent && (
          <section className="rounded-2xl border border-border bg-muted/20 p-4">
            <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Invite link</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg bg-background px-3 py-2 text-mono text-xs">{inviteLink}</code>
              <button onClick={copy} className="grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
            <button onClick={share} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-sm font-bold">
              <Share2 className="size-4" /> Share Duel
            </button>
          </section>
        )}

        {awaitingOpponent && isHost && (
          <button
            onClick={onCancel}
            disabled={cancelling}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-danger/40 bg-danger/10 py-3 text-sm font-bold text-danger disabled:opacity-60"
          >
            <X className="size-4" /> {cancelling ? "Cancelling…" : "Cancel & refund stake"}
          </button>
        )}

        {!awaitingOpponent && (
          <div className="w-full rounded-2xl bg-primary py-5 text-center text-lg font-bold uppercase tracking-wider text-primary-foreground">
            {countdown !== null ? `Starting in ${countdown}…` : "Get Ready"}
          </div>
        )}
      </div>
    </MobileFrame>
  );
}

function Side({ name, seed, pending }: { name: string; seed: string; pending?: boolean }) {
  return (
    <div className="max-w-[110px] text-center">
      <div className={`mb-2 inline-block rounded-2xl border-2 p-1 ${pending ? "border-dashed border-border" : "border-primary/40 bg-muted"}`}>
        {pending ? (
          <div className="grid size-14 place-items-center text-muted-foreground">
            <span className="animate-pulse text-2xl">…</span>
          </div>
        ) : (
          <AvatarMark seed={seed} size={56} className="rounded-xl" />
        )}
      </div>
      <p className="truncate text-xs font-bold">{name}</p>
    </div>
  );
}
