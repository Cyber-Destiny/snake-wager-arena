import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  getMe,
  updateUsername,
  listMatches,
  createMatch as createMatchFn,
  joinMatch as joinMatchFn,
  cancelMatch as cancelMatchFn,
  submitMatchResult as submitMatchResultFn,
  listTransactions,
  deposit as depositFn,
  withdraw as withdrawFn,
  getLeaderboard,
  listNotifications,
  markAllNotificationsRead,
} from "./api.functions";

export type User = {
  id: string;
  username: string;
  avatarSeed: string;
  walletBalance: number;
  wins: number;
  losses: number;
  totalWinnings: number;
  winStreak: number;
};

export type Transaction = {
  id: string;
  type: string;
  amount: number;
  status: string;
  createdAt: number;
  note?: string;
};

export type Match = {
  id: string;
  hostId: string;
  hostName: string;
  hostAvatarSeed: string;
  opponentId?: string;
  opponentName?: string;
  opponentAvatarSeed?: string;
  stake: number;
  status: "open" | "ready" | "live" | "completed" | "cancelled";
  visibility: "public" | "private";
  createdAt: number;
  hostScore?: number;
  opponentScore?: number;
  winnerId?: string;
  serverSeed?: string;
  hostSubmitted?: boolean;
  opponentSubmitted?: boolean;
};

export type LeaderboardEntry = {
  id: string;
  username: string;
  avatarSeed: string;
  totalWinnings: number;
  wins: number;
  winStreak: number;
};

export type Notification = {
  id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: number;
};

const DEFAULT_USER: User = {
  id: "",
  username: "@player",
  avatarSeed: "x",
  walletBalance: 0,
  wins: 0,
  losses: 0,
  totalWinnings: 0,
  winStreak: 0,
};

// Keeps the old <StoreProvider /> tag valid where it's still imported; no-op now.
export function StoreProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useStore() {
  const qc = useQueryClient();
  const getMeFn = useServerFn(getMe);
  const listMatchesFn = useServerFn(listMatches);
  const listTransactionsFn = useServerFn(listTransactions);
  const getLeaderboardFn = useServerFn(getLeaderboard);
  const listNotificationsFn = useServerFn(listNotifications);
  const createMatchSrv = useServerFn(createMatchFn);
  const joinMatchSrv = useServerFn(joinMatchFn);
  const submitResultSrv = useServerFn(submitMatchResultFn);
  const cancelMatchSrv = useServerFn(cancelMatchFn);
  const depositSrv = useServerFn(depositFn);
  const withdrawSrv = useServerFn(withdrawFn);
  const updateUsernameSrv = useServerFn(updateUsername);
  const markAllReadSrv = useServerFn(markAllNotificationsRead);

  const meQ = useQuery({ queryKey: ["me"], queryFn: () => getMeFn() });
  const matchesQ = useQuery({ queryKey: ["matches"], queryFn: () => listMatchesFn(), refetchInterval: 4000 });
  const txQ = useQuery({ queryKey: ["transactions"], queryFn: () => listTransactionsFn() });
  const lbQ = useQuery({ queryKey: ["leaderboard"], queryFn: () => getLeaderboardFn() });
  const notifQ = useQuery({ queryKey: ["notifications"], queryFn: () => listNotificationsFn() });

  // Realtime: invalidate matches/notifications when DB changes.
  useEffect(() => {
    const topic = `app-realtime-${Math.random().toString(36).slice(2)}`;
    const ch = supabase
      .channel(topic)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, () => {
        qc.invalidateQueries({ queryKey: ["matches"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
        qc.invalidateQueries({ queryKey: ["notifications"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "wallets" }, () => {
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["transactions"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [qc]);



  const user: User = meQ.data
    ? {
        id: meQ.data.id,
        username: meQ.data.username.startsWith("@") ? meQ.data.username : `@${meQ.data.username}`,
        avatarSeed: meQ.data.avatarSeed,
        walletBalance: meQ.data.walletBalance,
        wins: meQ.data.wins,
        losses: meQ.data.losses,
        totalWinnings: meQ.data.totalWinnings,
        winStreak: meQ.data.winStreak,
      }
    : DEFAULT_USER;

  const state = useMemo(
    () => ({
      user,
      transactions: (txQ.data ?? []) as Transaction[],
      matches: (matchesQ.data ?? []) as Match[],
      leaderboard: (lbQ.data ?? []) as LeaderboardEntry[],
      notifications: (notifQ.data ?? []) as Notification[],
    }),
    [user, txQ.data, matchesQ.data, lbQ.data, notifQ.data],
  );

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["matches"] });
    qc.invalidateQueries({ queryKey: ["transactions"] });
    qc.invalidateQueries({ queryKey: ["leaderboard"] });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  return {
    state,
    loading: meQ.isLoading,
    deposit: async (amount: number, note?: string) => {
      await depositSrv({ data: { amount, note } });
      invalidateAll();
    },
    withdraw: async (amount: number, note?: string) => {
      await withdrawSrv({ data: { amount, note } });
      invalidateAll();
    },
    setUsername: async (username: string) => {
      const clean = username.replace(/^@/, "");
      await updateUsernameSrv({ data: { username: clean } });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    createMatch: async (stake: number, visibility: "public" | "private"): Promise<Match> => {
      const m = (await createMatchSrv({ data: { stake, visibility } })) as Match;
      invalidateAll();
      return m;
    },
    joinMatch: async (matchId: string): Promise<Match | null> => {
      try {
        const m = (await joinMatchSrv({ data: { matchId } })) as Match;
        invalidateAll();
        return m;
      } catch {
        return null;
      }
    },
    cancelMatch: async (matchId: string): Promise<boolean> => {
      try {
        await cancelMatchSrv({ data: { matchId } });
        invalidateAll();
        return true;
      } catch {
        return false;
      }
    },
    submitMatchResult: async (
      matchId: string,
      inputs: Array<{ t: number; d: "U" | "D" | "L" | "R" }>,
    ): Promise<Match | undefined> => {
      try {
        const m = (await submitResultSrv({ data: { matchId, inputs } })) as Match;
        invalidateAll();
        return m;
      } catch {
        return undefined;
      }
    },
    getMatch: (id: string) => state.matches.find((m) => m.id === id),
    markAllNotificationsRead: async () => {
      await markAllReadSrv();
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  };
}
