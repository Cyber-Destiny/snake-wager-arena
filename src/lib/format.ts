export const ngn = (n: number) =>
  new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Math.max(0, Math.round(n)));

export const ngnFull = (n: number) =>
  new Intl.NumberFormat("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export const SERVICE_FEE = 0.1; // 10% platform fee
export const prizePool = (stake: number) => stake * 2 * (1 - SERVICE_FEE);

export const shortId = () =>
  Math.random().toString(36).slice(2, 8).toUpperCase();