import { describe, expect, it } from "vitest";
import { loadMarkets } from "../lib/markets";
import { buildTerms } from "../lib/economics";

// Network test: LIVE=1 npx vitest run tests/live.test.ts
describe.skipIf(!process.env.LIVE)("live Base markets", () => {
  it("discovers stock/USDC Aerodrome CL pools with real liquidity", async () => {
    const t = Date.now();
    const m = await loadMarkets();
    console.log(m.length, "markets in", Date.now() - t, "ms");
    for (const x of m.slice(0, 15))
      console.log(
        x.symbol.padEnd(7), "$" + x.priceUsd.toFixed(2).padStart(9), "tvl", Math.round(x.tvlUsd),
        "paid per 1e12 L/day $" + (x.feePerLiquidityDayUsd * 1e12).toFixed(2),
        "| $1,000 Balanced: ~$" + (buildTerms(x, 1000 / x.priceUsd, 3, 10)!.feesPerDayInRangeUsd).toFixed(2) + "/day in range",
      );
    expect(m.length).toBeGreaterThan(5);
    expect(m.filter((x) => Number.isFinite(x.feePerLiquidityDayUsd)).length).toBeGreaterThan(5); // real onchain fee history was read
    expect(m.every((x) => x.priceUsd > 0 && x.tvlUsd > 0)).toBe(true);
  }, 120_000);
});
