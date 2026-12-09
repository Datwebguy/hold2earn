import "server-only";
import { quarterFromSec, tickerFor, type SecFact } from "./views";

// SEC EDGAR: official, free, no key. SEC asks automated clients to identify themselves.
const UA = { "User-Agent": "Hold2Earn revenue checker (hold2earn-base.vercel.app)" };
const CONCEPTS = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"];

let ciks: Promise<Map<string, number>> | null = null;
function cikMap() {
  ciks ??= fetch("https://www.sec.gov/files/company_tickers.json", { headers: UA })
    .then((r) => r.json() as Promise<Record<string, { ticker: string; cik_str: number }>>)
    .then((j) => new Map(Object.values(j).map((c) => [c.ticker.toUpperCase(), c.cik_str])))
    .catch(() => { ciks = null; return new Map(); });
  return ciks;
}

/** Reported revenue for the quarter ending near quarterEnd, or null if not filed yet / not a US filer. */
export async function reportedRevenue(symbol: string, quarterEnd: string): Promise<number | null> {
  const cik = (await cikMap()).get(tickerFor(symbol).toUpperCase());
  if (!cik) return null;
  const id = String(cik).padStart(10, "0");
  for (const c of CONCEPTS) {
    const r = await fetch(`https://data.sec.gov/api/xbrl/companyconcept/CIK${id}/us-gaap/${c}.json`, { headers: UA, cache: "no-store" });
    if (!r.ok) continue;
    const j = (await r.json()) as { units?: { USD?: SecFact[] } };
    const v = quarterFromSec(j.units?.USD ?? [], quarterEnd);
    if (v && v > 0) return v;
  }
  return null;
}
