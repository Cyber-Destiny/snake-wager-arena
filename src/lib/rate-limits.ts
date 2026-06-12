// Sliding-window limits enforced server-side via the rate_limit_check Postgres fn.
// Tune here; no client-bundle impact (numbers only).
export const RATE_LIMITS = {
  match_create: { max: 10, windowSecs: 300 },     // 10 / 5 min
  match_join: { max: 20, windowSecs: 300 },       // 20 / 5 min
  match_cancel: { max: 30, windowSecs: 300 },
  match_submit: { max: 30, windowSecs: 300 },
  wallet_deposit: { max: 5, windowSecs: 3600 },   // 5 / hour
  wallet_withdraw: { max: 3, windowSecs: 3600 },  // 3 / hour
  livekit_token: { max: 30, windowSecs: 300 },
  dispute_file: { max: 5, windowSecs: 3600 },
  client_error: { max: 30, windowSecs: 600 },     // per-IP, enforced in route
} as const;

export type RateLimitBucket = keyof typeof RATE_LIMITS;
