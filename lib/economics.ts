import { amountsForLiquidity, avgSaleUsd, liquidityFromToken1, planRange, usdToTick, usdcIfFullySold, USDC_DECIMALS, type PlannedRange } from "./clmath";
import type { Market } from "./types";

export type Terms = {
  range: PlannedRange;
  collateralTokens: number; // stock tokens deposited (human units)
  collateralUsd: number;
  collateralShares: number; // share-equivalents (tokens * multiplier)
  maxSellTokens: number; // maximum obligation: tokens that can be sold through the range
  avgSaleUsd: number; // average USD price per token if the range is fully crossed
  maxProceedsUsd: number; // USDC received if fully sold
  upsideGivenUpFromUsd: number; // price above which holder no longer participates
  feeBps: number;
  feesPerDayInRangeUsd: number; // estimate: if price trades inside the range for a full day
  feesPerDayInRangePct: number; // as % of collateral value, same assumptions
  liquidity: number;
};

/**
 * Estimated fees/day while price is INSIDE the range.
 *  share of fees ~ myL / (L_active + myL)   (assumes liquidity at those ticks ~ liquidity at spot)
 *  volume that trades while in range ~ trailing 24h volume
 * It is an estimate, not a promise: the fee tier is dynamic and volume varies.
 */
export function estimateFeesPerDay(volume24hUsd: number, feePips: number, myL: number, activeL: number): number {
  const share = myL / (activeL + myL);
  return volume24hUsd * (feePips / 1e6) * share;
}

export function buildTerms(m: Market, amountTokens: number, lowerPct: number, upperPct: number): Terms | null {
  if (!(amountTokens > 0)) return null;
  const range = planRange({ currentTick: m.tick, spacing: m.tickSpacing, stockDecimals: m.decimals, lowerPct, upperPct });
  const raw = BigInt(Math.floor(amountTokens * 10 ** m.decimals));
  const L = liquidityFromToken1(raw, range.tickLower, range.tickUpper);
  const proceeds = usdcIfFullySold(L, range.tickLower, range.tickUpper) / 10 ** USDC_DECIMALS;
  const fees = estimateFeesPerDay(m.volume24hUsd, m.feePips, L, Number(m.activeLiquidity));
  const collateralUsd = amountTokens * m.priceUsd;
  return {
    range,
    collateralTokens: amountTokens,
    collateralUsd,
    collateralShares: amountTokens * m.multiplier,
    maxSellTokens: amountTokens,
    avgSaleUsd: avgSaleUsd(range.tickLower, range.tickUpper, m.decimals),
    maxProceedsUsd: proceeds,
    upsideGivenUpFromUsd: range.startUsd,
    feeBps: m.feePips / 100,
    feesPerDayInRangeUsd: fees,
    feesPerDayInRangePct: collateralUsd > 0 ? (fees / collateralUsd) * 100 : 0,
    liquidity: L,
  };
}

export type ScenarioRow = { movePct: number; priceUsd: number; heldUsd: number; positionUsd: number; diffUsd: number; stockLeftPct: number };

/** Position value (excluding fees) vs simply holding, across price moves. Honest payoff table. */
export function payoffTable(m: Market, t: Terms, moves = [-30, -15, 0, 5, 10, 20, 35]): ScenarioRow[] {
  return moves.map((mv) => {
    const price = m.priceUsd * (1 + mv / 100);
    const tick = Math.round(usdToTick(price, m.decimals));
    const [a0, a1] = amountsForLiquidity(t.liquidity, t.range.tickLower, t.range.tickUpper, tick);
    const usdc = a0 / 10 ** USDC_DECIMALS;
    const stock = a1 / 10 ** m.decimals;
    const positionUsd = usdc + stock * price;
    const heldUsd = t.collateralTokens * price;
    return { movePct: mv, priceUsd: price, heldUsd, positionUsd, diffUsd: positionUsd - heldUsd, stockLeftPct: t.collateralTokens ? (stock / t.collateralTokens) * 100 : 0 };
  });
}

/** Pool-vs-NAV reference check for risk display. */
export function navCheck(m: Market, nowSec = Math.floor(Date.now() / 1000)) {
  if (!m.navPrice || !m.navUpdatedAt) return { available: false as const };
  const ageHours = (nowSec - m.navUpdatedAt) / 3600;
  const premiumPct = (m.priceUsd / m.navPrice - 1) * 100;
  // feeds hold their last value off-hours; weekends can legitimately be ~64h old
  return { available: true as const, ageHours, premiumPct, stale: ageHours > 26 };
}
