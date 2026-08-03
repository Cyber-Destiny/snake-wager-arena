import { createFileRoute } from "@tanstack/react-router";
import { logServerError } from "@/lib/server-ops";

export const Route = createFileRoute("/api/public/hooks/paystack-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const sig = request.headers.get("x-paystack-signature");
        const { verifyPaystackSignature, paystack } = await import("@/lib/paystack.server");
        if (!verifyPaystackSignature(rawBody, sig)) {
          return new Response("Invalid signature", { status: 401 });
        }

        let event: any;
        try {
          event = JSON.parse(rawBody);
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        // Idempotency by event-id
        const eventId = event?.data?.id ?? event?.id ?? `${event?.event}:${event?.data?.reference ?? Date.now()}`;
        const key = `paystack:evt:${eventId}`;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: dup } = await supabaseAdmin.from("idempotency_keys").select("key").eq("key", key).maybeSingle();
        if (dup) return new Response("ok", { status: 200 });

        try {
          const eventType: string = event.event;
          if (eventType === "charge.success") {
            const reference = event.data.reference;
            // Reuse the verify+credit routine inline
            await handleChargeSuccess(supabaseAdmin, paystack, reference);
          } else if (eventType === "transfer.success") {
            await handleTransferUpdate(supabaseAdmin, event.data, "success");
          } else if (eventType === "transfer.failed" || eventType === "transfer.reversed") {
            await handleTransferUpdate(supabaseAdmin, event.data, "failed");
          } else if (eventType === "refund.processed") {
            // No-op: admin refund flow already marked reversed
          }
          await supabaseAdmin.from("idempotency_keys").insert({ key, purpose: `paystack_webhook:${eventType}`, result: { eventId } as any });
        } catch (e: any) {
          await logServerError({ source: "webhook", route: "paystack-webhook", message: e?.message ?? "handler failed", meta: { eventId, event: event.event } });
          // Still return 200 to prevent Paystack retry storms when our DB is wedged;
          // we have ops dashboards to surface error_log entries.
        }
        return new Response("ok", { status: 200 });
      },
    },
  },
});

async function handleChargeSuccess(
  supabaseAdmin: any,
  paystack: typeof import("@/lib/paystack.server").paystack,
  reference: string,
) {
  // Re-verify against Paystack (defense vs spoofed body that somehow passes sig)
  const verify = await paystack<{ data: { status: string; amount: number; reference: string } }>(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (verify.data.status !== "success") return;
  const { data: intent } = await supabaseAdmin.from("payment_intents").select("*").eq("provider_ref", reference).maybeSingle();
  if (!intent || intent.type !== "deposit") return;
  if (intent.status === "success") return;
  if (verify.data.amount !== intent.amount_kobo) {
    await logServerError({ source: "webhook", route: "paystack-webhook", userId: intent.user_id, message: "Amount mismatch", meta: { reference } });
    return;
  }
  const { error: rpcErr } = await supabaseAdmin.rpc("wallet_credit_locked", { _uid: intent.user_id, _amount: intent.amount_kobo });
  if (rpcErr) throw new Error(rpcErr.message);
  await supabaseAdmin.from("transactions").insert({
    user_id: intent.user_id, type: "deposit", amount_kobo: intent.amount_kobo, status: "completed",
    note: `Paystack ${reference}`, payment_intent_id: intent.id,
  });
  await supabaseAdmin.from("payment_intents").update({ status: "success" }).eq("id", intent.id);
  await supabaseAdmin.from("notifications").insert({
    user_id: intent.user_id, title: "Deposit received",
    body: `₦${(intent.amount_kobo / 100).toLocaleString()} added to your wallet`,
  });

  // Mirror to the affiliate portal if this player came from a referral link.
  // Runs after the wallet is credited so a portal outage can never block funds.
  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("username, email, referred_by_code")
      .eq("id", intent.user_id)
      .maybeSingle();
    if (profile?.referred_by_code && profile.username) {
      const { reportDeposit } = await import("@/lib/partners-bridge.server");
      await reportDeposit({
        referralCode: profile.referred_by_code,
        username: profile.username,
        amountKobo: intent.amount_kobo,
        email: profile.email,
      });
    }
  } catch (e) {
    console.error("[partners] deposit mirror failed", e);
  }
}

async function handleTransferUpdate(supabaseAdmin: any, data: any, outcome: "success" | "failed") {
  const transferCode = data?.transfer_code ?? data?.reference;
  const reference = data?.reference;
  // Locate the intent
  const { data: intent } = await supabaseAdmin.from("payment_intents")
    .select("*").eq("type", "withdraw")
    .or(`provider_ref.eq.${reference},meta->>transfer_code.eq.${transferCode}`)
    .maybeSingle();
  if (!intent) return;
  if (intent.status === "success" || intent.status === "failed") return;

  if (outcome === "success") {
    await supabaseAdmin.from("payment_intents").update({ status: "success" }).eq("id", intent.id);
    await supabaseAdmin.from("withdrawal_requests").update({ status: "approved", reviewed_at: new Date().toISOString() }).eq("payment_intent_id", intent.id);
    await supabaseAdmin.from("transactions").update({ status: "completed" }).eq("payment_intent_id", intent.id).eq("type", "withdraw");
    await supabaseAdmin.from("notifications").insert({
      user_id: intent.user_id, title: "Withdrawal sent",
      body: `₦${(intent.amount_kobo / 100).toLocaleString()} transferred to your bank`,
    });
  } else {
    // Refund wallet
    await supabaseAdmin.rpc("wallet_credit_locked", { _uid: intent.user_id, _amount: intent.amount_kobo });
    await supabaseAdmin.from("payment_intents").update({ status: "failed" }).eq("id", intent.id);
    await supabaseAdmin.from("withdrawal_requests").update({ status: "failed", admin_note: data?.reason ?? "Transfer failed" }).eq("payment_intent_id", intent.id);
    await supabaseAdmin.from("transactions").update({ status: "failed" }).eq("payment_intent_id", intent.id).eq("type", "withdraw");
    await supabaseAdmin.from("transactions").insert({
      user_id: intent.user_id, type: "refund", amount_kobo: intent.amount_kobo, status: "completed",
      note: `Withdrawal refund`, payment_intent_id: intent.id,
    });
    await supabaseAdmin.from("notifications").insert({
      user_id: intent.user_id, title: "Withdrawal failed",
      body: `₦${(intent.amount_kobo / 100).toLocaleString()} returned to wallet`,
    });
  }
}
