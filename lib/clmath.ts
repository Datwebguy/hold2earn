/**
 * Concentrated-liquidity math for Hold 2 Earn.
 *
 * Pool layout (Aerodrome Slipstream, Base): token0 = USDC (6 dec), token1 = B20 stock.
 * Every B20 address starts 0xb2.. which sorts above USDC (0x83..), so the stock is ALWAYS token1.
 *
 *   rawPrice(tick)  = 1.0001^tick = token1_raw / token0_raw
 *   usdPerStock     = 10^(stockDec - usdcDec) / rawPrice
 *
 * => a HIGHER USD price is a LOWER tick. A position holding only the stock (token1) must sit at
 *    ticks <= currentTick, i.e. at USD prices at or above spot. That is the "range above price".
 */

export const MIN_TICK = -887272;
export const MAX_TICK = 887272;
export const Q96 = 2n ** 96n;
const LOG_1P0001 = Math.log(1.0001);

export const USDC_DECIMALS = 6;

export function tickToUsd(tick: number, stockDecimals: number, usdcDecimals = USDC_DECIMALS): number {
  return Math.pow(10, stockDecimals - usdcDecimals) / Math.pow(1.0001, tick);
}

export function usdToTick(usd: number, stockDecimals: number, usdcDecimals = USDC_DECIMALS): number {
  if (!(usd > 0)) throw new Error("price must be positive");
  const raw = Math.pow(10, stockDecimals - usdcDecimals) / usd;
  return Math.log(raw) / LOG_1P0001;
}

export const floorToSpacing = (tick: number, spacing: number) => Math.floor(tick / spacing) * spacing;
export const ceilToSpacing = (tick: number, spacing: number) => Math.ceil(tick / spacing) * spacing;

export type RangePreset = { id: "tight" | "balanced" | "wide"; label: string; lowerPct: number; upperPct: number; blurb: string };

/** Range edges as % ABOVE spot USD price. */
export const PRESETS: RangePreset[] = [
  { id: "tight", label: "Tight", lowerPct: 1, upperPct: 4, blurb: "Closest to spot. Earns soonest, sells out fastest." },
  { id: "balanced", label: "Balanced", lowerPct: 3, upperPct: 10, blurb: "Default. A mid-size move triggers fills." },
  { id: "wide", label: "Wide", lowerPct: 8, upperPct: 25, blurb: "Needs a big rally. Keeps more upside." },
];

export type PlannedRange = {
  tickLower: number;
  tickUpper: number;
  /** USD price where the stock STARTS being sold (lowest USD edge) */
  startUsd: number;
  /** USD price where everything has been sold (highest USD edge) */
  endUsd: number;
  startPct: number;
  endPct: number;
};

/**
 * Plan a stock-only range above spot. Guarantees tickUpper <= alignedCurrentTick so the mint needs
 * ZERO USDC and exactly the stock the user is depositing.
 */
export function planRange(opts: {
  currentTick: number;
  spacing: number;
  stockDecimals: number;
  lowerPct: number; // % above spot where selling begins
  upperPct: number; // % above spot where fully sold
}): PlannedRange {
  const { currentTick, spacing, stockDecimals, lowerPct, upperPct } = opts;
  if (!(upperPct > lowerPct && lowerPct >= 0)) throw new Error("upperPct must exceed lowerPct >= 0");
  const spotUsd = tickToUsd(currentTick, stockDecimals);
  // USD edge -> tick. Higher USD => lower tick.
  const rawUpperTick = usdToTick(spotUsd * (1 + lowerPct / 100), stockDecimals); // tick of the nearer edge
  const rawLowerTick = usdToTick(spotUsd * (1 + upperPct / 100), stockDecimals); // tick of the farther edge
  let tickUpper = floorToSpacing(Math.min(rawUpperTick, currentTick), spacing);
  // stay strictly below the active tick's own bucket so price is unambiguously below the range
  const activeBucket = floorToSpacing(currentTick, spacing);
  if (tickUpper >= activeBucket) tickUpper = activeBucket - spacing;
  let tickLower = floorToSpacing(rawLowerTick, spacing);
  if (tickLower >= tickUpper) tickLower = tickUpper - spacing;
  tickLower = Math.max(tickLower, ceilToSpacing(MIN_TICK, spacing));
  const startUsd = tickToUsd(tickUpper, stockDecimals);
  const endUsd = tickToUsd(tickLower, stockDecimals);
  return { tickLower, tickUpper, startUsd, endUsd, startPct: (startUsd / spotUsd - 1) * 100, endPct: (endUsd / spotUsd - 1) * 100 };
}

// ---- liquidity <-> amount (Uniswap v3 math, floating point is fine for display; mint uses chain math) ----
const sqrtP = (tick: number) => Math.pow(1.0001, tick / 2);

/** Liquidity L obtainable from `amount1` raw units of token1 when the whole range is at/below the price. */
export function liquidityFromToken1(amount1Raw: bigint, tickLower: number, tickUpper: number): number {
  const a = sqrtP(tickLower);
  const b = sqrtP(tickUpper);
  return Number(amount1Raw) / (b - a);
}

/** Amount of USDC (raw, token0) received if the entire range is crossed to the top (price >= USD end). */
export function usdcIfFullySold(liquidity: number, tickLower: number, tickUpper: number): number {
  const a = sqrtP(tickLower);
  const b = sqrtP(tickUpper);
  return liquidity * (1 / a - 1 / b) /* token0 raw */;
}

/** Average USD price realised if the whole range is crossed. */
export function avgSaleUsd(tickLower: number, tickUpper: number, stockDecimals: number): number {
  // token0 per token1 = L(1/a - 1/b) / (L(b - a)) = 1/(a*b)
  const a = sqrtP(tickLower);
  const b = sqrtP(tickUpper);
  const rawAvg = a * b; // token1_raw per token0_raw is (a*b)... average price token1/token0 = a*b
  return Math.pow(10, stockDecimals - USDC_DECIMALS) / rawAvg;
}

/** Split a position of liquidity L at current tick into [token0 raw, token1 raw]. */
export function amountsForLiquidity(liquidity: number, tickLower: number, tickUpper: number, currentTick: number): [number, number] {
  const a = sqrtP(tickLower);
  const b = sqrtP(tickUpper);
  const p = sqrtP(currentTick);
  if (currentTick < tickLower) return [liquidity * (1 / a - 1 / b), 0];
  if (currentTick >= tickUpper) return [0, liquidity * (b - a)];
  return [liquidity * (1 / p - 1 / b), liquidity * (p - a)];
}

export type RangeStatus = "stock-only" | "in-range" | "sold-out";
/** From the user's point of view: price below range = still holding stock. */
export function rangeStatus(currentTick: number, tickLower: number, tickUpper: number): RangeStatus {
  if (currentTick >= tickUpper) return "stock-only"; // price below (USD) the range
  if (currentTick < tickLower) return "sold-out"; // price above (USD) the range
  return "in-range";
}

/** Minimum-out guard: apply slippage tolerance (bps) to a raw bigint. */
export const applySlippage = (amount: bigint, bps: number) => (amount * BigInt(10_000 - bps)) / 10_000n;

export const fmtUsd = (n: number, dp = 2) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: dp, minimumFractionDigits: dp }).format(n);
