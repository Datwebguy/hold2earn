import { describe, expect, it } from "vitest";
import { tickToUsd, usdToTick, planRange, rangeStatus, avgSaleUsd, amountsForLiquidity, liquidityFromToken1, usdcIfFullySold } from "../lib/clmath";

describe("tick <-> USD (stock decimals 8, USDC 6)", () => {
  it("round-trips", () => {
    for (const usd of [3.2, 127.5, 358.19, 4980]) {
      expect(tickToUsd(usdToTick(usd, 8), 8)).toBeCloseTo(usd, 6);
    }
  });
  it("higher USD price = lower tick", () => {
    expect(usdToTick(150, 8)).toBeLessThan(usdToTick(100, 8));
  });
});

describe("planRange", () => {
  const spacing = 10;
  const currentTick = Math.round(usdToTick(127.54, 8)); // NVDAc-like
  for (const [lo, hi] of [[1, 4], [3, 10], [8, 25]]) {
    it(`stock-only and ordered for ${lo}-${hi}%`, () => {
      const r = planRange({ currentTick, spacing, stockDecimals: 8, lowerPct: lo, upperPct: hi });
      expect(r.tickUpper).toBeLessThanOrEqual(currentTick);
      expect(r.tickLower).toBeLessThan(r.tickUpper);
      expect(Math.abs(r.tickLower % spacing)).toBe(0);
      expect(Math.abs(r.tickUpper % spacing)).toBe(0);
      expect(r.startUsd).toBeGreaterThan(tickToUsd(currentTick, 8));
      expect(r.endUsd).toBeGreaterThan(r.startUsd);
      expect(rangeStatus(currentTick, r.tickLower, r.tickUpper)).toBe("stock-only");
    });
  }
  it("handles negative and positive ticks and extreme prices", () => {
    for (const usd of [0.5, 9_999]) {
      const t = Math.round(usdToTick(usd, 8));
      const r = planRange({ currentTick: t, spacing: 10, stockDecimals: 8, lowerPct: 3, upperPct: 10 });
      expect(r.tickUpper).toBeLessThanOrEqual(t);
      expect(r.tickLower).toBeLessThan(r.tickUpper);
    }
  });
});

describe("economics", () => {
  const spacing = 10;
  const currentTick = Math.round(usdToTick(127.54, 8));
  const r = planRange({ currentTick, spacing, stockDecimals: 8, lowerPct: 3, upperPct: 10 });
  it("average sale price sits strictly inside the USD range", () => {
    const avg = avgSaleUsd(r.tickLower, r.tickUpper, 8);
    expect(avg).toBeGreaterThan(r.startUsd);
    expect(avg).toBeLessThan(r.endUsd);
  });
  it("selling 10 shares fully realises ~10 x avg price in USDC", () => {
    const amount1 = 10n * 10n ** 8n;
    const L = liquidityFromToken1(amount1, r.tickLower, r.tickUpper);
    const usdc = usdcIfFullySold(L, r.tickLower, r.tickUpper) / 1e6;
    expect(usdc / 10).toBeCloseTo(avgSaleUsd(r.tickLower, r.tickUpper, 8), 3);
  });
  it("position below range is 100% stock; above is 100% USDC", () => {
    const L = liquidityFromToken1(10n ** 9n, r.tickLower, r.tickUpper);
    const [a0, a1] = amountsForLiquidity(L, r.tickLower, r.tickUpper, currentTick);
    expect(a0).toBe(0);
    expect(a1).toBeCloseTo(1e9, -2);
    const [b0, b1] = amountsForLiquidity(L, r.tickLower, r.tickUpper, r.tickLower - 1);
    expect(b1).toBe(0);
    expect(b0).toBeGreaterThan(0);
  });
});
