import { NextResponse, type NextRequest } from "next/server";
import { BLOCKED_COUNTRIES } from "@/lib/config";

/**
 * Geo-gate. Stocks Maxxing rules make projects that enable trading for US users ineligible, and Coinbase
 * tokenized stocks are only available to eligible non-US persons. The host (Vercel) supplies the country.
 * No header (local dev) => allowed. Geo-blocking is a compliance aid, not a substitute for legal advice.
 */
export function proxy(req: NextRequest) {
  const country = (req.headers.get("x-vercel-ip-country") || req.headers.get("cf-ipcountry") || "").toUpperCase();
  if (country && BLOCKED_COUNTRIES.includes(country)) {
    if (req.nextUrl.pathname === "/restricted") return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/restricted";
    return NextResponse.rewrite(url, { status: 451 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|api/settle).*)"] };
