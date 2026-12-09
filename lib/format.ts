export const usd = (n: number, dp = 2) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n);

export const compactUsd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(n);

export const num = (n: number, dp = 4) => new Intl.NumberFormat("en-US", { maximumFractionDigits: dp }).format(n);

export const pct = (n: number, dp = 2) => `${n >= 0 ? "+" : ""}${n.toFixed(dp)}%`;

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
