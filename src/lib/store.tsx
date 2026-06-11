import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { shortId } from "./format";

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
  type: "deposit" | "withdraw" | "stake" | "prize" | "fee";
  amount: number;
  status: "pending" | "completed" | "failed";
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
  status: "open" | "ready" | "live" | "completed";
  createdAt: number;
  hostScore?: number;
  opponentScore?: number;
  winnerId?: string;
  visibility: "public" | "private";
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
  createdAt: number;
  read: boolean;
};

type State = {
  user: User;
  transactions: Transaction[];
  matches: Match[];
  leaderboard: LeaderboardEntry[];
  notifications: Notification[];
};

const seedUser = (): User => ({
  id: "me",
  username: "@Viper_99",
  avatarSeed: "viper99",
  walletBalance: 12500,
  wins: 14,
  losses: 6,
  totalWinnings: 48200,
  winStreak: 3,
});

const seedMatches = (): Match[] => [
  {
    id: "DUEL-X3K9",
    hostId: "p2",
    hostName: "@ShadowStep",
    hostAvatarSeed: "shadow",
    stake: 1000,
    status: "open",
    createdAt: Date.now() - 1000 * 60 * 3,
    visibility: "public",
  },
  {
    id: "DUEL-M7P1",
    hostId: "p3",
    hostName: "@MatrixReborn",
    hostAvatarSeed: "matrix",
    stake: 250,
    status: "open",
    createdAt: Date.now() - 1000 * 60 * 7,
    visibility: "public",
  },
  {
    id: "DUEL-K2L8",
    hostId: "p4",
    hostName: "@LagosFlash",
    hostAvatarSeed: "lagos",
    stake: 5000,
    status: "open",
    createdAt: Date.now() - 1000 * 60 * 12,
    visibility: "public",
  },
  {
    id: "DUEL-A1B2",
    hostId: "p5",
    hostName: "@Kraken",
    hostAvatarSeed: "kraken",
    stake: 500,
    status: "open",
    createdAt: Date.now() - 1000 * 60 * 16,
    visibility: "public",
  },
];

const seedLeaderboard = (): LeaderboardEntry[] => [
  { id: "l1", username: "@Zenith", avatarSeed: "zenith", totalWinnings: 412000, wins: 87, winStreak: 12 },
  { id: "l2", username: "@Kraken", avatarSeed: "kraken", totalWinnings: 308500, wins: 71, winStreak: 5 },
  { id: "l3", username: "@LagosFlash", avatarSeed: "lagos", totalWinnings: 244000, wins: 62, winStreak: 8 },
  { id: "l4", username: "@ShadowStep", avatarSeed: "shadow", totalWinnings: 198000, wins: 58, winStreak: 2 },
  { id: "l5", username: "@MatrixReborn", avatarSeed: "matrix", totalWinnings: 156400, wins: 49, winStreak: 4 },
  { id: "me", username: "@Viper_99", avatarSeed: "viper99", totalWinnings: 48200, wins: 14, winStreak: 3 },
  { id: "l7", username: "@DapoAce", avatarSeed: "dapo", totalWinnings: 41000, wins: 12, winStreak: 1 },
];

const seedTransactions = (): Transaction[] => [
  { id: "t1", type: "deposit", amount: 10000, status: "completed", createdAt: Date.now() - 1000 * 60 * 60 * 24 * 2, note: "Paystack card" },
  { id: "t2", type: "prize", amount: 1800, status: "completed", createdAt: Date.now() - 1000 * 60 * 60 * 10, note: "DUEL-9X22" },
  { id: "t3", type: "stake", amount: -1000, status: "completed", createdAt: Date.now() - 1000 * 60 * 60 * 11, note: "DUEL-9X22" },
  { id: "t4", type: "withdraw", amount: -5000, status: "pending", createdAt: Date.now() - 1000 * 60 * 30, note: "GTBank ****1234" },
];

const seedNotifications = (): Notification[] => [
  { id: "n1", title: "Prize won", body: "₦1,800 credited from DUEL-9X22", createdAt: Date.now() - 1000 * 60 * 60 * 10, read: false },
  { id: "n2", title: "Challenge accepted", body: "@Kraken joined your duel", createdAt: Date.now() - 1000 * 60 * 60 * 11, read: true },
];

const STORAGE_KEY = "snake-duel-state-v1";

const load = (): State => {
  if (typeof window === "undefined") {
    return {
      user: seedUser(),
      transactions: seedTransactions(),
      matches: seedMatches(),
      leaderboard: seedLeaderboard(),
      notifications: seedNotifications(),
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {}
  return {
    user: seedUser(),
    transactions: seedTransactions(),
    matches: seedMatches(),
    leaderboard: seedLeaderboard(),
    notifications: seedNotifications(),
  };
};

type Ctx = {
  state: State;
  deposit: (amount: number, note?: string) => void;
  withdraw: (amount: number, note?: string) => void;
  createMatch: (stake: number, visibility: "public" | "private") => Match;
  joinMatch: (matchId: string) => Match | null;
  getMatch: (matchId: string) => Match | undefined;
  finishMatch: (matchId: string, hostScore: number, opponentScore: number) => Match | undefined;
  setUsername: (username: string) => void;
};

const StoreContext = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(() => load());

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  const value = useMemo<Ctx>(
    () => ({
      state,
      deposit: (amount, note) =>
        setState((s) => ({
          ...s,
          user: { ...s.user, walletBalance: s.user.walletBalance + amount },
          transactions: [
            { id: shortId(), type: "deposit", amount, status: "completed", createdAt: Date.now(), note },
            ...s.transactions,
          ],
        })),
      withdraw: (amount, note) =>
        setState((s) => ({
          ...s,
          user: { ...s.user, walletBalance: Math.max(0, s.user.walletBalance - amount) },
          transactions: [
            { id: shortId(), type: "withdraw", amount: -amount, status: "pending", createdAt: Date.now(), note },
            ...s.transactions,
          ],
        })),
      setUsername: (username) => setState((s) => ({ ...s, user: { ...s.user, username } })),
      createMatch: (stake, visibility) => {
        const match: Match = {
          id: "DUEL-" + shortId(),
          hostId: state.user.id,
          hostName: state.user.username,
          hostAvatarSeed: state.user.avatarSeed,
          stake,
          status: "open",
          createdAt: Date.now(),
          visibility,
        };
        setState((s) => ({
          ...s,
          matches: [match, ...s.matches],
          user: { ...s.user, walletBalance: s.user.walletBalance - stake },
          transactions: [
            { id: shortId(), type: "stake", amount: -stake, status: "completed", createdAt: Date.now(), note: match.id },
            ...s.transactions,
          ],
        }));
        return match;
      },
      joinMatch: (matchId) => {
        let result: Match | null = null;
        setState((s) => {
          const m = s.matches.find((x) => x.id === matchId);
          if (!m || m.status !== "open") return s;
          if (s.user.walletBalance < m.stake) return s;
          const updated: Match = {
            ...m,
            opponentId: s.user.id,
            opponentName: s.user.username,
            opponentAvatarSeed: s.user.avatarSeed,
            status: "ready",
          };
          result = updated;
          return {
            ...s,
            matches: s.matches.map((x) => (x.id === matchId ? updated : x)),
            user: { ...s.user, walletBalance: s.user.walletBalance - m.stake },
            transactions: [
              { id: shortId(), type: "stake", amount: -m.stake, status: "completed", createdAt: Date.now(), note: m.id },
              ...s.transactions,
            ],
          };
        });
        return result;
      },
      getMatch: (id) => state.matches.find((m) => m.id === id),
      finishMatch: (id, hostScore, opponentScore) => {
        let updated: Match | undefined;
        setState((s) => {
          const m = s.matches.find((x) => x.id === id);
          if (!m) return s;
          const winnerId =
            hostScore === opponentScore ? undefined : hostScore > opponentScore ? m.hostId : m.opponentId;
          updated = { ...m, status: "completed", hostScore, opponentScore, winnerId };
          const isMeHost = m.hostId === s.user.id;
          const isMeOpp = m.opponentId === s.user.id;
          const wonByMe = winnerId === s.user.id;
          const isDraw = !winnerId;
          const pool = m.stake * 2;
          const fee = pool * 0.1;
          let walletDelta = 0;
          const txs: Transaction[] = [];
          if (isMeHost || isMeOpp) {
            if (isDraw) {
              walletDelta = m.stake;
              txs.push({ id: shortId(), type: "prize", amount: m.stake, status: "completed", createdAt: Date.now(), note: m.id + " (draw refund)" });
            } else if (wonByMe) {
              walletDelta = pool - fee;
              txs.push({ id: shortId(), type: "prize", amount: pool - fee, status: "completed", createdAt: Date.now(), note: m.id });
              txs.push({ id: shortId(), type: "fee", amount: -fee, status: "completed", createdAt: Date.now(), note: m.id });
            }
          }
          const newUser =
            (isMeHost || isMeOpp) && !isDraw
              ? {
                  ...s.user,
                  walletBalance: s.user.walletBalance + walletDelta,
                  wins: wonByMe ? s.user.wins + 1 : s.user.wins,
                  losses: wonByMe ? s.user.losses : s.user.losses + 1,
                  winStreak: wonByMe ? s.user.winStreak + 1 : 0,
                  totalWinnings: wonByMe ? s.user.totalWinnings + (pool - fee) : s.user.totalWinnings,
                }
              : { ...s.user, walletBalance: s.user.walletBalance + walletDelta };
          return {
            ...s,
            matches: s.matches.map((x) => (x.id === id ? updated! : x)),
            user: newUser,
            transactions: [...txs, ...s.transactions],
            notifications: [
              {
                id: shortId(),
                title: wonByMe ? "Prize won" : isDraw ? "Match drawn" : "Match completed",
                body: wonByMe ? `₦${Math.round(pool - fee)} credited from ${m.id}` : `${m.id} ended ${hostScore}–${opponentScore}`,
                createdAt: Date.now(),
                read: false,
              },
              ...s.notifications,
            ],
          };
        });
        return updated;
      },
    }),
    [state],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}