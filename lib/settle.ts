import "server-only";
import { ensureSchema, sql } from "./db";
import { reportedRevenue } from "./revenue";
import { judge, type Side } from "./views";

/** Mark every pick whose report date has passed, once the company's revenue is published. */
export async function settleDue(wallet?: string) {
  if (!sql) return { settled: 0, waiting: 0 };
  await ensureSchema();
  const due = (wallet
    ? await sql`SELECT DISTINCT symbol, quarter_end::text AS q FROM revenue_views WHERE result IS NULL AND report_date <= current_date AND wallet = ${wallet}`
    : await sql`SELECT DISTINCT symbol, quarter_end::text AS q FROM revenue_views WHERE result IS NULL AND report_date <= current_date`) as { symbol: string; q: string }[];
  let settled = 0, waiting = 0;
  for (const { symbol, q } of due) {
    const actual = await reportedRevenue(symbol, q).catch(() => null);
    if (actual === null) { waiting++; continue; }
    const rows = (await sql`SELECT wallet, side, consensus FROM revenue_views WHERE symbol=${symbol} AND quarter_end=${q} AND result IS NULL`) as { wallet: string; side: Side; consensus: string }[];
    for (const r of rows) {
      const res = judge(r.side, Number(r.consensus), actual);
      await sql`UPDATE revenue_views SET actual=${actual}, result=${res}, settled_at=now() WHERE wallet=${r.wallet} AND symbol=${symbol} AND quarter_end=${q}`;
      settled++;
    }
  }
  return { settled, waiting };
}
