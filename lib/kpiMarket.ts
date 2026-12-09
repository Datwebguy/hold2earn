import { getAddress, isAddress } from "viem";
import { base, baseSepolia } from "wagmi/chains";
import { USDC } from "./config";

export { kpiAbi } from "./kpiMarketAbi";

const addr = (v?: string) => (v && isAddress(v) ? getAddress(v) : undefined);

/** Network the KPI markets live on. Testnet (Base Sepolia) until NEXT_PUBLIC_KPI_CHAIN=base. */
export const KPI_CHAIN = process.env.NEXT_PUBLIC_KPI_CHAIN === "base" ? base : baseSepolia;
export const KPI_TESTNET = KPI_CHAIN.id !== base.id;
export const KPI_ADDRESS = addr(process.env.NEXT_PUBLIC_KPI_MARKET);
/** Collateral token: real USDC on Base, the free test token on Base Sepolia. */
export const KPI_USDC = addr(process.env.NEXT_PUBLIC_KPI_USDC) ?? (KPI_TESTNET ? undefined : USDC);

/** Reported number is clamped to +-20% of entry; max leverage is 10000 / capBps = 5x so nobody can lose more than their collateral. */
export const CAP_BPS = 2000;
export const LEVERAGES = [1, 2, 3, 5] as const;

export const SIDE = { None: 0, Long: 1, Short: 2 } as const;
export const STATE = { Open: 0, Resolved: 1, Void: 2 } as const;

export const faucetAbi = [{ type: "function", name: "faucet", inputs: [], outputs: [], stateMutability: "nonpayable" }] as const;
