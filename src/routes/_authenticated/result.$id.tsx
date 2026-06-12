import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Trophy, Repeat, Home, Share2, Flag } from "lucide-react";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MobileFrame } from "@/components/shell";
import { AvatarMark } from "@/components/avatar-mark";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";
import { fileDispute } from "@/lib/api.functions";

export const Route = createFileRoute("/_authenticated/result/$id")({
  head: ({ params }) => ({ meta: [{ title: `Result ${params.id}` }] }),
  component: ResultPage,
});


function ResultPage() {
  const { id } = Route.useParams();
  const { state } = useStore();
  const navigate = useNavigate();
  const match = state.matches.find((m) => m.id === id);

  // Confetti pop-in via simple delayed redirect helper for keyboard nav.
  useEffect(() => {
    if (match?.status === "completed" && match.winnerId === state.user.id) {
      toast.success("Prize credited to your wallet");
    }
  }, [match?.status, match?.winnerId, state.user.id]);

  const breakdown = useMemo(() => {
    if (!match) return null;
    const pool = match.stake * 2;
    const fee = Math.floor(pool * 0.1) / 1; // already naira
    const net = pool - fee;
    return { pool, fee, net };
  }, [match]);

  if (!match) {
    return (
      <MobileFrame withNav={false}>
        <div className="p-10 text-center text-muted-foreground">Match not found</div>
      </MobileFrame>
    );
  }

  // Waiting on opponent submission / server finalization
  if (match.status !== "completed") {
    return (
      <MobileFrame withNav={false}>
        <div className="grid min-h-[60vh] place-items-center px-6 text-center">
          <div>
            <div className="mx-auto mb-4 size-14 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-display text-xl font-bold">Verifying scores…</p>
            <p className="mt-2 text-mono text-xs text-muted-foreground">
              Waiting on opponent to finish & server replay.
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
  const myScore = isHost ? match.hostScore ?? 0 : match.opponentScore ?? 0;
  const oppScore = isHost ? match.opponentScore ?? 0 : match.hostScore ?? 0;
  const won = match.winnerId === state.user.id;
  const draw = !match.winnerId;

  const share = async () => {
    if (typeof navigator === "undefined") return;
    const text = won
      ? `I just won ₦${ngn(breakdown?.net ?? 0)} on Snake Duel (${myScore}–${oppScore})`
      : `Snake Duel: ${myScore}–${oppScore}. Rematch?`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Snake Duel", text, url: window.location.href });
      } catch { /* cancelled */ }
    } else {
      await navigator.clipboard?.writeText(`${text} ${window.location.href}`);
      toast.success("Copied to clipboard");
    }
  };

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-6">
        <div className="text-center">
          <div
            className={`mx-auto grid size-20 place-items-center rounded-full transition-transform animate-slide-up ${
              won ? "bg-primary/15 text-primary" : draw ? "bg-muted text-muted-foreground" : "bg-danger/15 text-danger"
            }`}
            style={won ? { boxShadow: "var(--shadow-glow-primary)" } : undefined}
          >
            <Trophy className="size-10" />
          </div>
          <h1 className="mt-4 text-display text-4xl font-black uppercase">
            {won ? "Victory" : draw ? "Draw" : "Defeat"}
          </h1>
          <p className="mt-1 text-mono text-xs text-muted-foreground">{match.id}</p>
        </div>

        {/* Score card */}
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-around">
            <PlayerScore
              name={isHost ? match.hostName : match.opponentName ?? "Opponent"}
              seed={isHost ? match.hostAvatarSeed : match.opponentAvatarSeed ?? "x"}
              score={myScore}
              you
              winner={won}
            />
            <span className="text-display text-2xl italic text-muted-foreground">VS</span>
            <PlayerScore
              name={isHost ? match.opponentName ?? "Opponent" : match.hostName}
              seed={isHost ? match.opponentAvatarSeed ?? "x" : match.hostAvatarSeed}
              score={oppScore}
              winner={!won && !draw}
            />
          </div>
        </section>

        {/* Prize breakdown */}
        {breakdown && (
          <section className="rounded-2xl border border-border bg-muted/20 p-5">
            <p className="mb-3 text-mono text-[10px] uppercase tracking-widest text-muted-foreground">Settlement</p>
            <Row label="Total pool" value={`₦${ngn(breakdown.pool)}`} />
            <Row label="Platform fee (10%)" value={`−₦${ngn(breakdown.fee)}`} muted />
            <div className="my-3 h-px bg-border" />
            <Row
              label={won ? "Prize won" : draw ? "Stake refunded" : "Stake lost"}
              value={`${won ? "+" : draw ? "+" : "−"}₦${ngn(won ? breakdown.net : match.stake)}`}
              highlight={won || draw}
              danger={!won && !draw}
            />
          </section>
        )}

        <div className="grid grid-cols-3 gap-3">
          <button
            onClick={share}
            className="flex items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-bold"
          >
            <Share2 className="size-4" /> Share
          </button>
          <Link
            to="/create"
            search={{ stake: match.stake }}
            className="flex items-center justify-center gap-2 rounded-xl border border-secondary/40 bg-secondary/10 py-3 text-sm font-bold text-secondary"
          >
            <Repeat className="size-4" /> Rematch
          </Link>
          <Link
            to="/home"
            className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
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
    onError: (e: any) => toast.error(e?.message ?? "Failed to file dispute"),
  });

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mx-auto mt-2 flex items-center gap-2 text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        <Flag className="size-3" /> Report this result
      </button>
    );
  }
  return (
    <section className="rounded-2xl border border-danger/30 bg-danger/5 p-4">
      <p className="text-display text-sm font-bold">File a dispute</p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Describe what went wrong. Admins will review the server replay and your evidence.
      </p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        maxLength={500}
        placeholder="Reason (min 8 chars)…"
        className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
      />
      <input
        value={evidence}
        onChange={(e) => setEvidence(e.target.value)}
        maxLength={2000}
        placeholder="Evidence (screenshot URL, video link)…"
        className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
      />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          onClick={() => setOpen(false)}
          className="rounded-lg border border-border py-2 text-xs font-bold"
        >
          Cancel
        </button>
        <button
          disabled={reason.trim().length < 8 || mut.isPending}
          onClick={() => mut.mutate()}
          className="rounded-lg bg-danger py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          {mut.isPending ? "Submitting…" : "Submit dispute"}
        </button>
      </div>
    </section>
  );
}

function Row({ label, value, muted, highlight, danger }: { label: string; value: string; muted?: boolean; highlight?: boolean; danger?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className={`text-sm ${muted ? "text-muted-foreground" : ""}`}>{label}</span>
      <span className={`text-display text-lg ${highlight ? "text-primary" : danger ? "text-danger" : ""}`}>{value}</span>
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
    <div className="text-center">
      <div className={`mb-2 inline-block rounded-2xl border-2 p-1 ${winner ? "border-primary" : "border-border"}`}>
        <AvatarMark seed={seed} size={56} className="rounded-xl" />
      </div>
      <p className="truncate text-xs font-bold">{name}{you ? " (You)" : ""}</p>
      <p className={`text-display text-3xl font-black ${winner ? "text-primary" : "text-foreground"}`}>{score}</p>
    </div>
  );
}
