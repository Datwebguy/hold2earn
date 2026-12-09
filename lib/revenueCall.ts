import { getAddress, isAddress } from "viem";

/** Deployed RevenueCall contract on Base. Until it is set, the long/short card shows "opens soon". */
const raw = process.env.NEXT_PUBLIC_REVENUE_CALL ?? "";
export const RC_ADDRESS = isAddress(raw) ? getAddress(raw) : undefined;
export { rcAbi } from "./revenueCallAbi";

export type Side = 1 | 2; // 1 = long (beats), 2 = short (misses)
export type OnchainMarket = {
  id: number; symbol: string; closeTime: number; voidAfter: number; state: number; winner: number;
  consensus: bigint; actual: bigint; longPool: bigint; shortPool: bigint;
};
export const STATE = { Open: 0, Resolved: 1, Void: 2 } as const;
