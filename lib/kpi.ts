import raw from "@/data/kpi.json";

export type Kpi = {
  name: string;
  currency?: string;
  reportDate: string; // YYYY-MM-DD
  confirmed: boolean;
  quarterEnd: string;
  revAvg: number;
  revLow: number;
  revHigh: number;
  analysts: number;
  revYearAgo: number | null;
  epsBeats: number[];
};

const stocks = raw.stocks as Record<string, Kpi>;
export const KPI_OBSERVED_AT = raw.observedAt;

export const getKpi = (symbol: string): Kpi | undefined => stocks[symbol];

export type View = { side: "long" | "short"; savedAt: string; consensus: number; reportDate: string };

export const viewKey = (symbol: string, k: Kpi) => `h2e:view:${symbol}:${k.quarterEnd}`;

/** Compact money: $130.3B, ₩130.0T, $887.7M. */
export function compactMoney(n: number, currency = "USD"): string {
  const sym = currency === "KRW" ? "₩" : "$";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${sym}${(n / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `${sym}${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sym}${(n / 1e6).toFixed(1)}M`;
  return `${sym}${n.toFixed(0)}`;
}

/** Days from a UTC YYYY-MM-DD date to now (negative = already reported). */
export function daysUntil(date: string, now = Date.now()): number {
  return Math.ceil((Date.parse(date + "T00:00:00Z") - now) / 86_400_000);
}

export const growthPct = (k: Kpi) => (k.revYearAgo ? (k.revAvg / k.revYearAgo - 1) * 100 : null);
