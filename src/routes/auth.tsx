import { createFileRoute, useNavigate, redirect, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { BrandMark } from "@/components/brand-mark";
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

const HEADINGS: Record<Mode, { title: string; sub: string }> = {
  signin: { title: "Welcome back", sub: "Sign in to your wallet and duels." },
  signup: { title: "Create account", sub: "Stake from ₦100. 18+ only." },
  forgot: { title: "Reset password", sub: "We'll email you a reset link." },
  phone: { title: "Phone sign-in", sub: "We'll text you a 6-digit code." },
};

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
          } catch {
            return undefined;
          }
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
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Auth failed");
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
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Google sign-in failed");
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
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not send code. SMS provider may not be configured.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePhoneVerify = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({ phone, token: otp, type: "sms" });
      if (error) throw error;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Invalid code");
    } finally {
      setBusy(false);
    }
  };

  const heading = HEADINGS[mode];

  return (
    <div className="grain relative flex min-h-[100dvh] flex-col overflow-hidden bg-background">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="animate-aurora absolute -left-[30%] -top-[15%] size-[34rem] rounded-full bg-primary/12 blur-[120px]" />
        <div
          className="animate-aurora absolute -right-[25%] top-[20%] size-[30rem] rounded-full bg-secondary/14 blur-[120px]"
          style={{ animationDelay: "-11s" }}
        />
      </div>

      <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col px-5 py-10">
        <Link to="/" className="mx-auto mb-7 flex items-center gap-2.5">
          <BrandMark className="size-11" />
          <span className="text-display text-2xl font-black tracking-tight">Esnaked</span>
        </Link>

        <div className="mb-7 text-center">
          <h1 className="text-display text-2xl font-black">{heading.title}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{heading.sub}</p>
        </div>

        {mode !== "phone" ? (
          <form onSubmit={handleEmail} className="space-y-3">
            <input
              type="email"
              required
              placeholder="Email"
              aria-label="Email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-12 w-full px-4"
            />
            {mode !== "forgot" && (
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password"
                aria-label="Password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-12 w-full px-4"
              />
            )}
            {mode === "signup" && (
              <input
                type="text"
                placeholder="Promo / referral code (optional)"
                aria-label="Referral code"
                value={refCodeInput}
                onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
                maxLength={24}
                autoCapitalize="characters"
                autoCorrect="off"
                className="min-h-12 w-full px-4 text-mono uppercase tracking-widest"
              />
            )}
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold uppercase tracking-wider text-primary-foreground shadow-glow-primary"
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {mode === "signup" ? "Sign up" : mode === "forgot" ? "Send reset link" : "Sign in"}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <input
              type="tel"
              placeholder="+234…"
              aria-label="Phone number"
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={otpSent}
              className="min-h-12 w-full px-4"
            />
            {!otpSent ? (
              <button
                onClick={handlePhoneSend}
                disabled={busy || !phone}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold uppercase tracking-wider text-primary-foreground"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                Send code
              </button>
            ) : (
              <>
                <input
                  type="text"
                  inputMode="numeric"
                  // Lets Android/iOS autofill the SMS code straight from the notification.
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="6-digit code"
                  aria-label="Verification code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  className="min-h-12 w-full px-4 text-center text-mono text-lg tracking-[0.4em]"
                />
                <button
                  onClick={handlePhoneVerify}
                  disabled={busy || !otp}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold uppercase tracking-wider text-primary-foreground"
                >
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  Verify & sign in
                </button>
              </>
            )}
            <p className="text-center text-[10px] leading-relaxed text-muted-foreground">
              Phone sign-in requires an SMS provider configured in backend auth settings.
            </p>
          </div>
        )}

        <div className="my-6 flex items-center gap-3">
          <span className="h-px flex-1 bg-border" />
          <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <button
          onClick={handleGoogle}
          disabled={busy}
          className="min-h-12 w-full rounded-xl border border-border bg-muted/30 text-sm font-bold"
        >
          Continue with Google
        </button>

        <button
          onClick={() => {
            setMode(mode === "phone" ? "signin" : "phone");
            setOtpSent(false);
          }}
          className="mt-3 min-h-12 w-full rounded-xl border border-border bg-muted/30 text-sm font-bold"
        >
          {mode === "phone" ? "Use email instead" : "Use phone instead"}
        </button>

        <div className="mt-7 flex flex-col items-center gap-2.5 text-sm">
          {mode === "signin" && (
            <>
              <button onClick={() => setMode("signup")} className="font-bold text-primary">
                Create an account
              </button>
              <button onClick={() => setMode("forgot")} className="text-muted-foreground">
                Forgot password?
              </button>
            </>
          )}
          {(mode === "signup" || mode === "forgot") && (
            <button onClick={() => setMode("signin")} className="font-bold text-primary">
              Back to sign in
            </button>
          )}
        </div>

        <p className="mt-auto pt-8 text-center text-[11px] leading-relaxed text-muted-foreground">
          18+ only · Play responsibly ·{" "}
          <Link to="/terms" className="underline underline-offset-2">Terms</Link> ·{" "}
          <Link to="/privacy" className="underline underline-offset-2">Privacy</Link>
        </p>
      </div>
    </div>
  );
}
