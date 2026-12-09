import { NextResponse } from "next/server";
import { getKpi } from "@/lib/kpi";
import { reportedRevenue } from "@/lib/revenue";

export const dynamic = "force-dynamic";

/** GET /api/actual?symbol=NVDAc → the company's reported revenue for the current call quarter (from SEC filings), or null. */
export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol") ?? "";
  const k = getKpi(symbol);
  if (!k) return NextResponse.json({ error: "unknown stock" }, { status: 404 });
  const actual = await reportedRevenue(symbol, k.quarterEnd).catch(() => null);
  return NextResponse.json({ symbol, quarterEnd: k.quarterEnd, actual });
}
