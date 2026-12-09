import { NextResponse } from "next/server";
import { createPublicClient, getAddress, http, isAddress, type Hex } from "viem";
import { base } from "viem/chains";
import { dbReady, ensureSchema, sql } from "@/lib/db";
import { getKpi } from "@/lib/kpi";
import { settleDue } from "@/lib/settle";
import { BASE_RPC } from "@/lib/config";
import { viewMessage, type SavedView, type Side } from "@/lib/views";

export const dynamic = "force-dynamic";
const client = createPublicClient({ chain: base, transport: http(BASE_RPC) });

const toView = (r: Record<string, unknown>): SavedView => ({
  wallet: String(r.wallet), symbol: String(r.symbol), quarterEnd: String(r.quarter_end), side: r.side as Side,
  consensus: Number(r.consensus), reportDate: String(r.report_date), savedAt: new Date(String(r.saved_at)).toISOString(),
  actual: r.actual == null ? null : Number(r.actual), result: (r.result as SavedView["result"]) ?? null,
});

/** GET /api/views?wallet=0x… → that wallet's saved views (settling any that are due first). */
export async function GET(req: Request) {
  if (!dbReady || !sql) return NextResponse.json({ error: "storage off" }, { status: 503 });
  const w = new URL(req.url).searchParams.get("wallet") ?? "";
  if (!isAddress(w)) return NextResponse.json({ error: "bad wallet" }, { status: 400 });
  const wallet = getAddress(w).toLowerCase();
  await ensureSchema();
  await settleDue(wallet).catch(() => {});
  const rows = await sql`SELECT wallet, symbol, quarter_end::text, side, consensus, report_date::text, saved_at, actual, result FROM revenue_views WHERE wallet=${wallet} ORDER BY saved_at DESC`;
  return NextResponse.json({ views: rows.map(toView) });
}

/** POST { wallet, symbol, side, time, signature } → save or change a view before the report. */
export async function POST(req: Request) {
  if (!dbReady || !sql) return NextResponse.json({ error: "storage off" }, { status: 503 });
  const b = (await req.json().catch(() => null)) as { wallet?: string; symbol?: string; side?: Side; time?: string; signature?: Hex } | null;
  if (!b || !b.wallet || !isAddress(b.wallet) || !b.symbol || (b.side !== "long" && b.side !== "short") || !b.time || !b.signature)
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  const k = getKpi(b.symbol);
  if (!k) return NextResponse.json({ error: "no view offered for this stock" }, { status: 400 });
  if (Date.parse(k.reportDate + "T00:00:00Z") <= Date.now()) return NextResponse.json({ error: "already reported" }, { status: 409 });
  const age = Date.now() - Date.parse(b.time);
  if (!(age >= -60_000 && age <= 10 * 60_000)) return NextResponse.json({ error: "signature expired, try again" }, { status: 400 });

  const wallet = getAddress(b.wallet);
  const message = viewMessage({ wallet, symbol: b.symbol, quarterEnd: k.quarterEnd, side: b.side, time: b.time });
  // Works for normal wallets and smart wallets (ERC-1271 / ERC-6492, e.g. Coinbase Smart Wallet).
  const ok = await client.verifyMessage({ address: wallet, message, signature: b.signature }).catch(() => false);
  if (!ok) return NextResponse.json({ error: "signature does not match wallet" }, { status: 401 });

  await ensureSchema();
  // Consensus and report date come from our data, never from the browser.
  const rows = await sql`INSERT INTO revenue_views (wallet, symbol, quarter_end, side, consensus, report_date)
    VALUES (${wallet.toLowerCase()}, ${b.symbol}, ${k.quarterEnd}, ${b.side}, ${k.revAvg}, ${k.reportDate})
    ON CONFLICT (wallet, symbol, quarter_end) DO UPDATE SET side=EXCLUDED.side, consensus=EXCLUDED.consensus, report_date=EXCLUDED.report_date, saved_at=now()
    WHERE revenue_views.result IS NULL
    RETURNING wallet, symbol, quarter_end::text, side, consensus, report_date::text, saved_at, actual, result`;
  return NextResponse.json({ view: rows[0] ? toView(rows[0]) : null });
}
