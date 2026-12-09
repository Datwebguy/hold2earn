"use client";

import { useEffect, useState } from "react";
import { useConnection, useSignMessage } from "wagmi";
import { viewMessage, type SavedView } from "@/lib/views";
import { compactMoney, daysUntil, getKpi, viewKey, type View } from "@/lib/kpi";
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

  if (!k) return null;

  const cur = k.currency ?? "USD";
  const days = daysUntil(k.reportDate);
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

  const shown: View | null = saved ? { side: saved.side, savedAt: saved.savedAt.slice(0, 10), consensus: saved.consensus, reportDate: saved.reportDate } : view;
  const shareText = shown ? `My call: ${k.name} revenue ${shown.side === "long" ? "beats" : "misses"} ${compactMoney(k.revAvg, cur)}. Earning fees on ${market.symbol.replace(/c$/, "")} meanwhile with Hold 2 Earn on @base` : "";
  const name = k.name;
  const status = saved?.result
    ? saved.result === "correct" ? "✓ Right" : "✗ Wrong"
    : reported ? "Reported" : `${days}d left`;

  return (
    <section className="earn-card !p-4" aria-label="Revenue view">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-bold">{name} revenue</div>
          <div className="text-sm text-mute num">vs {compactMoney(k.revAvg, cur)} expected · {status}</div>
        </div>
        {!on ? (
          <button className="btn btn-ghost shrink-0 border border-line !py-2 text-sm" onClick={() => toggle(true)}>{shown ? shown.side === "long" ? "Long ↑" : "Short ↓" : "Call it"}</button>
        ) : (
          <button className="shrink-0 rounded-full p-2 text-mute hover:bg-panel-2" onClick={() => toggle(false)} aria-label="Hide">✕</button>
        )}
      </div>

      {on && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button onClick={() => choose("long")} disabled={reported || busy || !!saved?.result} className={`rounded-2xl py-3 font-bold transition ${shown?.side === "long" ? "bg-earn text-white" : "bg-panel-2 text-fg hover:bg-earn/15"}`}>Beats ↑</button>
            <button onClick={() => choose("short")} disabled={reported || busy || !!saved?.result} className={`rounded-2xl py-3 font-bold transition ${shown?.side === "short" ? "bg-loss text-white" : "bg-panel-2 text-fg hover:bg-loss/15"}`}>Misses ↓</button>
          </div>
          {busy && <p className="mt-2 text-xs text-mute">Sign in your wallet (free).</p>}
          {err && <p className="mt-2 text-xs text-loss">{err}</p>}
          {saved?.result && saved.actual != null && (
            <p className={`mt-2 text-sm font-semibold num ${saved.result === "correct" ? "text-earn" : "text-loss"}`}>Reported {compactMoney(saved.actual, cur)}</p>
          )}
          <div className="mt-2 flex items-center justify-between text-xs text-mute">
            <span>{shown ? (saved ? "Saved to your wallet" : "Saved on this device") : "No money at stake"}</span>
            {shown && <a className="font-semibold text-base" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}`}>Share</a>}
          </div>
        </>
      )}
    </section>
  );
}
