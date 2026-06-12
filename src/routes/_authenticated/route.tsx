import { createFileRoute, Outlet, redirect, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getMyConsent, recordConsent, updateDob } from "@/lib/api.functions";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthenticatedShell,
});

function AuthenticatedShell() {
  const qc = useQueryClient();
  const getConsentFn = useServerFn(getMyConsent);
  const recordFn = useServerFn(recordConsent);
  const setDobFn = useServerFn(updateDob);

  const consentQ = useQuery({ queryKey: ["consent"], queryFn: () => getConsentFn() });

  const [dob, setDob] = useState("");
  const [age, setAge] = useState(false);
  const [rg, setRg] = useState(false);
  const [tos, setTos] = useState(false);

  const acceptMut = useMutation({
    mutationFn: async () => {
      if (!age || !tos) throw new Error("Confirm age and accept the terms");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) throw new Error("Enter your date of birth");
      await setDobFn({ data: { dob } });
      await recordFn({ data: { ageConfirmed: age, responsibleGamingAck: rg } });
    },
    onSuccess: () => {
      toast.success("Welcome — you're all set");
      qc.invalidateQueries({ queryKey: ["consent"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save"),
  });

  if (consentQ.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background text-mono text-xs text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (!consentQ.data?.hasConsent) {
    return (
      <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background px-5 py-8">
        <h1 className="text-display text-3xl font-black">Before you play</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Snake Duel is for adults only. Please confirm a few things before continuing.
        </p>

        <label className="mt-6 block">
          <span className="text-mono text-[10px] uppercase text-muted-foreground">Date of birth</span>
          <input
            type="date"
            value={dob}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDob(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
          />
        </label>

        <Check label="I am 18 years or older" value={age} onChange={setAge} />
        <Check
          label={
            <>I accept the <Link to="/terms" className="text-primary underline">Terms</Link> and{" "}
            <Link to="/privacy" className="text-primary underline">Privacy Policy</Link></>
          }
          value={tos}
          onChange={setTos}
        />
        <Check
          label={
            <>I have read the <Link to="/responsible-gaming" className="text-primary underline">Responsible Gaming</Link> guide</>
          }
          value={rg}
          onChange={setRg}
        />

        <button
          onClick={() => acceptMut.mutate()}
          disabled={acceptMut.isPending}
          className="mt-6 w-full rounded-xl bg-primary py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-50"
        >
          {acceptMut.isPending ? "Saving…" : "Continue"}
        </button>

        <button
          onClick={async () => {
            await supabase.auth.signOut();
            window.location.href = "/auth";
          }}
          className="mt-3 text-center text-xs text-muted-foreground"
        >
          Not now — sign out
        </button>
      </div>
    );
  }

  return <Outlet />;
}

function Check({
  label,
  value,
  onChange,
}: {
  label: React.ReactNode;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="mt-3 flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-3 text-sm">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-primary"
      />
      <span className="flex-1 text-foreground">{label}</span>
    </label>
  );
}
