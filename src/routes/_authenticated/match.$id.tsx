import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Mic, MicOff, Share2, Copy, Check, X } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn, prizePool } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/match/$id")({
  head: ({ params }) => ({ meta: [{ title: `Match ${params.id} — Esnaked` }] }),
  component: MatchReady,
});

function MatchReady() {
  const { id } = Route.useParams();
  const { state, cancelMatch } = useStore();
  const navigate = useNavigate();
  const match = state.matches.find((m) => m.id === id);
  const [micOn, setMicOn] = useState(true);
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
        <div className="grid min-h-[60vh] place-items-center px-5 text-center">
          <div>
            <p className="text-display text-xl font-bold">Match not found</p>
            <Link to="/home" className="mt-4 inline-block text-sm text-primary underline">
              Back to lobby
            </Link>
          </div>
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
      await navigator.share({
        title: `Esnaked ${match.id}`,
        text: `Join my ₦${ngn(match.stake)} duel`,
        url: inviteLink,
      });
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
      <div className="space-y-5 px-4 py-4">
        <div className="flex items-center justify-between">
          <Link
            to="/home"
            aria-label="Back to lobby"
            className="grid size-10 place-items-center rounded-full border border-border bg-muted/30"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{match.id}</span>
        </div>

        <section className="edge-glow relative overflow-hidden rounded-3xl border border-secondary/25 bg-card p-6">
          <div
            aria-hidden
            className="animate-glow-breathe pointer-events-none absolute -top-20 left-1/2 size-56 -translate-x-1/2 rounded-full bg-secondary/25 blur-3xl"
          />
          <div className="relative">
            <div className="mb-6 flex items-center justify-between gap-2">
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest ${
                  awaitingOpponent
                    ? "border-secondary/40 bg-secondary/10 text-secondary"
                    : "border-primary/40 bg-primary/10 text-primary"
                }`}
              >
                {awaitingOpponent ? "Waiting for opponent" : "Match ready"}
              </span>
              {/* Preference only — voice actually connects on the match screen. */}
              <button
                onClick={() => setMicOn((m) => !m)}
                aria-pressed={micOn}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest ${
                  micOn ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-muted/30 text-muted-foreground"
                }`}
              >
                {micOn ? <Mic className="size-3" /> : <MicOff className="size-3" />}
                {micOn ? "Mic on" : "Mic off"}
              </button>
            </div>

            <div className="flex items-center justify-around gap-3">
              <Side name={match.hostName} seed={match.hostAvatarSeed} />
              <div className="flex shrink-0 flex-col items-center">
                <span className="text-display text-3xl font-black italic text-muted-foreground">VS</span>
                <span className="mt-2 rounded-md bg-muted px-2 py-0.5 text-mono text-[10px] text-muted-foreground">
                  ₦{ngn(match.stake)}
                </span>
              </div>
              <Side name={opponentName} seed={opponentSeed} pending={awaitingOpponent} />
            </div>

            <div className="mt-6 border-t border-border pt-4">
              <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Prize pool</p>
              <p className="text-display text-3xl font-black text-naira">₦{ngn(prizePool(match.stake))}</p>
            </div>
          </div>
        </section>

        {awaitingOpponent && (
          <section className="rounded-2xl border border-border bg-muted/20 p-4">
            <p className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Invite link</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-background px-3 py-2.5 text-mono text-xs">
                {inviteLink}
              </code>
              <button
                onClick={copy}
                aria-label="Copy invite link"
                className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"
              >
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
            <button
              onClick={share}
              className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-muted/25 text-sm font-bold"
            >
              <Share2 className="size-4" /> Share duel
            </button>
          </section>
        )}

        {awaitingOpponent && isHost && (
          <button
            onClick={onCancel}
            disabled={cancelling}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-danger/40 bg-danger/10 text-sm font-bold text-danger"
          >
            <X className="size-4" /> {cancelling ? "Cancelling…" : "Cancel & refund stake"}
          </button>
        )}

        {!awaitingOpponent && (
          <div className="grid w-full place-items-center rounded-2xl bg-primary py-7 text-center text-primary-foreground">
            {countdown !== null ? (
              <>
                <span className="text-display text-5xl font-black tabular-nums leading-none">{countdown}</span>
                <span className="mt-1.5 text-mono text-[10px] uppercase tracking-widest opacity-80">Starting…</span>
              </>
            ) : (
              <span className="text-lg font-bold uppercase tracking-wider">Get ready</span>
            )}
          </div>
        )}
      </div>
    </MobileFrame>
  );
}

function Side({ name, seed, pending }: { name: string; seed: string; pending?: boolean }) {
  return (
    <div className="min-w-0 max-w-[110px] text-center">
      <div
        className={`mb-2 inline-block rounded-2xl border-2 p-1 ${
          pending ? "border-dashed border-border" : "border-primary/40 bg-muted"
        }`}
      >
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
