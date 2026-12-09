"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useConnection, usePublicClient, useReadContract, useReadContracts, useWriteContract } from "wagmi";
import { Logo } from "@/components/Brand";
import { WalletButton } from "@/components/WalletButton";
import { compactMoney, getKpi } from "@/lib/kpi";
import { CAP_BPS, kpiAbi as rcAbi, KPI_ADDRESS as RC_ADDRESS, KPI_CHAIN, STATE } from "@/lib/kpiMarket";
import { canCall } from "@/lib/views";
import raw from "@/data/kpi.json";

/** Owner page: create a market per stock, then post the reported revenue after each company reports. */
export default function Admin() {
  const { address } = useConnection();
  const pc = usePublicClient({ chainId: KPI_CHAIN.id });
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const resolver = useReadContract({ chainId: KPI_CHAIN.id, address: RC_ADDRESS, abi: rcAbi, functionName: "resolver", query: { enabled: !!RC_ADDRESS } });
  const count = useReadContract({ chainId: KPI_CHAIN.id, address: RC_ADDRESS, abi: rcAbi, functionName: "marketCount", query: { enabled: !!RC_ADDRESS } });
  const list = useReadContracts({
    allowFailure: false,
    contracts: Array.from({ length: Number(count.data ?? 0n) }, (_, id) => ({ chainId: KPI_CHAIN.id, address: RC_ADDRESS!, abi: rcAbi, functionName: "getMarket", args: [BigInt(id)] }) as const),
    query: { enabled: !!RC_ADDRESS && !!count.data },
  });
  const markets = (list.data ?? []) as any[];
  const isOwner = !!address && resolver.data?.toLowerCase() === address.toLowerCase();
  const missing = Object.keys(raw.stocks).filter((s) => canCall(s) && !markets.some((m) => m.symbol === s));

  async function createAll() {
    setBusy(true); setMsg("");
    try {
      for (const s of missing) {
        const k = getKpi(s)!;
        setMsg(`Creating ${s}…`);
        const close = Math.floor(Date.parse(k.reportDate + "T00:00:00Z") / 1000);
        const h = await writeContractAsync({ address: RC_ADDRESS!, abi: rcAbi, functionName: "createMarket", args: [s, BigInt(close), BigInt(Math.round(k.revAvg)), CAP_BPS], chainId: KPI_CHAIN.id });
        await pc!.waitForTransactionReceipt({ hash: h });
      }
      setMsg("All markets created."); qc.invalidateQueries();
    } catch (e: any) { setMsg(e?.shortMessage || e?.message || "Failed"); } finally { setBusy(false); }
  }

  async function post(id: number, symbol: string) {
    setBusy(true); setMsg("");
    try {
      const r = await (await fetch(`/api/actual?symbol=${symbol}`)).json();
      if (!r.actual) return setMsg(`${symbol}: no filing found yet for the quarter ending ${r.quarterEnd}.`);
      if (!confirm(`${symbol} reported ${compactMoney(r.actual)}. Post this result onchain?`)) return;
      const h = await writeContractAsync({ address: RC_ADDRESS!, abi: rcAbi, functionName: "resolve", args: [BigInt(id), BigInt(Math.round(r.actual))], chainId: KPI_CHAIN.id });
      await pc!.waitForTransactionReceipt({ hash: h });
      setMsg(`${symbol} resolved.`); qc.invalidateQueries();
    } catch (e: any) { setMsg(e?.shortMessage || e?.message || "Failed"); } finally { setBusy(false); }
  }

  const now = Math.floor(Date.now() / 1000);
  return (
    <div className="mx-auto max-w-2xl px-4 pb-20">
      <nav className="navbar mt-3"><Logo /><WalletButton /></nav>
      <h1 className="mt-8 text-2xl font-bold">Owner</h1>
      {!RC_ADDRESS ? <p className="mt-3 text-mute">Contract address not set (NEXT_PUBLIC_KPI_MARKET).</p>
        : !address ? <p className="mt-3 text-mute">Connect the owner wallet.</p>
        : !isOwner ? <p className="mt-3 text-loss">This wallet is not the owner.</p> : (
        <>
          {missing.length > 0 && <button className="btn btn-primary mt-4" disabled={busy} onClick={createAll}>Create {missing.length} markets</button>}
          <ul className="mt-4 space-y-2">
            {markets.map((m, id) => (
              <li key={id} className="card flex items-center justify-between gap-3 p-4">
                <div><b>{m.symbol}</b> <span className="text-sm text-mute">vs {compactMoney(Number(m.entry))} · closes {new Date(Number(m.closeTime) * 1000).toISOString().slice(0, 10)}</span></div>
                {m.state === STATE.Open && now >= Number(m.closeTime)
                  ? <button className="btn btn-primary !py-2 text-sm" disabled={busy} onClick={() => post(id, m.symbol)}>Post result</button>
                  : <span className="text-sm text-mute">{["Open", "Resolved", "Void"][m.state]}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {msg && <p className="mt-4 text-sm">{msg}</p>}
    </div>
  );
}
