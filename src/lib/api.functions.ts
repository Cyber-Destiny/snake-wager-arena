import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { replay, seedFromString, validateInputShape, TOTAL_TICKS, type Input } from "./snake-engine";

// Money helpers (server-internal; clients send/receive naira)
const toKobo = (naira: number) => Math.round(naira * 100);
const toNaira = (kobo: number | null | undefined) => (kobo == null ? 0 : Math.round(kobo) / 100);

const randId = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
};

// ============ ME ============
export const getMe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: profile }, { data: wallet }, { data: stats }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("wallets").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("user_stats").select("*").eq("user_id", userId).maybeSingle(),
    ]);
    return {
      id: userId,
      username: profile?.username ?? "player",
      avatarSeed: profile?.avatar_seed ?? userId.slice(0, 8),
      fullName: profile?.full_name ?? null,
      email: profile?.email ?? null,
      phone: profile?.phone ?? null,
      walletBalance: toNaira(wallet?.balance_kobo ?? 0),
      wins: stats?.wins ?? 0,
      losses: stats?.losses ?? 0,
      winStreak: stats?.win_streak ?? 0,
      totalWinnings: toNaira(stats?.total_winnings_kobo ?? 0),
    };
  });

export const updateUsername = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { username: string }) =>
    z.object({ username: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update({ username: data.username })
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ MATCHES ============
const mapMatch = (m: any, hostProfile?: any, oppProfile?: any, viewerId?: string) => {
  const isParticipant = viewerId && (m.host_id === viewerId || m.opponent_id === viewerId);
  return {
    id: m.id,
    hostId: m.host_id,
    hostName: hostProfile?.username ? `@${hostProfile.username}` : "@player",
    hostAvatarSeed: hostProfile?.avatar_seed ?? m.host_id?.slice(0, 8) ?? "x",
    opponentId: m.opponent_id ?? undefined,
    opponentName: oppProfile?.username ? `@${oppProfile.username}` : undefined,
    opponentAvatarSeed: oppProfile?.avatar_seed ?? undefined,
    stake: toNaira(m.stake_kobo),
    status: m.status as "open" | "ready" | "live" | "completed" | "cancelled",
    visibility: m.visibility as "public" | "private",
    hostScore: m.host_score ?? undefined,
    opponentScore: m.opponent_score ?? undefined,
    winnerId: m.winner_id ?? undefined,
    createdAt: new Date(m.created_at).getTime(),
    // Seed is only revealed to participants — anyone with the seed can predict food positions.
    serverSeed: isParticipant ? (m.server_seed as string) : undefined,
    hostSubmitted: m.host_score != null,
    opponentSubmitted: m.opponent_score != null,
  };
};

async function hydrateMatches(supabase: any, matches: any[], viewerId?: string) {
  const ids = new Set<string>();
  for (const m of matches) {
    if (m.host_id) ids.add(m.host_id);
    if (m.opponent_id) ids.add(m.opponent_id);
  }
  if (ids.size === 0) return matches.map((m) => mapMatch(m, undefined, undefined, viewerId));
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, username, avatar_seed")
    .in("id", Array.from(ids));
  const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
  return matches.map((m) =>
    mapMatch(m, byId.get(m.host_id), m.opponent_id ? byId.get(m.opponent_id) : undefined, viewerId),
  );
}

export const listMatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    // Recent open matches + ones the user is in
    const { data, error } = await supabase
      .from("matches")
      .select("*")
      .or(`status.eq.open,host_id.eq.${userId},opponent_id.eq.${userId}`)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return hydrateMatches(supabase, data ?? [], userId);
  });

export const createMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { stake: number; visibility: "public" | "private" }) =>
    z
      .object({
        stake: z.number().int().min(50).max(10_000_000),
        visibility: z.enum(["public", "private"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const stakeKobo = toKobo(data.stake);

    // Atomic wallet debit + match insert via service role
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: wallet } = await supabaseAdmin
      .from("wallets")
      .select("balance_kobo")
      .eq("user_id", userId)
      .maybeSingle();
    if (!wallet || wallet.balance_kobo < stakeKobo) throw new Error("Insufficient balance");

    let matchId = "";
    for (let i = 0; i < 5; i++) {
      const candidate = "DUEL-" + randId();
      const { data: existing } = await supabaseAdmin.from("matches").select("id").eq("id", candidate).maybeSingle();
      if (!existing) {
        matchId = candidate;
        break;
      }
    }
    if (!matchId) throw new Error("Could not allocate match id");

    const seed = crypto.randomUUID();
    const { error: insertErr } = await supabaseAdmin.from("matches").insert({
      id: matchId,
      host_id: userId,
      stake_kobo: stakeKobo,
      visibility: data.visibility,
      status: "open",
      server_seed: seed,
    });
    if (insertErr) throw new Error(insertErr.message);

    await supabaseAdmin
      .from("wallets")
      .update({ balance_kobo: wallet.balance_kobo - stakeKobo })
      .eq("user_id", userId);
    await supabaseAdmin.from("transactions").insert({
      user_id: userId,
      type: "stake",
      amount_kobo: -stakeKobo,
      status: "completed",
      note: matchId,
      match_id: matchId,
    });

    const { data: row } = await supabase.from("matches").select("*").eq("id", matchId).single();
    const [hydrated] = await hydrateMatches(supabase, [row], userId);
    return hydrated;
  });

export const joinMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string }) =>
    z.object({ matchId: z.string().min(4).max(40) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: match } = await supabaseAdmin
      .from("matches")
      .select("*")
      .eq("id", data.matchId.toUpperCase())
      .maybeSingle();
    if (!match) throw new Error("Match not found");
    if (match.status !== "open") throw new Error("Match is not open");
    if (match.host_id === userId) throw new Error("You can't join your own match");

    const { data: wallet } = await supabaseAdmin
      .from("wallets")
      .select("balance_kobo")
      .eq("user_id", userId)
      .maybeSingle();
    if (!wallet || wallet.balance_kobo < match.stake_kobo) throw new Error("Insufficient balance");

    const { error: updErr } = await supabaseAdmin
      .from("matches")
      .update({ opponent_id: userId, status: "ready" })
      .eq("id", match.id)
      .eq("status", "open");
    if (updErr) throw new Error(updErr.message);

    await supabaseAdmin
      .from("wallets")
      .update({ balance_kobo: wallet.balance_kobo - match.stake_kobo })
      .eq("user_id", userId);
    await supabaseAdmin.from("transactions").insert({
      user_id: userId,
      type: "stake",
      amount_kobo: -match.stake_kobo,
      status: "completed",
      note: match.id,
      match_id: match.id,
    });
    await supabaseAdmin.from("notifications").insert({
      user_id: match.host_id,
      title: "Challenge accepted",
      body: `Someone joined ${match.id}`,
    });

    const { data: row } = await supabase.from("matches").select("*").eq("id", match.id).single();
    const [hydrated] = await hydrateMatches(supabase, [row], userId);
    return hydrated;
  });

export const cancelMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string }) =>
    z.object({ matchId: z.string().min(4).max(40) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: match } = await supabaseAdmin
      .from("matches")
      .select("*")
      .eq("id", data.matchId.toUpperCase())
      .maybeSingle();
    if (!match) throw new Error("Match not found");
    if (match.host_id !== userId) throw new Error("Only the host can cancel");
    if (match.status !== "open") throw new Error("Match can no longer be cancelled");

    const { error: updErr } = await supabaseAdmin
      .from("matches")
      .update({ status: "cancelled", completed_at: new Date().toISOString() })
      .eq("id", match.id)
      .eq("status", "open");
    if (updErr) throw new Error(updErr.message);

    // Refund host
    const { data: w } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", userId).maybeSingle();
    await supabaseAdmin
      .from("wallets")
      .update({ balance_kobo: (w?.balance_kobo ?? 0) + match.stake_kobo })
      .eq("user_id", userId);
    await supabaseAdmin.from("transactions").insert({
      user_id: userId,
      type: "refund",
      amount_kobo: match.stake_kobo,
      status: "completed",
      note: `${match.id} (cancelled)`,
      match_id: match.id,
    });
    return { ok: true };
  });



// ============ SERVER-AUTHORITATIVE SCORING ============
// Players submit their full input log. Server replays deterministically using the
// match's server_seed and writes the *verified* score. Client-submitted scores are
// never trusted. When both participants have submitted, the match is finalized
// (prize + fee + stats + notifications) in a single pass.

async function finalizeMatchIfReady(matchId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: m } = await supabaseAdmin.from("matches").select("*").eq("id", matchId).maybeSingle();
  if (!m) return;
  if (m.status === "completed") return;
  // Only finalize when both players (when there is an opponent) have a verified score.
  const hostDone = m.host_score != null;
  const oppDone = m.opponent_id == null || m.opponent_score != null;
  if (!hostDone || !oppDone) return;

  const hostScore = m.host_score ?? 0;
  const oppScore = m.opponent_score ?? 0;
  const isSolo = m.opponent_id == null;

  // Tiebreaker: when scores are equal, the player who survived more ticks wins.
  // (Prevents the "always draw on timer expiry" outcome when both hit 0–0 by chance.)
  let winnerId: string | null;
  let isDraw = false;
  if (isSolo) {
    winnerId = m.host_id;
  } else if (hostScore !== oppScore) {
    winnerId = hostScore > oppScore ? m.host_id : m.opponent_id;
  } else {
    const seed = seedFromString(m.server_seed as string);
    const hostTicks = m.host_inputs ? replay(seed, m.host_inputs as Input[]).ticks : 0;
    const oppTicks = m.opponent_inputs ? replay(seed, m.opponent_inputs as Input[]).ticks : 0;
    if (hostTicks > oppTicks) winnerId = m.host_id;
    else if (oppTicks > hostTicks) winnerId = m.opponent_id;
    else {
      winnerId = null;
      isDraw = true;
    }
  }

  const pool = m.stake_kobo * (isSolo ? 1 : 2);
  const fee = isSolo || isDraw ? 0 : Math.floor(pool * 0.1);
  const prize = pool - fee;

  await supabaseAdmin
    .from("matches")
    .update({
      status: "completed",
      winner_id: winnerId,
      completed_at: new Date().toISOString(),
    })
    .eq("id", m.id)
    .neq("status", "completed");

  const participants = [m.host_id, m.opponent_id].filter(Boolean) as string[];

  if (isDraw) {
    for (const uid of participants) {
      const { data: w } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", uid).maybeSingle();
      await supabaseAdmin.from("wallets").update({ balance_kobo: (w?.balance_kobo ?? 0) + m.stake_kobo }).eq("user_id", uid);
      await supabaseAdmin.from("transactions").insert({
        user_id: uid, type: "refund", amount_kobo: m.stake_kobo, status: "completed",
        note: `${m.id} (draw refund)`, match_id: m.id,
      });
      await supabaseAdmin.from("notifications").insert({
        user_id: uid, title: "Match drawn", body: `${m.id} ended ${hostScore}–${oppScore}`,
      });
    }
  } else if (winnerId) {
    const loserId = participants.find((p) => p !== winnerId);
    const { data: w } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", winnerId).maybeSingle();
    await supabaseAdmin.from("wallets").update({ balance_kobo: (w?.balance_kobo ?? 0) + prize }).eq("user_id", winnerId);
    const txs: any[] = [
      { user_id: winnerId, type: "prize", amount_kobo: prize, status: "completed", note: m.id, match_id: m.id },
    ];
    if (fee > 0) txs.push({ user_id: winnerId, type: "fee", amount_kobo: -fee, status: "completed", note: m.id, match_id: m.id });
    await supabaseAdmin.from("transactions").insert(txs);

    const { data: ws } = await supabaseAdmin.from("user_stats").select("*").eq("user_id", winnerId).maybeSingle();
    await supabaseAdmin.from("user_stats").update({
      wins: (ws?.wins ?? 0) + 1,
      win_streak: (ws?.win_streak ?? 0) + 1,
      total_winnings_kobo: (ws?.total_winnings_kobo ?? 0) + prize,
    }).eq("user_id", winnerId);

    if (loserId) {
      const { data: ls } = await supabaseAdmin.from("user_stats").select("*").eq("user_id", loserId).maybeSingle();
      await supabaseAdmin.from("user_stats").update({
        losses: (ls?.losses ?? 0) + 1,
        win_streak: 0,
      }).eq("user_id", loserId);
      await supabaseAdmin.from("notifications").insert([
        { user_id: winnerId, title: "Prize won", body: `₦${(prize / 100).toLocaleString()} credited from ${m.id}` },
        { user_id: loserId, title: "Match completed", body: `${m.id} ended ${hostScore}–${oppScore}` },
      ]);
    } else {
      await supabaseAdmin.from("notifications").insert({
        user_id: winnerId, title: "Solo run complete", body: `Stake refunded for ${m.id}`,
      });
    }
  }
}

export const submitMatchResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string; inputs: Input[] }) =>
    z
      .object({
        matchId: z.string().min(4).max(40),
        inputs: z
          .array(z.object({ t: z.number().int().min(0).max(TOTAL_TICKS - 1), d: z.enum(["U", "D", "L", "R"]) }))
          .max(TOTAL_TICKS + 4),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!validateInputShape(data.inputs)) throw new Error("Malformed inputs");

    const { data: match } = await supabaseAdmin
      .from("matches")
      .select("*")
      .eq("id", data.matchId)
      .maybeSingle();
    if (!match) throw new Error("Match not found");
    if (match.host_id !== userId && match.opponent_id !== userId) throw new Error("Not a participant");
    if (match.status === "completed") {
      const { data: row } = await supabase.from("matches").select("*").eq("id", match.id).single();
      const [hydrated] = await hydrateMatches(supabase, [row], userId);
      return hydrated;
    }

    const isHost = match.host_id === userId;
    if (isHost && match.host_score != null) throw new Error("Already submitted");
    if (!isHost && match.opponent_score != null) throw new Error("Already submitted");

    // Server-authoritative replay — this is the score that counts.
    const seed = seedFromString(match.server_seed as string);
    const verified = replay(seed, data.inputs as Input[]);

    const startedAt = match.started_at ?? new Date().toISOString();
    const patch = isHost
      ? { host_score: verified.score, host_inputs: data.inputs as any, status: "live" as const, started_at: startedAt }
      : { opponent_score: verified.score, opponent_inputs: data.inputs as any, status: "live" as const, started_at: startedAt };

    const { error: updErr } = await supabaseAdmin.from("matches").update(patch).eq("id", match.id);
    if (updErr) throw new Error(updErr.message);

    await finalizeMatchIfReady(match.id);

    const { data: row } = await supabase.from("matches").select("*").eq("id", match.id).single();
    const [hydrated] = await hydrateMatches(supabase, [row], userId);
    return hydrated;
  });

// ============ WALLET ============
export const listTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("transactions")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    return (data ?? []).map((t: any) => ({
      id: t.id,
      type: t.type,
      amount: toNaira(t.amount_kobo),
      status: t.status,
      createdAt: new Date(t.created_at).getTime(),
      note: t.note ?? undefined,
    }));
  });

export const deposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number; note?: string }) =>
    z.object({ amount: z.number().int().min(50).max(10_000_000), note: z.string().max(100).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const kobo = toKobo(data.amount);
    const { data: w } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", context.userId).maybeSingle();
    await supabaseAdmin.from("wallets").update({ balance_kobo: (w?.balance_kobo ?? 0) + kobo }).eq("user_id", context.userId);
    await supabaseAdmin.from("transactions").insert({
      user_id: context.userId,
      type: "deposit",
      amount_kobo: kobo,
      status: "completed",
      note: data.note ?? "Paystack card",
    });
    return { ok: true };
  });

export const withdraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number; note?: string }) =>
    z.object({ amount: z.number().int().min(50).max(10_000_000), note: z.string().max(100).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const kobo = toKobo(data.amount);
    const { data: w } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", context.userId).maybeSingle();
    if (!w || w.balance_kobo < kobo) throw new Error("Insufficient balance");
    await supabaseAdmin.from("wallets").update({ balance_kobo: w.balance_kobo - kobo }).eq("user_id", context.userId);
    await supabaseAdmin.from("transactions").insert({
      user_id: context.userId,
      type: "withdraw",
      amount_kobo: -kobo,
      status: "pending",
      note: data.note ?? "Bank transfer",
    });
    return { ok: true };
  });

// ============ LEADERBOARD ============
export const getLeaderboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: stats } = await context.supabase
      .from("user_stats")
      .select("user_id, wins, win_streak, total_winnings_kobo")
      .order("total_winnings_kobo", { ascending: false })
      .limit(50);
    const ids = (stats ?? []).map((s: any) => s.user_id);
    const { data: profiles } = await context.supabase
      .from("profiles")
      .select("id, username, avatar_seed")
      .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    return (stats ?? []).map((s: any) => {
      const p: any = byId.get(s.user_id);
      return {
        id: s.user_id,
        username: p?.username ? `@${p.username}` : "@player",
        avatarSeed: p?.avatar_seed ?? "x",
        totalWinnings: toNaira(s.total_winnings_kobo),
        wins: s.wins,
        winStreak: s.win_streak,
      };
    });
  });

// ============ NOTIFICATIONS ============
export const listNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("notifications")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    return (data ?? []).map((n: any) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      read: n.read,
      createdAt: new Date(n.created_at).getTime(),
    }));
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await context.supabase.from("notifications").update({ read: true }).eq("user_id", context.userId).eq("read", false);
    return { ok: true };
  });

// ============ DISPUTES ============
async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: admin only");
}

export const getMyAdminStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: roles }, { data: adminRows }, { data: profile }] = await Promise.all([
      supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId),
      supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin").limit(1),
      supabaseAdmin.from("profiles").select("username, email").eq("id", context.userId).maybeSingle(),
    ]);
    return {
      isAdmin: !!data,
      userId: context.userId,
      username: profile?.username ?? null,
      email: profile?.email ?? null,
      roles: (roles ?? []).map((r: any) => r.role as string),
      adminExists: (adminRows ?? []).length > 0,
    };
  });

export const claimFirstAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("claim_first_admin");
    if (error) throw new Error(error.message);
    return { granted: !!data };
  });

export const fileDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string; reason: string; evidence?: string }) =>
    z
      .object({
        matchId: z.string().min(4).max(40),
        reason: z.string().trim().min(8).max(500),
        evidence: z.string().trim().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: match } = await supabaseAdmin
      .from("matches")
      .select("id, host_id, opponent_id, status")
      .eq("id", data.matchId)
      .maybeSingle();
    if (!match) throw new Error("Match not found");
    if (match.host_id !== userId && match.opponent_id !== userId)
      throw new Error("Only match participants can file a dispute");
    if (match.status !== "completed")
      throw new Error("You can only dispute completed matches");

    // Prevent duplicate pending disputes from the same reporter on the same match.
    const { data: existing } = await supabase
      .from("disputes")
      .select("id")
      .eq("match_id", data.matchId)
      .eq("reporter_id", userId)
      .eq("status", "pending")
      .maybeSingle();
    if (existing) throw new Error("You already have a pending dispute on this match");

    const { data: row, error } = await supabase
      .from("disputes")
      .insert({
        match_id: data.matchId,
        reporter_id: userId,
        reason: data.reason,
        evidence: data.evidence ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    // Notify admins
    const { data: admins } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    if (admins && admins.length) {
      await supabaseAdmin.from("notifications").insert(
        admins.map((a: any) => ({
          user_id: a.user_id,
          title: "New dispute filed",
          body: `${data.matchId}: ${data.reason.slice(0, 80)}`,
        })),
      );
    }
    return row;
  });

export const listMyDisputes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("disputes")
      .select("*")
      .eq("reporter_id", context.userId)
      .order("created_at", { ascending: false });
    return data ?? [];
  });

export const adminListDisputes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: disputes } = await supabaseAdmin
      .from("disputes")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    const reporterIds = Array.from(new Set((disputes ?? []).map((d: any) => d.reporter_id)));
    const matchIds = Array.from(new Set((disputes ?? []).map((d: any) => d.match_id)));
    const [{ data: profiles }, { data: matches }] = await Promise.all([
      reporterIds.length
        ? supabaseAdmin.from("profiles").select("id, username").in("id", reporterIds)
        : Promise.resolve({ data: [] as any[] }),
      matchIds.length
        ? supabaseAdmin
            .from("matches")
            .select("id, host_id, opponent_id, host_score, opponent_score, winner_id, stake_kobo, status, completed_at")
            .in("id", matchIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const pBy = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    const mBy = new Map((matches ?? []).map((m: any) => [m.id, m]));
    return (disputes ?? []).map((d: any) => ({
      ...d,
      reporter_username: (pBy.get(d.reporter_id) as any)?.username ?? "unknown",
      match: mBy.get(d.match_id) ?? null,
    }));
  });

export const adminResolveDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { disputeId: string; decision: "upheld" | "rejected" | "refunded"; note?: string }) =>
    z
      .object({
        disputeId: z.string().uuid(),
        decision: z.enum(["upheld", "rejected", "refunded"]),
        note: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: dispute } = await supabaseAdmin
      .from("disputes")
      .select("*")
      .eq("id", data.disputeId)
      .maybeSingle();
    if (!dispute) throw new Error("Dispute not found");
    if (dispute.status !== "pending") throw new Error("Dispute already resolved");

    await supabaseAdmin
      .from("disputes")
      .update({
        status: data.decision,
        admin_note: data.note ?? null,
        resolver_id: context.userId,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", data.disputeId);

    // "refunded" decision returns the reporter's stake from the match.
    if (data.decision === "refunded") {
      const { data: match } = await supabaseAdmin
        .from("matches")
        .select("stake_kobo")
        .eq("id", dispute.match_id)
        .maybeSingle();
      if (match) {
        const { data: w } = await supabaseAdmin
          .from("wallets")
          .select("balance_kobo")
          .eq("user_id", dispute.reporter_id)
          .maybeSingle();
        await supabaseAdmin
          .from("wallets")
          .update({ balance_kobo: (w?.balance_kobo ?? 0) + match.stake_kobo })
          .eq("user_id", dispute.reporter_id);
        await supabaseAdmin.from("transactions").insert({
          user_id: dispute.reporter_id,
          type: "refund",
          amount_kobo: match.stake_kobo,
          status: "completed",
          note: `${dispute.match_id} (dispute refund)`,
          match_id: dispute.match_id,
        });
      }
    }

    await supabaseAdmin.from("notifications").insert({
      user_id: dispute.reporter_id,
      title: `Dispute ${data.decision}`,
      body: `${dispute.match_id}${data.note ? `: ${data.note.slice(0, 100)}` : ""}`,
    });

    return { ok: true };
  });

export const adminListMatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("matches")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);
    return hydrateMatches(supabaseAdmin, data ?? []);
  });

