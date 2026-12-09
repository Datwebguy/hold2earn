// Audit that retired the old fee estimate (DexScreener 24h volume x fee x share of spot liquidity): it compares that
// method with what the pools ACTUALLY paid liquidity providers in the last 24h, read onchain. The old method was off by
// 1.3-3x on most stocks and by orders of magnitude on thin pools, so the app now uses the onchain number directly.
// Truth: feeGrowthGlobal (fees per unit of fee-earning liquidity) now vs ~24h ago. No funds, no tx.
// Run: node --experimental-strip-types scripts/check-fee-estimate.mts
import { createPublicClient, http, parseAbi, getAddress, zeroAddress } from "viem";
import { base } from "viem/chains";
import { tickToUsd } from "../lib/clmath.ts";

const c = createPublicClient({ chain: base, transport: http(process.env.RPC ?? "https://mainnet.base.org", { batch: true }) });
const USDC = getAddress("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
const F = getAddress("0x9CB220581b91b0C83223012FE69688b92aD07a76");
const Q128 = 2 ** 128;
const pool = parseAbi([
  "function slot0() view returns (uint160,int24,uint16,uint16,uint16,bool)",
  "function liquidity() view returns (uint128)",
  "function fee() view returns (uint24)",
  "function feeGrowthGlobal0X128() view returns (uint256)",
  "function feeGrowthGlobal1X128() view returns (uint256)",
]);
const optional = parseAbi(["function unstakedFee() view returns (uint24)", "function stakedLiquidity() view returns (uint128)"]);

const { tokens } = await (await fetch("https://api.coinbase.com/v1/tokenized-stocks?page_size=500")).json();
const now = await c.getBlockNumber();
const nowTs = Number((await c.getBlock({ blockNumber: now })).timestamp);
// size the window from real block times (Base block time has changed over the years)
const probe = now - 10_000n;
const rate = 10_000 / (nowTs - Number((await c.getBlock({ blockNumber: probe })).timestamp)); // blocks per second
const then = now - BigInt(Math.round(86_400 * rate));
const thenTs = Number((await c.getBlock({ blockNumber: then })).timestamp);
const hours = (nowTs - thenTs) / 3600;

// the same pool discovery as the app: USDC/stock pools on the stock-pool factory, most liquid per stock
const rows: any[] = [];
for (const t of tokens) {
  for (const s of [1, 10, 50, 100, 200, 2000]) {
    const p = await c.readContract({ address: F, abi: parseAbi(["function getPool(address,address,int24) view returns (address)"]), functionName: "getPool", args: [USDC, getAddress(t.contract_address), s] });
    if (p === zeroAddress) continue;
    rows.push({ t, s, p });
  }
}
const dex = new Map<string, any>();
const addrs = [...new Set(rows.map((r) => r.t.contract_address))];
for (let i = 0; i < addrs.length; i += 30) {
  const r = await fetch(`https://api.dexscreener.com/tokens/v1/base/${addrs.slice(i, i + 30).join(",")}`);
  if (r.ok) for (const x of (await r.json()) as any[]) dex.set(String(x.pairAddress).toLowerCase(), x);
}

const out: any[] = [];
for (const r of rows) {
  const d = dex.get(r.p.toLowerCase());
  if (!d || (d.liquidity?.usd ?? 0) < 20_000) continue; // same TVL floor as the app
  const read = (fn: any, blockNumber?: bigint) => c.readContract({ address: r.p, abi: pool, functionName: fn, blockNumber }) as Promise<any>;
  let g0a, g1a;
  try { [g0a, g1a] = await Promise.all([read("feeGrowthGlobal0X128", then), read("feeGrowthGlobal1X128", then)]); } catch { console.log(r.t.symbol, "no historical state on this RPC"); continue; }
  const [s0, L, fee, g0b, g1b] = await Promise.all([read("slot0"), read("liquidity"), read("fee"), read("feeGrowthGlobal0X128"), read("feeGrowthGlobal1X128")]);
  let unstakedFee: number | null = null, staked: bigint | null = null;
  try { unstakedFee = Number(await c.readContract({ address: r.p, abi: optional, functionName: "unstakedFee" })); } catch {}
  try { staked = await c.readContract({ address: r.p, abi: optional, functionName: "stakedLiquidity" }); } catch {}
  const price = tickToUsd(Number(s0[1]), r.t.decimals);
  // actual USD earned in the window per 1e12 units of liquidity that was in range the whole time
  const per = 1e12;
  const actual = ((Number(g0b - g0a) / Q128) / 1e6 + (Number(g1b - g1a) / Q128 / 10 ** r.t.decimals) * price) * per * (24 / hours);
  // the app's estimate for the same liquidity: volume24h * fee * share (share ~ per / activeL)
  const est = (d.volume?.h24 ?? 0) * (Number(fee) / 1e6) * (per / Number(L));
  out.push({
    stock: r.t.symbol, vol24h: Math.round(d.volume?.h24 ?? 0), feeBps: Number(fee) / 100,
    unstakedCutPct: unstakedFee == null ? "n/a" : unstakedFee / 1e4, stakedShare: staked == null ? "n/a" : (Number(staked) / Number(L)).toFixed(2),
    estimate: est.toFixed(4), actual: actual.toFixed(4), ratio: actual > 0 ? (est / actual).toFixed(2) : "inf",
  });
}
console.log(`window: ${hours.toFixed(1)}h (blocks ${then}..${now}); values = USD per day for the same liquidity, in range all day`);
console.table(out);
