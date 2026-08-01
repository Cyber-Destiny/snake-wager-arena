import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Trophy, Repeat, Home, Share2, Flag, Minus, X } from "lucide-react";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MobileFrame } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { Panel } from "@/components/ui-kit";
import { useStore } from "@/lib/store";
import { ngn, prizePool, SERVICE_FEE } from "@/lib/format";
import { fileDispute } from "@/lib/api.functions";

export const Route = createFileRoute("/_authenticated/result/$id")({
  head: ({ params }) => ({ meta: [{ title: `Result ${params.id}` }] }),
  component: ResultPage,
});

function ResultPage() {
  const { id } = Route.useParams();
  const { state } = useStore();
  const match = state.matches.find((m) => m.id === id);

  useEffect(() => {
    if (match?.status === "completed" && match.winnerId === state.user.id) {
      toast.success("Prize credited to your wallet");
    }
  }, [match?.status, match?.winnerId, state.user.id]);

  const breakdown = useMemo(() => {
    if (!match) return null;
    const pool = match.stake * 2;
    // Derive from prizePool() rather than recomputing the fee, so this screen
    // can never disagree with the figure quoted on /create for the same stake.
    const net = prizePool(match.stake);
    return { pool, fee: pool - net, net };
  }, [match]);

  if (!match) {
    return (
      <MobileFrame withNav={false}>
        <div className="grid min-h-[60vh] place-items-center px-6 text-center">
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

  if (match.status !== "completed") {
    return (
      <MobileFrame withNav={false}>
        <div className="grid min-h-[60vh] place-items-center px-6 text-center">
          <div>
            <div className="mx-auto mb-5 size-14 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-display text-xl font-bold">Verifying scores…</p>
            <p className="mt-2 text-mono text-xs leading-relaxed text-muted-foreground">
              Waiting on your opponent to finish, then the server replay.
            </p>
            <Link to="/home" className="mt-6 inline-block text-sm text-primary underline">
              Back to lobby
            </Link>
          </div>
        </div>
      </MobileFrame>
    );
  }

  const isHost = match.hostId === state.user.id;
  const myScore = (isHost ? match.hostScore : match.opponentScore) ?? 0;
  const oppScore = (isHost ? match.opponentScore : match.hostScore) ?? 0;
  const won = match.winnerId === state.user.id;
  const draw = !match.winnerId;

  const share = async () => {
    if (typeof navigator === "undefined") return;
    const text = won
      ? `I just won ₦${ngn(breakdown?.net ?? 0)} on Esnaked (${myScore}–${oppScore})`
      : `Esnaked: ${myScore}–${oppScore}. Rematch?`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Esnaked", text, url: window.location.href });
      } catch {
        /* user cancelled */
      }
    } else {
      await navigator.clipboard?.writeText(`${text} ${window.location.href}`);
      toast.success("Copied to clipboard");
    }
  };

  const Icon = won ? Trophy : draw ? Minus : X;
  const tone = won
    ? "bg-primary/15 text-primary"
    : draw
      ? "bg-muted text-muted-foreground"
      : "bg-danger/15 text-danger";

  return (
    <MobileFrame withNav={false}>
      <div className="relative space-y-6 px-4 py-6">
        {won && (
          <div
            aria-hidden
            className="animate-glow-breathe pointer-events-none absolute inset-x-0 -top-10 mx-auto h-64 w-64 rounded-full bg-primary/20 blur-3xl"
          />
        )}

        <div className="relative text-center">
          <div
            className={`animate-slide-up mx-auto grid size-20 place-items-center rounded-full ${tone}`}
            style={won ? { boxShadow: "var(--shadow-glow-primary)" } : undefined}
          >
            <Icon className="size-10" />
          </div>
          <h1 className="text-display animate-slide-up mt-4 text-4xl font-black uppercase tracking-tight">
            {won ? "Victory" : draw ? "Draw" : "Defeat"}
          </h1>
          <p className="mt-1.5 text-mono text-xs uppercase tracking-widest text-muted-foreground">{match.id}</p>
        </div>

        <Panel glow={won} className="p-5">
          <div className="flex items-center justify-around gap-3">
            <PlayerScore
              name={isHost ? match.hostName : (match.opponentName ?? "Opponent")}
              seed={isHost ? match.hostAvatarSeed : (match.opponentAvatarSeed ?? "x")}
              score={myScore}
              you
              winner={won}
            />
            <span className="text-display shrink-0 text-2xl font-black italic text-muted-foreground">VS</span>
            <PlayerScore
              name={isHost ? (match.opponentName ?? "Opponent") : match.hostName}
              seed={isHost ? (match.opponentAvatarSeed ?? "x") : match.hostAvatarSeed}
              score={oppScore}
              winner={!won && !draw}
            />
          </div>
        </Panel>

        {breakdown && (
          <Panel className="p-5">
            <p className="mb-3 text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Settlement</p>
            <Row label="Total pool" value={`₦${ngn(breakdown.pool)}`} />
            <Row
              label={`Platform fee (${Math.round(SERVICE_FEE * 100)}%)`}
              value={`−₦${ngn(breakdown.fee)}`}
              muted
            />
            <div className="my-3 h-px bg-border" />
            <Row
              label={won ? "Prize won" : draw ? "Stake refunded" : "Stake lost"}
              value={`${won || draw ? "+" : "−"}₦${ngn(won ? breakdown.net : match.stake)}`}
              highlight={won || draw}
              danger={!won && !draw}
            />
          </Panel>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          <button
            onClick={share}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/25 text-sm font-bold"
          >
            <Share2 className="size-4" /> Share
          </button>
          <Link
            to="/create"
            search={{ stake: match.stake }}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-secondary/40 bg-secondary/10 text-sm font-bold text-secondary"
          >
            <Repeat className="size-4" /> Rematch
          </Link>
          <Link
            to="/home"
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-primary-foreground"
          >
            <Home className="size-4" /> Lobby
          </Link>
        </div>

        <DisputeSection matchId={match.id} />
      </div>
    </MobileFrame>
  );
}

function DisputeSection({ matchId }: { matchId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const qc = useQueryClient();
  const fileFn = useServerFn(fileDispute);
  const mut = useMutation({
    mutationFn: () => fileFn({ data: { matchId, reason, evidence: evidence || undefined } }),
    onSuccess: () => {
      toast.success("Dispute submitted — an admin will review");
      setOpen(false);
      setReason("");
      setEvidence("");
      qc.invalidateQueries({ queryKey: ["myDisputes"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Failed to file dispute"),
  });

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mx-auto flex items-center gap-2 py-2 text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        <Flag className="size-3" /> Report this result
      </button>
    );
  }

  return (
    <section className="animate-slide-up rounded-2xl border border-danger/30 bg-danger/5 p-4">
      <p className="text-display text-sm font-bold">File a dispute</p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        Describe what went wrong. Admins review the server replay alongside your evidence.
      </p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        maxLength={500}
        placeholder="Reason (min 8 characters)…"
        aria-label="Dispute reason"
        className="mt-3 w-full px-3 py-2.5 text-sm"
      />
      <input
        value={evidence}
        onChange={(e) => setEvidence(e.target.value)}
        maxLength={2000}
        placeholder="Evidence (screenshot or video link)…"
        aria-label="Dispute evidence"
        className="mt-2 w-full px-3 py-2.5 text-sm"
      />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          onClick={() => setOpen(false)}
          className="min-h-11 rounded-lg border border-border text-xs font-bold"
        >
          Cancel
        </button>
        <button
          disabled={reason.trim().length < 8 || mut.isPending}
          onClick={() => mut.mutate()}
          className="min-h-11 rounded-lg bg-danger text-xs font-bold text-white"
        >
          {mut.isPending ? "Submitting…" : "Submit dispute"}
        </button>
      </div>
    </section>
  );
}

function Row({
  label,
  value,
  muted,
  highlight,
  danger,
}: {
  label: string;
  value: string;
  muted?: boolean;
  highlight?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className={`text-sm ${muted ? "text-muted-foreground" : ""}`}>{label}</span>
      <span
        className={`text-display text-lg font-black tabular-nums ${
          highlight ? "text-naira" : danger ? "text-danger" : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function PlayerScore({
  name,
  seed,
  score,
  you,
  winner,
}: {
  name: string;
  seed: string;
  score: number;
  you?: boolean;
  winner?: boolean;
}) {
  return (
    <div className="min-w-0 text-center">
      <div
        className={`mb-2 inline-block rounded-2xl border-2 p-1 ${
          winner ? "border-primary shadow-glow-primary" : "border-border"
        }`}
      >
        <AvatarMark seed={seed} size={56} className="rounded-xl" />
      </div>
      <p className="truncate text-xs font-bold">
        {name}
        {you ? " (You)" : ""}
      </p>
      <p className={`text-display text-3xl font-black tabular-nums ${winner ? "text-primary" : "text-foreground"}`}>
        {score}
      </p>
    </div>
  );
}
