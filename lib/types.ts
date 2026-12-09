export type Market = {
  symbol: string; // e.g. NVDAc
  name: string;
  address: `0x${string}`; // B20 token
  decimals: number;
  multiplier: number; // underlying shares per token unit (corporate actions)
  icon?: string;
  pool: `0x${string}`;
  tickSpacing: number;
  tick: number;
  priceUsd: number; // from pool tick
  feePips: number; // pool.fee() in 1e-6 (dynamic)
  activeLiquidity: string; // uint128 as string
  tvlUsd: number;
  volume24hUsd: number;
  navPrice?: number; // Chainlink NAV reference (not live)
  navUpdatedAt?: number; // unix seconds
  updatedAt: number; // unix ms when this snapshot was taken
};
