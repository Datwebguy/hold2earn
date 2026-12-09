// Simulates "Move range" on live Base state (no funds, no tx): deposit 10 NVDAc in the Balanced range,
// then do exactly what the app's "Move range" does (close + approve + new deposit in the Tight range at the live price).
// Run: npx tsx scripts/simulate-move-range.mts
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, getAddress, maxUint128 } from "viem";
import { base } from "viem/chains";
import { amountsForLiquidity, planRange, PRESETS } from "../lib/clmath.ts";

const c = createPublicClient({ chain: base, transport: http(process.env.RPC ?? "https://mainnet.base.org") });
const NFPM = getAddress("0x4857db576ee0e45f10525ec59527bfd10beec60b");
const POOL = getAddress("0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC");
const USDC = getAddress("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
const STOCK = getAddress("0xb20000000000000000000078ee7ce2fE4908108C");
const USER = getAddress("0x498581fF718922c3f8e6A244956aF099B2652b2b"); // a live NVDAc holder; simulated sender only
const erc20 = parseAbi(["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const nf = parseAbi([
  "function mint((address token0,address token1,int24 tickSpacing,int24 tickLower,int24 tickUpper,uint256 amount0Desired,uint256 amount1Desired,uint256 amount0Min,uint256 amount1Min,address recipient,uint256 deadline,uint160 sqrtPriceX96)) returns (uint256 tokenId,uint128 liquidity,uint256 amount0,uint256 amount1)",
  "function decreaseLiquidity((uint256 tokenId,uint128 liquidity,uint256 amount0Min,uint256 amount1Min,uint256 deadline)) returns (uint256,uint256)",
  "function collect((uint256 tokenId,address recipient,uint128 amount0Max,uint128 amount1Max)) returns (uint256,uint256)",
  "function burn(uint256 tokenId)",
  "function multicall(bytes[] data) returns (bytes[] results)",
]);
const blockNumber = await c.getBlockNumber(); // pin every read and simulation to one block
const tick = Number((await c.readContract({ blockNumber, address: POOL, abi: parseAbi(["function slot0() view returns (uint160,int24,uint16,uint16,uint16,bool)"]), functionName: "slot0" }))[1]);
const dl = BigInt(Math.floor(Date.now() / 1000) + 1200);
const mintCall = (lowerPct: number, upperPct: number, amount: bigint) => {
  const r = planRange({ currentTick: tick, spacing: 10, stockDecimals: 8, lowerPct, upperPct });
  const data = encodeFunctionData({ abi: nf, functionName: "mint", args: [{ token0: USDC, token1: STOCK, tickSpacing: 10, tickLower: r.tickLower, tickUpper: r.tickUpper, amount0Desired: 0n, amount1Desired: amount, amount0Min: 0n, amount1Min: (amount * 9950n) / 10000n, recipient: USER, deadline: dl, sqrtPriceX96: 0n }] });
  return { r, data };
};
const sim = (calls: any[]) => c.request({ method: "eth_simulateV1" as any, params: [{ blockStateCalls: [{ calls }], validation: false }, `0x${blockNumber.toString(16)}`] as any }) as Promise<any>;
const balData = encodeFunctionData({ abi: erc20, functionName: "balanceOf", args: [USER] });
const approve = (n: bigint) => encodeFunctionData({ abi: erc20, functionName: "approve", args: [NFPM, n] });

const balanced = PRESETS.find((p) => p.id === "balanced")!;
const tight = PRESETS.find((p) => p.id === "tight")!;
const amount = 10n * 10n ** 8n;
const first = mintCall(balanced.lowerPct, balanced.upperPct, amount);

// pass 1: learn the new position's id and liquidity
const p1 = await sim([{ from: USER, to: STOCK, data: approve(amount) }, { from: USER, to: NFPM, data: first.data }]);
const [tokenId, liquidity] = decodeFunctionResult({ abi: nf, functionName: "mint", data: p1[0].calls[1].returnData }) as any;

// same maths as the app's moveRange (components/Positions.tsx)
const [a0, a1] = amountsForLiquidity(Number(liquidity), first.r.tickLower, first.r.tickUpper, tick);
const close = encodeFunctionData({ abi: nf, functionName: "multicall", args: [[
  encodeFunctionData({ abi: nf, functionName: "decreaseLiquidity", args: [{ tokenId, liquidity, amount0Min: BigInt(Math.floor(a0 * 0.99)), amount1Min: BigInt(Math.floor(a1 * 0.99)), deadline: dl }] }),
  encodeFunctionData({ abi: nf, functionName: "collect", args: [{ tokenId, recipient: USER, amount0Max: maxUint128, amount1Max: maxUint128 }] }),
  encodeFunctionData({ abi: nf, functionName: "burn", args: [tokenId] }),
]] });
const moveAmount = BigInt(Math.floor(a1 * 0.999));
const second = mintCall(tight.lowerPct, tight.upperPct, moveAmount);

// pass 2: deposit, then move range, all in one simulated state
const p2 = await sim([
  { from: USER, to: STOCK, data: approve(amount) },
  { from: USER, to: NFPM, data: first.data },
  { from: USER, to: STOCK, data: balData },
  { from: USER, to: NFPM, data: close },
  { from: USER, to: STOCK, data: approve(moveAmount) },
  { from: USER, to: NFPM, data: second.data },
  { from: USER, to: STOCK, data: balData },
]);
const names = ["approve", "deposit (Balanced)", "stock balance", "close old range", "approve", "deposit (Tight, at live price)", "stock balance"];
p2[0].calls.forEach((k: any, i: number) => console.log(String(i + 1).padStart(2), names[i].padEnd(32), k.status === "0x1" ? "OK" : "FAIL " + (k.error?.message ?? "")));
if (p2[0].calls.every((k: any) => k.status === "0x1")) {
  const [, , usdcUsed, stockUsed] = decodeFunctionResult({ abi: nf, functionName: "mint", data: p2[0].calls[5].returnData }) as any;
  const afterFirst = BigInt(p2[0].calls[2].returnData), end = BigInt(p2[0].calls[6].returnData);
  console.log(`old range $${first.r.startUsd.toFixed(2)} to $${first.r.endUsd.toFixed(2)}  ->  new range $${second.r.startUsd.toFixed(2)} to $${second.r.endUsd.toFixed(2)}`);
  console.log(`new deposit used ${stockUsed} of ${amount} stock units, USDC used ${usdcUsed}; stock back in wallet ${end - afterFirst}`);
}
