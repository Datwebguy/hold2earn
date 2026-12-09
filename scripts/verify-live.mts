import { createPublicClient, http, parseAbi, getAddress } from "viem";
import { base } from "viem/chains";
import { tickToUsd, planRange } from "../lib/clmath.ts";

const client = createPublicClient({ chain: base, transport: http("https://mainnet.base.org") });
const poolAbi = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96,int24 tick,uint16 observationIndex,uint16 observationCardinality,uint16 observationCardinalityNext,bool unlocked)",
  "function liquidity() view returns (uint128)",
  "function tickSpacing() view returns (int24)",
  "function fee() view returns (uint24)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
]);
const pool = getAddress("0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC");
const [s0, liq, ts, fee, t0, t1] = await Promise.all(
  ["slot0", "liquidity", "tickSpacing", "fee", "token0", "token1"].map((fn) => client.readContract({ address: pool, abi: poolAbi, functionName: fn as any }))
) as any;
const tick = Number(s0[1]);
console.log({ tick, ts: Number(ts), fee: Number(fee), liq: liq.toString(), t0, t1 });
const usd = tickToUsd(tick, 8);
console.log("NVDAc USD from pool tick:", usd.toFixed(4));
console.log(planRange({ currentTick: tick, spacing: Number(ts), stockDecimals: 8, lowerPct: 3, upperPct: 10 }));
