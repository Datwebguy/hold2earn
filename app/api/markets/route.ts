import { NextResponse } from "next/server";
import { loadMarkets } from "@/lib/markets";

export const revalidate = 60;

export async function GET() {
  try {
    const markets = await loadMarkets();
    return NextResponse.json({ markets, at: Date.now() }, { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "failed" }, { status: 502 });
  }
}
