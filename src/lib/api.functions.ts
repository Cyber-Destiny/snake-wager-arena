import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { replay, seedFromString, validateInputShape, TOTAL_TICKS, TICK_MS, type Input } from "./snake-engine";
import { enforceRateLimit, logServerError } from "./server-ops";

const toKobo = (naira: number) => Math.round(naira * 100);
const toNaira = (kobo: number | null | undefined) => (kobo == null ? 0 : Math.round(kobo) / 100);

const randId = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
};

// Current document versions; bump when policies change.
export const TOS_VERSION = "2026-06-12";
export const PRIVACY_VERSION = "2026-06-12";

// Users whose referral has already been mirrored to the affiliate portal in
// this process. Purely to avoid a redundant call on every getMe; it resets on
// redeploy, and the portal rejects duplicates anyway, so a stale miss is free.
const partnersSynced = new Set<string>();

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

    // Mirror the referral registration to the affiliate portal. Deliberately
    // not awaited: this is a hot path, and the deposit/wager mirrors register
    // the player themselves if this one is cut short by the runtime.
    const refCode = (profile as any)?.referred_by_code as string | null | undefined;
    if (refCode && profile?.username && !partnersSynced.has(userId)) {
      partnersSynced.add(userId);
      const { reportSignup, mirror } = await import("./partners-bridge.server");
      mirror(
        reportSignup({
          referralCode: refCode,
          username: profile.username,
          email: (profile as any)?.email ?? null,
        }),
      );
    }

    return {
      id: userId,
      username: profile?.username ?? "player",
      avatarSeed: profile?.avatar_seed ?? userId.slice(0, 8),
      fullName: (profile as any)?.full_name ?? null,
      email: (profile as any)?.email ?? null,
      phone: (profile as any)?.phone ?? null,
      dob: (profile as any)?.dob ?? null,
      kycStatus: (profile as any)?.kyc_status ?? "unverified",
      isSuspended: !!(profile as any)?.is_suspended,
      suspendedReason: (profile as any)?.suspended_reason ?? null,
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

export const updateDob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { dob: string }) =>
    z
      .object({
        dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const birth = new Date(data.dob);
    const ageMs = Date.now() - birth.getTime();
    const age = ageMs / (365.25 * 24 * 60 * 60 * 1000);
    if (!Number.isFinite(age) || age < 18 || age > 120) throw new Error("You must be at least 18");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ dob: data.dob } as any)
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ CONSENT ============
export const getMyConsent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("user_consents")
      .select("*")
      .eq("user_id", context.userId)
      .order("accepted_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const isCurrent =
      !!data &&
      (data as any).tos_version === TOS_VERSION &&
      (data as any).privacy_version === PRIVACY_VERSION;
    return { hasConsent: isCurrent, current: data, tosVersion: TOS_VERSION, privacyVersion: PRIVACY_VERSION };
  });

export const recordConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ageConfirmed: boolean; responsibleGamingAck: boolean }) =>
    z
      .object({ ageConfirmed: z.boolean(), responsibleGamingAck: z.boolean() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!data.ageConfirmed) throw new Error("You must confirm you are 18 or older");
    const { error } = await context.supabase.from("user_consents").insert({
      user_id: context.userId,
      tos_version: TOS_VERSION,
      privacy_version: PRIVACY_VERSION,
      age_confirmed: true,
      responsible_gaming_ack: data.responsibleGamingAck,
    } as any);
    if (error && !/duplicate key/i.test(error.message)) throw new Error(error.message);
    return { ok: true };
  });

// ============ MATCHES ============
const mapMatch = (m: any, hostProfile?: any, oppProfile?: any, viewerId?: string, serverSeed?: string) => {
  const isParticipant = !!viewerId && (m.host_id === viewerId || m.opponent_id === viewerId);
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
    serverSeed: isParticipant ? serverSeed : undefined,
    hostSubmitted: m.host_score != null,
    opponentSubmitted: m.opponent_score != null,
  };
};

async function hydrateMatches(supabase: any, matches: any[], viewerId?: string) {
  const ids = new Set<string>();
  const participantMatchIds: string[] = [];
  for (const m of matches) {
    if (m.host_id) ids.add(m.host_id);
    if (m.opponent_id) ids.add(m.opponent_id);
    if (viewerId && (m.host_id === viewerId || m.opponent_id === viewerId)) {
      participantMatchIds.push(m.id);
    }
  }
  let profilesById = new Map<string, any>();
  if (ids.size > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, username, avatar_seed")
      .in("id", Array.from(ids));
    profilesById = new Map((profiles ?? []).map((p: any) => [p.id, p]));
  }
  const seedsById = new Map<string, string>();
  if (participantMatchIds.length > 0) {
    const { data: secrets } = await supabase
      .from("match_secrets")
      .select("match_id, server_seed")
      .in("match_id", participantMatchIds);
    for (const s of (secrets ?? []) as any[]) seedsById.set(s.match_id, s.server_seed);
  }
  return matches.map((m) =>
    mapMatch(
      m,
      profilesById.get(m.host_id),
      m.opponent_id ? profilesById.get(m.opponent_id) : undefined,
      viewerId,
      seedsById.get(m.id),
    ),
  );
}

export const listMatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("matches")
      .select("*")
      .or(`status.eq.open,host_id.eq.${userId},opponent_id.eq.${userId}`)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return hydrateMatches(supabaseAdmin, data ?? [], userId);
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
    await enforceRateLimit(supabase, userId, "match_create");
    const stakeKobo = toKobo(data.stake);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let matchId = "";
    for (let i = 0; i < 5; i++) {
      const candidate = "DUEL-" + randId();
      const { data: existing } = await supabaseAdmin.from("matches").select("id").eq("id", candidate).maybeSingle();
      if (!existing) { matchId = candidate; break; }
    }
    if (!matchId) throw new Error("Could not allocate match id");

    const seed = crypto.randomUUID();
    const { error } = await supabaseAdmin.rpc("match_create", {
      _uid: userId, _id: matchId, _stake: stakeKobo, _vis: data.visibility, _seed: seed,
    });
    if (error) throw new Error(error.message);

    const { data: row } = await supabaseAdmin.from("matches").select("*").eq("id", matchId).single();
    const [hydrated] = await hydrateMatches(supabaseAdmin, [row], userId);
    return hydrated;
  });

export const joinMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string }) =>
    z.object({ matchId: z.string().min(4).max(40) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await enforceRateLimit(supabase, userId, "match_join");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("match_join", { _uid: userId, _mid: data.matchId.toUpperCase() });
    if (error) throw new Error(error.message);
    const { data: row } = await supabaseAdmin.from("matches").select("*").eq("id", data.matchId.toUpperCase()).single();
    const [hydrated] = await hydrateMatches(supabaseAdmin, [row], userId);
    return hydrated;
  });


export const cancelMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string }) =>
    z.object({ matchId: z.string().min(4).max(40) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, context.userId, "match_cancel");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("match_cancel", { _uid: context.userId, _mid: data.matchId.toUpperCase() });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ SERVER-AUTHORITATIVE SCORING ============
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
    await enforceRateLimit(supabase, userId, "match_submit");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!validateInputShape(data.inputs)) throw new Error("Malformed inputs");

    const { data: match } = await supabaseAdmin.from("matches").select("*").eq("id", data.matchId).maybeSingle();
    if (!match) throw new Error("Match not found");
    if (match.host_id !== userId && match.opponent_id !== userId) throw new Error("Not a participant");
    if (match.status === "completed") {
      const { data: row } = await supabaseAdmin.from("matches").select("*").eq("id", match.id).single();
      const [hydrated] = await hydrateMatches(supabaseAdmin, [row], userId);

      return hydrated;
    }
    const isHost = match.host_id === userId;
    if (isHost && match.host_score != null) throw new Error("Already submitted");
    if (!isHost && match.opponent_score != null) throw new Error("Already submitted");

    // Anti-cheat: if started_at is known, the submission cannot arrive too soon for the input count.
    // Each input requires at least one tick wall-clock to produce.
    const startedMs = match.started_at ? new Date(match.started_at).getTime() : null;
    if (startedMs != null) {
      const minElapsed = Math.min(data.inputs.length, TOTAL_TICKS) * TICK_MS;
      const elapsed = Date.now() - startedMs;
      // Allow 200ms grace for clock skew.
      if (elapsed + 200 < minElapsed * 0.8) {
        throw new Error("Submission too fast");
      }
    }

    // Fetch seed from match_secrets (server-only).
    const { data: secret } = await supabaseAdmin
      .from("match_secrets")
      .select("server_seed")
      .eq("match_id", match.id)
      .single();
    if (!secret) throw new Error("Match secret missing");
    const seed = seedFromString((secret as any).server_seed as string);
    const verified = replay(seed, data.inputs as Input[]);

    const startedAt = match.started_at ?? new Date().toISOString();
    const nowIso = new Date().toISOString();
    const matchPatch = isHost
      ? { host_score: verified.score, status: "live" as const, started_at: startedAt, host_submitted_at: nowIso }
      : { opponent_score: verified.score, status: "live" as const, started_at: startedAt, opponent_submitted_at: nowIso };
    const { error: updErr } = await supabaseAdmin.from("matches").update(matchPatch).eq("id", match.id);
    if (updErr) throw new Error(updErr.message);
    const secretPatch = isHost
      ? { host_inputs: data.inputs as any, updated_at: nowIso }
      : { opponent_inputs: data.inputs as any, updated_at: nowIso };
    const { error: secErr } = await supabaseAdmin.from("match_secrets").update(secretPatch).eq("match_id", match.id);
    if (secErr) throw new Error(secErr.message);

    await supabaseAdmin.from("match_events").insert({
      match_id: match.id, actor_id: userId, event: "submitted",
      details: { score: verified.score, ticks: verified.ticks, role: isHost ? "host" : "opponent" } as any,
    });

    // Trigger finalize when both done
    const both = isHost ? match.opponent_score != null : match.host_score != null;
    if (both || match.opponent_id == null) {
      // Canonical server-side re-verification: re-replay both sides from stored
      // inputs and reconcile any score drift before finalization. This guards
      // against tampered host_score/opponent_score columns (admin SQL, future
      // bugs, race conditions) — the RPC is only ever called with values that
      // match a fresh deterministic replay of the stored input log.
      const { data: m2 } = await supabaseAdmin
        .from("matches")
        .select("host_id, opponent_id, host_score, opponent_score")
        .eq("id", match.id)
        .single();
      const { data: sec2 } = await supabaseAdmin
        .from("match_secrets")
        .select("server_seed, host_inputs, opponent_inputs")
        .eq("match_id", match.id)
        .single();
      const s2 = seedFromString((sec2 as any).server_seed);
      const hostInputs = ((sec2 as any).host_inputs ?? []) as Input[];
      const oppInputs = ((sec2 as any).opponent_inputs ?? []) as Input[];

      // Input shape guard before replay (defense in depth)
      if (!validateInputShape(hostInputs) || !validateInputShape(oppInputs)) {
        await logServerError({
          source: "server", route: "submitMatchResult/finalize", userId,
          message: "Malformed stored inputs at finalize",
          meta: { matchId: match.id },
        });
        throw new Error("Stored inputs failed validation");
      }

      const hostReplay = hostInputs.length ? replay(s2, hostInputs) : { score: 0, ticks: 0, alive: true };
      const oppReplay = (m2 as any).opponent_id && oppInputs.length
        ? replay(s2, oppInputs)
        : { score: 0, ticks: 0, alive: true };

      const storedHost = (m2 as any).host_score as number | null;
      const storedOpp = (m2 as any).opponent_score as number | null;
      const hostMismatch = storedHost != null && storedHost !== hostReplay.score;
      const oppMismatch = storedOpp != null && storedOpp !== oppReplay.score;

      if (hostMismatch || oppMismatch) {
        // Reconcile: write authoritative replay scores back and log the drift.
        await supabaseAdmin
          .from("matches")
          .update({ host_score: hostReplay.score, opponent_score: (m2 as any).opponent_id ? oppReplay.score : null })
          .eq("id", match.id);
        await supabaseAdmin.from("match_events").insert({
          match_id: match.id, actor_id: null, event: "score_reconciled",
          details: {
            stored: { host: storedHost, opponent: storedOpp },
            verified: { host: hostReplay.score, opponent: oppReplay.score },
          } as any,
        });
        await logServerError({
          source: "server", route: "submitMatchResult/finalize", userId,
          message: "Score drift detected and reconciled at finalize",
          meta: { matchId: match.id, hostMismatch, oppMismatch, storedHost, storedOpp, verifiedHost: hostReplay.score, verifiedOpp: oppReplay.score },
        });
      }

      const { error: finErr } = await supabaseAdmin.rpc("match_finalize", {
        _mid: match.id, _host_ticks: hostReplay.ticks, _opp_ticks: oppReplay.ticks,
      });
      if (finErr) {
        await logServerError({ source: "server", route: "submitMatchResult/finalize", userId, message: finErr.message, meta: { matchId: match.id } });
        throw new Error(finErr.message);
      }

      // Both players staked `stake_kobo`, so both count as wagers for whoever
      // referred them. Strictly after finalize, and never allowed to throw —
      // the match is settled and payouts are done by this point.
      try {
        const participantIds = [match.host_id, match.opponent_id].filter(Boolean) as string[];
        const { data: participants } = await supabaseAdmin
          .from("profiles")
          .select("id, username, email, referred_by_code")
          .in("id", participantIds);
        const { reportWager } = await import("./partners-bridge.server");
        for (const p of participants ?? []) {
          if (!p.referred_by_code || !p.username) continue;
          await reportWager({
            referralCode: p.referred_by_code,
            username: p.username,
            amountKobo: match.stake_kobo,
            email: p.email,
          });
        }
      } catch (e) {
        console.error("[partners] wager mirror failed", e);
      }
    }

    const { data: row } = await supabaseAdmin.from("matches").select("*").eq("id", match.id).single();
    const [hydrated] = await hydrateMatches(supabaseAdmin, [row], userId);

    return hydrated;
  });

// Match replay for post-game viewer (participants + admins).
export const getMatchReplay = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string }) => z.object({ matchId: z.string().min(4).max(40) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: m } = await supabaseAdmin.from("matches").select("*").eq("id", data.matchId).maybeSingle();
    if (!m) throw new Error("Match not found");
    const { data: roleData } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const isAdmin = !!roleData;
    if (!isAdmin && m.host_id !== context.userId && m.opponent_id !== context.userId) {
      throw new Error("Not allowed");
    }
    const { data: sec } = await supabaseAdmin
      .from("match_secrets")
      .select("server_seed, host_inputs, opponent_inputs")
      .eq("match_id", data.matchId)
      .maybeSingle();
    return {
      id: m.id,
      seed: ((sec as any)?.server_seed ?? "") as string,
      hostInputs: (((sec as any)?.host_inputs) ?? []) as Input[],
      opponentInputs: (((sec as any)?.opponent_inputs) ?? []) as Input[],
      hostScore: m.host_score, opponentScore: m.opponent_score,
      winnerId: m.winner_id, hostId: m.host_id, opponentId: m.opponent_id,
    };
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
      id: t.id, type: t.type, amount: toNaira(t.amount_kobo),
      status: t.status, createdAt: new Date(t.created_at).getTime(), note: t.note ?? undefined,
    }));
  });

// (DEV/DEMO `deposit` server function removed — all real-money deposits flow through Paystack webhooks.)



// Withdrawals now go to a queue for manual review. Funds are reserved (debited) only on admin approval.
export const requestWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number; bankName: string; accountNumber: string; accountName: string }) =>
    z
      .object({
        amount: z.number().int().min(500).max(10_000_000),
        bankName: z.string().trim().min(2).max(80),
        accountNumber: z.string().trim().regex(/^\d{8,12}$/, "Enter a valid account number"),
        accountName: z.string().trim().min(2).max(120),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, context.userId, "wallet_withdraw");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: w } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", context.userId).maybeSingle();
    const kobo = toKobo(data.amount);
    if (!w || w.balance_kobo < kobo) throw new Error("Insufficient balance");
    const { data: pending } = await supabaseAdmin
      .from("withdrawal_requests").select("id").eq("user_id", context.userId).eq("status", "pending").maybeSingle();
    if (pending) throw new Error("You already have a pending withdrawal");
    await supabaseAdmin.from("withdrawal_requests").insert({
      user_id: context.userId, amount_kobo: kobo,
      bank_name: data.bankName, account_number: data.accountNumber, account_name: data.accountName,
    } as any);
    return { ok: true };
  });

export const listMyWithdrawals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("withdrawal_requests").select("*")
      .eq("user_id", context.userId).order("created_at", { ascending: false });
    return data ?? [];
  });

// Kept for backwards-compat with existing wallet UI; routes to queue.
export const withdraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number; note?: string }) =>
    z.object({ amount: z.number().int().min(500).max(10_000_000), note: z.string().max(100).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, context.userId, "wallet_withdraw");
    // Treat note as "BankName ****1234" for demo path; production uses requestWithdrawal.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: w } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", context.userId).maybeSingle();
    const kobo = toKobo(data.amount);
    if (!w || w.balance_kobo < kobo) throw new Error("Insufficient balance");
    await supabaseAdmin.from("withdrawal_requests").insert({
      user_id: context.userId, amount_kobo: kobo,
      bank_name: data.note ?? "Bank transfer", account_number: "0000000000", account_name: "Pending KYC",
    } as any);
    return { ok: true };
  });

// ============ LEADERBOARD ============
export const getLeaderboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: stats } = await supabaseAdmin
      .from("user_stats")
      .select("user_id, wins, win_streak, total_winnings_kobo")
      .order("total_winnings_kobo", { ascending: false })
      .limit(50);
    const ids = (stats ?? []).map((s: any) => s.user_id);
    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id, username, avatar_seed")
      .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);

    const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    return (stats ?? []).map((s: any) => {
      const p: any = byId.get(s.user_id);
      return {
        id: s.user_id,
        username: p?.username ? `@${p.username}` : "@player",
        avatarSeed: p?.avatar_seed ?? "x",
        totalWinnings: toNaira(s.total_winnings_kobo),
        wins: s.wins, winStreak: s.win_streak,
      };
    });
  });

// ============ NOTIFICATIONS ============
export const listNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("notifications").select("*").eq("user_id", context.userId)
      .order("created_at", { ascending: false }).limit(50);
    return (data ?? []).map((n: any) => ({
      id: n.id, title: n.title, body: n.body, read: n.read,
      createdAt: new Date(n.created_at).getTime(),
    }));
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await context.supabase.from("notifications").update({ read: true }).eq("user_id", context.userId).eq("read", false);
    return { ok: true };
  });

// ============ ACCOUNT ============
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { confirm: string }) =>
    z.object({ confirm: z.string() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.confirm !== "DELETE") throw new Error('Type "DELETE" to confirm');
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Block delete if there's money in wallet or pending withdrawals or active matches
    const [{ data: wallet }, { data: pendingW }, { data: activeM }] = await Promise.all([
      supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", context.userId).maybeSingle(),
      supabaseAdmin.from("withdrawal_requests").select("id").eq("user_id", context.userId).eq("status", "pending").maybeSingle(),
      supabaseAdmin.from("matches").select("id").or(`host_id.eq.${context.userId},opponent_id.eq.${context.userId}`).in("status", ["open", "ready", "live"]).maybeSingle(),
    ]);
    if ((wallet?.balance_kobo ?? 0) > 0) throw new Error("Withdraw your balance before deleting");
    if (pendingW) throw new Error("You have a pending withdrawal");
    if (activeM) throw new Error("You have an active match in progress");
    // Anonymize profile (keep ledger for AML compliance) and delete auth user.
    await supabaseAdmin.from("profiles").update({
      username: `deleted_${context.userId.slice(0, 8)}`,
      full_name: null, email: null, phone: null, deleted_at: new Date().toISOString(),
    } as any).eq("id", context.userId);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) throw new Error(error.message);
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
    const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: roles }, { data: adminRows }, { data: profile }] = await Promise.all([
      supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId),
      supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin").limit(1),
      supabaseAdmin.from("profiles").select("username, email").eq("id", context.userId).maybeSingle(),
    ]);
    return {
      isAdmin: !!data, userId: context.userId,
      username: profile?.username ?? null, email: (profile as any)?.email ?? null,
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
    await enforceRateLimit(supabase, userId, "dispute_file");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: match } = await supabaseAdmin
      .from("matches").select("id, host_id, opponent_id, status").eq("id", data.matchId).maybeSingle();
    if (!match) throw new Error("Match not found");
    if (match.host_id !== userId && match.opponent_id !== userId)
      throw new Error("Only match participants can file a dispute");
    if (match.status !== "completed")
      throw new Error("You can only dispute completed matches");
    const { data: existing } = await supabase
      .from("disputes").select("id")
      .eq("match_id", data.matchId).eq("reporter_id", userId).eq("status", "pending").maybeSingle();
    if (existing) throw new Error("You already have a pending dispute on this match");
    const { data: row, error } = await supabase.from("disputes").insert({
      match_id: data.matchId, reporter_id: userId,
      reason: data.reason, evidence: data.evidence ?? null,
    }).select("*").single();
    if (error) throw new Error(error.message);
    const { data: admins } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
    if (admins && admins.length) {
      await supabaseAdmin.from("notifications").insert(
        admins.map((a: any) => ({
          user_id: a.user_id, title: "New dispute filed",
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
      .from("disputes").select("*").eq("reporter_id", context.userId)
      .order("created_at", { ascending: false });
    return data ?? [];
  });

export const adminListDisputes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: disputes } = await supabaseAdmin
      .from("disputes").select("*").order("created_at", { ascending: false }).limit(200);
    const reporterIds = Array.from(new Set((disputes ?? []).map((d: any) => d.reporter_id)));
    const matchIds = Array.from(new Set((disputes ?? []).map((d: any) => d.match_id)));
    const [{ data: profiles }, { data: matches }] = await Promise.all([
      reporterIds.length
        ? supabaseAdmin.from("profiles").select("id, username").in("id", reporterIds)
        : Promise.resolve({ data: [] as any[] }),
      matchIds.length
        ? supabaseAdmin.from("matches")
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
    const { data: dispute } = await supabaseAdmin.from("disputes").select("*").eq("id", data.disputeId).maybeSingle();
    if (!dispute) throw new Error("Dispute not found");
    if (dispute.status !== "pending") throw new Error("Dispute already resolved");
    await supabaseAdmin.from("disputes").update({
      status: data.decision, admin_note: data.note ?? null,
      resolver_id: context.userId, resolved_at: new Date().toISOString(),
    }).eq("id", data.disputeId);
    if (data.decision === "refunded") {
      const { data: match } = await supabaseAdmin.from("matches").select("stake_kobo").eq("id", dispute.match_id).maybeSingle();
      if (match) {
        await supabaseAdmin.rpc("wallet_credit_locked", { _uid: dispute.reporter_id, _amount: match.stake_kobo });
        await supabaseAdmin.from("transactions").insert({
          user_id: dispute.reporter_id, type: "refund",
          amount_kobo: match.stake_kobo, status: "completed",
          note: `${dispute.match_id} (dispute refund)`, match_id: dispute.match_id,
        });
      }
    }
    await supabaseAdmin.from("notifications").insert({
      user_id: dispute.reporter_id,
      title: `Dispute ${data.decision}`,
      body: `${dispute.match_id}${data.note ? `: ${data.note.slice(0, 100)}` : ""}`,
    });
    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId, action: "dispute_resolve",
      target_table: "disputes", target_id: data.disputeId,
      details: { decision: data.decision, note: data.note ?? null } as any,
    });
    return { ok: true };
  });

export const adminListMatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("matches").select("*")
      .order("created_at", { ascending: false }).limit(50);
    return hydrateMatches(supabaseAdmin, data ?? []);
  });

// ============ ADMIN: USERS ============
export const adminSearchUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { q: string }) =>
    z.object({ q: z.string().trim().max(120) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const q = data.q.replace(/^@/, "");
    let query = supabaseAdmin.from("profiles").select("id, username, email, phone, is_suspended, suspended_reason, kyc_status, created_at, dob").order("created_at", { ascending: false }).limit(25);
    if (q.length >= 2) query = query.or(`username.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r: any) => r.id);
    const { data: wallets } = ids.length
      ? await supabaseAdmin.from("wallets").select("user_id, balance_kobo").in("user_id", ids)
      : { data: [] as any[] };
    const wBy = new Map((wallets ?? []).map((w: any) => [w.user_id, w.balance_kobo]));
    return (rows ?? []).map((r: any) => ({
      id: r.id, username: r.username, email: r.email, phone: r.phone,
      isSuspended: !!r.is_suspended, suspendedReason: r.suspended_reason,
      kycStatus: r.kyc_status, dob: r.dob,
      balance: toNaira(wBy.get(r.id) ?? 0),
      createdAt: r.created_at,
    }));
  });

export const adminSetSuspended = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; suspend: boolean; reason?: string }) =>
    z.object({ userId: z.string().uuid(), suspend: z.boolean(), reason: z.string().max(300).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("user_set_suspended", {
      _admin: context.userId, _uid: data.userId, _suspend: data.suspend, _reason: data.reason ?? "",
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminWalletAdjust = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; delta: number; reason: string }) =>
    z.object({
      userId: z.string().uuid(),
      delta: z.number().int().min(-10_000_000).max(10_000_000),
      reason: z.string().trim().min(3).max(300),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("wallet_admin_adjust", {
      _admin: context.userId, _uid: data.userId, _delta: toKobo(data.delta), _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ ADMIN: WITHDRAWALS ============
export const adminListWithdrawals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("withdrawal_requests").select("*")
      .order("created_at", { ascending: false }).limit(100);
    const ids = Array.from(new Set((data ?? []).map((d: any) => d.user_id)));
    const { data: profiles } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, username, email").in("id", ids)
      : { data: [] as any[] };
    const pBy = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    return (data ?? []).map((r: any) => ({
      ...r,
      amount: toNaira(r.amount_kobo),
      profile: pBy.get(r.user_id) ?? null,
    }));
  });

export const adminReviewWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; decision: "approve" | "reject" | "mark_paid"; note?: string }) =>
    z.object({
      id: z.string().uuid(),
      decision: z.enum(["approve", "reject", "mark_paid"]),
      note: z.string().max(500).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: req } = await supabaseAdmin.from("withdrawal_requests").select("*").eq("id", data.id).maybeSingle();
    if (!req) throw new Error("Withdrawal not found");

    if (data.decision === "approve") {
      if (req.status !== "pending") throw new Error("Already reviewed");
      // Debit wallet now that admin approved.
      const { error: debErr } = await supabaseAdmin.rpc("wallet_debit_locked", {
        _uid: req.user_id, _amount: req.amount_kobo,
      });
      if (debErr) throw new Error(debErr.message);
      await supabaseAdmin.from("transactions").insert({
        user_id: req.user_id, type: "withdraw", amount_kobo: -req.amount_kobo,
        status: "completed", note: `withdrawal ${req.id} approved`,
      });
      await supabaseAdmin.from("withdrawal_requests").update({
        status: "approved", admin_note: data.note ?? null,
        reviewed_by: context.userId, reviewed_at: new Date().toISOString(),
      }).eq("id", req.id);
      await supabaseAdmin.from("notifications").insert({
        user_id: req.user_id, title: "Withdrawal approved",
        body: `₦${(req.amount_kobo / 100).toLocaleString()} will be sent to your bank`,
      });
    } else if (data.decision === "reject") {
      await supabaseAdmin.from("withdrawal_requests").update({
        status: "rejected", admin_note: data.note ?? null,
        reviewed_by: context.userId, reviewed_at: new Date().toISOString(),
      }).eq("id", req.id);
      await supabaseAdmin.from("notifications").insert({
        user_id: req.user_id, title: "Withdrawal rejected",
        body: data.note ?? "Your withdrawal was rejected",
      });
    } else if (data.decision === "mark_paid") {
      if (req.status !== "approved") throw new Error("Must approve first");
      await supabaseAdmin.from("withdrawal_requests").update({
        status: "paid", admin_note: data.note ?? null,
      }).eq("id", req.id);
      await supabaseAdmin.from("notifications").insert({
        user_id: req.user_id, title: "Withdrawal paid",
        body: `₦${(req.amount_kobo / 100).toLocaleString()} has been sent`,
      });
    }

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId, action: `withdrawal_${data.decision}`,
      target_table: "withdrawal_requests", target_id: req.id,
      details: { note: data.note ?? null } as any,
    });
    return { ok: true };
  });

// Admin metrics for the dashboard.
export const adminMetrics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [{ count: usersToday }, { count: matchesToday }, { count: pendingDisp }, { count: pendingW }] = await Promise.all([
      supabaseAdmin.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", since),
      supabaseAdmin.from("matches").select("id", { count: "exact", head: true }).gte("created_at", since),
      supabaseAdmin.from("disputes").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabaseAdmin.from("withdrawal_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    return {
      newUsers24h: usersToday ?? 0,
      matches24h: matchesToday ?? 0,
      pendingDisputes: pendingDisp ?? 0,
      pendingWithdrawals: pendingW ?? 0,
    };
  });

// ============ ADMIN: OPS DASHBOARD ============
export const adminOps = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const stuckCutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const [
      { data: errors },
      { data: stuckRows },
      { count: pendingW },
      { count: failedW },
      { data: heartbeat },
    ] = await Promise.all([
      supabaseAdmin
        .from("error_log")
        .select("id, created_at, source, route, message, user_id")
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("matches")
        .select("id, status, created_at, host_id, opponent_id, stake_kobo")
        .in("status", ["ready", "live"])
        .lt("created_at", stuckCutoff)
        .order("created_at", { ascending: true })
        .limit(50),
      supabaseAdmin.from("withdrawal_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabaseAdmin.from("withdrawal_requests").select("id", { count: "exact", head: true }).eq("status", "failed"),
      supabaseAdmin.from("cron_heartbeat").select("*"),
    ]);

    const { data: walletRows } = await supabaseAdmin.from("wallets").select("balance_kobo");
    const { data: txRows } = await supabaseAdmin
      .from("transactions")
      .select("amount_kobo")
      .eq("status", "completed");
    const walletTotal = (walletRows ?? []).reduce((s: number, r: any) => s + (r.balance_kobo ?? 0), 0);
    const txTotal = (txRows ?? []).reduce((s: number, r: any) => s + (r.amount_kobo ?? 0), 0);

    return {
      errors: errors ?? [],
      stuckMatches: stuckRows ?? [],
      pendingWithdrawals: pendingW ?? 0,
      failedWithdrawals: failedW ?? 0,
      heartbeat: heartbeat ?? [],
      walletIntegrity: {
        walletTotalKobo: walletTotal,
        txTotalKobo: txTotal,
        deltaKobo: walletTotal - txTotal,
      },
    };
  });
