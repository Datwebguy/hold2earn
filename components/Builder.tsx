"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useConnection, usePublicClient, useReadContract, useSwitchChain, useWriteContract } from "wagmi";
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

export function Builder({ market }: { market: Market }) {
  const { address, isConnected, chainId } = useConnection();
  const { switchChain } = useSwitchChain();
  const pc = usePublicClient();
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();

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
  } catch {}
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
      if (have < raw) {
        setStatus({ phase: "approving", msg: "Approve the exact amount in your wallet…" });
        const h = await writeContractAsync({ address: market.address, abi: erc20Abi, functionName: "approve", args: [NFPM, raw], dataSuffix: DATA_SUFFIX });
        await pc.waitForTransactionReceipt({ hash: h });
      }
      const params = {
        token0: USDC, token1: market.address, tickSpacing: market.tickSpacing, tickLower: range.tickLower, tickUpper: range.tickUpper,
        amount0Desired: 0n, amount1Desired: raw, amount0Min: 0n, amount1Min: applySlippage(raw, SLIPPAGE_BPS),
        recipient: address, deadline: BigInt(Math.floor(Date.now() / 1000) + 20 * 60), sqrtPriceX96: 0n,
      } as const;
      setStatus({ phase: "minting", msg: "Confirm the deposit in your wallet…" });
      await pc.simulateContract({ account: address, address: NFPM, abi: nfpmAbi, functionName: "mint", args: [params] });
      const hash = await writeContractAsync({ address: NFPM, abi: nfpmAbi, functionName: "mint", args: [params], dataSuffix: DATA_SUFFIX });
      await pc.waitForTransactionReceipt({ hash });
      setStatus({ phase: "done", hash });
      setAmount("");
      qc.invalidateQueries();
    } catch (e) {
      setStatus({ phase: "error", msg: friendly(e) });
    }
  }

  const cta = !isConnected ? "Connect a wallet to deposit" : chainId !== base.id ? "Switch to Base" : raw <= 0n ? "Enter an amount" : insufficient ? `Not enough ${market.symbol}` : needsApprove ? `Approve & deposit ${market.symbol}` : `Deposit ${market.symbol}`;
  const ctaDisabled = busy || (isConnected && chainId === base.id && (raw <= 0n || insufficient)) || !isConnected;

  return (
    <div className="space-y-5">
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">
              Earn on {market.symbol} <span className="text-sm font-normal text-mute">· {market.name}</span>
            </h2>
            <p className="mt-1 text-sm text-mute">
              Your {market.symbol} is placed as liquidity in a price range <b className="text-white">above</b> today’s price. You keep it while price is below the range, and earn fees whenever traders buy it inside the range.
            </p>
          </div>
          <div className="text-right num">
            <div className="text-2xl font-bold">{usd(live.priceUsd)}</div>
            <div className="text-xs text-mute">per token · pool price</div>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-1 flex justify-between text-xs text-mute">
              <span>Amount to deposit</span>
              <button className="underline-offset-2 hover:underline" onClick={() => bal > 0n && setAmount(formatUnits(bal, market.decimals))}>
                Balance: <span className="num">{isConnected ? num(Number(formatUnits(bal, market.decimals)), 4) : "—"}</span> {market.symbol}
              </button>
            </span>
            <div className="flex items-center rounded-xl border border-line bg-panel-2 px-3 focus-within:border-base">
              <input inputMode="decimal" placeholder="0.0" value={amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setAmount(e.target.value)} className="num w-full bg-transparent py-3 text-lg outline-none" aria-label={`Amount of ${market.symbol}`} />
              <span className="text-sm text-mute">{market.symbol}</span>
            </div>
            <span className="mt-1 block text-xs text-mute num">
              ≈ {usd(amountNum * live.priceUsd)} · {num(amountNum * market.multiplier, 4)} share-equivalents (multiplier {num(market.multiplier, 6)})
            </span>
          </label>

          <div>
            <span className="mb-1 block text-xs text-mute">Range above today’s price</span>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((p) => (
                <button key={p.id} onClick={() => setPresetId(p.id)} className={`rounded-xl border px-2 py-2 text-sm ${p.id === presetId ? "border-base bg-base/15 text-white" : "border-line text-mute hover:bg-panel-2"}`}>
                  <div className="font-semibold">{p.label}</div>
                  <div className="text-[11px] num">
                    +{p.lowerPct}% → +{p.upperPct}%
                  </div>
                </button>
              ))}
            </div>
            <span className="mt-1 block text-xs text-mute">{preset.blurb}</span>
          </div>
        </div>
      </div>

      {terms ? (
        <div className="card p-5">
          <h3 className="mb-3 text-sm font-semibold tracking-wide text-mute uppercase">Your terms — read before you deposit</h3>
          <dl className="grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">
            <Term k="Your range" v={`${usd(terms.range.startUsd)} → ${usd(terms.range.endUsd)}`} sub={`${pct(terms.range.startPct, 1)} to ${pct(terms.range.endPct, 1)} vs today. Ticks ${terms.range.tickLower} to ${terms.range.tickUpper}.`} />
            <Term k="Collateral" v={`${num(terms.collateralTokens, 4)} ${market.symbol} (${usd(terms.collateralUsd)})`} sub="Only the stock itself. No USDC, no borrowing, no liquidation." />
            <Term
              k="Fees earned (estimate)"
              v={`~${usd(terms.feesPerDayInRangeUsd)} / day`}
              sub={`${terms.feesPerDayInRangePct.toFixed(2)}% of deposit per day, only while price trades inside your range. Pool fee ${terms.feeBps.toFixed(2)} bps (dynamic). Zero while price is below the range.`}
              tone="earn"
            />
            <Term k="Maximum obligation" v={`Sell up to ${num(terms.maxSellTokens, 4)} ${market.symbol}`} sub={`At an average ${usd(terms.avgSaleUsd)} per token for up to ${usd(terms.maxProceedsUsd)} USDC. Happens automatically as price rises through the range.`} />
            <Term k="Upside given up" v={`Above ${usd(terms.range.startUsd)}`} sub={`Shares sold in the range stop gaining. Above ${usd(terms.range.endUsd)} you hold only USDC and miss all further upside on this deposit.`} tone="warn" />
            <Term k="Downside kept" v="100% of the stock’s drops" sub="Below the range you still hold every token, so you take the full loss if the stock falls. Fees do not hedge that." tone="warn" />
          </dl>

          <h4 className="mt-6 mb-2 text-xs font-semibold tracking-wide text-mute uppercase">Value vs. just holding (excluding fees)</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-sm num">
              <thead className="text-xs text-mute">
                <tr>
                  <th className="py-1 text-left font-normal">Stock moves</th>
                  <th className="text-right font-normal">Price</th>
                  <th className="text-right font-normal">Just hold</th>
                  <th className="text-right font-normal">Your position</th>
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
          <p className="mt-2 text-xs text-mute">The “difference” is what you give up versus holding; fees you collect while price trades through the range are what you earn in exchange. If price never reaches your range, you simply keep your stock and earn nothing.</p>
        </div>
      ) : (
        <div className="card p-5 text-sm text-mute">Enter an amount to see your exact range, fees, collateral, maximum obligation and what you give up.</div>
      )}

      <div className="card p-5">
        <h3 className="mb-2 text-sm font-semibold tracking-wide text-mute uppercase">Risks</h3>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-mute">
          <li><b className="text-white">Selling by design.</b> If the stock rallies through your range, the pool sells your tokens for USDC along the way. You can close any time, but sold tokens stay sold.</li>
          <li><b className="text-white">Fees are not guaranteed.</b> They depend on trading volume and a dynamic fee that changes with volatility. The estimate uses the last 24h and can be far off.</li>
          <li><b className="text-white">Pool price, not a quote.</b> Prices come from an onchain pool that trades 24/7. {navLive ? "Official NAV references update on weekdays (24/5)." : "It is the weekend or a break in the 24/5 session: the NAV reference is paused, so the pool can drift from the last official price."}</li>
          {nav.available && (
            <li>
              <b className="text-white">NAV check:</b> pool is {pct(nav.premiumPct, 2)} vs the Chainlink NAV reference, last updated {nav.ageHours < 1 ? "<1" : nav.ageHours.toFixed(0)}h ago{(nav.stale && navLive) || Math.abs(nav.premiumPct) > 2 ? <span className="text-warn"> — treat with extra caution.</span> : "."}
            </li>
          )}
          <li><b className="text-white">Corporate actions.</b> Tokens don’t rebase; splits and dividends change the multiplier ({num(market.multiplier, 6)} now), so a token can be worth more or fewer shares than one.</li>
          <li><b className="text-white">Token rules.</b> Issuer policies can block transfers for some addresses or pause a token, which could delay closing. Smart-contract risk applies to the Aerodrome Slipstream pool and position manager you interact with directly.</li>
          <li><b className="text-white">Eligibility.</b> Coinbase tokenized stocks are for eligible persons outside the United States. Not investment advice.</li>
        </ul>
      </div>

      <div className="card sticky bottom-3 p-4">
        <button
          className="btn btn-primary w-full text-base"
          disabled={ctaDisabled && isConnected && chainId === base.id}
          onClick={() => {
            if (isConnected && chainId !== base.id) return switchChain({ chainId: base.id });
            return deposit();
          }}
        >
          {busy ? (status.phase === "approving" ? "Approving…" : status.phase === "minting" ? "Depositing…" : "Checking price…") : cta}
        </button>
        {status.phase === "error" && <p className="mt-2 text-sm text-loss">{status.msg}</p>}
        {busy && status.msg && <p className="mt-2 text-sm text-mute">{status.msg}</p>}
        {status.phase === "done" && (
          <p className="mt-2 text-sm text-earn">
            Position opened. <a className="underline" target="_blank" rel="noreferrer" href={`https://basescan.org/tx/${status.hash}`}>View transaction</a> — it appears under “Your positions” below.
          </p>
        )}
        <p className="mt-2 text-[11px] text-mute">You sign every transaction yourself. Hold 2 Earn never holds your funds and has no custom contracts: positions are standard Aerodrome Slipstream NFTs owned by your wallet.</p>
      </div>
    </div>
  );
}

function Term({ k, v, sub, tone }: { k: string; v: string; sub: string; tone?: "earn" | "warn" }) {
  return (
    <div>
      <dt className="text-xs text-mute">{k}</dt>
      <dd className={`text-base font-semibold num ${tone === "earn" ? "text-earn" : tone === "warn" ? "text-warn" : ""}`}>{v}</dd>
      <dd className="text-xs text-mute">{sub}</dd>
    </div>
  );
}
