import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Document-based identity verification: a government-issued ID plus a selfie,
// reviewed by a human.
//
// The files themselves live in the private `kyc-documents` storage bucket and
// are uploaded straight from the browser, so nothing here ever handles the
// image bytes. We only record where they landed and move the account into a
// pending state. Paths are rebuilt from the authenticated user id rather than
// trusted from the request, so a caller cannot point their review record at
// someone else's uploads.

export const KYC_BUCKET = "kyc-documents";

/** Review target shown to the player. */
export const KYC_REVIEW_MINUTES = 15;

const ID_TYPES = ["nin", "drivers_license", "passport", "voters_card"] as const;

const submitSchema = z.object({
  idType: z.enum(ID_TYPES),
  // Object keys inside the bucket. Validated against the caller's own folder
  // below; the shape check here just rejects obvious nonsense early.
  idPath: z.string().min(3).max(300),
  selfiePath: z.string().min(3).max(300),
});

export const submitKycDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => submitSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Every object must sit under <uid>/ — this is what stops one player
    // attaching another player's documents to their own review.
    for (const p of [data.idPath, data.selfiePath]) {
      if (!p.startsWith(`${userId}/`)) throw new Error("Invalid document path");
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("kyc_status")
      .eq("id", userId)
      .maybeSingle();

    const current = (profile as any)?.kyc_status;
    if (current === "verified") throw new Error("Your identity is already verified");
    if (current === "pending") throw new Error("You already have a verification in review");

    const submittedAt = new Date().toISOString();

    const { error: insErr } = await supabaseAdmin.from("kyc_verifications").insert({
      user_id: userId,
      provider: "manual-documents",
      status: "pending",
      meta: {
        idType: data.idType,
        idPath: data.idPath,
        selfiePath: data.selfiePath,
        submittedAt,
      } as any,
    } as any);
    if (insErr) throw new Error(insErr.message);

    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({ kyc_status: "pending" } as any)
      .eq("id", userId);
    if (updErr) throw new Error(updErr.message);

    await supabaseAdmin.from("notifications").insert({
      user_id: userId,
      title: "Verification submitted",
      body: `We're reviewing your documents. This usually takes under ${KYC_REVIEW_MINUTES} minutes.`,
    } as any);

    return { status: "pending" as const, submittedAt };
  });

/**
 * Current review state for the signed-in player.
 *
 * `overdue` drives the "contact support" prompt: it flips once the submission
 * has been sitting for longer than the target, so the player is told to chase
 * it rather than being left staring at a spinner with no idea what is normal.
 */
export const getKycReviewStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [{ data: profile }, { data: latest }] = await Promise.all([
      supabase.from("profiles").select("kyc_status").eq("id", userId).maybeSingle(),
      supabase
        .from("kyc_verifications")
        .select("status, created_at, meta")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const status = ((profile as any)?.kyc_status ?? "unverified") as string;
    const submittedAt = (latest as any)?.created_at ?? null;

    const minutesWaiting = submittedAt
      ? Math.floor((Date.now() - new Date(submittedAt).getTime()) / 60000)
      : 0;

    return {
      status,
      submittedAt,
      minutesWaiting,
      reviewMinutes: KYC_REVIEW_MINUTES,
      overdue: status === "pending" && minutesWaiting >= KYC_REVIEW_MINUTES,
      idType: ((latest as any)?.meta?.idType ?? null) as string | null,
    };
  });
