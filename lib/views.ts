/** Shared, pure helpers for saved revenue views (used by client, API and tests). */
export type Side = "long" | "short";
export type Result = "correct" | "wrong" | null;

export type SavedView = {
  wallet: string;
  symbol: string;
  quarterEnd: string;
  side: Side;
  consensus: number;
  reportDate: string;
  savedAt: string;
  actual: number | null;
  result: Result;
};

/** The exact text the wallet signs. Free, no gas, proves the wallet owns the pick. */
export function viewMessage(p: { wallet: string; symbol: string; quarterEnd: string; side: Side; time: string }) {
  return [
    "Hold 2 Earn: save my revenue view",
    `Wallet: ${p.wallet.toLowerCase()}`,
    `Stock: ${p.symbol}`,
    `Quarter ending: ${p.quarterEnd}`,
    `View: ${p.side === "long" ? "LONG (beats consensus)" : "SHORT (misses consensus)"}`,
    `Time: ${p.time}`,
    "No money is staked. This is not a trade.",
  ].join("\n");
}

/** Long is right if actual revenue beats consensus; short if it misses. Exactly equal counts as wrong for both. */
export function judge(side: Side, consensus: number, actual: number): Exclude<Result, null> {
  if (side === "long") return actual > consensus ? "correct" : "wrong";
  return actual < consensus ? "correct" : "wrong";
}

/** Company ticker on public data sources for a Base stock token symbol. */
const TICKERS: Record<string, string> = { SKHYc: "000660.KS" };
export const tickerFor = (symbol: string) => TICKERS[symbol] ?? symbol.replace(/c$/, "");

/** Find the reported quarter whose period end is within 20 days of the expected quarter end (fiscal calendars drift). */
export function matchQuarter<T extends { date: string }>(rows: T[], quarterEnd: string): T | undefined {
  const target = Date.parse(quarterEnd + "T00:00:00Z");
  return rows.find((r) => Math.abs(Date.parse(r.date.slice(0, 10) + "T00:00:00Z") - target) <= 20 * 86_400_000);
}
