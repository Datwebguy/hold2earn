import { createPublicClient, fallback, http, getAddress, zeroAddress } from "viem";
import { base } from "viem/chains";
import { BASE_RPC, BASE_RPC_BACKUP, CL_FACTORY, COINBASE_STOCKS_API, MIN_TVL_USD, TICK_SPACINGS, USDC } from "./config";
import { factoryAbi, poolAbi } from "./abis";
import { tickToUsd, USDC_DECIMALS } from "./clmath";
import type { Market } from "./types";

type CbToken = {
  contract_address: string; symbol: string; name: string; decimals: number; multiplier?: number; icon_url?: string;
  total_supply?: number; nav_price?: number; nav_price_updated_at?: string; paused_features?: number[];
};

const client = createPublicClient({ chain: base, transport: fallback([http(BASE_RPC, { batch: true }), http(BASE_RPC_BACKUP, { batch: true })]), batch: { multicall: { batchSize: 8_192 } } });

async function fetchCoinbaseTokens(): Promise<CbToken[]> {
  const out: CbToken[] = [];
  let token = "";
  for (let i = 0; i < 6; i++) {
    const url = `${COINBASE_STOCKS_API}?page_size=500${token ? `&page_token=${encodeURIComponent(token)}` : ""}`;
    const res = await fetch(url, { next: { revalidate: 300 } });
    if (!res.ok) throw new Error(`Coinbase tokenized-stocks API ${res.status}`);
    const j = (await res.json()) as { tokens: CbToken[]; next_page_token?: string };
    out.push(...j.tokens);
    if (!j.next_page_token) break;
    token = j.next_page_token;
  }
  return out;
}

type Dex = { pair: string; tvl: number; vol24: number };
async function fetchDexStats(addrs: string[]): Promise<Map<string, Dex>> {
  const map = new Map<string, Dex>();
  for (let i = 0; i < addrs.length; i += 30) {
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/base/${addrs.slice(i, i + 30).join(",")}`, { next: { revalidate: 120 } });
      if (!r.ok) continue;
      const pairs = (await r.json()) as any[];
      for (const p of pairs) map.set(String(p.pairAddress).toLowerCase(), { pair: p.pairAddress, tvl: p.liquidity?.usd ?? 0, vol24: p.volume?.h24 ?? 0 });
    } catch { /* retry next call */ }
  }
  return map;
}

/** Past-state reads can fail now and then on public RPCs; retry, and treat a result with every call failed as a failure. */
async function historical<T extends { status: string }[]>(read: () => Promise<T>, tries = 3): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await read();
      if (r.some((x) => x.status === "success")) return r;
    } catch { /* retry next call */ }
    await new Promise((res) => setTimeout(res, 400 * (i + 1)));
  }
  return null;
}

/** Live market list: every Coinbase B20 stock that has a USDC Aerodrome CL pool with real liquidity. */
export async function loadMarkets(): Promise<Market[]> {
  const tokens = (await fetchCoinbaseTokens()).filter((t) => (t.total_supply ?? 0) > 0 && !(t.paused_features ?? []).includes(0));

  // 1) discover pools onchain (truth), across tick spacings
  const calls = tokens.flatMap((t) => TICK_SPACINGS.map((s) => ({ t, s })));
  const found = await client.multicall({
    allowFailure: true,
    contracts: calls.map(({ t, s }) => ({ address: CL_FACTORY, abi: factoryAbi, functionName: "getPool", args: [USDC, getAddress(t.contract_address), s] }) as const),
  });
  const pools: { t: CbToken; s: number; pool: `0x${string}` }[] = [];
  found.forEach((r, i) => {
    if (r.status === "success" && r.result && r.result !== zeroAddress) pools.push({ ...calls[i], pool: r.result as `0x${string}` });
  });
  if (!pools.length) return [];

  // 2) onchain state per pool
  const state = await client.multicall({
    allowFailure: true,
    contracts: pools.flatMap(({ pool }) => [
      { address: pool, abi: poolAbi, functionName: "slot0" },
      { address: pool, abi: poolAbi, functionName: "liquidity" },
      { address: pool, abi: poolAbi, functionName: "fee" },
    ] as const),
  });
  // 3) what the pool actually PAID liquidity providers in the last 24h, read onchain (feeGrowthGlobal now vs 24h ago)
  const nowBlock = await client.getBlock();
  const probe = await client.getBlock({ blockNumber: nowBlock.number - 10_000n });
  const blocksPerSec = 10_000 / Number(nowBlock.timestamp - probe.timestamp);
  const dayAgo = nowBlock.number - BigInt(Math.round(86_400 * blocksPerSec));
  const growthCalls = pools.flatMap(({ pool }) => [
    { address: pool, abi: poolAbi, functionName: "feeGrowthGlobal0X128" },
    { address: pool, abi: poolAbi, functionName: "feeGrowthGlobal1X128" },
  ] as const);
  const [growthNow, growthThen, dayAgoBlock] = await Promise.all([
    client.multicall({ allowFailure: true, blockNumber: nowBlock.number, contracts: growthCalls }),
    historical(() => client.multicall({ allowFailure: true, blockNumber: dayAgo, contracts: growthCalls })),
    client.getBlock({ blockNumber: dayAgo }),
  ]);
  const windowDays = Number(nowBlock.timestamp - dayAgoBlock.timestamp) / 86_400;
  const dex = await fetchDexStats(Array.from(new Set(pools.map((p) => p.t.contract_address))));

  const best = new Map<string, Market>();
  pools.forEach((p, i) => {
    const s0 = state[i * 3], liq = state[i * 3 + 1], fee = state[i * 3 + 2];
    if (s0.status !== "success" || liq.status !== "success" || fee.status !== "success") return;
    const tick = Number((s0.result as any)[1]);
    const stats = dex.get(p.pool.toLowerCase());
    const tvl = stats?.tvl ?? 0;
    if (tvl < MIN_TVL_USD) return;
    const priceUsd = tickToUsd(tick, p.t.decimals);
    const g0 = growthNow[i * 2], g1 = growthNow[i * 2 + 1], h0 = growthThen?.[i * 2], h1 = growthThen?.[i * 2 + 1];
    const Q128 = 2 ** 128;
    const feePerLiquidityDayUsd =
      g0.status === "success" && g1.status === "success" && h0?.status === "success" && h1?.status === "success"
        ? ((Number((g0.result as bigint) - (h0.result as bigint)) / Q128) / 10 ** USDC_DECIMALS +
            (Number((g1.result as bigint) - (h1.result as bigint)) / Q128 / 10 ** p.t.decimals) * priceUsd) / windowDays
        : NaN;
    const active = liq.result as bigint;
    const m: Market = {
      symbol: p.t.symbol, name: p.t.name.replace(/\s*\(Coinbase Tokenized Stock\)/i, ""), address: getAddress(p.t.contract_address), decimals: p.t.decimals,
      multiplier: p.t.multiplier ?? 1, icon: p.t.icon_url, pool: p.pool, tickSpacing: p.s, tick, priceUsd,
      feePips: Number(fee.result), activeLiquidity: active.toString(), feePerLiquidityDayUsd, tvlUsd: tvl, volume24hUsd: stats?.vol24 ?? 0,
      navPrice: p.t.nav_price, navUpdatedAt: p.t.nav_price_updated_at ? Math.floor(Date.parse(p.t.nav_price_updated_at) / 1000) : undefined,
      updatedAt: Date.now(),
    };
    const prev = best.get(m.address);
    if (!prev || m.tvlUsd > prev.tvlUsd) best.set(m.address, m);
  });
  return [...best.values()].sort((a, b) => b.volume24hUsd - a.volume24hUsd);
}
