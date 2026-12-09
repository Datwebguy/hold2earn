import { describe, expect, it } from "vitest";
import { loadMarkets } from "../lib/markets";

// Network test: LIVE=1 npx vitest run tests/live.test.ts
describe.skipIf(!process.env.LIVE)("live Base markets", () => {
  it("discovers stock/USDC Aerodrome CL pools with real liquidity", async () => {
    const t = Date.now();
    const m = await loadMarkets();
    console.log(m.length, "markets in", Date.now() - t, "ms");
    for (const x of m.slice(0, 15))
      console.log(x.symbol.padEnd(7), "$" + x.priceUsd.toFixed(2).padStart(9), "ts", x.tickSpacing, "fee", x.feePips, "tvl", Math.round(x.tvlUsd), "vol", Math.round(x.volume24hUsd), "mult", x.multiplier);
    expect(m.length).toBeGreaterThan(5);
    expect(m.every((x) => x.priceUsd > 0 && x.tvlUsd > 0)).toBe(true);
  }, 120_000);
});
