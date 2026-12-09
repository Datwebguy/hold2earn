import "server-only";
import { quarterFromSec, SEC_CIK, type SecFact } from "./views";

// SEC EDGAR: official, free, no key.
const UA = { "User-Agent": "Hold2Earn revenue checker" };
const CONCEPTS = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"];

/** Reported revenue (USD) for the quarter ending near quarterEnd, or null if not filed yet / not offered. */
export async function reportedRevenue(symbol: string, quarterEnd: string): Promise<number | null> {
  const cik = SEC_CIK[symbol];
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
