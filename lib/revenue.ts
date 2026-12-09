import "server-only";
import { matchQuarter, tickerFor } from "./views";

/** Reported quarterly revenue from Financial Modeling Prep (free tier). null = not reported yet or unavailable. */
export async function reportedRevenue(symbol: string, quarterEnd: string): Promise<number | null> {
  const key = process.env.FMP_API_KEY;
  if (!key) return null;
  const u = `https://financialmodelingprep.com/stable/income-statement?symbol=${encodeURIComponent(tickerFor(symbol))}&period=quarter&limit=6&apikey=${key}`;
  const r = await fetch(u, { cache: "no-store" });
  if (!r.ok) return null;
  const rows = (await r.json()) as { date: string; revenue?: number }[];
  if (!Array.isArray(rows)) return null;
  const q = matchQuarter(rows, quarterEnd);
  return q && typeof q.revenue === "number" && q.revenue > 0 ? q.revenue : null;
}
