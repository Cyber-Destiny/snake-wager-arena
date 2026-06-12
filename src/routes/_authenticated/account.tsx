import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import { supabase } from "@/integrations/supabase/client";
import { getMe, updateDob, deleteMyAccount } from "@/lib/api.functions";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({ meta: [{ title: "Account — Snake Duel" }] }),
  component: AccountPage,
});

function AccountPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const getMeFn = useServerFn(getMe);
  const setDobFn = useServerFn(updateDob);
  const deleteFn = useServerFn(deleteMyAccount);

  const meQ = useQuery({ queryKey: ["me"], queryFn: () => getMeFn() });
  const me = meQ.data;

  const [dob, setDob] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  const [pwdNew, setPwdNew] = useState("");

  const dobMut = useMutation({
    mutationFn: () => setDobFn({ data: { dob } }),
    onSuccess: () => {
      toast.success("Date of birth saved");
      qc.invalidateQueries({ queryKey: ["me"] });
      setDob("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const emailMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ email: newEmail });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Verification email sent to the new address");
      setNewEmail("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const pwdMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ password: pwdNew });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Password updated");
      setPwdNew("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const deleteMut = useMutation({
    mutationFn: () => deleteFn({ data: { confirm: confirmDelete } }),
    onSuccess: async () => {
      toast.success("Account deleted");
      await qc.cancelQueries();
      qc.clear();
      await supabase.auth.signOut();
      navigate({ to: "/auth", replace: true });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not delete"),
  });

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-4">
        <div className="flex items-center gap-3">
          <Link to="/settings" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Account</h1>
        </div>

        <section>
          <SectionLabel>Identity</SectionLabel>
          <div className="space-y-3 rounded-xl border border-border bg-muted/10 p-4 text-sm">
            <Row label="Email">{me?.email ?? "—"}</Row>
            <Row label="Phone">{me?.phone ?? "—"}</Row>
            <Row label="Date of birth">{me?.dob ?? "Not set"}</Row>
            <Row label="KYC status">{me?.kycStatus ?? "unverified"}</Row>
          </div>
        </section>

        {!me?.dob && (
          <section>
            <SectionLabel>Set date of birth</SectionLabel>
            <div className="flex gap-2">
              <input
                type="date"
                value={dob}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setDob(e.target.value)}
                className="flex-1 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
              />
              <button
                onClick={() => dobMut.mutate()}
                disabled={!dob || dobMut.isPending}
                className="rounded-xl bg-primary px-5 text-sm font-bold uppercase text-primary-foreground disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </section>
        )}

        <section>
          <SectionLabel>Change email</SectionLabel>
          <div className="flex gap-2">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="new@email.com"
              className="flex-1 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
            />
            <button
              onClick={() => emailMut.mutate()}
              disabled={!newEmail || emailMut.isPending}
              className="rounded-xl bg-primary px-5 text-sm font-bold uppercase text-primary-foreground disabled:opacity-50"
            >
              Send
            </button>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            We'll email both addresses to confirm the change.
          </p>
        </section>

        <section>
          <SectionLabel>Change password</SectionLabel>
          <div className="flex gap-2">
            <input
              type="password"
              value={pwdNew}
              onChange={(e) => setPwdNew(e.target.value)}
              placeholder="New password (min 8)"
              minLength={8}
              className="flex-1 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
            />
            <button
              onClick={() => pwdMut.mutate()}
              disabled={pwdNew.length < 8 || pwdMut.isPending}
              className="rounded-xl bg-primary px-5 text-sm font-bold uppercase text-primary-foreground disabled:opacity-50"
            >
              Update
            </button>
          </div>
        </section>

        <section>
          <SectionLabel>Danger zone</SectionLabel>
          <div className="rounded-xl border border-danger/30 bg-danger/5 p-4">
            <div className="flex items-center gap-2 text-danger">
              <AlertTriangle className="size-4" />
              <p className="text-sm font-bold">Delete account</p>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Wallet must be empty, no active matches, no pending withdrawals. Type <span className="text-mono">DELETE</span> to confirm.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                value={confirmDelete}
                onChange={(e) => setConfirmDelete(e.target.value)}
                placeholder="DELETE"
                className="flex-1 rounded-xl border border-border bg-background px-4 py-3 text-mono text-sm outline-none focus:border-danger"
              />
              <button
                onClick={() => deleteMut.mutate()}
                disabled={confirmDelete !== "DELETE" || deleteMut.isPending}
                className="rounded-xl bg-danger px-5 text-sm font-bold uppercase text-primary-foreground disabled:opacity-50"
              >
                {deleteMut.isPending ? "…" : "Delete"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-2 last:border-0 last:pb-0">
      <span className="text-mono text-[10px] uppercase text-muted-foreground">{label}</span>
      <span className="text-sm">{children}</span>
    </div>
  );
}
