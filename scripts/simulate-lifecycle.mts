// Simulates the full Hold 2 Earn lifecycle on live Base state: approve -> mint -> (position exists) -> close (decrease+collect+burn).
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, getAddress, maxUint256, maxUint128 } from "viem";
import { base } from "viem/chains";
import { planRange } from "../lib/clmath.ts";

const c = createPublicClient({ chain: base, transport: http(process.env.RPC ?? "https://mainnet.base.org") });
const NFPM = getAddress("0x4857db576ee0e45f10525ec59527bfd10beec60b");
const POOL = getAddress("0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC");
const USDC = getAddress("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
const STOCK = getAddress("0xb20000000000000000000078ee7ce2fE4908108C");
const USER = getAddress("0x498581fF718922c3f8e6A244956aF099B2652b2b"); // holds NVDAc; simulated sender only
const erc20 = parseAbi(["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const nf = parseAbi([
  "function mint((address token0,address token1,int24 tickSpacing,int24 tickLower,int24 tickUpper,uint256 amount0Desired,uint256 amount1Desired,uint256 amount0Min,uint256 amount1Min,address recipient,uint256 deadline,uint160 sqrtPriceX96)) returns (uint256 tokenId,uint128 liquidity,uint256 amount0,uint256 amount1)",
  "function decreaseLiquidity((uint256 tokenId,uint128 liquidity,uint256 amount0Min,uint256 amount1Min,uint256 deadline)) returns (uint256,uint256)",
  "function collect((uint256 tokenId,address recipient,uint128 amount0Max,uint128 amount1Max)) returns (uint256,uint256)",
  "function burn(uint256 tokenId)",
  "function multicall(bytes[] data) returns (bytes[] results)",
  "function positions(uint256) view returns (uint96,address,address,address,int24,int24,int24,uint128,uint256,uint256,uint128,uint128)",
  "function ownerOf(uint256) view returns (address)",
]);
const tick = Number((await c.readContract({ address: POOL, abi: parseAbi(["function slot0() view returns (uint160,int24,uint16,uint16,uint16,bool)"]), functionName: "slot0" }))[1]);
const r = planRange({ currentTick: tick, spacing: 10, stockDecimals: 8, lowerPct: 3, upperPct: 10 });
const amount = 10n * 10n ** 8n;
const dl = BigInt(Math.floor(Date.now() / 1000) + 1200);
const mintData = encodeFunctionData({ abi: nf, functionName: "mint", args: [{ token0: USDC, token1: STOCK, tickSpacing: 10, tickLower: r.tickLower, tickUpper: r.tickUpper, amount0Desired: 0n, amount1Desired: amount, amount0Min: 0n, amount1Min: (amount * 9950n) / 10000n, recipient: USER, deadline: dl, sqrtPriceX96: 0n }] });
const approve = encodeFunctionData({ abi: erc20, functionName: "approve", args: [NFPM, amount] });
const sim = (calls: any[]) => c.request({ method: "eth_simulateV1" as any, params: [{ blockStateCalls: [{ calls }], validation: false }, "latest"] as any }) as Promise<any>;

// pass 1: learn tokenId
const p1 = await sim([{ from: USER, to: STOCK, data: approve }, { from: USER, to: NFPM, data: mintData }]);
const [tokenId, liquidity, a0, a1] = decodeFunctionResult({ abi: nf, functionName: "mint", data: p1[0].calls[1].returnData }) as any;
console.log("MINT ok  tokenId", tokenId, "liquidity", liquidity, "usdcUsed", a0, "stockUsed", a1, "(10 NVDAc = 1000000000)");

// pass 2: full lifecycle in one state
const close = encodeFunctionData({ abi: nf, functionName: "multicall", args: [[
  encodeFunctionData({ abi: nf, functionName: "decreaseLiquidity", args: [{ tokenId, liquidity, amount0Min: 0n, amount1Min: (a1 * 99n) / 100n, deadline: dl }] }),
  encodeFunctionData({ abi: nf, functionName: "collect", args: [{ tokenId, recipient: USER, amount0Max: maxUint128, amount1Max: maxUint128 }] }),
  encodeFunctionData({ abi: nf, functionName: "burn", args: [tokenId] }),
]] });
const balBefore = encodeFunctionData({ abi: erc20, functionName: "balanceOf", args: [USER] });
const p2 = await sim([
  { from: USER, to: STOCK, data: approve }, { from: USER, to: NFPM, data: mintData },
  { from: USER, to: NFPM, data: encodeFunctionData({ abi: nf, functionName: "ownerOf", args: [tokenId] }) },
  { from: USER, to: STOCK, data: balBefore },
  { from: USER, to: NFPM, data: close },
  { from: USER, to: STOCK, data: balBefore },
]);
const names = ["approve", "mint", "ownerOf(tokenId)", "stock balance after mint", "close (decrease+collect+burn)", "stock balance after close"];
p2[0].calls.forEach((k: any, i: number) => console.log(String(i + 1).padStart(2), names[i].padEnd(30), k.status === "0x1" ? "OK " : "FAIL " + (k.error?.message ?? "")));
const bal = (i: number) => BigInt(p2[0].calls[i].returnData);
console.log("stock returned by close:", (bal(5) - bal(3)).toString(), "raw (expect ~1000000000, i.e. 10 NVDAc back)");
const owner = "0x" + p2[0].calls[2].returnData.slice(26);
console.log("NFT owner after mint:", getAddress(owner) === USER ? "user" : owner);
