import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Volume2, Bell, LogOut, ShieldCheck, UserCog, HelpCircle, MessageCircle, BadgeCheck } from "lucide-react";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { useStore } from "@/lib/store";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyAdminStatus } from "@/lib/api.functions";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Esnaked" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { state, setUsername } = useStore();
  const [name, setName] = useState(state.user.username);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const getStatus = useServerFn(getMyAdminStatus);
  const adminQ = useQuery({ queryKey: ["isAdmin"], queryFn: () => getStatus() });
  const logout = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center gap-3">
          <Link to="/profile" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Settings</h1>
        </div>

        <section>
          <SectionLabel>Profile</SectionLabel>
          <label className="block">
            <span className="text-mono text-[10px] uppercase text-muted-foreground">Username</span>
            <div className="mt-1 flex gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="flex-1 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
              />
              <button
                onClick={() => setUsername(name)}
                className="rounded-xl bg-primary px-5 text-sm font-bold uppercase text-primary-foreground"
              >
                Save
              </button>
            </div>
          </label>
        </section>

        <section>
          <SectionLabel>Preferences</SectionLabel>
          <div className="space-y-2">
            <Toggle icon={Volume2} label="Sound effects" defaultOn />
            <Toggle icon={Bell} label="Push notifications" defaultOn />
            {/* "Strict anti-cheat" was removed: replay verification is applied
                to every match by the server and is not optional, so offering it
                as a switch implied players could turn it off. */}
          </div>
        </section>

        <section>
          <SectionLabel>Account</SectionLabel>
          <div className="space-y-2">
            <Link
              to="/account"
              className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
            >
              <span className="flex items-center gap-3 text-sm font-bold">
                <UserCog className="size-4 text-muted-foreground" />
                Account & security
              </span>
              <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
            </Link>
            <Link
              to="/kyc"
              className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
            >
              <span className="flex items-center gap-3 text-sm font-bold">
                <BadgeCheck className="size-4 text-primary" />
                Verify identity
              </span>
              <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
            </Link>
            <Link
              to="/support"
              className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
            >
              <span className="flex items-center gap-3 text-sm font-bold">
                <MessageCircle className="size-4 text-primary" />
                Contact support
              </span>
              <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
            </Link>
            <Link
              to="/faq"
              className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
            >
              <span className="flex items-center gap-3 text-sm font-bold">
                <HelpCircle className="size-4 text-muted-foreground" />
                Help & FAQ
              </span>
              <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
            </Link>
            {/* Only shown to actual admins. This used to render for everyone as
                "Admin access — Claim", which advertised a privilege escalation
                that isn't one: claim_first_admin returns false once any admin
                exists. Players had no way to know that. */}
            {adminQ.data?.isAdmin && (
              <Link
                to="/admin"
                className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
              >
                <span className="flex items-center gap-3 text-sm font-bold">
                  <ShieldCheck className="size-4 text-secondary" />
                  Admin dashboard
                </span>
                <span className="text-mono text-[10px] uppercase text-muted-foreground">Open</span>
              </Link>
            )}
            <button onClick={logout} className="flex w-full items-center justify-between rounded-xl border border-danger/30 bg-danger/10 p-4 text-danger">
              <span className="flex items-center gap-3 text-sm font-bold">
                <LogOut className="size-4" /> Log out
              </span>
            </button>
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}

function Toggle({ icon: Icon, label, defaultOn }: { icon: typeof Volume2; label: string; defaultOn?: boolean }) {
  const [on, setOn] = useState(!!defaultOn);
  return (
    <button
      onClick={() => setOn((v) => !v)}
      className="flex w-full items-center justify-between rounded-xl border border-border bg-muted/20 p-4"
    >
      <span className="flex items-center gap-3 text-sm font-bold">
        <Icon className="size-4 text-muted-foreground" /> {label}
      </span>
      <span className={`h-6 w-10 rounded-full p-0.5 transition-colors ${on ? "bg-primary" : "bg-muted"}`}>
        <span className={`block size-5 rounded-full bg-background transition-transform ${on ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}