import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Rivalries.
//
// Every completed match already records who played whom, so a personal
// head-to-head record needs no new tables — it is a read over data the platform
// has had all along. "You lead @joshua 4-2" is a far stronger reason to come
// back than a global leaderboard nobody is near the top of.
//
// Note the deliberate limit: without a schema change there is no way to address
// an invite to a specific player, so Challenge here reuses the existing private
// match + share-code flow. A real invite (a row binding a match to an invited
// user, with a notification) needs a migration.

export type Rival = {
  opponentId: string;
  username: string;
  avatarSeed: string;
  wins: number;
  losses: number;
  draws: number;
  played: number;
  /** Naira won from this opponent, net of what they have won from you. */
  netNaira: number;
  lastStakeNaira: number;
  lastPlayedAt: string;
  /** Positive = current win streak against them, negative = losing streak. */
  streak: number;
};

export const getRivals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Rival[]> => {
    const { supabase, userId } = context;

    const { data: matches } = await supabase
      .from("matches")
      .select("host_id, opponent_id, winner_id, stake_kobo, completed_at")
      .eq("status", "completed")
      .or(`host_id.eq.${userId},opponent_id.eq.${userId}`)
      .order("completed_at", { ascending: false })
      .limit(500);

    const rows = (matches ?? []).filter((m: any) => m.host_id && m.opponent_id);

    type Acc = Omit<Rival, "username" | "avatarSeed"> & { streakOpen: boolean };
    const byOpponent = new Map<string, Acc>();

    // Rows arrive newest first, which is what makes the streak calculation
    // simple: keep counting while the result matches the most recent one, then
    // close it. Anything older than the first change is irrelevant to a streak.
    for (const m of rows) {
      const opponentId = m.host_id === userId ? m.opponent_id : m.host_id;
      if (!opponentId) continue;

      const won = m.winner_id === userId;
      const draw = !m.winner_id;
      const stake = m.stake_kobo ?? 0;

      const cur =
        byOpponent.get(opponentId) ??
        ({
          opponentId,
          wins: 0,
          losses: 0,
          draws: 0,
          played: 0,
          netNaira: 0,
          lastStakeNaira: stake / 100,
          lastPlayedAt: m.completed_at ?? "",
          streak: 0,
          streakOpen: true,
        } as Acc);

      cur.played += 1;
      if (draw) {
        cur.draws += 1;
        cur.streakOpen = false;
      } else if (won) {
        cur.wins += 1;
        cur.netNaira += stake / 100;
        if (cur.streakOpen && cur.streak >= 0) cur.streak += 1;
        else cur.streakOpen = false;
      } else {
        cur.losses += 1;
        cur.netNaira -= stake / 100;
        if (cur.streakOpen && cur.streak <= 0) cur.streak -= 1;
        else cur.streakOpen = false;
      }

      byOpponent.set(opponentId, cur);
    }

    if (byOpponent.size === 0) return [];

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, username, avatar_seed")
      .in("id", [...byOpponent.keys()]);
    const profileBy = new Map((profiles ?? []).map((p: any) => [p.id, p]));

    return [...byOpponent.values()]
      .map(({ streakOpen: _streakOpen, ...r }) => ({
        ...r,
        username: profileBy.get(r.opponentId)?.username ?? "unknown",
        avatarSeed: profileBy.get(r.opponentId)?.avatar_seed ?? r.opponentId.slice(0, 8),
        netNaira: Math.round(r.netNaira * 100) / 100,
      }))
      // Most-played first: the people you actually have a rivalry with.
      .sort((a, b) => b.played - a.played || b.lastPlayedAt.localeCompare(a.lastPlayedAt));
  });
