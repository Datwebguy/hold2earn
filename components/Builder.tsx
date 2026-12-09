"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { concat, encodeFunctionData, formatUnits, parseUnits } from "viem";
import { useCapabilities, useConnection, usePublicClient, useReadContract, useSendCallsSync, useSwitchChain, useWriteContract } from "wagmi";
import { base } from "wagmi/chains";
import { erc20Abi, nfpmAbi, poolAbi } from "@/lib/abis";
import { DATA_SUFFIX } from "@/lib/attribution";
import { applySlippage, PRESETS, planRange, tickToUsd } from "@/lib/clmath";
import { NFPM, USDC } from "@/lib/config";
import { buildTerms, navCheck, payoffTable } from "@/lib/economics";
import { num, pct, usd } from "@/lib/format";
import { navFeedExpectedLive } from "@/lib/hours";
import type { Market } from "@/lib/types";

type Status = { phase: "idle" | "checking" | "approving" | "minting" | "done" | "error"; msg?: string; hash?: string };

const SLIPPAGE_BPS = 50;

function friendly(e: any): string {
  const m: string = e?.shortMessage || e?.message || String(e);
  if (/user rejected|denied/i.test(m)) return "You rejected the request in your wallet.";
  if (/insufficient funds/i.test(m)) return "Not enough ETH on Base for gas.";
  return m.length > 220 ? m.slice(0, 220) + "…" : m;
}

export function Builder({ market, picker, onConnect }: { market: Market; picker?: React.ReactNode; onConnect?: () => void }) {
  const { address, isConnected, chainId } = useConnection();
  const { switchChain } = useSwitchChain();
  const pc = usePublicClient();
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const { sendCallsSyncAsync } = useSendCallsSync();
  // Coinbase/Base smart accounts can do approve + deposit as ONE signature (EIP-5792). Others fall back to two.
  const caps = useCapabilities({ account: address, query: { enabled: !!address, retry: false } });
  const atomic = ["supported", "ready"].includes((caps.data as any)?.[base.id]?.atomic?.status ?? "");

  const [amount, setAmount] = useState("");
  const [presetId, setPresetId] = useState<(typeof PRESETS)[number]["id"]>("balanced");
  const [status, setStatus] = useState<Status>({ phase: "idle" });
  const preset = PRESETS.find((p) => p.id === presetId)!;

  // live pool price (refreshes every 12s)
  const slot0 = useReadContract({ address: market.pool, abi: poolAbi, functionName: "slot0", query: { refetchInterval: 12_000 } });
  const liveTick = slot0.data ? Number(slot0.data[1]) : market.tick;
  const live: Market = useMemo(() => ({ ...market, tick: liveTick, priceUsd: tickToUsd(liveTick, market.decimals) }), [market, liveTick]);

  const balance = useReadContract({ address: market.address, abi: erc20Abi, functionName: "balanceOf", args: [address!], query: { enabled: !!address, refetchInterval: 15_000 } });
  const allowance = useReadContract({ address: market.address, abi: erc20Abi, functionName: "allowance", args: [address!, NFPM], query: { enabled: !!address } });

  let raw = 0n;
  try {
    raw = amount ? parseUnits(amount, market.decimals) : 0n;
  } catch { /* best effort: ignore */ }
  const amountNum = Number(amount) || 0;
  const bal = balance.data ?? 0n;
  const insufficient = isConnected && raw > bal;
  const terms = useMemo(() => buildTerms(live, amountNum, preset.lowerPct, preset.upperPct), [live, amountNum, preset]);
  const rows = useMemo(() => (terms ? payoffTable(live, terms) : []), [live, terms]);
  const nav = navCheck(live);
  const navLive = navFeedExpectedLive();
  const busy = ["checking", "approving", "minting"].includes(status.phase);
  const needsApprove = raw > 0n && (allowance.data ?? 0n) < raw;

  async function deposit() {
    if (!address || !pc || raw <= 0n) return;
    try {
      setStatus({ phase: "checking" });
      // re-plan on the freshest price so the range is guaranteed stock-only at send time
      const s0 = await pc.readContract({ address: market.pool, abi: poolAbi, functionName: "slot0" });
      const range = planRange({ currentTick: Number(s0[1]), spacing: market.tickSpacing, stockDecimals: market.decimals, lowerPct: preset.lowerPct, upperPct: preset.upperPct });
      const have = await pc.readContract({ address: market.address, abi: erc20Abi, functionName: "allowance", args: [address, NFPM] });
      const params = {
        token0: USDC, token1: market.address, tickSpacing: market.tickSpacing, tickLower: range.tickLower, tickUpper: range.tickUpper,
        amount0Desired: 0n, amount1Desired: raw, amount0Min: 0n, amount1Min: applySlippage(raw, SLIPPAGE_BPS),
        recipient: address, deadline: BigInt(Math.floor(Date.now() / 1000) + 20 * 60), sqrtPriceX96: 0n,
      } as const;
      let hash: `0x${string}` | undefined;
      if (atomic) {
        // one wallet prompt: approve (if needed) + mint, all or nothing
        setStatus({ phase: "minting", msg: "Confirm in your wallet…" });
        const tag = (data: `0x${string}`) => (DATA_SUFFIX ? concat([data, DATA_SUFFIX]) : data);
        const calls = [
          ...(have < raw ? [{ to: market.address, data: tag(encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [NFPM, raw] })) }] : []),
          { to: NFPM, data: tag(encodeFunctionData({ abi: nfpmAbi, functionName: "mint", args: [params] })) },
        ];
        const res = await sendCallsSyncAsync({ calls, forceAtomic: true });
        if (res.status !== "success") throw new Error("Deposit did not go through.");
        hash = res.receipts?.[res.receipts.length - 1]?.transactionHash;
      } else {
        if (have < raw) {
          setStatus({ phase: "approving", msg: "Approve the exact amount in your wallet…" });
          const h = await writeContractAsync({ address: market.address, abi: erc20Abi, functionName: "approve", args: [NFPM, raw], dataSuffix: DATA_SUFFIX });
          await pc.waitForTransactionReceipt({ hash: h });
        }
        setStatus({ phase: "minting", msg: "Confirm the deposit in your wallet…" });
        await pc.simulateContract({ account: address, address: NFPM, abi: nfpmAbi, functionName: "mint", args: [params] });
        hash = await writeContractAsync({ address: NFPM, abi: nfpmAbi, functionName: "mint", args: [params], dataSuffix: DATA_SUFFIX });
        await pc.waitForTransactionReceipt({ hash });
      }
      setStatus({ phase: "done", hash: hash ?? "" });
      setAmount("");
      qc.invalidateQueries();
    } catch (e) {
      setStatus({ phase: "error", msg: friendly(e) });
    }
  }

  const cta = !isConnected ? "Connect wallet" : chainId !== base.id ? "Switch to Base" : raw <= 0n ? "Enter an amount" : insufficient ? `Not enough ${market.symbol}` : needsApprove && !atomic ? `Approve & deposit ${market.symbol}` : `Deposit ${market.symbol}`;
  const ctaDisabled = busy || (isConnected && chainId === base.id && (raw <= 0n || insufficient)) || !isConnected;

  const usdIn = amountNum * live.priceUsd;
  const perDay = terms?.feesPerDayInRangeUsd ?? 0;
  // the exact range that will be deposited (snapped to the pool's price steps), not a rounded %
  const planned = planRange({ currentTick: live.tick, spacing: market.tickSpacing, stockDecimals: market.decimals, lowerPct: preset.lowerPct, upperPct: preset.upperPct });
  const sellFrom = planned.startUsd;
  const sellTo = planned.endUsd;

  return (
    <div className="earn-card">
      {/* You deposit */}
      <div className="well">
        <div className="flex items-center justify-between text-sm text-mute">
          <span>You deposit</span>
          {isConnected && (
            <button className="num hover:text-fg" onClick={() => bal > 0n && setAmount(formatUnits(bal, market.decimals))}>
              Balance {num(Number(formatUnits(bal, market.decimals)), 4)} · <b className="text-base">Max</b>
            </button>
          )}
        </div>
        <div className="mt-2 flex items-center gap-3">
          <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setAmount(e.target.value)} className="num min-w-0 flex-1 bg-transparent text-4xl font-bold outline-none placeholder:text-mute/50 focus-visible:outline-none" aria-label={`Amount of ${market.symbol}`} />
          {picker}
        </div>
        <div className="mt-1 flex justify-between text-sm text-mute num">
          <span>{usd(usdIn)}</span>
          <span>{usd(live.priceUsd)}</span>
        </div>
      </div>

      {/* Sell range, drawn */}
      <div className="mt-2 well">
        <div className="flex items-center justify-between text-sm text-mute">
          <span>Your range</span>
          <span className="num font-semibold text-fg">{usd(sellFrom)} – {usd(sellTo)}</span>
        </div>
        <RangeBar lower={preset.lowerPct} upper={preset.upperPct} />
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-white p-1 ring-1 ring-line">
          {PRESETS.map((p) => (
            <button key={p.id} onClick={() => setPresetId(p.id)} className={`rounded-full py-2 text-sm font-bold transition ${p.id === presetId ? "bg-fg text-white" : "text-mute hover:text-fg"}`}>
              {p.label} <span className="hidden font-medium opacity-90 sm:inline">+{p.lowerPct}–{p.upperPct}%</span>
            </button>
          ))}
        </div>
      </div>

      {/* You earn */}
      <div className="mt-2 well earn-well flex items-center justify-between gap-3">
        <span className="text-sm text-mute">Estimated fees</span>
        <span className="whitespace-nowrap text-2xl font-bold text-earn num" title="What the pool paid in the last 24 hours, for your size. Only while the price is inside your range. Not a promise.">
          {!terms ? "$0" : Number.isFinite(perDay) ? `~${usd(perDay)}` : "—"}<span className="text-sm font-semibold text-mute"> /day in range</span>
        </span>
      </div>

      <button
        className="btn btn-primary mt-3 w-full !py-4 text-base"
        disabled={ctaDisabled && isConnected && chainId === base.id}
        onClick={() => {
          if (!isConnected) return onConnect?.();
          if (chainId !== base.id) return switchChain({ chainId: base.id });
          return deposit();
        }}
      >
        {busy ? (status.phase === "approving" ? "Approving…" : status.phase === "minting" ? "Depositing…" : "Checking price…") : !isConnected ? "Connect wallet" : cta}
      </button>
      {status.phase === "error" && <p className="mt-2 text-sm text-loss">{status.msg}</p>}
      {busy && status.msg && <p className="mt-2 text-sm text-mute">{status.msg}</p>}
      {status.phase === "done" && (
        <p className="mt-2 text-sm text-earn">
          Deposited.{status.hash && <> <a className="underline" target="_blank" rel="noreferrer" href={`https://basescan.org/tx/${status.hash}`}>View transaction</a></>}
        </p>
      )}

      <details className="group mt-3 rounded-2xl px-2">
        <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-sm font-bold text-mute hover:text-fg">
          Details
          <span className="transition-transform group-open:rotate-180">⌄</span>
        </summary>
        {terms && (
          <dl className="mt-1 divide-y divide-line/70 text-sm">
            <Row k="You deposit" v={`${num(terms.collateralTokens, 4)} ${market.symbol} · ${usd(terms.collateralUsd)}`} />
            <Row k="Most you can sell" v={`${num(terms.maxSellTokens, 4)} at ~${usd(terms.avgSaleUsd)} = ${usd(terms.maxProceedsUsd)}`} />
            <Row k="Upside given up" v={`Above ${usd(terms.range.startUsd)}`} tone="warn" />
            <Row k="Downside kept" v="All of it, as if you held" tone="warn" />
          </dl>
        )}
        {terms && (
          <div className="mt-3">
          <div className="overflow-x-auto">
            <table className="w-full text-sm num">
              <thead className="text-xs text-mute">
                <tr>
                  <th className="py-1 text-left font-normal">Move</th>
                  <th className="text-right font-normal">Price</th>
                  <th className="text-right font-normal">Just holding</th>
                  <th className="text-right font-normal">Deposited</th>
                  <th className="text-right font-normal">Difference</th>
                  <th className="text-right font-normal">Stock left</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.movePct} className="border-t border-line/60">
                    <td className="py-1.5">{pct(r.movePct, 0)}</td>
                    <td className="text-right">{usd(r.priceUsd)}</td>
                    <td className="text-right">{usd(r.heldUsd)}</td>
                    <td className="text-right">{usd(r.positionUsd)}</td>
                    <td className={`text-right ${r.diffUsd < -0.005 ? "text-loss" : "text-mute"}`}>{r.diffUsd < -0.005 ? usd(r.diffUsd) : "—"}</td>
                    <td className="text-right">{r.stockLeftPct.toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        )}
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-mute">
          <li><b className="text-fg">Selling by design.</b> If the stock rallies through your range, your stock is sold for dollars along the way. You can close any time, but what was sold stays sold.</li>
          <li><b className="text-fg">Fees are not guaranteed.</b> They depend on how much traders buy and sell. The estimate repeats what this pool actually paid in the last 24 hours, so tomorrow can be very different.</li>
          <li><b className="text-fg">Market price.</b> Prices come from a market that trades 24/7. {navLive ? "The official reference price updates on weekdays." : "It is the weekend or a break in the official session, so the market can drift from the last official price."}</li>
          {nav.available && (
            <li>
              <b className="text-fg">Price check:</b> market is {pct(nav.premiumPct, 2)} vs the official reference price, last updated {nav.ageHours < 1 ? "<1" : nav.ageHours.toFixed(0)}h ago{(nav.stale && navLive) || Math.abs(nav.premiumPct) > 2 ? <span className="text-warn"> — treat with extra caution.</span> : "."}
            </li>
          )}
          <li><b className="text-fg">Splits and dividends.</b> These can change how many company shares one token stands for (currently {num(market.multiplier, 6)}).</li>
          <li><b className="text-fg">Token rules.</b> The issuer can block some wallets or pause a token, which could delay closing. As with any onchain product, software bugs are possible.</li>
          <li><b className="text-fg">Eligibility.</b> Coinbase tokenized stocks are for eligible persons outside the United States. Not investment advice.</li>
        </ul>
      </details>
    </div>
  );
}

/** Price now and the band above it where the stock may be sold. Scale: -5% … +30%. */
function RangeBar({ lower, upper }: { lower: number; upper: number }) {
  const x = (p: number) => ((p + 5) / 35) * 100;
  return (
    <div className="relative mt-4 mb-1 h-12" aria-hidden>
      <div className="absolute top-5 right-0 left-0 h-2 rounded-full bg-white ring-1 ring-line" />
      <div className="range-band absolute top-4 h-4 rounded-full" style={{ left: `${x(lower)}%`, width: `${x(upper) - x(lower)}%` }} />
      <div className="absolute top-2 h-8 w-[3px] -translate-x-1/2 rounded-full bg-fg" style={{ left: `${x(0)}%` }} />
      <span className="absolute top-10 -translate-x-1/2 text-[11px] font-bold text-fg" style={{ left: `${x(0)}%` }}>Now</span>
    </div>
  );
}

function Row({ k, v, tone }: { k: string; v: string; tone?: "warn" }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-mute">{k}</dt>
      <dd className={`text-right font-semibold num ${tone === "warn" ? "text-warn" : ""}`}>{v}</dd>
    </div>
  );
}
