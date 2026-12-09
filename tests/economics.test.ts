import { describe, expect, it } from "vitest";
import { buildTerms, payoffTable, estimateFeesPerDay } from "../lib/economics";
import { usdToTick, tickToUsd } from "../lib/clmath";
import type { Market } from "../lib/types";

const tick = Math.round(usdToTick(128.39, 8));
const m: Market = {
  symbol: "NVDAc", name: "NVIDIA", address: "0xb20000000000000000000078ee7ce2fE4908108C", decimals: 8, multiplier: 1.0005,
  pool: "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC", tickSpacing: 10, tick, priceUsd: tickToUsd(tick, 8), feePips: 338,
  activeLiquidity: "41510422752652", feePerLiquidityDayUsd: 4.2e-10, tvlUsd: 4_156_887, volume24hUsd: 27_000_000, updatedAt: Date.now(),
};

describe("terms", () => {
  const t = buildTerms(m, 10, 3, 10)!;
  it("collateral and obligation are the deposited amount", () => {
    expect(t.collateralTokens).toBe(10);
    expect(t.maxSellTokens).toBe(10);
    expect(t.collateralShares).toBeCloseTo(10.005, 6);
  });
  it("proceeds ~ tokens x avg sale price, within the range", () => {
    expect(t.maxProceedsUsd / 10).toBeCloseTo(t.avgSaleUsd, 2);
    expect(t.avgSaleUsd).toBeGreaterThan(t.range.startUsd);
    expect(t.avgSaleUsd).toBeLessThan(t.range.endUsd);
  });
  it("fee estimate is positive and small relative to collateral", () => {
    expect(t.feesPerDayInRangeUsd).toBeGreaterThan(0);
    expect(t.feesPerDayInRangePct).toBeLessThan(5);
  });
  it("estimateFeesPerDay = my liquidity x paid per liquidity, diluted by my own size", () => {
    expect(estimateFeesPerDay(2, 1, 1)).toBeCloseTo(1, 9); // equal to existing liquidity: half the pool's fees
    expect(estimateFeesPerDay(2, 1, 1e12)).toBeCloseTo(2, 6); // tiny next to the pool: no dilution
    expect(Number.isNaN(estimateFeesPerDay(NaN, 1, 1))).toBe(true); // unknown stays unknown, never a made-up number
  });
});

describe("payoff", () => {
  const t = buildTerms(m, 10, 3, 10)!;
  const rows = payoffTable(m, t);
  const at = (mv: number) => rows.find((r) => r.movePct === mv)!;
  it("matches holding when price is below the range (stock untouched)", () => {
    expect(at(-30).diffUsd).toBeCloseTo(0, 2);
    expect(at(0).diffUsd).toBeCloseTo(0, 2);
    expect(at(-15).stockLeftPct).toBeCloseTo(100, 3);
  });
  it("gives up upside above the range (never beats holding ex-fees)", () => {
    for (const r of rows) expect(r.diffUsd).toBeLessThanOrEqual(0.01);
    expect(at(35).diffUsd).toBeLessThan(-1);
    expect(at(35).stockLeftPct).toBeCloseTo(0, 3);
  });
});
