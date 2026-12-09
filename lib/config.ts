import { getAddress } from "viem";

export const CHAIN_ID = 8453;
export const USDC = getAddress("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
export const MULTICALL3 = getAddress("0xcA11bde05977b3631167028862bE2a173976CA11");

/** Aerodrome Slipstream (Aero) concentrated liquidity on Base - verified onchain:
 *  NFPM.factory() == CLFactory, pool.factory() == CLFactory, gauge.nft() == NFPM */
export const CL_FACTORY = getAddress("0x9CB220581b91b0C83223012FE69688b92aD07a76");
/** Slipstream SwapRouter for the same factory (router.factory() == CL_FACTORY, checked onchain; listed in Aero docs). */
export const SWAP_ROUTER = getAddress("0x9Ee35Bf1bd69a03c6F0393582030fCe8Bb93D418");
export const NFPM = getAddress("0x4857db576ee0e45f10525ec59527bfd10beec60b");

export const TICK_SPACINGS = [10, 1, 50, 100, 200, 2000] as const;

/** Base RPC for reads: the public Base node by default (what other Base apps use), a second free node as backup. NEXT_PUBLIC_BASE_RPC overrides the first. */
export const BASE_RPC = process.env.NEXT_PUBLIC_BASE_RPC || "https://mainnet.base.org";
export const BASE_RPC_BACKUP = "https://base-rpc.publicnode.com";

/** Base Builder Code (register at dashboard.base.org). Attributes every tx to this app. */
export const BUILDER_CODE = process.env.NEXT_PUBLIC_BUILDER_CODE || "";

export const COINBASE_STOCKS_API = "https://api.coinbase.com/v1/tokenized-stocks";

/** Pools below this TVL are hidden: a position there would move the price itself. */
export const MIN_TVL_USD = 20_000;

/** Countries where the app refuses to load (US per contest rules; OFAC-sanctioned regions). */
export const BLOCKED_COUNTRIES = ["US", "CU", "IR", "KP", "SY"];
