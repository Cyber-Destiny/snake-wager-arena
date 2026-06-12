import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Shield, ShieldCheck, Plus, Trash2, Landmark } from "lucide-react";
import { toast } from "sonner";
import { MobileFrame, SectionLabel } from "@/components/shell";
import {
  getPaymentsStatus,
  listBanks,
  resolveBankAccount,
  saveBankAccount,
  deleteBankAccount,
  verifyBvn,
} from "@/lib/paystack.functions";

export const Route = createFileRoute("/_authenticated/banking")({
  head: () => ({ meta: [{ title: "Banking & KYC — Snake Duel" }] }),
  component: BankingPage,
});

function BankingPage() {
  const qc = useQueryClient();
  const statusFn = useServerFn(getPaymentsStatus);
  const banksFn = useServerFn(listBanks);
  const resolveFn = useServerFn(resolveBankAccount);
  const saveFn = useServerFn(saveBankAccount);
  const deleteFn = useServerFn(deleteBankAccount);
  const verifyFn = useServerFn(verifyBvn);

  const statusQ = useQuery({ queryKey: ["paymentsStatus"], queryFn: () => statusFn() });
  const banksQ = useQuery({ queryKey: ["banks"], queryFn: () => banksFn() });

  const kycVerified = statusQ.data?.kycStatus === "verified";

  return (
    <MobileFrame withNav={false}>
      <div className="space-y-6 px-5 py-6">
        <div className="flex items-center gap-3">
          <Link to="/wallet" className="grid size-10 place-items-center rounded-full border border-border">
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="text-display text-2xl font-black">Banking & KYC</h1>
        </div>

        {/* KYC block */}
        <section className={`rounded-2xl border p-5 ${kycVerified ? "border-primary/30 bg-primary/5" : "border-danger/30 bg-danger/5"}`}>
          <div className="flex items-center gap-3">
            {kycVerified ? <ShieldCheck className="size-6 text-primary" /> : <Shield className="size-6 text-danger" />}
            <div>
              <p className="text-display text-lg font-black">Identity</p>
              <p className="text-mono text-[10px] uppercase text-muted-foreground">
                {kycVerified ? `Verified · ${statusQ.data?.fullName ?? ""}` : "Not verified"}
              </p>
            </div>
          </div>
          {!kycVerified && (
            <KycForm
              onSubmit={async (v) => {
                const res = await verifyFn({ data: v }) as any;
                if (res.verified) {
                  toast.success("Identity verified");
                  qc.invalidateQueries({ queryKey: ["paymentsStatus"] });
                  qc.invalidateQueries({ queryKey: ["me"] });
                } else {
                  toast.error("Verification did not match — try again");
                }
              }}
            />
          )}
        </section>

        {/* Banks */}
        <section>
          <SectionLabel>Bank accounts</SectionLabel>
          <div className="space-y-2">
            {(statusQ.data?.banks ?? []).map((b: any) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex items-center gap-3">
                  <Landmark className="size-5 text-primary" />
                  <div>
                    <p className="text-sm font-bold">{b.bank_name}</p>
                    <p className="text-mono text-[10px] text-muted-foreground">
                      ****{b.account_number.slice(-4)} · {b.account_name}
                    </p>
                  </div>
                </div>
                <button
                  onClick={async () => {
                    if (!confirm("Remove this bank account?")) return;
                    await deleteFn({ data: { id: b.id } });
                    qc.invalidateQueries({ queryKey: ["paymentsStatus"] });
                    toast.success("Removed");
                  }}
                  className="grid size-9 place-items-center rounded-full border border-border text-muted-foreground"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            {!statusQ.data?.banks?.length && (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                No bank account added yet.
              </p>
            )}
          </div>

          {kycVerified && (
            <AddBankForm
              banks={banksQ.data ?? []}
              resolve={async (accountNumber, bankCode) =>
                (await resolveFn({ data: { accountNumber, bankCode } })) as any
              }
              save={async (bankCode, accountNumber) => {
                await saveFn({ data: { bankCode, accountNumber } });
                qc.invalidateQueries({ queryKey: ["paymentsStatus"] });
                toast.success("Bank account saved");
              }}
            />
          )}
        </section>
      </div>
    </MobileFrame>
  );
}

function KycForm({ onSubmit }: { onSubmit: (v: { bvn: string; firstName: string; lastName: string; dob: string }) => Promise<void> }) {
  const [bvn, setBvn] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dob, setDob] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!/^\d{11}$/.test(bvn)) { toast.error("Enter 11-digit BVN"); return; }
    if (firstName.length < 2 || lastName.length < 2) { toast.error("Enter your legal names"); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) { toast.error("Enter date of birth"); return; }
    setBusy(true);
    try { await onSubmit({ bvn, firstName, lastName, dob }); }
    catch (e: any) { toast.error(e?.message ?? "Verification failed"); }
    finally { setBusy(false); }
  };

  return (
    <div className="mt-4 space-y-2">
      <Input placeholder="11-digit BVN" value={bvn} onChange={setBvn} maxLength={11} inputMode="numeric" />
      <div className="grid grid-cols-2 gap-2">
        <Input placeholder="First name" value={firstName} onChange={setFirstName} />
        <Input placeholder="Last name" value={lastName} onChange={setLastName} />
      </div>
      <Input placeholder="Date of birth" value={dob} onChange={setDob} type="date" />
      <button onClick={submit} disabled={busy} className="w-full rounded-xl bg-primary py-3 text-sm font-bold uppercase text-primary-foreground disabled:opacity-60">
        {busy ? "Verifying…" : "Verify identity"}
      </button>
      <p className="text-mono text-[10px] text-muted-foreground">
        Your BVN is hashed; we never store the raw number. Used only for KYC compliance.
      </p>
    </div>
  );
}

function AddBankForm({
  banks,
  resolve,
  save,
}: {
  banks: Array<{ code: string; name: string }>;
  resolve: (accountNumber: string, bankCode: string) => Promise<{ accountName: string }>;
  save: (bankCode: string, accountNumber: string) => Promise<void>;
}) {
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [busy, setBusy] = useState(false);

  const onResolve = async () => {
    if (!bankCode || !/^\d{10}$/.test(accountNumber)) return;
    setBusy(true);
    try {
      const r = await resolve(accountNumber, bankCode);
      setAccountName(r.accountName);
    } catch (e: any) {
      setAccountName("");
      toast.error(e?.message ?? "Could not resolve");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-2 rounded-xl border border-dashed border-border p-4">
      <p className="text-mono text-[10px] uppercase text-muted-foreground">Add bank account</p>
      <select
        value={bankCode}
        onChange={(e) => { setBankCode(e.target.value); setAccountName(""); }}
        className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none"
      >
        <option value="">Select bank</option>
        {banks.map((b) => (
          <option key={b.code} value={b.code}>{b.name}</option>
        ))}
      </select>
      <Input
        placeholder="10-digit account number"
        value={accountNumber}
        onChange={(v) => { setAccountNumber(v); setAccountName(""); }}
        onBlur={onResolve}
        maxLength={10}
        inputMode="numeric"
      />
      {accountName && (
        <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">{accountName}</p>
      )}
      <button
        disabled={!bankCode || !accountName || busy}
        onClick={async () => {
          setBusy(true);
          try { await save(bankCode, accountNumber); setBankCode(""); setAccountNumber(""); setAccountName(""); }
          catch (e: any) { toast.error(e?.message ?? "Failed to save"); }
          finally { setBusy(false); }
        }}
        className="flex w-full items-center justify-center gap-1 rounded-xl bg-primary py-3 text-sm font-bold uppercase text-primary-foreground disabled:opacity-60"
      >
        <Plus className="size-4" /> Save account
      </button>
    </div>
  );
}

function Input({
  placeholder, value, onChange, type = "text", maxLength, inputMode, onBlur,
}: {
  placeholder: string; value: string; onChange: (v: string) => void;
  type?: string; maxLength?: number; inputMode?: "text" | "numeric"; onBlur?: () => void;
}) {
  return (
    <input
      type={type}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      maxLength={maxLength}
      inputMode={inputMode as any}
      className="w-full rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm outline-none focus:border-primary"
    />
  );
}
