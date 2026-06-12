// Server-only Paystack HTTP client. Never import from components/loaders.
const PAYSTACK_BASE = "https://api.paystack.co";

function sk(): string {
  const k = process.env.PAYSTACK_SECRET_KEY;
  if (!k) throw new Error("PAYSTACK_SECRET_KEY missing");
  return k;
}

export async function paystack<T = any>(
  path: string,
  init: { method?: string; body?: unknown; query?: Record<string, string | number | undefined> } = {},
): Promise<T> {
  const url = new URL(PAYSTACK_BASE + path);
  if (init.query) {
    for (const [k, v] of Object.entries(init.query)) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url.toString(), {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${sk()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Paystack non-JSON response (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok || json?.status === false) {
    const msg = json?.message ?? `Paystack ${res.status}`;
    const err = new Error(msg);
    (err as any).paystack = json;
    (err as any).status = res.status;
    throw err;
  }
  return json as T;
}

export function verifyPaystackSignature(rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  // Paystack signs with HMAC-SHA512 using the secret key
  // Use Web Crypto so it works in the Worker runtime.
  // (Caller already has rawBody as string.)
  return _verifyHmacSha512(sk(), rawBody, signature);
}

function _verifyHmacSha512(key: string, body: string, signatureHex: string): boolean {
  // node-compat crypto is available in the Worker; lazy require to avoid client bundle.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createHmac, timingSafeEqual } = require("crypto") as typeof import("crypto");
  const expected = createHmac("sha512", key).update(body).digest("hex");
  const a = Buffer.from(signatureHex);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function sha256Hex(input: string): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createHash } = require("crypto") as typeof import("crypto");
  return createHash("sha256").update(input).digest("hex");
}
