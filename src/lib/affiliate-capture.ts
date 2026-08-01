// Referral capture.
//
// Attribution happens at signup: the `esnaked_ref` value is passed as
// `ref_code` in the Supabase signup metadata, and a DB trigger resolves it to
// an affiliate. So the value MUST survive the journey from wherever the
// creator's link landed to wherever the player eventually signs up.
//
// That journey usually crosses a subdomain (partner.esnaked.com -> esnaked.com).
// A host-only cookie does not survive it, which is why referrals recorded
// nothing. We therefore write the cookie on the registrable parent domain.

/** The apex domain we scope referral cookies to. */
const APEX = "esnaked.com";

/** Where the click beacon lives. Must be absolute so it still reaches the
 *  main API when the landing page is served from another subdomain. */
export const CLICK_ENDPOINT = `https://${APEX}/api/public/hooks/affiliate-click`;

export const REF_COOKIE = "esnaked_ref";
export const REF_STORAGE = "esnaked_ref";

/**
 * Codes are matched against a CITEXT column, so case is irrelevant. Hyphens
 * are allowed deliberately: the old landing-page regex rejected them, which
 * silently discarded any code containing one.
 */
const VALID_CODE = /^[a-zA-Z0-9_-]{2,40}$/;

export function isValidRefCode(code: string): boolean {
  return VALID_CODE.test(code);
}

/**
 * Cookie domain for the current host. Returns `.esnaked.com` on any esnaked
 * subdomain so the value is shared site-wide, and undefined on localhost or
 * preview hosts where a domain attribute would make the cookie be rejected.
 */
function cookieDomain(hostname: string): string | undefined {
  if (hostname === APEX || hostname.endsWith(`.${APEX}`)) return `.${APEX}`;
  return undefined;
}

/** Persist the referral for 90 days across the whole esnaked.com family. */
export function storeRef(code: string) {
  const parts = [
    `${REF_COOKIE}=${encodeURIComponent(code)}`,
    "path=/",
    `max-age=${60 * 60 * 24 * 90}`,
    "samesite=lax",
  ];
  const domain = cookieDomain(window.location.hostname);
  if (domain) parts.push(`domain=${domain}`);
  if (window.location.protocol === "https:") parts.push("secure");
  document.cookie = parts.join("; ");

  try {
    localStorage.setItem(REF_STORAGE, code);
  } catch {
    /* private mode */
  }
}

/** Read a previously captured referral, cookie first then localStorage. */
export function readRef(): string | undefined {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${REF_COOKIE}=([^;]+)`));
    if (m) return decodeURIComponent(m[1]);
    return localStorage.getItem(REF_STORAGE) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Capture `?ref=` from the current URL: persist it and fire the click beacon.
 * Safe to call on every public page. Returns the captured code, if any.
 */
export function captureRefFromUrl(): string | undefined {
  try {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (!ref || !isValidRefCode(ref)) return undefined;

    storeRef(ref);

    // keepalive so the beacon still lands if the click navigates away.
    fetch(CLICK_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: ref, referer: document.referrer || undefined }),
      keepalive: true,
      mode: "cors",
    }).catch(() => {});

    return ref;
  } catch {
    return undefined;
  }
}
