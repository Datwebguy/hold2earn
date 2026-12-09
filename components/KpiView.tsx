"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { concat, encodeFunctionData, formatUnits, maxUint256, parseUnits } from "viem";
import { useCapabilities, useConnection, usePublicClient, useReadContract, useReadContracts, useSendCallsSync, useWriteContract } from "wagmi";
import { base } from "wagmi/chains";
import { erc20Abi } from "@/lib/abis";
import { DATA_SUFFIX } from "@/lib/attribution";
import { USDC } from "@/lib/config";
import { compactMoney, daysUntil, getKpi } from "@/lib/kpi";
import { canCall } from "@/lib/views";
import { RC_ADDRESS, rcAbi, STATE, type OnchainMarket } from "@/lib/revenueCall";
import type { Market } from "@/lib/types";

const usd = (v: bigint) => `$${Number(formatUnits(v, 6)).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const friendly = (e: any) => (/user rejected|denied/i.test(e?.shortMessage || e?.message || "") ? "Cancelled." : (e?.shortMessage || e?.message || "Something went wrong").slice(0, 160));

/** Long / short on a company's quarterly revenue vs analyst consensus. Real USDC, settled onchain. */
export function KpiView({ market, prefill = 0 }: { market: Market; prefill?: number }) {
  const k = getKpi(market.symbol);
  const { address, isConnected } = useConnection();
  const pc = usePublicClient();
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const { sendCallsSyncAsync } = useSendCallsSync();
  const caps = useCapabilities({ account: address, query: { enabled: !!address, retry: false } });
  const atomic = ["supported", "ready"].includes((caps.data as any)?.[base.id]?.atomic?.status ?? "");

  const [side, setSide] = useState<1 | 2>(1);
  const [amount, setAmount] = useState(prefill > 0 ? String(Math.floor(prefill * 100) / 100) : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const count = useReadContract({ address: RC_ADDRESS, abi: rcAbi, functionName: "marketCount", query: { enabled: !!RC_ADDRESS, refetchInterval: 30_000 } });
  const all = useReadContracts({
    allowFailure: false,
    contracts: Array.from({ length: Number(count.data ?? 0n) }, (_, id) => ({ address: RC_ADDRESS!, abi: rcAbi, functionName: "getMarket", args: [BigInt(id)] }) as const),
    query: { enabled: !!RC_ADDRESS && !!count.data, refetchInterval: 30_000 },
  });
  const m: OnchainMarket | undefined = useMemo(() => {
    const list = (all.data ?? []) as any[];
    for (let i = list.length - 1; i >= 0; i--) if (list[i].symbol === market.symbol) return { id: i, ...list[i], closeTime: Number(list[i].closeTime), voidAfter: Number(list[i].voidAfter) };
    return undefined;
  }, [all.data, market.symbol]);

  const mine = useReadContracts({
    allowFailure: false,
    contracts: m && address ? ([
      { address: RC_ADDRESS!, abi: rcAbi, functionName: "stakeOf", args: [BigInt(m.id), address, 1] },
      { address: RC_ADDRESS!, abi: rcAbi, functionName: "stakeOf", args: [BigInt(m.id), address, 2] },
      { address: RC_ADDRESS!, abi: rcAbi, functionName: "claimed", args: [BigInt(m.id), address] },
    ] as const) : [],
    query: { enabled: !!m && !!address, refetchInterval: 15_000 },
  });
  const bal = useReadContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [address!], query: { enabled: !!address, refetchInterval: 15_000 } });
  const allowance = useReadContract({ address: USDC, abi: erc20Abi, functionName: "allowance", args: [address!, RC_ADDRESS!], query: { enabled: !!address && !!RC_ADDRESS } });

  if (!k || !canCall(market.symbol)) return null;
  const name = k.name;
  const cur = k.currency ?? "USD";

  const [stakeLong, stakeShort, claimed] = (mine.data ?? [0n, 0n, false]) as [bigint, bigint, boolean];
  const myStake = stakeLong + stakeShort;
  const mySide: 0 | 1 | 2 = stakeLong > 0n ? 1 : stakeShort > 0n ? 2 : 0;
  const pool = m ? m.longPool + m.shortPool : 0n;
  const nowSec = Math.floor(Date.now() / 1000);
  const isOpen = !!m && m.state === STATE.Open && nowSec < m.closeTime;
  const waiting = !!m && m.state === STATE.Open && nowSec >= m.closeTime;
  const days = daysUntil(k.reportDate);

  let raw = 0n;
  try { raw = amount ? parseUnits(amount, 6) : 0n; } catch {}
  const have = (bal.data ?? 0n) as bigint;
  const sidePool = m ? (side === 1 ? m.longPool : m.shortPool) : 0n;
  const winIfRight = raw > 0n ? ((raw + (m ? m.longPool + m.shortPool : 0n)) * raw) / (sidePool + raw) : 0n;
  const lockedSide = mySide !== 0 ? mySide : side;

  async function place() {
    if (!address || !pc || !m || raw <= 0n) return;
    setErr(""); setBusy(true);
    try {
      const have = await pc.readContract({ address: USDC, abi: erc20Abi, functionName: "allowance", args: [address, RC_ADDRESS!] });
      const betData = encodeFunctionData({ abi: rcAbi, functionName: "bet", args: [BigInt(m.id), lockedSide, raw] });
      if (atomic) {
        const tag = (d: `0x${string}`) => (DATA_SUFFIX ? concat([d, DATA_SUFFIX]) : d);
        const calls = [
          ...(have < raw ? [{ to: USDC, data: tag(encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [RC_ADDRESS!, raw] })) }] : []),
          { to: RC_ADDRESS!, data: tag(betData) },
        ];
        const res = await sendCallsSyncAsync({ calls, forceAtomic: true });
        if (res.status !== "success") throw new Error("Did not go through.");
      } else {
        if (have < raw) {
          const h = await writeContractAsync({ address: USDC, abi: erc20Abi, functionName: "approve", args: [RC_ADDRESS!, raw], dataSuffix: DATA_SUFFIX });
          await pc.waitForTransactionReceipt({ hash: h });
        }
        await pc.simulateContract({ account: address, address: RC_ADDRESS!, abi: rcAbi, functionName: "bet", args: [BigInt(m.id), lockedSide, raw] });
        const h = await writeContractAsync({ address: RC_ADDRESS!, abi: rcAbi, functionName: "bet", args: [BigInt(m.id), lockedSide, raw], dataSuffix: DATA_SUFFIX });
        await pc.waitForTransactionReceipt({ hash: h });
      }
      setAmount("");
      qc.invalidateQueries();
    } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  }

  async function claim() {
    if (!address || !pc || !m) return;
    setErr(""); setBusy(true);
    try {
      await pc.simulateContract({ account: address, address: RC_ADDRESS!, abi: rcAbi, functionName: "claim", args: [BigInt(m.id)] });
      const h = await writeContractAsync({ address: RC_ADDRESS!, abi: rcAbi, functionName: "claim", args: [BigInt(m.id)], dataSuffix: DATA_SUFFIX });
      await pc.waitForTransactionReceipt({ hash: h });
      qc.invalidateQueries();
    } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  }

  const header = (
    <div>
      <div className="font-bold">{name} revenue</div>
      <div className="text-sm text-mute num">
        vs {compactMoney(k.revAvg, cur)} expected · {m && m.state === STATE.Resolved ? `reported ${compactMoney(Number(m.actual), cur)}` : waiting ? "report pending" : days > 0 ? `${days}d left` : "reporting"}
      </div>
    </div>
  );

  // not live yet
  if (!RC_ADDRESS || !m) {
    return (
      <section className="earn-card !p-4" aria-label="Long or short">
        <div className="flex items-center justify-between gap-3">
          {header}
          <span className="chip bg-panel-2 text-mute">Opens soon</span>
        </div>
      </section>
    );
  }

  const won = m.state === STATE.Resolved && mySide === m.winner;
  const lost = m.state === STATE.Resolved && mySide !== 0 && mySide !== m.winner;
  const winPool = m.winner === 1 ? m.longPool : m.shortPool;
  const payout = won && winPool > 0n ? (myStake * pool) / winPool : 0n;

  return (
    <section className="earn-card !p-4" aria-label="Long or short">
      <div className="flex items-start justify-between gap-3">{header}<span className="chip bg-earn/10 text-earn num">{usd(pool)} in play</span></div>

      {isOpen && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {([[1, "Long ↑", "Beats", m.longPool], [2, "Short ↓", "Misses", m.shortPool]] as const).map(([s, t, sub, p]) => (
              <button key={s} disabled={mySide !== 0 && mySide !== s} onClick={() => setSide(s)}
                className={`rounded-2xl px-3 py-2.5 text-left transition disabled:opacity-40 ${lockedSide === s ? (s === 1 ? "bg-earn text-white" : "bg-loss text-white") : "bg-panel-2 hover:bg-fg/5"}`}>
                <div className="font-bold">{t}</div>
                <div className={`text-xs num ${lockedSide === s ? "text-white/80" : "text-mute"}`}>{sub} · {usd(p)}</div>
              </button>
            ))}
          </div>

          <div className="well mt-2 !p-3">
            <div className="flex items-center justify-between text-xs text-mute">
              <span>{mySide ? `Your ${mySide === 1 ? "long" : "short"}: ${usd(myStake)}` : "Stake (USDC)"}</span>
              {isConnected && <button className="num hover:text-fg" onClick={() => have > 0n && setAmount(formatUnits(have, 6))}>Balance {usd(have)} · <b className="text-base">Max</b></button>}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setAmount(e.target.value)} className="num min-w-0 flex-1 bg-transparent text-2xl font-bold outline-none focus-visible:outline-none" aria-label="USDC stake" />
              {prefill > 0 && <button className="chip bg-earn/10 text-earn" onClick={() => setAmount(String(Math.floor(prefill * 100) / 100))}>Use earnings {`$${prefill.toFixed(2)}`}</button>}
            </div>
            {raw > 0n && <div className="mt-1 text-xs text-mute num">Wins ~{usd(winIfRight)} if right · lose {usd(raw)} if wrong</div>}
          </div>

          <button className="btn btn-primary mt-2 w-full" disabled={busy || (isConnected && (raw <= 0n || raw > have))}
            onClick={() => (isConnected ? place() : window.dispatchEvent(new Event("h2e:connect")))}>
            {busy ? "Confirm in wallet…" : !isConnected ? "Connect wallet" : raw > have ? "Not enough USDC" : raw <= 0n ? "Enter amount" : `${lockedSide === 1 ? "Long" : "Short"} ${usd(raw)}`}
          </button>
        </>
      )}

      {waiting && <p className="mt-3 text-sm text-mute">{mySide ? `Your ${mySide === 1 ? "long" : "short"} ${usd(myStake)} is locked until the report.` : "Closed. Waiting for the report."}</p>}

      {m.state === STATE.Resolved && mySide !== 0 && (
        <div className={`mt-3 rounded-2xl px-4 py-3 ${won ? "bg-earn/12 text-earn" : "bg-loss/12 text-loss"}`}>
          <div className="font-bold">{won ? `You won ${usd(payout)}` : "Not this time"}</div>
          {won && !claimed && <button className="btn btn-primary mt-2 w-full" disabled={busy} onClick={claim}>{busy ? "Confirm…" : "Collect winnings"}</button>}
          {won && claimed && <div className="text-xs">Collected.</div>}
          {lost && <div className="text-xs">You said {mySide === 1 ? "long" : "short"}; it {m.winner === 1 ? "beat" : "missed"}.</div>}
        </div>
      )}
      {m.state === STATE.Void && myStake > 0n && (
        <div className="mt-3 rounded-2xl bg-panel-2 px-4 py-3">
          <div className="font-bold">Refund {usd(myStake)}</div>
          {!claimed ? <button className="btn btn-primary mt-2 w-full" disabled={busy} onClick={claim}>{busy ? "Confirm…" : "Get it back"}</button> : <div className="text-xs text-mute">Refunded.</div>}
        </div>
      )}
      {err && <p className="mt-2 text-xs text-loss">{err}</p>}
    </section>
  );
}
