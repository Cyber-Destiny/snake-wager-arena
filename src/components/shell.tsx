import { Link, useRouterState } from "@tanstack/react-router";
import { Home, Wallet, Trophy, User, Bell } from "lucide-react";
import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import { ngn } from "@/lib/format";
import { AvatarMark } from "./avatar-mark";
import { BrandGlyph } from "./brand-mark";

export function TopBar() {
  const { state } = useStore();
  const unread = state.notifications.filter((n) => !n.read).length;
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 px-4 py-3 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/profile"
          className="-m-1 flex min-w-0 items-center gap-3 rounded-xl p-1 transition-transform active:scale-95"
        >
          <AvatarMark seed={state.user.avatarSeed} size={38} />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold">{state.user.username}</p>
            <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-primary">
              <span className="size-1.5 rounded-full bg-primary shadow-[0_0_6px_var(--primary)]" /> Online
            </p>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/notifications"
            className="relative grid size-10 place-items-center rounded-full border border-border bg-muted/40 transition-transform active:scale-90"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          >
            <Bell className="size-4" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[9px] font-bold leading-4 text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Link>

          <Link
            to="/wallet"
            className="flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/8 py-2 pl-3 pr-2 transition-transform active:scale-95"
            aria-label="Wallet"
          >
            <span className="text-mono text-sm font-bold tabular-nums text-primary">
              ₦{ngn(state.user.walletBalance)}
            </span>
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-black leading-none text-primary-foreground">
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
  { to: "/leaderboard", label: "Ranks", icon: Trophy },
  { to: "/profile", label: "Profile", icon: User },
] as const;

export function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-[520px] items-stretch justify-between border-t border-border bg-background/95 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2 backdrop-blur-xl">
      {tabs.slice(0, 2).map((t) => (
        <NavBtn key={t.to} to={t.to} label={t.label} Icon={t.icon} active={pathname === t.to} />
      ))}

      <Link
        to="/create"
        className="group relative -top-6 grid size-16 shrink-0 place-items-center rounded-full border-4 border-background bg-primary text-primary-foreground shadow-[var(--shadow-glow-primary)] transition-transform duration-150 active:scale-90"
        aria-label="Create duel"
      >
        <span className="absolute inset-0 animate-glow-breathe rounded-full bg-primary/40 blur-md" aria-hidden />
        <BrandGlyph className="relative size-7" />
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
      aria-current={active ? "page" : undefined}
      className={`relative flex min-w-[3.75rem] flex-col items-center gap-1 rounded-xl py-2 transition-colors duration-200 active:scale-95 ${
        active ? "text-primary" : "text-muted-foreground/60"
      }`}
    >
      <span
        aria-hidden
        className={`absolute -top-0.5 h-0.5 rounded-full bg-primary transition-all duration-300 ${
          active ? "w-7 opacity-100 shadow-[0_0_8px_var(--primary)]" : "w-0 opacity-0"
        }`}
      />
      <Icon className={`size-5 transition-transform duration-200 ${active ? "scale-110" : ""}`} />
      <span className="text-[10px] font-bold uppercase tracking-wider">{label}</span>
    </Link>
  );
}

export function MobileFrame({ children, withNav = true }: { children: ReactNode; withNav?: boolean }) {
  return (
    // 100dvh, not 100vh — mobile browser chrome collapses on scroll and vh
    // leaves a dead band at the bottom.
    <div className="mx-auto flex min-h-[100dvh] max-w-[520px] flex-col overflow-x-hidden bg-background">
      <TopBar />
      <main className={`flex-1 ${withNav ? "pb-32" : "pb-8"}`}>{children}</main>
      {withNav && <BottomNav />}
    </div>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h3 className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">{children}</h3>
      {right}
    </div>
  );
}
