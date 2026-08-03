import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";
import { MobileFrame } from "@/components/shell";
import { getMe } from "@/lib/api.functions";
import { listBanks, verifyKycCombined } from "@/lib/paystack.functions";
import { KycDocuments } from "@/components/kyc-documents";

export const Route = createFileRoute("/_authenticated/kyc")({
  head: () => ({ meta: [{ title: "Identity verification — Esnaked" }] }),
  component: KycPage,
});

type Status = "idle" | "submitting" | "success" | "error";

// Identity verification is parked: players are told there is nothing to do
// until we ask for it. The BVN and document flows below are untouched and come
// back by flipping this to true — nothing needs rebuilding.
//
// Anyone already verified still sees their verified state, and anyone with a
// submission already in review still sees its progress, so turning this off
// never strands someone mid-flow.
const VERIFICATION_OPEN = false;

function KycPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const meFn = useServerFn(getMe);
  const banksFn = useServerFn(listBanks);
  const verifyFn = useServerFn(verifyKycCombined);

  const meQ = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const banksQ = useQuery({ queryKey: ["banks"], queryFn: () => banksFn() });

  const verified = meQ.data?.kycStatus === "verified";
  // Someone mid-review keeps seeing their progress even while verification is
  // parked, rather than being told there is nothing to do.
  const pending = meQ.data?.kycStatus === "pending";

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [bvn, setBvn] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (meQ.data) {
      setFullName((v) => v || meQ.data!.fullName || "");
      setPhone((v) => v || meQ.data!.phone || "");
    }
  }, [meQ.data]);

  const email = meQ.data?.email ?? "";

  const banks = useMemo(
    () => [...(banksQ.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [banksQ.data],
  );

  const validate = (): string | null => {
    if (fullName.trim().split(/\s+/).length < 2) return "Enter your first and last name";
    if (!email) return "Email missing on your profile";
    if (!/^\+?\d{10,15}$/.test(phone.trim())) return "Enter a valid phone number";
    if (!bankCode) return "Choose your bank";
    if (!/^\d{10}$/.test(accountNumber)) return "Account number must be 10 digits";
    if (!/^\d{11}$/.test(bvn)) return "BVN must be 11 digits";
    return null;
  };

  const submit = async () => {
    const v = validate();
    if (v) { setStatus("error"); setErrorMsg(v); return; }
    setStatus("submitting");
    setErrorMsg("");
    try {
      const res = (await verifyFn({
        data: { fullName: fullName.trim(), email, phone: phone.trim(), bankCode, accountNumber, bvn },
      })) as { verified: boolean };
      if (res.verified) {
        setStatus("success");
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["paymentsStatus"] });
        setTimeout(() => navigate({ to: "/wallet" }), 1800);
      } else {
        setStatus("error");
        setErrorMsg("Verification did not match — please review and try again");
      }
    } catch (e: any) {
      setStatus("error");
      setErrorMsg(e?.message ?? "Verification failed");
    }
  };

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-6">
        <div className="flex items-center gap-3">
          <Link to="/settings" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Verify identity</h1>
        </div>

        {verified ? (
          <section className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
            <div className="flex items-center gap-3">
              <ShieldCheck className="size-6 text-primary" />
              <div>
                <p className="text-display text-lg font-black">You're verified</p>
                <p className="text-mono text-[10px] uppercase text-muted-foreground">
                  {meQ.data?.fullName ?? "Identity confirmed"}
                </p>
              </div>
            </div>
            <Link
              to="/wallet"
              className="mt-4 block rounded-xl bg-primary py-3 text-center text-sm font-bold uppercase text-primary-foreground"
            >
              Back to wallet
            </Link>
          </section>
        ) : !VERIFICATION_OPEN && !pending ? (
          <section className="rounded-2xl border border-border bg-muted/20 p-5">
            <div className="flex items-center gap-3">
              <ShieldCheck className="size-6 text-secondary" />
              <p className="text-display text-lg font-black">Nothing to do here yet</p>
            </div>

            <p className="mt-3 text-sm text-muted-foreground">
              You don't need to verify your identity right now — go ahead and play.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              If it's ever required, we'll let you know in the app and by email, and walk you through it
              step by step. There's nothing to prepare in the meantime.
            </p>

            <Link
              to="/home"
              className="mt-5 block rounded-xl bg-primary py-3 text-center text-sm font-bold uppercase text-primary-foreground"
            >
              Back to the lobby
            </Link>
          </section>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Required by Nigerian regulations for deposits and withdrawals. We verify your bank
              account and BVN through Paystack — your BVN is hashed, never stored in plain text.
            </p>

            {/* Document review. Renders the pending panel once submitted, so it
                sits above the BVN form and becomes the whole story while a
                review is outstanding. */}
            {meQ.data?.id && <KycDocuments userId={meQ.data.id} />}

            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="text-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                or verify instantly with BVN
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <section className="space-y-3">
              <Field label="Full name (as on your BVN)">
                <TextInput value={fullName} onChange={setFullName} placeholder="e.g. Chinedu Adekunle" />
              </Field>
              <Field label="Email">
                <TextInput value={email} onChange={() => {}} placeholder="" disabled />
              </Field>
              <Field label="Phone number">
                <TextInput value={phone} onChange={setPhone} placeholder="+2348012345678" inputMode="tel" />
              </Field>
              <Field label="Bank name">
                <select
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  disabled={banksQ.isLoading}
                  className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
                >
                  <option value="">{banksQ.isLoading ? "Loading banks…" : "Select your bank"}</option>
                  {banks.map((b) => (
                    <option key={b.code} value={b.code}>{b.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Bank account number (10 digits)">
                <TextInput
                  value={accountNumber}
                  onChange={(v) => setAccountNumber(v.replace(/\D/g, "").slice(0, 10))}
                  placeholder="0123456789"
                  inputMode="numeric"
                  maxLength={10}
                />
              </Field>
              <Field label="BVN (11 digits)">
                <TextInput
                  value={bvn}
                  onChange={(v) => setBvn(v.replace(/\D/g, "").slice(0, 11))}
                  placeholder="22123456789"
                  inputMode="numeric"
                  maxLength={11}
                />
              </Field>
            </section>

            {status === "error" && errorMsg && (
              <div className="flex items-start gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-danger">
                <ShieldX className="mt-0.5 size-5 shrink-0" />
                <p className="text-sm font-medium">{errorMsg}</p>
              </div>
            )}
            {status === "success" && (
              <div className="flex items-start gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4 text-primary">
                <ShieldCheck className="mt-0.5 size-5 shrink-0" />
                <p className="text-sm font-medium">Identity verified — taking you to your wallet…</p>
              </div>
            )}

            <button
              onClick={submit}
              disabled={status === "submitting" || status === "success"}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 text-sm font-bold uppercase text-primary-foreground disabled:opacity-60"
            >
              <ShieldAlert className="size-4" />
              Verify identity
            </button>
            <p className="text-mono text-[10px] uppercase text-muted-foreground">
              By continuing you authorise Esnaked to verify these details with your bank via Paystack.
            </p>
          </>
        )}
      </div>

      {status === "submitting" && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-background/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-8 text-center">
            <Loader2 className="size-10 animate-spin text-primary" />
            <p className="text-display text-base font-black">Verifying your identity</p>
            <p className="text-sm text-muted-foreground">Please wait…</p>
          </div>
        </div>
      )}
    </MobileFrame>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-mono text-[10px] uppercase text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function TextInput({
  value, onChange, placeholder, inputMode, maxLength, disabled,
}: {
  value: string; onChange: (v: string) => void; placeholder?: string;
  inputMode?: "text" | "numeric" | "tel"; maxLength?: number; disabled?: boolean;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      inputMode={inputMode as any}
      maxLength={maxLength}
      disabled={disabled}
      className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary disabled:opacity-60"
    />
  );
}
