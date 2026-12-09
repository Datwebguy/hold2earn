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

export type SecFact = { start?: string; end: string; val: number; form?: string };
const DAY = 86_400_000;
const t = (d: string) => Date.parse(d.slice(0, 10) + "T00:00:00Z");
const days = (f: SecFact) => (f.start ? (t(f.end) - t(f.start)) / DAY : 0);

/**
 * Quarterly revenue from SEC XBRL facts. Uses a ~3-month fact ending near quarterEnd; for a fiscal Q4
 * (only reported inside the annual 10-K) it takes the full year minus the 9-month year-to-date.
 */
export function quarterFromSec(facts: SecFact[], quarterEnd: string): number | null {
  const near = (f: SecFact) => Math.abs(t(f.end) - t(quarterEnd)) <= 20 * DAY;
  const q = facts.find((f) => near(f) && days(f) >= 80 && days(f) <= 100);
  if (q) return q.val;
  const fy = facts.find((f) => near(f) && days(f) >= 350 && days(f) <= 380);
  if (!fy?.start) return null;
  const nine = facts.find((f) => f.start && Math.abs(t(f.start) - t(fy.start!)) <= 5 * DAY && days(f) >= 260 && days(f) <= 285);
  return nine ? fy.val - nine.val : null;
}
