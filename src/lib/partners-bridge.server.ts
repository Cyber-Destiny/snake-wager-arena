// Bridge to the affiliate portal at partners.esnaked.com (Neon Postgres).
//
// esnaked.com keeps its own Supabase affiliate tables, but Neon is the system
// of record for creator payouts. Every referral event that happens here is
// mirrored across so the affiliate dashboards reflect real activity.
//
// Rule for everything in this file: tracking must never break the money path.
// Each call is best-effort, time-boxed, and swallows its own errors. A failed
// mirror costs an affiliate a stat; a thrown error would cost a player a match
// or a deposit.

const BASE = process.env.PARTNERS_API_URL ?? "https://partners.esnaked.com";
const SECRET = process.env.PARTNERS_API_SECRET;
const TIMEOUT_MS = 4000;

type Json = Record<string, unknown>;

async function post(path: string, body: Json): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(SECRET ? { "x-partners-secret": SECRET } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    // 400 is expected and benign: unknown code, inactive affiliate, or an
    // already-tracked user. Only real faults are worth logging.
    if (!res.ok && res.status !== 400) {
      console.error(`[partners] ${path} -> ${res.status}`);
    }
    return res.ok;
  } catch (e) {
    console.error(`[partners] ${path} failed`, e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Mirror a referral link click. */
export async function reportClick(referralCode: string): Promise<void> {
  await post("/api/tracking/click", { referralCode });
}

/**
 * Register a referred player against the affiliate. Safe to call repeatedly —
 * the portal rejects duplicates with a 400, which `post` treats as success-ish.
 */
export async function reportSignup(args: {
  referralCode: string;
  username: string;
  email?: string | null;
}): Promise<void> {
  await post("/api/tracking/signup", {
    referralCode: args.referralCode,
    username: args.username,
    email: args.email ?? undefined,
  });
}

// Deposits and wagers are rejected by the portal unless the player is already
// registered there. Players who signed up before this bridge existed never
// were, so every value event registers them first. Cheap, and self-healing.
async function ensureRegistered(referralCode: string, username: string, email?: string | null) {
  await reportSignup({ referralCode, username, email });
}

/** Mirror a completed deposit. `amountKobo` is converted to naira for the portal. */
export async function reportDeposit(args: {
  referralCode: string;
  username: string;
  amountKobo: number;
  email?: string | null;
}): Promise<void> {
  const amount = args.amountKobo / 100;
  if (!(amount > 0)) return;
  await ensureRegistered(args.referralCode, args.username, args.email);
  await post("/api/tracking/deposit", {
    referralCode: args.referralCode,
    username: args.username,
    amount,
  });
}

/** Mirror a settled wager. The portal derives platform revenue and commission. */
export async function reportWager(args: {
  referralCode: string;
  username: string;
  amountKobo: number;
  email?: string | null;
}): Promise<void> {
  const amount = args.amountKobo / 100;
  if (!(amount > 0)) return;
  await ensureRegistered(args.referralCode, args.username, args.email);
  await post("/api/tracking/wager", {
    referralCode: args.referralCode,
    username: args.username,
    amount,
  });
}

/**
 * Fire-and-forget wrapper. Use on request paths that must not wait on the
 * portal — the caller returns immediately and the mirror lands when it lands.
 */
export function mirror(work: Promise<void>): void {
  void work.catch(() => {});
}
