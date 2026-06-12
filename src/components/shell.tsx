import { Link, useRouterState } from "@tanstack/react-router";
import { Home, Wallet, Trophy, User, Bell } from "lucide-react";
import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";
import { AvatarMark } from "./avatar-mark";

export function TopBar() {
  const { state } = useStore();
  const unread = state.notifications.filter((n) => !n.read).length;
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 px-5 py-3 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <Link to="/profile" className="flex items-center gap-3">
          <AvatarMark seed={state.user.avatarSeed} size={36} />
          <div className="leading-tight">
            <p className="text-mono text-xs text-muted-foreground">{state.user.username}</p>
            <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-primary">
              <span className="size-1.5 rounded-full bg-primary" /> Online
            </p>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/notifications"
            className="relative grid size-9 place-items-center rounded-full border border-border bg-muted/40"
            aria-label="Notifications"
          >
            <Bell className="size-4" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-danger" />
            )}
          </Link>
          <Link
            to="/wallet"
            className="flex items-center gap-2 rounded-full border border-border bg-muted/40 py-1.5 pl-3 pr-2"
          >
            <span className="text-mono text-sm font-bold text-primary">₦</span>
            <span className="text-mono text-sm font-medium tracking-tight">{ngn(state.user.walletBalance)}</span>
            <span className="grid size-5 place-items-center rounded-full bg-primary/20 text-[10px] font-bold text-primary">
              +
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
}

const tabs = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/wallet", label: "Wallet", icon: Wallet },
  { to: "/leaderboard", label: "Leader", icon: Trophy },
  { to: "/profile", label: "Profile", icon: User },
] as const;

export function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-[480px] items-center justify-between border-t border-border bg-background/95 px-6 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 backdrop-blur-xl">
      {tabs.slice(0, 2).map((t) => (
        <NavBtn key={t.to} to={t.to} label={t.label} Icon={t.icon} active={pathname === t.to} />
      ))}
      <Link
        to="/create"
        className="relative -top-7 grid size-16 place-items-center rounded-full border-4 border-background bg-primary text-2xl font-bold text-primary-foreground shadow-[var(--shadow-glow-primary)]"
        aria-label="Create duel"
      >
        🐍
      </Link>
      {tabs.slice(2).map((t) => (
        <NavBtn key={t.to} to={t.to} label={t.label} Icon={t.icon} active={pathname === t.to} />
      ))}
    </nav>
  );
}

function NavBtn({
  to,
  label,
  Icon,
  active,
}: {
  to: string;
  label: string;
  Icon: typeof Home;
  active: boolean;
}) {
  return (
    <Link
      to={to}
      className={`flex flex-col items-center gap-1 ${active ? "text-primary" : "text-muted-foreground/60"}`}
    >
      <Icon className="size-5" />
      <span className="text-[10px] font-bold uppercase tracking-wider">{label}</span>
    </Link>
  );
}

export function MobileFrame({ children, withNav = true }: { children: ReactNode; withNav?: boolean }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-[480px] flex-col overflow-x-hidden bg-background">
      <TopBar />
      <main className={`flex-1 ${withNav ? "pb-32" : "pb-6"}`}>{children}</main>
      {withNav && <BottomNav />}
    </div>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between">
      <h3 className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{children}</h3>
      {right}
    </div>
  );
}