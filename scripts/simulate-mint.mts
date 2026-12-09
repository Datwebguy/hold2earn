// Simulates approve + mint of NVDAc as a single-sided range ABOVE price on live Base state (no funds needed).
import { createPublicClient, http, parseAbi, encodeFunctionData, getAddress, maxUint256 } from "viem";
import { base } from "viem/chains";
import { planRange } from "../lib/clmath.ts";

const rpc = process.env.RPC ?? "https://mainnet.base.org";
const c = createPublicClient({ chain: base, transport: http(rpc) });
const NFPM = getAddress("0x4857db576ee0e45f10525ec59527bfd10beec60b");
const POOL = getAddress("0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC");
const USDC = getAddress("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
const STOCK = getAddress("0xb20000000000000000000078ee7ce2fE4908108C");
const erc20 = parseAbi(["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const nfpm = parseAbi([
  "function mint((address token0,address token1,int24 tickSpacing,int24 tickLower,int24 tickUpper,uint256 amount0Desired,uint256 amount1Desired,uint256 amount0Min,uint256 amount1Min,address recipient,uint256 deadline,uint160 sqrtPriceX96)) returns (uint256 tokenId,uint128 liquidity,uint256 amount0,uint256 amount1)",
]);
const pool = parseAbi(["function slot0() view returns (uint160,int24,uint16,uint16,uint16,bool)"]);
const tick = Number((await c.readContract({ address: POOL, abi: pool, functionName: "slot0" }))[1]);
const holder = getAddress("0x498581fF718922c3f8e6A244956aF099B2652b2b"); // Uniswap v4 PoolManager holds NVDAc; used purely as a simulated sender
const bal = await c.readContract({ address: STOCK, abi: erc20, functionName: "balanceOf", args: [holder] });
const amount = 10n * 10n ** 8n; // 10 NVDAc
console.log({ tick, poolBalanceRaw: bal.toString() });
const r = planRange({ currentTick: tick, spacing: 10, stockDecimals: 8, lowerPct: 3, upperPct: 10 });
const mint = encodeFunctionData({ abi: nfpm, functionName: "mint", args: [{ token0: USDC, token1: STOCK, tickSpacing: 10, tickLower: r.tickLower, tickUpper: r.tickUpper, amount0Desired: 0n, amount1Desired: amount, amount0Min: 0n, amount1Min: (amount * 9950n) / 10000n, recipient: holder, deadline: BigInt(Math.floor(Date.now() / 1000) + 1200), sqrtPriceX96: 0n }] });
const approve = encodeFunctionData({ abi: erc20, functionName: "approve", args: [NFPM, maxUint256] });
const res: any = await c.request({
  method: "eth_simulateV1" as any,
  params: [{ blockStateCalls: [{ calls: [{ from: holder, to: STOCK, data: approve }, { from: holder, to: NFPM, data: mint }] }], validation: false, returnFullTransactions: false }, "latest"] as any,
});
for (const call of res[0].calls) console.log(call.status, call.gasUsed, call.error?.message ?? "", call.returnData?.slice(0, 200));
console.log("range", r);
