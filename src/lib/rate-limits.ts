// Sliding-window limits enforced server-side via the rate_limit_check Postgres fn.
// Tune here; no client-bundle impact (numbers only).
export const RATE_LIMITS = {
  match_create: { max: 10, windowSecs: 300 },
  match_join: { max: 20, windowSecs: 300 },
  match_cancel: { max: 30, windowSecs: 300 },
  match_submit: { max: 30, windowSecs: 300 },
  wallet_deposit: { max: 5, windowSecs: 3600 },
  wallet_withdraw: { max: 3, windowSecs: 3600 },
  livekit_token: { max: 30, windowSecs: 300 },
  dispute_file: { max: 5, windowSecs: 3600 },
  client_error: { max: 30, windowSecs: 600 },
  paystack_init: { max: 10, windowSecs: 3600 },
  paystack_verify: { max: 30, windowSecs: 600 },
  kyc_verify: { max: 3, windowSecs: 86400 },
  bank_resolve: { max: 20, windowSecs: 600 },
} as const;

export type RateLimitBucket = keyof typeof RATE_LIMITS;
