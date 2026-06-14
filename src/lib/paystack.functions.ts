import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { enforceRateLimit, logServerError } from "./server-ops";

const toKobo = (naira: number) => Math.round(naira * 100);

// ===================== DEPOSITS =====================
export const paystackInitDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number }) =>
    z.object({ amount: z.number().int().min(100).max(10_000_000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await enforceRateLimit(supabase, userId, "paystack_init");
    const { paystack } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles").select("email").eq("id", userId).maybeSingle();
    const email = (profile as any)?.email;
    if (!email) throw new Error("Email missing on profile — set it in Settings first");

    const amount_kobo = toKobo(data.amount);
    const { data: intent, error: ie } = await supabaseAdmin
      .from("payment_intents")
      .insert({ user_id: userId, type: "deposit", amount_kobo, status: "pending", provider: "paystack" } as any)
      .select("id").single();
    if (ie || !intent) throw new Error(ie?.message ?? "Failed to record intent");

    const reference = `dep_${intent.id.replace(/-/g, "").slice(0, 20)}`;
    try {
      const res = await paystack<{ data: { authorization_url: string; reference: string; access_code: string } }>(
        "/transaction/initialize",
        { method: "POST", body: { email, amount: amount_kobo, reference, metadata: { user_id: userId, intent_id: intent.id } } },
      );
      await supabaseAdmin.from("payment_intents")
        .update({ provider_ref: res.data.reference, meta: { access_code: res.data.access_code } as any })
        .eq("id", intent.id);
      return { authorizationUrl: res.data.authorization_url, reference: res.data.reference };
    } catch (e: any) {
      await supabaseAdmin.from("payment_intents").update({ status: "failed", meta: { error: e?.message } as any }).eq("id", intent.id);
      await logServerError({ source: "server", route: "paystackInitDeposit", userId, message: e?.message ?? "init failed" });
      throw new Error(e?.message ?? "Paystack init failed");
    }
  });

export const paystackVerifyDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { reference: string }) =>
    z.object({ reference: z.string().min(4).max(100).regex(/^[A-Za-z0-9_\-]+$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await enforceRateLimit(supabase, userId, "paystack_verify");
    const { paystack } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return creditDepositByReference(supabaseAdmin, paystack, data.reference, "verify");
  });

// Reconcile any of the user's recent pending deposit intents against Paystack.
// Safe to call repeatedly (idempotent per-reference).
export const reconcilePendingDeposits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { paystack } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: intents } = await supabaseAdmin
      .from("payment_intents")
      .select("id, provider_ref, amount_kobo, status")
      .eq("user_id", userId)
      .eq("type", "deposit")
      .eq("status", "pending")
      .not("provider_ref", "is", null)
      .gte("created_at", since)
      .limit(10);
    let credited = 0;
    let stillPending = 0;
    for (const it of intents ?? []) {
      try {
        const res = await creditDepositByReference(supabaseAdmin, paystack, (it as any).provider_ref, "verify");
        if (res.ok && res.status === "success" && !res.alreadyProcessed) credited++;
        else if (res.status !== "success") stillPending++;
      } catch {
        stillPending++;
      }
    }
    return { credited, stillPending, checked: (intents ?? []).length };
  });

// Shared deposit-credit routine (used by webhook + manual verify). Idempotent.
async function creditDepositByReference(
  supabaseAdmin: any,
  paystack: typeof import("./paystack.server").paystack,
  reference: string,
  source: "webhook" | "verify",
) {
  // Idempotency guard
  const key = `paystack:tx:${reference}`;
  const { data: existing } = await supabaseAdmin.from("idempotency_keys").select("key").eq("key", key).maybeSingle();
  if (existing) {
    const { data: pi } = await supabaseAdmin.from("payment_intents").select("status").eq("provider_ref", reference).maybeSingle();
    return { ok: true, alreadyProcessed: true, status: pi?.status ?? "success" };
  }

  const verify = await paystack<{ data: { status: string; amount: number; reference: string; metadata?: any } }>(`/transaction/verify/${encodeURIComponent(reference)}`);
  const txStatus = verify.data.status;
  const { data: intent } = await supabaseAdmin.from("payment_intents")
    .select("*").eq("provider_ref", reference).maybeSingle();
  if (!intent) throw new Error("Intent not found for reference");
  if (intent.type !== "deposit") throw new Error("Reference is not a deposit");

  if (txStatus !== "success") {
    await supabaseAdmin.from("payment_intents").update({ status: txStatus === "failed" ? "failed" : "pending" }).eq("id", intent.id);
    return { ok: false, status: txStatus };
  }
  if (verify.data.amount !== intent.amount_kobo) {
    await logServerError({ source: source === "webhook" ? "webhook" : "server", route: "creditDeposit", userId: intent.user_id, message: "Amount mismatch", meta: { reference, expected: intent.amount_kobo, got: verify.data.amount } });
    throw new Error("Amount mismatch");
  }
  if (intent.status === "success") return { ok: true, alreadyProcessed: true, status: "success" };

  // Credit + transaction + idempotency, all writes inline
  const { error: rpcErr } = await supabaseAdmin.rpc("wallet_credit_locked", { _uid: intent.user_id, _amount: intent.amount_kobo });
  if (rpcErr) throw new Error(rpcErr.message);
  await supabaseAdmin.from("transactions").insert({
    user_id: intent.user_id, type: "deposit", amount_kobo: intent.amount_kobo, status: "completed",
    note: `Paystack ${reference}`, payment_intent_id: intent.id,
  } as any);
  await supabaseAdmin.from("payment_intents").update({ status: "success" }).eq("id", intent.id);
  await supabaseAdmin.from("idempotency_keys").insert({ key, user_id: intent.user_id, purpose: `paystack_deposit:${source}`, result: { reference } as any });
  await supabaseAdmin.from("notifications").insert({
    user_id: intent.user_id, title: "Deposit received",
    body: `₦${(intent.amount_kobo / 100).toLocaleString()} added to your wallet`,
  });
  return { ok: true, status: "success" };
}


// ===================== BANKS / BVN =====================
const banksCache: { at: number; data: any[] } = { at: 0, data: [] };

export const listBanks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const now = Date.now();
    if (banksCache.data.length && now - banksCache.at < 60 * 60 * 1000) return banksCache.data;
    const { paystack } = await import("./paystack.server");
    const res = await paystack<{ data: Array<{ code: string; name: string }> }>("/bank", { query: { country: "nigeria" } });
    banksCache.data = res.data.map((b) => ({ code: b.code, name: b.name }));
    banksCache.at = now;
    return banksCache.data;
  });

export const resolveBankAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { accountNumber: string; bankCode: string }) =>
    z.object({
      accountNumber: z.string().regex(/^\d{10}$/, "10-digit NUBAN"),
      bankCode: z.string().min(2).max(10),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, context.userId, "bank_resolve");
    const { paystack } = await import("./paystack.server");
    try {
      const res = await paystack<{ data: { account_name: string; account_number: string } }>(
        "/bank/resolve", { query: { account_number: data.accountNumber, bank_code: data.bankCode } },
      );
      return { accountName: res.data.account_name, accountNumber: res.data.account_number };
    } catch (e: any) {
      throw new Error(e?.message ?? "Could not resolve account");
    }
  });

export const saveBankAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { bankCode: string; accountNumber: string }) =>
    z.object({
      bankCode: z.string().min(2).max(10),
      accountNumber: z.string().regex(/^\d{10}$/),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, context.userId, "bank_resolve");
    const { paystack } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const resolved = await paystack<{ data: { account_name: string } }>(
      "/bank/resolve", { query: { account_number: data.accountNumber, bank_code: data.bankCode } },
    );
    const banks = await paystack<{ data: Array<{ code: string; name: string }> }>("/bank", { query: { country: "nigeria" } });
    const bank = banks.data.find((b) => b.code === data.bankCode);
    if (!bank) throw new Error("Unknown bank");

    const recipient = await paystack<{ data: { recipient_code: string } }>("/transferrecipient", {
      method: "POST",
      body: { type: "nuban", name: resolved.data.account_name, account_number: data.accountNumber, bank_code: data.bankCode, currency: "NGN" },
    });

    await supabaseAdmin.from("bank_accounts").update({ is_default: false } as any).eq("user_id", context.userId);
    const { data: row, error } = await supabaseAdmin.from("bank_accounts").insert({
      user_id: context.userId, bank_code: data.bankCode, bank_name: bank.name,
      account_number: data.accountNumber, account_name: resolved.data.account_name,
      recipient_code: recipient.data.recipient_code, is_default: true,
    } as any).select("*").single();
    if (error) throw new Error(error.message);
    return row;
  });

export const listMyBanks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.from("bank_accounts").select("*").eq("user_id", context.userId).order("created_at", { ascending: false });
    return data ?? [];
  });

export const deleteBankAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("bank_accounts").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const verifyBvn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { bvn: string; firstName: string; lastName: string; dob: string }) =>
    z.object({
      bvn: z.string().regex(/^\d{11}$/, "11-digit BVN"),
      firstName: z.string().trim().min(2).max(60),
      lastName: z.string().trim().min(2).max(60),
      dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD"),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, context.userId, "kyc_verify");
    const { paystack, sha256Hex } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bvnHash = sha256Hex(data.bvn);
    const bvnLast4 = data.bvn.slice(-4);

    const norm = (s: string) =>
      (s ?? "")
        .toString()
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9 ]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const nameMatches = (provided: string, returned: string) => {
      const a = norm(provided);
      const b = norm(returned);
      if (!a || !b) return false;
      if (a === b) return true;
      const aParts = a.split(" ");
      const bParts = b.split(" ");
      if (aParts.some((p) => bParts.includes(p))) return true;
      if (b.startsWith(a) || a.startsWith(b)) return true;
      return false;
    };

    try {
      const res = await paystack<{ data: any; message: string }>("/bvn/match", {
        method: "POST",
        body: { bvn: data.bvn, first_name: data.firstName, last_name: data.lastName },
      });
      const pd = res.data ?? {};
      const firstOk = nameMatches(data.firstName, pd.first_name ?? "");
      const lastOk = nameMatches(data.lastName, pd.last_name ?? "");
      // Lenient: succeed if either first or last name matches; fail only if blacklisted is explicitly true.
      const matched = (firstOk || lastOk) && pd.is_blacklisted !== true;
      await supabaseAdmin.from("kyc_verifications").insert({
        user_id: context.userId, bvn_hash: bvnHash, bvn_last4: bvnLast4,
        first_name: data.firstName, last_name: data.lastName, dob: data.dob,
        status: matched ? "verified" : "failed",
        meta: { provider_message: res.message, provider_data: pd, firstOk, lastOk } as any,
        verified_at: matched ? new Date().toISOString() : null,
      } as any);
      if (matched) {
        await supabaseAdmin.from("profiles").update({ kyc_status: "verified", full_name: `${data.firstName} ${data.lastName}` } as any).eq("id", context.userId);
        return { verified: true };
      }
      const got = [pd.first_name, pd.last_name].filter(Boolean).join(" ").trim();
      const hint = got ? ` Records show: ${got}.` : "";
      throw new Error(`Names don't match the BVN on file.${hint} Use the exact names registered with your bank.`);
    } catch (e: any) {
      await supabaseAdmin.from("kyc_verifications").insert({
        user_id: context.userId, bvn_hash: bvnHash, bvn_last4: bvnLast4,
        first_name: data.firstName, last_name: data.lastName, dob: data.dob,
        status: "failed", meta: { error: e?.message ?? "verify failed" } as any,
      } as any);
      throw new Error(e?.message ?? "BVN verification failed (provider may require activation)");
    }
  });

// ===================== WITHDRAWALS =====================
export const paystackRequestWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number; bankAccountId: string }) =>
    z.object({
      amount: z.number().int().min(50000).max(10_000_000), // ₦500 min
      bankAccountId: z.string().uuid(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await enforceRateLimit(supabase, userId, "wallet_withdraw");
    const { paystack } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const amount_kobo = toKobo(data.amount);

    // Pre-flight
    const [{ data: profile }, { data: bank }, { data: wallet }, { data: cfgRow }] = await Promise.all([
      supabaseAdmin.from("profiles").select("kyc_status, is_suspended, full_name").eq("id", userId).maybeSingle(),
      supabaseAdmin.from("bank_accounts").select("*").eq("id", data.bankAccountId).eq("user_id", userId).maybeSingle(),
      supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", userId).maybeSingle(),
      supabaseAdmin.from("app_config").select("value").eq("key", "withdrawal_daily_cap_kobo").maybeSingle(),
    ]);
    if ((profile as any)?.is_suspended) throw new Error("Account suspended");
    if ((profile as any)?.kyc_status !== "verified") throw new Error("Complete identity verification first");
    if (!bank || !(bank as any).recipient_code) throw new Error("Bank account not found or unverified");
    if (!wallet || (wallet as any).balance_kobo < amount_kobo) throw new Error("Insufficient balance");

    const dailyCap = Number((cfgRow as any)?.value ?? 50000000);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: recent } = await supabaseAdmin.from("payment_intents")
      .select("amount_kobo").eq("user_id", userId).eq("type", "withdraw").gte("created_at", since).in("status", ["pending", "success"]);
    const used = (recent ?? []).reduce((s: number, r: any) => s + r.amount_kobo, 0);
    if (used + amount_kobo > dailyCap) throw new Error("Daily withdrawal cap reached");

    const { data: pendingExisting } = await supabaseAdmin.from("withdrawal_requests")
      .select("id").eq("user_id", userId).eq("status", "pending").maybeSingle();
    if (pendingExisting) throw new Error("You already have a pending withdrawal");

    // Debit FIRST (atomic, raises on insufficient)
    const { error: debitErr } = await supabaseAdmin.rpc("wallet_debit_locked", { _uid: userId, _amount: amount_kobo });
    if (debitErr) throw new Error(debitErr.message);

    const { data: intent } = await supabaseAdmin.from("payment_intents")
      .insert({ user_id: userId, type: "withdraw", amount_kobo, status: "pending", provider: "paystack" } as any)
      .select("id").single();
    const reference = `wd_${intent!.id.replace(/-/g, "").slice(0, 20)}`;

    const { data: wr } = await supabaseAdmin.from("withdrawal_requests").insert({
      user_id: userId, amount_kobo,
      bank_name: (bank as any).bank_name, bank_code: (bank as any).bank_code,
      account_number: (bank as any).account_number, account_name: (bank as any).account_name,
      recipient_code: (bank as any).recipient_code, payment_intent_id: intent!.id, status: "pending",
    } as any).select("id").single();

    try {
      const transfer = await paystack<{ data: { transfer_code: string; status: string } }>(
        "/transfer",
        { method: "POST", body: {
          source: "balance", amount: amount_kobo, recipient: (bank as any).recipient_code,
          reason: `Esnaked payout`, reference,
        } },
      );
      await supabaseAdmin.from("payment_intents").update({ provider_ref: reference, meta: { transfer_code: transfer.data.transfer_code, transfer_status: transfer.data.status } as any }).eq("id", intent!.id);
      await supabaseAdmin.from("withdrawal_requests").update({ transfer_code: transfer.data.transfer_code }).eq("id", wr!.id);
      await supabaseAdmin.from("transactions").insert({
        user_id: userId, type: "withdraw", amount_kobo: -amount_kobo, status: "pending",
        note: `Paystack ${reference}`, payment_intent_id: intent!.id,
      } as any);
      return { ok: true, reference };
    } catch (e: any) {
      // Refund the wallet — the transfer never started
      await supabaseAdmin.rpc("wallet_credit_locked", { _uid: userId, _amount: amount_kobo });
      await supabaseAdmin.from("payment_intents").update({ status: "failed", meta: { error: e?.message } as any }).eq("id", intent!.id);
      await supabaseAdmin.from("withdrawal_requests").update({ status: "failed", admin_note: e?.message ?? "transfer init failed" }).eq("id", wr!.id);
      await logServerError({ source: "server", route: "paystackRequestWithdrawal", userId, message: e?.message ?? "transfer failed", meta: { reference } });
      throw new Error(e?.message ?? "Withdrawal failed; balance refunded");
    }
  });

// ===================== KYC + BANK STATUS =====================
export const getPaymentsStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: profile } = await context.supabase
      .from("profiles").select("kyc_status, full_name").eq("id", context.userId).maybeSingle();
    const { data: banks } = await context.supabase
      .from("bank_accounts").select("id, bank_name, account_number, account_name, is_default")
      .eq("user_id", context.userId);
    return {
      kycStatus: (profile as any)?.kyc_status ?? "unverified",
      fullName: (profile as any)?.full_name ?? null,
      banks: banks ?? [],
    };
  });

// ===================== ADMIN: REFUND =====================
export const adminPaystackRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { paymentIntentId: string; reason: string }) =>
    z.object({
      paymentIntentId: z.string().uuid(),
      reason: z.string().trim().min(4).max(300),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { paystack } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Forbidden");

    const { data: intent } = await supabaseAdmin.from("payment_intents").select("*").eq("id", data.paymentIntentId).maybeSingle();
    if (!intent || intent.type !== "deposit" || intent.status !== "success") throw new Error("Only successful deposits can be refunded");

    try {
      await paystack("/refund", { method: "POST", body: { transaction: intent.provider_ref, customer_note: data.reason } });
      await supabaseAdmin.from("payment_intents").update({ status: "reversed", meta: { ...(intent as any).meta, refund_reason: data.reason } as any }).eq("id", intent.id);
      // Debit user wallet (may go negative — surface as admin warning)
      const { data: wallet } = await supabaseAdmin.from("wallets").select("balance_kobo").eq("user_id", intent.user_id).maybeSingle();
      const debitAmount = Math.min(intent.amount_kobo, (wallet as any)?.balance_kobo ?? 0);
      if (debitAmount > 0) {
        await supabaseAdmin.rpc("wallet_debit_locked", { _uid: intent.user_id, _amount: debitAmount });
      }
      await supabaseAdmin.from("transactions").insert({
        user_id: intent.user_id, type: "refund", amount_kobo: -intent.amount_kobo, status: "completed",
        note: `Refund: ${data.reason.slice(0, 80)}`, payment_intent_id: intent.id,
      } as any);
      await supabaseAdmin.from("audit_log").insert({
        actor_id: context.userId, action: "paystack_refund", target_table: "payment_intents",
        target_id: intent.id, details: { reason: data.reason, amount_kobo: intent.amount_kobo, shortfall_kobo: intent.amount_kobo - debitAmount } as any,
      });
      await supabaseAdmin.from("notifications").insert({
        user_id: intent.user_id, title: "Deposit refunded",
        body: `₦${(intent.amount_kobo / 100).toLocaleString()} reversed: ${data.reason.slice(0, 100)}`,
      });
      return { ok: true, shortfall_kobo: intent.amount_kobo - debitAmount };
    } catch (e: any) {
      await logServerError({ source: "server", route: "adminPaystackRefund", userId: context.userId, message: e?.message ?? "refund failed", meta: { intentId: intent.id } });
      throw new Error(e?.message ?? "Refund failed");
    }
  });

export const adminListIntents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("payment_intents").select("*").order("created_at", { ascending: false }).limit(50);
    return data ?? [];
  });

// ===================== KYC COMBINED (BVN + Bank) =====================
export const verifyKycCombined = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    fullName: string; email: string; phone: string;
    bankCode: string; accountNumber: string; bvn: string;
  }) => z.object({
    fullName: z.string().trim().min(4).max(120).refine((v) => v.trim().split(/\s+/).length >= 2, "Enter first and last name"),
    email: z.string().trim().email().max(255),
    phone: z.string().trim().regex(/^\+?\d{10,15}$/, "Enter a valid phone number"),
    bankCode: z.string().min(2).max(10),
    accountNumber: z.string().regex(/^\d{10}$/, "10-digit NUBAN"),
    bvn: z.string().regex(/^\d{11}$/, "11-digit BVN"),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await enforceRateLimit(context.supabase, context.userId, "kyc_verify");
    const { paystack, sha256Hex } = await import("./paystack.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles").select("kyc_status").eq("id", context.userId).maybeSingle();
    if ((profile as any)?.kyc_status === "verified") {
      return { verified: true, alreadyVerified: true };
    }

    const parts = data.fullName.trim().split(/\s+/);
    const firstName = parts[0];
    const lastName = parts[parts.length - 1];
    const bvnHash = sha256Hex(data.bvn);
    const bvnLast4 = data.bvn.slice(-4);

    const norm = (s: string) => (s ?? "").toString().toLowerCase().normalize("NFKD")
      .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    const tokens = (s: string) => new Set(norm(s).split(" ").filter(Boolean));
    const overlap = (a: string, b: string) => {
      const ta = tokens(a), tb = tokens(b);
      for (const t of ta) if (t.length >= 2 && tb.has(t)) return true;
      return false;
    };

    // 1) Resolve bank account
    let accountName = "";
    try {
      const res = await paystack<{ data: { account_name: string } }>(
        "/bank/resolve", { query: { account_number: data.accountNumber, bank_code: data.bankCode } },
      );
      accountName = res.data.account_name;
    } catch (e: any) {
      await supabaseAdmin.from("kyc_verifications").insert({
        user_id: context.userId, bvn_hash: bvnHash, bvn_last4: bvnLast4,
        first_name: firstName, last_name: lastName,
        status: "failed", meta: { stage: "bank_resolve", error: e?.message } as any,
      } as any);
      throw new Error(e?.message ?? "Could not verify your bank account — check the bank and account number");
    }

    if (!overlap(data.fullName, accountName)) {
      await supabaseAdmin.from("kyc_verifications").insert({
        user_id: context.userId, bvn_hash: bvnHash, bvn_last4: bvnLast4,
        first_name: firstName, last_name: lastName,
        status: "failed", meta: { stage: "name_account_mismatch", accountName } as any,
      } as any);
      throw new Error(`The account belongs to "${accountName}" — it must match your full name`);
    }

    // 2) BVN match
    let bvnData: any = null;
    try {
      const res = await paystack<{ data: any; message: string }>("/bvn/match", {
        method: "POST",
        body: { bvn: data.bvn, first_name: firstName, last_name: lastName },
      });
      bvnData = res.data ?? {};
    } catch (e: any) {
      await supabaseAdmin.from("kyc_verifications").insert({
        user_id: context.userId, bvn_hash: bvnHash, bvn_last4: bvnLast4,
        first_name: firstName, last_name: lastName,
        status: "failed", meta: { stage: "bvn_match", error: e?.message } as any,
      } as any);
      throw new Error(e?.message ?? "BVN verification failed (provider may require activation)");
    }

    const firstOk = overlap(firstName, bvnData.first_name ?? "");
    const lastOk = overlap(lastName, bvnData.last_name ?? "");
    const matched = (firstOk || lastOk) && bvnData.is_blacklisted !== true;
    if (!matched) {
      await supabaseAdmin.from("kyc_verifications").insert({
        user_id: context.userId, bvn_hash: bvnHash, bvn_last4: bvnLast4,
        first_name: firstName, last_name: lastName,
        status: "failed", meta: { stage: "bvn_name_mismatch", bvnData } as any,
      } as any);
      const got = [bvnData.first_name, bvnData.last_name].filter(Boolean).join(" ").trim();
      throw new Error(`Names don't match the BVN on file.${got ? ` Records show: ${got}.` : ""} Use the exact names registered with your bank.`);
    }

    // 3) Save bank account (best-effort) + mark verified
    try {
      const banks = await paystack<{ data: Array<{ code: string; name: string }> }>("/bank", { query: { country: "nigeria" } });
      const bank = banks.data.find((b) => b.code === data.bankCode);
      const recipient = await paystack<{ data: { recipient_code: string } }>("/transferrecipient", {
        method: "POST",
        body: { type: "nuban", name: accountName, account_number: data.accountNumber, bank_code: data.bankCode, currency: "NGN" },
      });
      await supabaseAdmin.from("bank_accounts").update({ is_default: false } as any).eq("user_id", context.userId);
      await supabaseAdmin.from("bank_accounts").insert({
        user_id: context.userId, bank_code: data.bankCode, bank_name: bank?.name ?? "",
        account_number: data.accountNumber, account_name: accountName,
        recipient_code: recipient.data.recipient_code, is_default: true,
      } as any);
    } catch (e: any) {
      await logServerError({ source: "server", route: "verifyKycCombined", userId: context.userId, message: "bank save failed: " + (e?.message ?? "") });
    }

    await supabaseAdmin.from("kyc_verifications").insert({
      user_id: context.userId, bvn_hash: bvnHash, bvn_last4: bvnLast4,
      first_name: firstName, last_name: lastName,
      status: "verified", meta: { bvnData, accountName } as any,
      verified_at: new Date().toISOString(),
    } as any);
    await supabaseAdmin.from("profiles").update({
      kyc_status: "verified", full_name: data.fullName, phone: data.phone,
    } as any).eq("id", context.userId);
    await supabaseAdmin.from("notifications").insert({
      user_id: context.userId, title: "Identity verified",
      body: "You can now deposit and withdraw funds.",
    });

    return { verified: true };
  });
