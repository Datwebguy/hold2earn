"use client";

import { useEffect, useState } from "react";
import { useConnection, useSignMessage } from "wagmi";
import { viewMessage, type SavedView } from "@/lib/views";
import { compactMoney, daysUntil, getKpi, growthPct, KPI_OBSERVED_AT, viewKey, type View } from "@/lib/kpi";
import type { Market } from "@/lib/types";

/**
 * Second half of the product (spec: "simple long/short on one displayed company metric", offchain-first,
 * must not complicate the core flow). One KPI: quarterly revenue vs analyst consensus. Nothing is staked.
 * Opt-in: off by default, the income flow is identical either way.
 */
export function KpiView({ market }: { market: Market }) {
  const k = getKpi(market.symbol);
  const [view, setView] = useState<View | null>(null);
  const [on, setOn] = useState(false);
  const { address } = useConnection();
  const { signMessageAsync } = useSignMessage();
  const [saved, setSaved] = useState<SavedView | null>(null);
  const [cloud, setCloud] = useState(true); // false when the server has no storage: fall back to this device
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Load this wallet's saved pick for this stock and quarter (works on any device).
  useEffect(() => {
    setSaved(null);
    if (!address || !k) return;
    let live = true;
    fetch(`/api/views?wallet=${address}`)
      .then(async (r) => {
        if (r.status === 503) return live && setCloud(false);
        const j = (await r.json()) as { views?: SavedView[] };
        const v = j.views?.find((x) => x.symbol === market.symbol && x.quarterEnd === k.quarterEnd) ?? null;
        if (live) setSaved(v);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [address, market.symbol, k]);

  useEffect(() => {
    try {
      setOn(localStorage.getItem("h2e:view-on") === "1");
    } catch {}
  }, []);

  function toggle(next: boolean) {
    setOn(next);
    try {
      localStorage.setItem("h2e:view-on", next ? "1" : "0");
    } catch {}
  }

  useEffect(() => {
    if (!k) return;
    try {
      const s = localStorage.getItem(viewKey(market.symbol, k));
      setView(s ? (JSON.parse(s) as View) : null);
    } catch {
      setView(null);
    }
  }, [market.symbol, k]);

  if (!k) {
    return (
      <section className="card p-5">
        <h3 className="text-sm font-semibold tracking-wide text-mute uppercase">Your view on {market.symbol} revenue</h3>
        <p className="mt-2 text-sm text-mute">No verified consensus data for {market.symbol} yet, so no view is offered. Earning on your {market.symbol} works without it.</p>
      </section>
    );
  }

  const cur = k.currency ?? "USD";
  const days = daysUntil(k.reportDate);
  const g = growthPct(k);
  const reported = days < 0;

  async function choose(side: View["side"]) {
    setErr("");
    if (address && cloud) {
      try {
        setBusy(true);
        const time = new Date().toISOString();
        const signature = await signMessageAsync({ message: viewMessage({ wallet: address, symbol: market.symbol, quarterEnd: k!.quarterEnd, side, time }) });
        const r = await fetch("/api/views", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: address, symbol: market.symbol, side, time, signature }) });
        if (r.status === 503) setCloud(false);
        else {
          const j = (await r.json()) as { view?: SavedView; error?: string };
          if (!r.ok || !j.view) return setErr(j.error ?? "Could not save. Try again.");
          setSaved(j.view);
          return;
        }
      } catch {
        return setErr("Signature cancelled.");
      } finally {
        setBusy(false);
      }
    }
    const v: View = { side, savedAt: new Date().toISOString().slice(0, 10), consensus: k!.revAvg, reportDate: k!.reportDate };
    setView(v);
    try {
      localStorage.setItem(viewKey(market.symbol, k!), JSON.stringify(v));
    } catch {}
  }
  function clear() {
    setView(null);
    try {
      localStorage.removeItem(viewKey(market.symbol, k!));
    } catch {}
  }

  if (!on) {
    return (
      <section className="card flex flex-wrap items-center justify-between gap-3 p-5" aria-label="Revenue view">
        <div>
          <h3 className="text-sm font-semibold tracking-wide text-mute uppercase">Your view on {k.name} revenue</h3>
          <p className="mt-1 text-sm">
            Earning on your {market.symbol} above. Also call whether {k.name}&apos;s quarterly revenue beats or misses analysts{view ? ` · your view: ${view.side.toUpperCase()}` : ""}.
          </p>
        </div>
        <button className="btn border border-line text-fg hover:bg-panel-2" onClick={() => toggle(true)}>Add a view</button>
      </section>
    );
  }

  const shown: View | null = saved ? { side: saved.side, savedAt: saved.savedAt.slice(0, 10), consensus: saved.consensus, reportDate: saved.reportDate } : view;
  const shareText = shown
    ? `My view on ${k.name}'s quarterly revenue: ${shown!.side.toUpperCase()} (${shown!.side === "long" ? "beats" : "misses"} ${compactMoney(k.revAvg, cur)} consensus). Earning fees on $${market.symbol} meanwhile with Hold 2 Earn on @base`
    : "";

  return (
    <section className="card p-5" aria-label="Revenue view">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold tracking-wide text-mute uppercase">Your view on {k.name} revenue</h3>
          <p className="mt-1 text-sm">
            Earning on your {market.symbol} above. Will {k.name}&apos;s quarterly <b>revenue</b> beat or miss analyst consensus?
          </p>
        </div>
        <button className="text-xs text-mute underline" onClick={() => toggle(false)}>Turn off</button>
        <span className={`rounded-full px-2.5 py-0.5 text-xs ${reported ? "bg-warn/15 text-warn" : "bg-base/15 text-base-soft"}`}>
          {reported ? "Reported — data outdated" : days === 0 ? "Reports today" : `Reports in ${days}d`}
        </span>
      </div>

      <dl className="mt-4 grid gap-4 text-sm num sm:grid-cols-3">
        <div>
          <dt className="text-xs text-mute">Consensus revenue</dt>
          <dd className="text-lg font-semibold">{compactMoney(k.revAvg, cur)}</dd>
          <dd className="text-xs text-mute">
            range {compactMoney(k.revLow, cur)} – {compactMoney(k.revHigh, cur)} · {k.analysts} analysts
            {g !== null && <> · {g >= 0 ? "+" : ""}{g.toFixed(0)}% vs year ago</>}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-mute">Report date</dt>
          <dd className="text-lg font-semibold">{k.reportDate}</dd>
          <dd className="text-xs text-mute">
            {k.confirmed ? "confirmed" : "estimated"} · quarter ending {k.quarterEnd}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-mute">EPS vs consensus, recent quarters</dt>
          <dd className="flex gap-1 text-lg font-semibold" aria-label={k.epsBeats.map((b) => (b ? "beat" : "miss")).join(", ")}>
            {k.epsBeats.map((b, i) => (
              <span key={i} className={b ? "text-earn" : "text-loss"}>{b ? "▲" : "▼"}</span>
            ))}
          </dd>
          <dd className="text-xs text-mute">▲ beat · ▼ miss (oldest → newest)</dd>
        </div>
      </dl>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button onClick={() => choose("long")} disabled={reported || busy || !!saved?.result} className={`btn border ${shown?.side === "long" ? "border-earn bg-earn/15 text-earn" : "border-line text-fg hover:bg-panel-2"}`}>
          Long · beats consensus
        </button>
        <button onClick={() => choose("short")} disabled={reported || busy || !!saved?.result} className={`btn border ${shown?.side === "short" ? "border-loss bg-loss/15 text-loss" : "border-line text-fg hover:bg-panel-2"}`}>
          Short · misses consensus
        </button>
      </div>

      {busy && <p className="mt-3 text-sm text-mute">Confirm in your wallet. It&apos;s a free signature, no gas, no money.</p>}
      {err && <p className="mt-3 text-sm text-loss">{err}</p>}
      {saved?.result && saved.actual != null && (
        <div className={`mt-3 rounded-2xl px-4 py-3 text-sm ${saved.result === "correct" ? "bg-earn/12 text-earn" : "bg-loss/12 text-loss"}`}>
          <b>{saved.result === "correct" ? "You were right." : "Not this time."}</b>{" "}
          {k.name} reported {compactMoney(saved.actual, cur)} vs {compactMoney(saved.consensus, cur)} expected. You said {saved.side.toUpperCase()}.
        </div>
      )}
      {shown && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>
            Your view: <b className={shown.side === "long" ? "text-earn" : "text-loss"}>{shown.side.toUpperCase()}</b> vs {compactMoney(shown.consensus, cur)}, saved {shown.savedAt}
            {saved ? " to your wallet" : " on this device"}{saved && !saved.result && reported ? " · checking result" : ""}.
          </span>
          <a className="underline" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}`}>Share on X</a>
          {!saved && <button className="text-mute underline" onClick={clear}>Clear</button>}
        </div>
      )}

      <p className="mt-3 text-[11px] leading-snug text-mute">
        {address && cloud ? "Your view is saved to your wallet with a free signature and marked right or wrong when the company reports." : "Connect a wallet to keep your view on any device and see if you were right."} <b>No money is staked and it is not a market or a trade</b>; it never touches your income position above. Consensus is a snapshot from {KPI_OBSERVED_AT} (Yahoo Finance) and moves as analysts update. For leveraged company-KPI markets, see{" "}
        <a className="underline" target="_blank" rel="noreferrer" href="https://x.com/proto_xyz">Proto</a> (Solana, beta; not affiliated).
      </p>
    </section>
  );
}
