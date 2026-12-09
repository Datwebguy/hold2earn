"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { concat, encodeFunctionData, formatUnits, parseUnits } from "viem";
import { useCapabilities, useConnection, usePublicClient, useReadContract, useReadContracts, useSendCallsSync, useSwitchChain, useWriteContract } from "wagmi";
import { erc20Abi } from "@/lib/abis";
import { DATA_SUFFIX } from "@/lib/attribution";
import { compactMoney, daysUntil, getKpi } from "@/lib/kpi";
import { CAP_BPS, faucetAbi, kpiAbi, KPI_ADDRESS, KPI_CHAIN, KPI_TESTNET, KPI_USDC, LEVERAGES, SIDE, STATE } from "@/lib/kpiMarket";
import { canCall } from "@/lib/views";
import type { Market } from "@/lib/types";

const usd = (v: bigint | number, d = 2) => `${Number(v) < 0 ? "-" : ""}$${Math.abs(typeof v === "bigint" ? Number(formatUnits(v, 6)) : v).toLocaleString("en-US", { maximumFractionDigits: d })}`;
const friendly = (e: any) => (/user rejected|denied/i.test(e?.shortMessage || e?.message || "") ? "Cancelled." : (e?.shortMessage || e?.message || "Something went wrong").slice(0, 160));

/** Go long or short a company's reported revenue, with leverage. Payoff follows the number. Settled onchain. */
export function KpiView({ market, prefill = 0 }: { market: Market; prefill?: number }) {
  const k = getKpi(market.symbol);
  const { address, isConnected, chainId } = useConnection();
  const { switchChain } = useSwitchChain();
  const pc = usePublicClient({ chainId: KPI_CHAIN.id });
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const { sendCallsSyncAsync } = useSendCallsSync();
  const caps = useCapabilities({ account: address, query: { enabled: !!address, retry: false } });
  const atomic = ["supported", "ready"].includes((caps.data as any)?.[KPI_CHAIN.id]?.atomic?.status ?? "");

  const [side, setSide] = useState<1 | 2>(1);
  const [lev, setLev] = useState<number>(3);
  const [amount, setAmount] = useState(prefill > 0 ? String(Math.floor(prefill * 100) / 100) : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const cfg = { address: KPI_ADDRESS, abi: kpiAbi, chainId: KPI_CHAIN.id } as const;
  const count = useReadContract({ ...cfg, functionName: "marketCount", query: { enabled: !!KPI_ADDRESS, refetchInterval: 30_000 } });
  const all = useReadContracts({
    allowFailure: false,
    contracts: Array.from({ length: Number(count.data ?? 0n) }, (_, id) => ({ ...cfg, address: KPI_ADDRESS!, functionName: "getMarket", args: [BigInt(id)] }) as const),
    query: { enabled: !!KPI_ADDRESS && !!count.data, refetchInterval: 30_000 },
  });
  const m = useMemo(() => {
    const list = (all.data ?? []) as any[];
    for (let i = list.length - 1; i >= 0; i--) if (list[i].symbol === market.symbol) return { id: i, ...list[i], closeTime: Number(list[i].closeTime) };
    return undefined;
  }, [all.data, market.symbol]);

  const pos = useReadContracts({
    allowFailure: false,
    contracts: m && address ? ([
      { ...cfg, address: KPI_ADDRESS!, functionName: "positionOf", args: [BigInt(m.id), address] },
      { ...cfg, address: KPI_ADDRESS!, functionName: "payoutOf", args: [BigInt(m.id), address] },
    ] as const) : [],
    query: { enabled: !!m && !!address, refetchInterval: 15_000 },
  });
  const bal = useReadContract({ address: KPI_USDC, abi: erc20Abi, chainId: KPI_CHAIN.id, functionName: "balanceOf", args: [address!], query: { enabled: !!address && !!KPI_USDC, refetchInterval: 10_000 } });

  if (!k || !canCall(market.symbol)) return null;
  const cur = k.currency ?? "USD";
  const days = daysUntil(k.reportDate);
  const have = (bal.data ?? 0n) as bigint;

  const [myPos, myPayout] = (pos.data ?? [undefined, 0n]) as [any, bigint];
  const mySide: number = myPos ? Number(myPos[0]) : 0;
  const myCollateral: bigint = myPos ? myPos[1] : 0n;
  const myNotional: bigint = myPos ? myPos[2] : 0n;
  const claimed: boolean = myPos ? myPos[3] : false;

  const nowSec = Math.floor(Date.now() / 1000);
  const isOpen = !!m && m.state === STATE.Open && nowSec < m.closeTime;
  const waiting = !!m && m.state === STATE.Open && nowSec >= m.closeTime;
  const lockedSide = mySide !== 0 ? mySide : side;

  let raw = 0n;
  try { raw = amount ? parseUnits(amount, 6) : 0n; } catch {}
  const exposure = Number(formatUnits(raw, 6)) * lev;
  const wrongChain = isConnected && chainId !== KPI_CHAIN.id;

  const header = (
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="font-bold">{k.name} revenue</div>
        <div className="text-sm text-mute num">
          Entry {compactMoney(k.revAvg, cur)} · {m && m.state === STATE.Resolved ? `reported ${compactMoney(Number(m.actual), cur)}` : waiting ? "report pending" : days > 0 ? `${days}d to report` : "reporting"}
        </div>
      </div>
      {KPI_TESTNET && <span className="chip bg-warn/15 text-warn">Testnet</span>}
    </div>
  );

  if (!KPI_ADDRESS || !m) {
    return <section className="earn-card !p-4" aria-label="Long or short">{header}<p className="mt-3 text-sm text-mute">Market opens soon.</p></section>;
  }

  async function send(fn: "open" | "claim" | "cancel") {
    if (!address || !pc) return;
    setErr(""); setBusy(true);
    try {
      const args = fn === "open" ? [BigInt(m!.id), lockedSide, raw, BigInt(lev)] : [BigInt(m!.id)];
      const data = encodeFunctionData({ abi: kpiAbi, functionName: fn, args: args as any });
      const allowance = fn === "open" ? await pc.readContract({ address: KPI_USDC!, abi: erc20Abi, functionName: "allowance", args: [address, KPI_ADDRESS!] }) : 0n;
      if (atomic) {
        const tag = (d: `0x${string}`) => (DATA_SUFFIX ? concat([d, DATA_SUFFIX]) : d);
        const calls = [
          ...(fn === "open" && allowance < raw ? [{ to: KPI_USDC!, data: tag(encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [KPI_ADDRESS!, raw] })) }] : []),
          { to: KPI_ADDRESS!, data: tag(data) },
        ];
        const res = await sendCallsSyncAsync({ calls, forceAtomic: true, chainId: KPI_CHAIN.id });
        if (res.status !== "success") throw new Error("Did not go through.");
      } else {
        if (fn === "open" && allowance < raw) {
          const h = await writeContractAsync({ address: KPI_USDC!, abi: erc20Abi, functionName: "approve", args: [KPI_ADDRESS!, raw], chainId: KPI_CHAIN.id, dataSuffix: DATA_SUFFIX });
          await pc.waitForTransactionReceipt({ hash: h });
        }
        await pc.simulateContract({ account: address, address: KPI_ADDRESS!, abi: kpiAbi, functionName: fn, args: args as any });
        const h = await writeContractAsync({ address: KPI_ADDRESS!, abi: kpiAbi, functionName: fn, args: args as any, chainId: KPI_CHAIN.id, dataSuffix: DATA_SUFFIX });
        await pc.waitForTransactionReceipt({ hash: h });
      }
      if (fn === "open") setAmount("");
      qc.invalidateQueries();
    } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  }

  async function faucet() {
    setBusy(true); setErr("");
    try {
      const h = await writeContractAsync({ address: KPI_USDC!, abi: faucetAbi, functionName: "faucet", chainId: KPI_CHAIN.id });
      await pc!.waitForTransactionReceipt({ hash: h }); qc.invalidateQueries();
    } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  }

  const pnl = myPayout - myCollateral;
  const resolved = m.state === STATE.Resolved;
  const cta = busy ? "Confirm in wallet…" : !isConnected ? "Connect wallet" : wrongChain ? `Switch to ${KPI_CHAIN.name}` : raw <= 0n ? "Enter amount" : raw > have ? "Not enough USDC" : `${lockedSide === SIDE.Long ? "Long" : "Short"} ${usd(raw, 0)} · ${lev}×`;

  return (
    <section className="earn-card !p-4" aria-label="Long or short">
      {header}

      {isOpen && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {([[1, "Long ↑", "revenue higher"], [2, "Short ↓", "revenue lower"]] as const).map(([s, t, sub]) => (
              <button key={s} disabled={mySide !== 0 && mySide !== s} onClick={() => setSide(s)}
                className={`rounded-2xl px-3 py-2.5 text-left transition disabled:opacity-40 ${lockedSide === s ? (s === 1 ? "bg-earn text-white" : "bg-loss text-white") : "bg-panel-2 hover:bg-fg/5"}`}>
                <div className="font-bold">{t}</div>
                <div className={`text-xs ${lockedSide === s ? "text-white/80" : "text-mute"}`}>{sub}</div>
              </button>
            ))}
          </div>

          <div className="well mt-2 !p-3">
            <div className="flex items-center justify-between text-xs text-mute">
              <span>{mySide ? `Add to your ${mySide === 1 ? "long" : "short"}` : "Collateral (USDC)"}</span>
              {isConnected && <button className="num hover:text-fg" onClick={() => have > 0n && setAmount(formatUnits(have, 6))}>Balance {usd(have)} · <b className="text-base">Max</b></button>}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setAmount(e.target.value)} className="num min-w-0 flex-1 bg-transparent text-2xl font-bold outline-none focus-visible:outline-none" aria-label="USDC collateral" />
              {prefill > 0 && <button className="chip bg-earn/10 text-earn" onClick={() => setAmount(String(Math.floor(prefill * 100) / 100))}>Use fees ${prefill.toFixed(2)}</button>}
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1 rounded-full bg-white p-1 ring-1 ring-line">
              {LEVERAGES.map((l) => (
                <button key={l} onClick={() => setLev(l)} className={`rounded-full py-1.5 text-sm font-bold transition ${lev === l ? "bg-fg text-white" : "text-mute hover:text-fg"}`}>{l}×</button>
              ))}
            </div>
            {raw > 0n && (
              <div className="mt-2 flex justify-between text-xs text-mute num">
                <span>Exposure {usd(exposure, 0)}</span>
                <span className={lockedSide === SIDE.Long ? "text-earn" : "text-loss"}>
                  Revenue {lockedSide === SIDE.Long ? "+" : "−"}10% → {usd(exposure * 0.1, 0)}
                </span>
              </div>
            )}
            <div className="mt-1 text-[11px] text-mute">Max move counted: ±{CAP_BPS / 100}%. You can&apos;t lose more than your collateral.</div>
          </div>

          <button className="btn btn-primary mt-2 w-full" disabled={busy || (isConnected && !wrongChain && (raw <= 0n || raw > have))}
            onClick={() => (!isConnected ? window.dispatchEvent(new Event("h2e:connect")) : wrongChain ? switchChain({ chainId: KPI_CHAIN.id }) : send("open"))}>
            {cta}
          </button>
          {KPI_TESTNET && isConnected && !wrongChain && have < 10_000_000n && <button className="mt-2 w-full text-center text-sm font-semibold text-base" onClick={faucet} disabled={busy}>Get $1,000 free test USDC</button>}
        </>
      )}

      {mySide !== 0 && (
        <div className="mt-3 rounded-2xl bg-panel-2 px-4 py-3 text-sm num">
          <div className="flex justify-between"><span className="text-mute">Your {mySide === 1 ? "long" : "short"}</span><b>{usd(myCollateral)} · {Number(myNotional / (myCollateral || 1n))}×</b></div>
          <div className="flex justify-between"><span className="text-mute">Exposure</span><span>{usd(myNotional, 0)}</span></div>
          {isOpen && <button className="mt-2 w-full text-center text-sm font-semibold text-base" disabled={busy} onClick={() => (wrongChain ? switchChain({ chainId: KPI_CHAIN.id }) : send("cancel"))}>Cancel and get {usd(myCollateral)} back</button>}
          {waiting && <div className="mt-1 text-xs text-mute">Locked until the report.</div>}
          {resolved && (
            <>
              <div className="flex justify-between"><span className="text-mute">Result</span><b className={pnl >= 0n ? "text-earn" : "text-loss"}>{pnl >= 0n ? "+" : ""}{usd(pnl)}</b></div>
              {!claimed ? <button className="btn btn-primary mt-2 w-full" disabled={busy} onClick={() => (wrongChain ? switchChain({ chainId: KPI_CHAIN.id }) : send("claim"))}>{busy ? "Confirm…" : `Collect ${usd(myPayout)}`}</button> : <div className="mt-1 text-xs text-mute">Collected.</div>}
            </>
          )}
          {m.state === STATE.Void && (!claimed ? <button className="btn btn-primary mt-2 w-full" disabled={busy} onClick={() => send("claim")}>Get {usd(myCollateral)} back</button> : <div className="mt-1 text-xs text-mute">Refunded.</div>)}
        </div>
      )}
      <div className="mt-2 flex justify-between text-[11px] text-mute num"><span>Long exposure {usd(m.longNotional, 0)}</span><span>Short exposure {usd(m.shortNotional, 0)}</span></div>
      {err && <p className="mt-2 text-xs text-loss">{err}</p>}
    </section>
  );
}
