import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: "/home" });
  },
  head: () => ({ meta: [{ title: "Sign in — Esnaked" }] }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot" | "phone";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [refCodeInput, setRefCodeInput] = useState("");
  const [busy, setBusy] = useState(false);

  // Prefill referral code from cookie/localStorage
  useEffect(() => {
    try {
      const m = document.cookie.match(/(?:^|; )esnaked_ref=([^;]+)/);
      const stored = m ? decodeURIComponent(m[1]) : localStorage.getItem("esnaked_ref");
      if (stored) setRefCodeInput(stored);
    } catch {}
  }, []);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session) navigate({ to: "/home" });
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const refCode = (() => {
          const typed = refCodeInput.trim();
          if (typed) return typed;
          try {
            const m = document.cookie.match(/(?:^|; )esnaked_ref=([^;]+)/);
            return m ? decodeURIComponent(m[1]) : localStorage.getItem("esnaked_ref") || undefined;
          } catch { return undefined; }
        })();
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: refCode ? { ref_code: refCode } : undefined,
          },
        });
        if (error) throw error;
        toast.success("Account created. Check your email to confirm.");
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("Password reset email sent.");
        setMode("signin");
      }
    } catch (err: any) {
      toast.error(err.message ?? "Auth failed");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (result.error) throw result.error;
      // navigates automatically via onAuthStateChange when tokens arrive
    } catch (err: any) {
      toast.error(err.message ?? "Google sign-in failed");
      setBusy(false);
    }
  };

  const handlePhoneSend = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({ phone });
      if (error) throw error;
      setOtpSent(true);
      toast.success("Code sent");
    } catch (err: any) {
      toast.error(err.message ?? "Could not send code. SMS provider may not be configured.");
    } finally {
      setBusy(false);
    }
  };

  const handlePhoneVerify = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({ phone, token: otp, type: "sms" });
      if (error) throw error;
    } catch (err: any) {
      toast.error(err.message ?? "Invalid code");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background px-5 py-10">
      <div className="mb-8 text-center">
        <p className="text-display text-4xl font-black">🐍 Esnaked</p>
        <p className="mt-2 text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          {mode === "signup" ? "Create account" : mode === "forgot" ? "Reset password" : mode === "phone" ? "Phone sign-in" : "Sign in"}
        </p>
      </div>

      {mode !== "phone" ? (
        <form onSubmit={handleEmail} className="space-y-3">
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
          />
          {mode !== "forgot" && (
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
            />
          )}
          {mode === "signup" && (
            <input
              type="text"
              placeholder="Promo / referral code (optional)"
              value={refCodeInput}
              onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
              maxLength={24}
              className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-mono text-sm uppercase tracking-widest outline-none focus:border-primary"
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-primary py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-50"
          >
            {busy ? "…" : mode === "signup" ? "Sign up" : mode === "forgot" ? "Send reset" : "Sign in"}
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <input
            type="tel"
            placeholder="+234…"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={otpSent}
            className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary disabled:opacity-60"
          />
          {!otpSent ? (
            <button
              onClick={handlePhoneSend}
              disabled={busy || !phone}
              className="w-full rounded-xl bg-primary py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-50"
            >
              Send code
            </button>
          ) : (
            <>
              <input
                type="text"
                inputMode="numeric"
                placeholder="6-digit code"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-mono text-base tracking-widest outline-none focus:border-primary"
              />
              <button
                onClick={handlePhoneVerify}
                disabled={busy || !otp}
                className="w-full rounded-xl bg-primary py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground disabled:opacity-50"
              >
                Verify & sign in
              </button>
            </>
          )}
          <p className="text-center text-[10px] text-muted-foreground">
            Phone sign-in requires an SMS provider configured in backend auth settings.
          </p>
        </div>
      )}

      <div className="my-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="text-mono text-[10px] uppercase text-muted-foreground">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <button
        onClick={handleGoogle}
        disabled={busy}
        className="w-full rounded-xl border border-border bg-muted/30 py-3 text-sm font-bold disabled:opacity-50"
      >
        Continue with Google
      </button>

      <button
        onClick={() => {
          setMode(mode === "phone" ? "signin" : "phone");
          setOtpSent(false);
        }}
        className="mt-3 w-full rounded-xl border border-border bg-muted/30 py-3 text-sm font-bold"
      >
        {mode === "phone" ? "Use email instead" : "Use phone instead"}
      </button>

      <div className="mt-6 flex flex-col items-center gap-2 text-xs text-muted-foreground">
        {mode === "signin" && (
          <>
            <button onClick={() => setMode("signup")} className="text-primary">
              Create an account
            </button>
            <button onClick={() => setMode("forgot")}>Forgot password?</button>
          </>
        )}
        {(mode === "signup" || mode === "forgot") && (
          <button onClick={() => setMode("signin")} className="text-primary">
            Back to sign in
          </button>
        )}
      </div>
    </div>
  );
}
