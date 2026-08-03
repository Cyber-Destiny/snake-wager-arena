import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Collusion and multi-accounting detection.
//
// Head-to-head wagering has an obvious abuse: two accounts controlled by one
// person, or two people who have agreed to it, arrange matches and deliberately
// lose to move money. It launders deposits, and with the affiliate programme
// live it also farms commission — deposit, self-match, withdraw, collect a share
// of the platform revenue you just generated for yourself.
//
// Nothing here blocks anyone. It surfaces pairs worth a human look, because
// automatic punishment on a heuristic will eventually ban a pair of flatmates
// who genuinely just play each other a lot. Ranking and reviewing is the right
// posture; the signals below are ordered so the worst offenders float up.
//
// Deliberately built on tables that already exist, so it needs no migration.

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: admin only");
}

/** Stable key for an unordered pair of players. */
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

type PairStat = {
  a: string;
  b: string;
  matches: number;
  aWins: number;
  bWins: number;
  totalStakeKobo: number;
  /** Positive = money moved from b to a. */
  netKoboToA: number;
  firstAt: string;
  lastAt: string;
};

export const adminListCollusionSignals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { days?: number; minMatches?: number }) =>
    z
      .object({
        days: z.number().int().min(1).max(365).default(90),
        minMatches: z.number().int().min(2).max(100).default(4),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const since = new Date(Date.now() - data.days * 24 * 60 * 60 * 1000).toISOString();

    const { data: matches } = await supabaseAdmin
      .from("matches")
      .select("id, host_id, opponent_id, stake_kobo, winner_id, completed_at")
      .eq("status", "completed")
      .gte("completed_at", since)
      .order("completed_at", { ascending: false })
      .limit(5000);

    const rows = (matches ?? []).filter((m: any) => m.host_id && m.opponent_id);

    // Per-pair aggregates, plus per-player totals so we can measure how much of
    // someone's activity is spent against one specific opponent. A player whose
    // matches are almost entirely against a single partner is far more
    // interesting than one who happens to have met them a few times.
    const pairs = new Map<string, PairStat>();
    const playerMatches = new Map<string, number>();

    for (const m of rows) {
      // Both are non-null here: the filter above dropped solo/open matches.
      const hostId = m.host_id as string;
      const oppId = m.opponent_id as string;

      const key = pairKey(hostId, oppId);
      const [a, b] = key.split("|");
      playerMatches.set(hostId, (playerMatches.get(hostId) ?? 0) + 1);
      playerMatches.set(oppId, (playerMatches.get(oppId) ?? 0) + 1);

      const at = m.completed_at ?? "";
      const cur =
        pairs.get(key) ??
        ({ a, b, matches: 0, aWins: 0, bWins: 0, totalStakeKobo: 0, netKoboToA: 0, firstAt: at, lastAt: at } as PairStat);

      cur.matches += 1;
      cur.totalStakeKobo += m.stake_kobo ?? 0;
      if (m.winner_id === a) {
        cur.aWins += 1;
        cur.netKoboToA += m.stake_kobo ?? 0;
      } else if (m.winner_id === b) {
        cur.bWins += 1;
        cur.netKoboToA -= m.stake_kobo ?? 0;
      }
      if (at && at < cur.firstAt) cur.firstAt = at;
      if (at && at > cur.lastAt) cur.lastAt = at;

      pairs.set(key, cur);
    }

    const candidates = [...pairs.values()].filter((p) => p.matches >= data.minMatches);

    const userIds = [...new Set(candidates.flatMap((p) => [p.a, p.b]))];
    const { data: profiles } = userIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, username, email, referred_by_code, created_at, is_suspended")
          .in("id", userIds)
      : { data: [] as any[] };
    const profileBy = new Map((profiles ?? []).map((p: any) => [p.id, p]));

    const scored = candidates.map((p) => {
      const decided = p.aWins + p.bWins;
      // How one-sided the results are. 0 = even split, 1 = one player wins everything.
      const lopsidedness = decided > 0 ? Math.abs(p.aWins - p.bWins) / decided : 0;
      // How much of each player's total activity is against this one opponent.
      const exclusivity = Math.min(
        p.matches / Math.max(1, playerMatches.get(p.a) ?? 1),
        p.matches / Math.max(1, playerMatches.get(p.b) ?? 1),
      );
      const pa = profileBy.get(p.a);
      const pb = profileBy.get(p.b);
      const sharedReferrer =
        !!pa?.referred_by_code && pa.referred_by_code === pb?.referred_by_code
          ? (pa.referred_by_code as string)
          : null;

      // Weighted so that a lopsided, exclusive pairing scores highest. Volume
      // matters but saturates - twenty matches is not twice as suspicious as ten.
      const volume = Math.min(1, p.matches / 20);
      let score = lopsidedness * 0.4 + exclusivity * 0.4 + volume * 0.2;
      // Both players recruited by the same affiliate is the commission-farming
      // shape specifically, so it lifts an otherwise borderline pair into view.
      if (sharedReferrer) score = Math.min(1, score + 0.15);

      return {
        aId: p.a,
        bId: p.b,
        aUsername: pa?.username ?? "unknown",
        bUsername: pb?.username ?? "unknown",
        aSuspended: !!pa?.is_suspended,
        bSuspended: !!pb?.is_suspended,
        matches: p.matches,
        aWins: p.aWins,
        bWins: p.bWins,
        totalStakeNaira: p.totalStakeKobo / 100,
        netNairaToA: p.netKoboToA / 100,
        lopsidedness: Number(lopsidedness.toFixed(2)),
        exclusivity: Number(exclusivity.toFixed(2)),
        sharedReferrer,
        firstAt: p.firstAt,
        lastAt: p.lastAt,
        riskScore: Number(score.toFixed(2)),
      };
    });

    scored.sort((x, y) => y.riskScore - x.riskScore || Math.abs(y.netNairaToA) - Math.abs(x.netNairaToA));

    return {
      windowDays: data.days,
      minMatches: data.minMatches,
      matchesAnalysed: rows.length,
      pairs: scored.slice(0, 100),
      truncated: rows.length >= 5000,
    };
  });

/**
 * Bank accounts registered by more than one user.
 *
 * Unlike the pair heuristics this is close to conclusive: payouts are only sent
 * to accounts resolved through Paystack, so a shared account number means the
 * same real bank account is behind multiple players. Worth checking before any
 * withdrawal on the accounts involved is approved.
 */
export const adminListSharedBankAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: accounts } = await supabaseAdmin
      .from("bank_accounts")
      .select("user_id, account_number, account_name, bank_name, created_at")
      .limit(5000);

    const byNumber = new Map<string, any[]>();
    for (const acc of accounts ?? []) {
      const list = byNumber.get(acc.account_number) ?? [];
      list.push(acc);
      byNumber.set(acc.account_number, list);
    }

    const shared = [...byNumber.entries()].filter(
      ([, list]) => new Set(list.map((a) => a.user_id)).size > 1,
    );

    const userIds = [...new Set(shared.flatMap(([, list]) => list.map((a) => a.user_id)))];
    const { data: profiles } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id, username, email, is_suspended").in("id", userIds)
      : { data: [] as any[] };
    const profileBy = new Map((profiles ?? []).map((p: any) => [p.id, p]));

    return shared
      .map(([accountNumber, list]) => ({
        // Never return the full account number to the browser; the last four
        // digits are enough for an admin to match it against a payout record.
        accountLast4: accountNumber.slice(-4),
        bankName: list[0]?.bank_name ?? "unknown",
        accountName: list[0]?.account_name ?? "unknown",
        users: [...new Set(list.map((a) => a.user_id))].map((id) => ({
          id,
          username: profileBy.get(id)?.username ?? "unknown",
          suspended: !!profileBy.get(id)?.is_suspended,
        })),
      }))
      .sort((a, b) => b.users.length - a.users.length);
  });
