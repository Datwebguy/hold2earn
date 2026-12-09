import { NextResponse } from "next/server";
import { settleDue } from "@/lib/settle";

export const dynamic = "force-dynamic";

/** Daily Vercel Cron: mark picks right or wrong once companies publish revenue. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await settleDue());
}
