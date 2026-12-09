"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { concat, encodeFunctionData, maxUint128 } from "viem";
import { WalletButton } from "@/components/WalletButton";
import { useCapabilities, useConnection, usePublicClient, useSendCallsSync, useWriteContract } from "wagmi";
import { base } from "wagmi/chains";
import { erc20Abi, factoryAbi, nfpmAbi, poolAbi, routerAbi } from "@/lib/abis";
import { DATA_SUFFIX } from "@/lib/attribution";
import { amountsForLiquidity, applySlippage, planRange, PRESETS, rangeStatus, tickToUsd, USDC_DECIMALS } from "@/lib/clmath";
import { CL_FACTORY, NFPM, SWAP_ROUTER, USDC } from "@/lib/config";
import { num, usd } from "@/lib/format";
import type { Market } from "@/lib/types";

type Pos = {
  tokenId: bigint;
  stock: `0x${string}`;
  tickSpacing: number;
  tickLower: number;
  tickUpper: number;
  liquidity: bigint;
  currentTick: number;
  fees0: bigint; // USDC owed
  fees1: bigint; // stock owed
};

const UI_STATUS = {
  "stock-only": { label: "Waiting for the price to reach your range", cls: "bg-base/15 text-base-soft" },
  "in-range": { label: "Earning now", cls: "bg-earn/15 text-earn" },
  "sold-out": { label: "Sold at your range · now USDC", cls: "bg-warn/15 text-warn" },
} as const;

function friendly(e: any): string {
  const m: string = e?.shortMessage || e?.message || String(e);
  if (/user rejected|denied/i.test(m)) return "You rejected the request in your wallet.";
  return m.length > 200 ? m.slice(0, 200) + "…" : m;
}

function Empty({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center py-14 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" width={56} height={56} className="mb-5 rounded-2xl shadow-lg" />
      <div className="font-display text-2xl font-bold">{title}</div>
      <p className="mt-1 max-w-sm text-sm text-mute">{sub}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

export function Positions({ markets, onStart }: { markets: Market[]; onStart?: () => void }) {
  const { address, isConnected } = useConnection();
  const pc = usePublicClient();
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const { sendCallsSyncAsync } = useSendCallsSync();
  const caps = useCapabilities({ account: address, query: { enabled: !!address, retry: false } });
  const atomic = ["supported", "ready"].includes((caps.data as any)?.[base.id]?.atomic?.status ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [moving, setMoving] = useState<bigint | null>(null);
  const [presetId, setPresetId] = useState<(typeof PRESETS)[number]["id"]>("balanced");
  const bySymbol = new Map(markets.map((m) => [m.address.toLowerCase(), m]));

  const q = useQuery({
    queryKey: ["positions", address],
    enabled: !!address && !!pc,
    refetchInterval: 20_000,
    queryFn: async (): Promise<Pos[]> => {
      const count = Number(await pc!.readContract({ address: NFPM, abi: nfpmAbi, functionName: "balanceOf", args: [address!] }));
      if (!count) return [];
      const ids = (await pc!.multicall({ allowFailure: false, contracts: Array.from({ length: Math.min(count, 100) }, (_, i) => ({ address: NFPM, abi: nfpmAbi, functionName: "tokenOfOwnerByIndex", args: [address!, BigInt(i)] }) as const) })) as bigint[];
      const info = await pc!.multicall({ allowFailure: false, contracts: ids.map((id) => ({ address: NFPM, abi: nfpmAbi, functionName: "positions", args: [id] }) as const) });
      const mine = info
        .map((p, i) => ({ id: ids[i], p }))
        .filter(({ p }) => p[2].toLowerCase() === USDC.toLowerCase() && p[3].toLowerCase().startsWith("0xb2") && (p[7] > 0n || p[10] > 0n || p[11] > 0n));
      if (!mine.length) return [];
      const pools = await pc!.multicall({ allowFailure: false, contracts: mine.map(({ p }) => ({ address: CL_FACTORY, abi: factoryAbi, functionName: "getPool", args: [p[2], p[3], p[4]] }) as const) });
      const slots = await pc!.multicall({ allowFailure: false, contracts: pools.map((pool) => ({ address: pool, abi: poolAbi, functionName: "slot0" }) as const) });
      const out: Pos[] = [];
      for (let i = 0; i < mine.length; i++) {
        const { id, p } = mine[i];
        // pending fees: simulate a collect from the owner
        let fees0 = p[10], fees1 = p[11];
        try {
          const sim = await pc!.simulateContract({ account: address!, address: NFPM, abi: nfpmAbi, functionName: "collect", args: [{ tokenId: id, recipient: address!, amount0Max: maxUint128, amount1Max: maxUint128 }] });
          fees0 = sim.result[0];
          fees1 = sim.result[1];
        } catch { /* best effort: ignore */ }
        out.push({ tokenId: id, stock: p[3], tickSpacing: p[4], tickLower: p[5], tickUpper: p[6], liquidity: p[7], currentTick: Number(slots[i][1]), fees0, fees1 });
      }
      return out;
    },
  });

  async function run(key: string, fn: () => Promise<`0x${string}`>) {
    setBusy(key);
    setErr(null);
    try {
      const hash = await fn();
      await pc!.waitForTransactionReceipt({ hash });
      await qc.invalidateQueries();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(null);
    }
  }

  const collectArgs = (id: bigint) => ({ tokenId: id, recipient: address!, amount0Max: maxUint128, amount1Max: maxUint128 }) as const;

  const collect = (p: Pos) =>
    run(`c${p.tokenId}`, async () => {
      await pc!.simulateContract({ account: address!, address: NFPM, abi: nfpmAbi, functionName: "collect", args: [collectArgs(p.tokenId)] });
      return writeContractAsync({ address: NFPM, abi: nfpmAbi, functionName: "collect", args: [collectArgs(p.tokenId)], dataSuffix: DATA_SUFFIX });
    });

  /** Collect the USDC fees, then swap them into more of the same stock (same pool). One signature on smart wallets. */
  const buyMore = (p: Pos, dec: number) =>
    run(`b${p.tokenId}`, async () => {
      const amountIn = p.fees0;
      const price = tickToUsd(p.currentTick, dec);
      const minOut = BigInt(Math.floor((Number(amountIn) / 10 ** USDC_DECIMALS / price) * 10 ** dec * 0.98)); // 2% guard
      const swap = {
        tokenIn: USDC, tokenOut: p.stock, tickSpacing: p.tickSpacing, recipient: address!,
        deadline: BigInt(Math.floor(Date.now() / 1000) + 20 * 60), amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n,
      } as const;
      const tag = (d: `0x${string}`) => (DATA_SUFFIX ? concat([d, DATA_SUFFIX]) : d);
      if (atomic) {
        const res = await sendCallsSyncAsync({
          calls: [
            { to: NFPM, data: tag(encodeFunctionData({ abi: nfpmAbi, functionName: "collect", args: [collectArgs(p.tokenId)] })) },
            { to: USDC, data: tag(encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [SWAP_ROUTER, amountIn] })) },
            { to: SWAP_ROUTER, data: tag(encodeFunctionData({ abi: routerAbi, functionName: "exactInputSingle", args: [swap] })) },
          ],
          forceAtomic: true,
        });
        if (res.status !== "success") throw new Error("Did not go through.");
        return res.receipts![res.receipts!.length - 1].transactionHash;
      }
      const h1 = await writeContractAsync({ address: NFPM, abi: nfpmAbi, functionName: "collect", args: [collectArgs(p.tokenId)], dataSuffix: DATA_SUFFIX });
      await pc!.waitForTransactionReceipt({ hash: h1 });
      const h2 = await writeContractAsync({ address: USDC, abi: erc20Abi, functionName: "approve", args: [SWAP_ROUTER, amountIn], dataSuffix: DATA_SUFFIX });
      await pc!.waitForTransactionReceipt({ hash: h2 });
      await pc!.simulateContract({ account: address!, address: SWAP_ROUTER, abi: routerAbi, functionName: "exactInputSingle", args: [swap] });
      return writeContractAsync({ address: SWAP_ROUTER, abi: routerAbi, functionName: "exactInputSingle", args: [swap], dataSuffix: DATA_SUFFIX });
    });

  /** Close this position and open a fresh one above today's price with the same stock. One signature on smart wallets. */
  const moveRange = (p: Pos, dec: number) =>
    run(`m${p.tokenId}`, async () => {
      const preset = PRESETS.find((x) => x.id === presetId)!;
      const pool = await pc!.readContract({ address: CL_FACTORY, abi: factoryAbi, functionName: "getPool", args: [USDC, p.stock, p.tickSpacing] });
      const slot = await pc!.readContract({ address: pool, abi: poolAbi, functionName: "slot0" });
      const tick = Number(slot[1]);
      const [a0, a1] = amountsForLiquidity(Number(p.liquidity), p.tickLower, p.tickUpper, tick);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 20 * 60);
      const closeData = [
        encodeFunctionData({ abi: nfpmAbi, functionName: "decreaseLiquidity", args: [{ tokenId: p.tokenId, liquidity: p.liquidity, amount0Min: BigInt(Math.floor(a0 * 0.99)), amount1Min: BigInt(Math.floor(a1 * 0.99)), deadline }] }),
        encodeFunctionData({ abi: nfpmAbi, functionName: "collect", args: [collectArgs(p.tokenId)] }),
        encodeFunctionData({ abi: nfpmAbi, functionName: "burn", args: [p.tokenId] }),
      ];
      const range = planRange({ currentTick: tick, spacing: p.tickSpacing, stockDecimals: dec, lowerPct: preset.lowerPct, upperPct: preset.upperPct });
      const mintWith = (amount: bigint) => ({
        token0: USDC, token1: p.stock, tickSpacing: p.tickSpacing, tickLower: range.tickLower, tickUpper: range.tickUpper,
        amount0Desired: 0n, amount1Desired: amount, amount0Min: 0n, amount1Min: applySlippage(amount, 50),
        recipient: address!, deadline, sqrtPriceX96: 0n,
      }) as const;
      const tag = (d: `0x${string}`) => (DATA_SUFFIX ? concat([d, DATA_SUFFIX]) : d);
      const allowance = () => pc!.readContract({ address: p.stock, abi: erc20Abi, functionName: "allowance", args: [address!, NFPM] });

      if (atomic) {
        const amount = BigInt(Math.floor((a1 + Number(p.fees1)) * 0.999)); // 0.1% buffer so the new deposit never asks for more than came back
        if (amount <= 0n) throw new Error("Nothing to move: this position has no stock left.");
        const res = await sendCallsSyncAsync({
          calls: [
            { to: NFPM, data: tag(encodeFunctionData({ abi: nfpmAbi, functionName: "multicall", args: [closeData] })) },
            ...((await allowance()) < amount ? [{ to: p.stock, data: tag(encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [NFPM, amount] })) }] : []),
            { to: NFPM, data: tag(encodeFunctionData({ abi: nfpmAbi, functionName: "mint", args: [mintWith(amount)] })) },
          ],
          forceAtomic: true,
        });
        if (res.status !== "success") throw new Error("Did not go through.");
        return res.receipts![res.receipts!.length - 1].transactionHash;
      }
      const balance = () => pc!.readContract({ address: p.stock, abi: erc20Abi, functionName: "balanceOf", args: [address!] });
      const before = await balance();
      await pc!.simulateContract({ account: address!, address: NFPM, abi: nfpmAbi, functionName: "multicall", args: [closeData] });
      const h1 = await writeContractAsync({ address: NFPM, abi: nfpmAbi, functionName: "multicall", args: [closeData], dataSuffix: DATA_SUFFIX });
      await pc!.waitForTransactionReceipt({ hash: h1 });
      const amount = (await balance()) - before; // exactly what came back from this position
      if ((await allowance()) < amount) {
        const h2 = await writeContractAsync({ address: p.stock, abi: erc20Abi, functionName: "approve", args: [NFPM, amount], dataSuffix: DATA_SUFFIX });
        await pc!.waitForTransactionReceipt({ hash: h2 });
      }
      await pc!.simulateContract({ account: address!, address: NFPM, abi: nfpmAbi, functionName: "mint", args: [mintWith(amount)] });
      return writeContractAsync({ address: NFPM, abi: nfpmAbi, functionName: "mint", args: [mintWith(amount)], dataSuffix: DATA_SUFFIX });
    });

  const close = (p: Pos, dec: number) =>
    run(`x${p.tokenId}`, async () => {
      const [a0, a1] = amountsForLiquidity(Number(p.liquidity), p.tickLower, p.tickUpper, p.currentTick);
      const min0 = BigInt(Math.floor(a0 * 0.99)), min1 = BigInt(Math.floor(a1 * 0.99)); // 1% guard on the split
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 20 * 60);
      const data = [
        encodeFunctionData({ abi: nfpmAbi, functionName: "decreaseLiquidity", args: [{ tokenId: p.tokenId, liquidity: p.liquidity, amount0Min: min0, amount1Min: min1, deadline }] }),
        encodeFunctionData({ abi: nfpmAbi, functionName: "collect", args: [collectArgs(p.tokenId)] }),
        encodeFunctionData({ abi: nfpmAbi, functionName: "burn", args: [p.tokenId] }),
      ];
      void dec;
      await pc!.simulateContract({ account: address!, address: NFPM, abi: nfpmAbi, functionName: "multicall", args: [data] });
      return writeContractAsync({ address: NFPM, abi: nfpmAbi, functionName: "multicall", args: [data], dataSuffix: DATA_SUFFIX });
    });

  return (
    <section className="card p-5" aria-label="Your positions">
      {!isConnected ? (
        <Empty title="Connect to see your earnings" sub="Your positions and fees show up here.">
          <WalletButton />
        </Empty>
      ) : q.isLoading ? (
        <p className="py-14 text-center text-sm text-mute">Loading your positions…</p>
      ) : !q.data?.length ? (
        <Empty title="No positions yet" sub="Deposit a stock and your earnings will show up here.">
          {onStart && <button className="btn btn-primary" onClick={onStart}>Start earning →</button>}
        </Empty>
      ) : (
        <ul className="space-y-3">
          {q.data.map((p) => {
            const m = bySymbol.get(p.stock.toLowerCase());
            const dec = m?.decimals ?? 8;
            const sym = m?.symbol ?? "stock";
            const status = rangeStatus(p.currentTick, p.tickLower, p.tickUpper);
            const [a0, a1] = amountsForLiquidity(Number(p.liquidity), p.tickLower, p.tickUpper, p.currentTick);
            const usdc = a0 / 10 ** USDC_DECIMALS, stock = a1 / 10 ** dec;
            const price = tickToUsd(p.currentTick, dec);
            const feeUsd = Number(p.fees0) / 10 ** USDC_DECIMALS + (Number(p.fees1) / 10 ** dec) * price;
            const st = UI_STATUS[status];
            return (
              <li key={p.tokenId.toString()} className="rounded-xl border border-line bg-panel-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">
                    {sym} <span className="text-xs font-normal text-mute num">#{p.tokenId.toString()}</span>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm num sm:grid-cols-4">
                  <Stat k="Your range" v={`${usd(tickToUsd(p.tickUpper, dec))} → ${usd(tickToUsd(p.tickLower, dec))}`} />
                  <Stat k="You hold" v={`${num(stock, 4)} ${sym}${usdc > 0.005 ? ` + ${usd(usdc)}` : ""}`} />
                  <Stat k="Price now" v={usd(price)} />
                  <Stat k="Fees earned" v={usd(feeUsd)} tone="earn" />
                </div>
                {status === "stock-only" && <p className="mt-2 text-xs text-mute num">Your range starts {num((tickToUsd(p.tickUpper, dec) / price - 1) * 100, 1)}% above the price.</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn btn-ghost !py-2 text-sm" disabled={!!busy || feeUsd <= 0} onClick={() => collect(p)}>
                    {busy === `c${p.tokenId}` ? "Collecting…" : "Collect fees"}
                  </button>
                  <button className="btn btn-ghost !py-2 text-sm" disabled={!!busy || Number(p.fees0) / 10 ** USDC_DECIMALS < 0.05} onClick={() => buyMore(p, dec)}>
                    {busy === `b${p.tokenId}` ? "Buying…" : `Buy more ${sym} with fees`}
                  </button>
                  {status !== "sold-out" && (
                    <button className="btn btn-ghost !py-2 text-sm" disabled={!!busy} onClick={() => setMoving(moving === p.tokenId ? null : p.tokenId)}>
                      Move range
                    </button>
                  )}
                  <button className="btn btn-primary !py-2 text-sm" disabled={!!busy} onClick={() => close(p, dec)}>
                    {busy === `x${p.tokenId}` ? "Closing…" : "Close & withdraw"}
                  </button>
                </div>
                {moving === p.tokenId && (
                  <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-line">
                    <div className="text-sm font-semibold">Move your range above today&apos;s price</div>
                    <div className="mt-2 grid grid-cols-3 gap-1 rounded-full bg-panel-2 p-1">
                      {PRESETS.map((x) => (
                        <button key={x.id} onClick={() => setPresetId(x.id)} className={`rounded-full py-1.5 text-sm font-bold transition ${presetId === x.id ? "bg-fg text-white" : "text-mute hover:text-fg"}`}>{x.label}</button>
                      ))}
                    </div>
                    {(() => {
                      const pr = PRESETS.find((x) => x.id === presetId)!;
                      const r = planRange({ currentTick: p.currentTick, spacing: p.tickSpacing, stockDecimals: dec, lowerPct: pr.lowerPct, upperPct: pr.upperPct });
                      return <p className="mt-2 text-sm text-mute num">New range {usd(r.startUsd)} → {usd(r.endUsd)}. Your stock moves with it; fees you have earned are collected.</p>;
                    })()}
                    <button className="btn btn-primary mt-2 w-full !py-2 text-sm" disabled={!!busy} onClick={() => moveRange(p, dec)}>
                      {busy === `m${p.tokenId}` ? "Moving…" : "Move range"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {err && <p className="mt-3 text-sm text-loss">{err}</p>}
    </section>
  );
}

function Stat({ k, v, tone }: { k: string; v: string; tone?: "earn" }) {
  return (
    <div>
      <div className="text-xs text-mute">{k}</div>
      <div className={`font-semibold ${tone === "earn" ? "text-earn" : ""}`}>{v}</div>
    </div>
  );
}
