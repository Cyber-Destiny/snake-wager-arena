import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const toKobo = (naira: number) => Math.round(naira * 100);

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden");
}

// ============ PUBLIC-ISH ============
export const claimSupportAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("claim_support_admin");
    if (error) throw new Error(error.message);
    return { granted: !!data };
  });

// ============ MY AFFILIATE ============
export const getMyAffiliate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("affiliates")
      .select("*")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });

const ApplySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  socialHandle: z.string().trim().max(200).optional().or(z.literal("")),
  audienceSize: z.string().trim().max(50).optional().or(z.literal("")),
  code: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/, "Letters, numbers and underscore only"),
  bankName: z.string().trim().max(120).optional().or(z.literal("")),
  accountNumber: z.string().trim().regex(/^\d{10}$/).optional().or(z.literal("")),
  accountName: z.string().trim().max(120).optional().or(z.literal("")),
  applicationNotes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export const applyAsAffiliate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ApplySchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const existing = await supabase.from("affiliates").select("id").eq("user_id", userId).maybeSingle();
    if (existing.data) throw new Error("You already have an affiliate application");
    const codeCheck = await supabase.from("affiliates").select("id").eq("code", data.code).maybeSingle();
    if (codeCheck.data) throw new Error("That referral code is already taken");
    const { error } = await supabase.from("affiliates").insert({
      user_id: userId,
      full_name: data.fullName,
      email: data.email,
      social_handle: data.socialHandle || null,
      audience_size: data.audienceSize || null,
      code: data.code,
      bank_name: data.bankName || null,
      account_number: data.accountNumber || null,
      account_name: data.accountName || null,
      application_notes: data.applicationNotes || null,
      status: "pending",
    } as any);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateMyAffiliateBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      bankName: z.string().trim().min(2).max(120),
      accountNumber: z.string().trim().regex(/^\d{10}$/),
      accountName: z.string().trim().min(2).max(120),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const aff = await supabase.from("affiliates").select("id").eq("user_id", userId).maybeSingle();
    if (!aff.data) throw new Error("No affiliate account");
    // RLS blocks affiliate self-update of other fields, but we need bank update — do via admin client.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("affiliates").update({
      bank_name: data.bankName,
      account_number: data.accountNumber,
      account_name: data.accountName,
    } as any).eq("id", aff.data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getAffiliateStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const aff = await supabase.from("affiliates").select("*").eq("user_id", userId).maybeSingle();
    if (!aff.data) return null;
    const affId = (aff.data as any).id as string;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [clicksRes, refsRes, ledgerRes, paidRes, depositsRes, wagersRes] = await Promise.all([
      supabaseAdmin.from("affiliate_clicks").select("created_at").eq("affiliate_id", affId),
      supabaseAdmin.from("affiliate_referrals").select("user_id, created_at").eq("affiliate_id", affId),
      supabaseAdmin.from("commission_ledger")
        .select("commission_kobo, platform_revenue_kobo, created_at, referred_user_id, match_id")
        .eq("affiliate_id", affId),
      supabaseAdmin.from("affiliate_withdrawals")
        .select("amount_kobo, status").eq("affiliate_id", affId),
      supabaseAdmin.from("transactions")
        .select("user_id, amount_kobo, created_at")
        .eq("type", "deposit").eq("status", "completed")
        .in("user_id",
          ((await supabaseAdmin.from("affiliate_referrals").select("user_id").eq("affiliate_id", affId)).data ?? []
          ).map((r: any) => r.user_id).concat("00000000-0000-0000-0000-000000000000")),
      supabaseAdmin.from("transactions")
        .select("user_id, amount_kobo, created_at")
        .eq("type", "stake").eq("status", "completed")
        .in("user_id",
          ((await supabaseAdmin.from("affiliate_referrals").select("user_id").eq("affiliate_id", affId)).data ?? []
          ).map((r: any) => r.user_id).concat("00000000-0000-0000-0000-000000000000")),
    ]);

    const clicks = clicksRes.data ?? [];
    const refs = refsRes.data ?? [];
    const ledger = ledgerRes.data ?? [];
    const withdrawals = paidRes.data ?? [];
    const deposits = depositsRes.data ?? [];
    const wagers = wagersRes.data ?? [];

    const depositorIds = new Set(deposits.map((d: any) => d.user_id));
    const totalCommission = ledger.reduce((s, r: any) => s + Number(r.commission_kobo || 0), 0);
    const totalRevenue = ledger.reduce((s, r: any) => s + Number(r.platform_revenue_kobo || 0), 0);
    const totalPaid = withdrawals.filter((w: any) => w.status === "paid")
      .reduce((s, w: any) => s + Number(w.amount_kobo || 0), 0);
    const totalReserved = withdrawals.filter((w: any) => ["pending", "approved", "paid"].includes(w.status))
      .reduce((s, w: any) => s + Number(w.amount_kobo || 0), 0);
    const available = totalCommission - totalReserved;
    const totalWagered = wagers.reduce((s, w: any) => s + Math.abs(Number(w.amount_kobo || 0)), 0);
    const totalDeposited = deposits.reduce((s, d: any) => s + Number(d.amount_kobo || 0), 0);

    // 30-day daily series
    const days: string[] = [];
    const now = new Date(); now.setUTCHours(0, 0, 0, 0);
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now); d.setUTCDate(d.getUTCDate() - i);
      days.push(d.toISOString().slice(0, 10));
    }
    const bucket = (items: any[], key = "created_at", val?: (x: any) => number) => {
      const m: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
      for (const it of items) {
        const day = String(it[key]).slice(0, 10);
        if (day in m) m[day] += val ? val(it) : 1;
      }
      return days.map((d) => ({ day: d.slice(5), value: m[d] }));
    };
    const seriesClicks = bucket(clicks);
    const seriesSignups = bucket(refs);
    const seriesDeposits = bucket(deposits, "created_at", (d) => Math.round(Number(d.amount_kobo || 0) / 100));
    const seriesWagers = bucket(wagers, "created_at", (d) => Math.round(Math.abs(Number(d.amount_kobo || 0)) / 100));
    const seriesRevenue = bucket(ledger, "created_at", (l) => Math.round(Number(l.platform_revenue_kobo || 0) / 100));
    const seriesCommission = bucket(ledger, "created_at", (l) => Math.round(Number(l.commission_kobo || 0) / 100));

    return {
      affiliate: aff.data,
      cards: {
        totalClicks: clicks.length,
        totalSignups: refs.length,
        depositors: depositorIds.size,
        totalWagered,
        totalRevenue,
        totalCommission,
        totalPaid,
        availableBalance: Math.max(0, available),
        totalDeposited,
      },
      series: { seriesClicks, seriesSignups, seriesDeposits, seriesWagers, seriesRevenue, seriesCommission },
    };
  });

export const getMyReferredUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ page: z.number().int().min(0).default(0), search: z.string().max(80).optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const aff = await supabase.from("affiliates").select("id").eq("user_id", userId).maybeSingle();
    if (!aff.data) return { rows: [], total: 0 };
    const affId = (aff.data as any).id;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const PAGE = 20;
    const refs = await supabaseAdmin
      .from("affiliate_referrals")
      .select("user_id, created_at, profiles!affiliate_referrals_user_id_fkey(username)")
      .eq("affiliate_id", affId)
      .order("created_at", { ascending: false });

    const all = (refs.data ?? []).map((r: any) => ({
      userId: r.user_id,
      username: r.profiles?.username ?? r.user_id.slice(0, 8),
      joined: r.created_at,
    }));
    const filtered = data.search
      ? all.filter((r) => r.username.toLowerCase().includes(data.search!.toLowerCase()))
      : all;
    const sliced = filtered.slice(data.page * PAGE, data.page * PAGE + PAGE);

    const ids = sliced.map((r) => r.userId);
    if (ids.length === 0) return { rows: [], total: filtered.length };

    const [{ data: tx }, { data: ledger }] = await Promise.all([
      supabaseAdmin.from("transactions").select("user_id, type, amount_kobo, status").in("user_id", ids),
      supabaseAdmin.from("commission_ledger").select("referred_user_id, commission_kobo, platform_revenue_kobo")
        .eq("affiliate_id", affId).in("referred_user_id", ids),
    ]);

    const rows = sliced.map((r) => {
      const userTx = (tx ?? []).filter((t: any) => t.user_id === r.userId && t.status === "completed");
      const deposited = userTx.filter((t: any) => t.type === "deposit").reduce((s, t: any) => s + Number(t.amount_kobo), 0);
      const wagered = userTx.filter((t: any) => t.type === "stake").reduce((s, t: any) => s + Math.abs(Number(t.amount_kobo)), 0);
      const ledg = (ledger ?? []).filter((l: any) => l.referred_user_id === r.userId);
      const revenue = ledg.reduce((s, l: any) => s + Number(l.platform_revenue_kobo), 0);
      const commission = ledg.reduce((s, l: any) => s + Number(l.commission_kobo), 0);
      return { ...r, deposited, wagered, revenue, commission };
    });

    return { rows, total: filtered.length };
  });

export const requestAffiliateWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ amount: z.number().min(100).max(10_000_000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("affiliate_request_withdrawal", {
      _amount: toKobo(data.amount),
    });
    if (error) throw new Error(error.message);
    return { id };
  });

export const listMyAffiliateWithdrawals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const aff = await context.supabase.from("affiliates").select("id").eq("user_id", context.userId).maybeSingle();
    if (!aff.data) return [];
    const { data, error } = await context.supabase
      .from("affiliate_withdrawals")
      .select("*")
      .eq("affiliate_id", (aff.data as any).id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

// ============ ADMIN ============
export const adminAffiliateOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [aff, refs, ledger, withdrawals, fees, deposits] = await Promise.all([
      supabaseAdmin.from("affiliates").select("id, status"),
      supabaseAdmin.from("affiliate_referrals").select("id"),
      supabaseAdmin.from("commission_ledger").select("commission_kobo, platform_revenue_kobo"),
      supabaseAdmin.from("affiliate_withdrawals").select("amount_kobo, status"),
      supabaseAdmin.from("transactions").select("amount_kobo").eq("type", "fee").eq("status", "completed"),
      supabaseAdmin.from("transactions").select("amount_kobo").eq("type", "deposit").eq("status", "completed"),
    ]);
    const all = aff.data ?? [];
    return {
      totalAffiliates: all.length,
      activeAffiliates: all.filter((a: any) => a.status === "active").length,
      pendingApplications: all.filter((a: any) => a.status === "pending").length,
      totalSignups: refs.data?.length ?? 0,
      totalDeposits: (deposits.data ?? []).reduce((s, d: any) => s + Number(d.amount_kobo), 0),
      totalPlatformRevenue: (fees.data ?? []).reduce((s, f: any) => s + Math.abs(Number(f.amount_kobo)), 0),
      totalCommissionEarned: (ledger.data ?? []).reduce((s, l: any) => s + Number(l.commission_kobo), 0),
      totalCommissionPaid: (withdrawals.data ?? []).filter((w: any) => w.status === "paid")
        .reduce((s, w: any) => s + Number(w.amount_kobo), 0),
      pendingWithdrawals: (withdrawals.data ?? []).filter((w: any) => w.status === "pending").length,
    };
  });

export const adminListAffiliates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: affs } = await supabaseAdmin.from("affiliates").select("*").order("created_at", { ascending: false });
    if (!affs?.length) return [];
    const ids = affs.map((a: any) => a.id);
    const [{ data: refs }, { data: ledger }] = await Promise.all([
      supabaseAdmin.from("affiliate_referrals").select("affiliate_id, user_id").in("affiliate_id", ids),
      supabaseAdmin.from("commission_ledger").select("affiliate_id, commission_kobo, platform_revenue_kobo, referred_user_id")
        .in("affiliate_id", ids),
    ]);
    return affs.map((a: any) => {
      const signups = (refs ?? []).filter((r: any) => r.affiliate_id === a.id).length;
      const ledg = (ledger ?? []).filter((l: any) => l.affiliate_id === a.id);
      const depositors = new Set(ledg.map((l: any) => l.referred_user_id)).size;
      return {
        ...a,
        signups,
        depositors,
        revenue: ledg.reduce((s, l: any) => s + Number(l.platform_revenue_kobo), 0),
        commission: ledg.reduce((s, l: any) => s + Number(l.commission_kobo), 0),
      };
    });
  });

export const adminUpdateAffiliate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      status: z.enum(["pending", "active", "suspended", "rejected"]).optional(),
      commission_pct: z.number().min(0).max(100).optional(),
      denied_reason: z.string().max(500).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const update: any = {};
    if (data.status) update.status = data.status;
    if (typeof data.commission_pct === "number") update.commission_pct = data.commission_pct;
    if (data.denied_reason !== undefined) update.denied_reason = data.denied_reason;
    const { data: aff, error } = await supabaseAdmin.from("affiliates").update(update).eq("id", data.id).select("*").maybeSingle();
    if (error) throw new Error(error.message);
    if (aff && data.status === "active") {
      await supabaseAdmin.from("notifications").insert({
        user_id: (aff as any).user_id,
        title: "Affiliate approved",
        body: `Your referral code ${(aff as any).code} is live. Start sharing your link.`,
      } as any);
    } else if (aff && data.status === "rejected") {
      await supabaseAdmin.from("notifications").insert({
        user_id: (aff as any).user_id,
        title: "Affiliate application denied",
        body: data.denied_reason ?? "Please contact support for details.",
      } as any);
    }
    return { ok: true };
  });

export const adminDeleteAffiliate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("affiliates").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminListAffiliateWithdrawals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("affiliate_withdrawals")
      .select("*, affiliates(full_name, code, email)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const adminProcessAffiliateWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      approve: z.boolean(),
      note: z.string().max(500).optional(),
      transactionRef: z.string().max(120).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("affiliate_process_withdrawal", {
      _wid: data.id,
      _approve: data.approve,
      _note: data.note ?? "",
      _ref: data.transactionRef,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
