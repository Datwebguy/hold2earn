"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PRESETS } from "@/lib/clmath";
import { buildTerms } from "@/lib/economics";
import type { Market } from "@/lib/types";

const BALANCED = PRESETS.find((p) => p.id === "balanced")!;

/** Same number the deposit card shows: fees/day for $1,000 in the Balanced range, from what the pool paid in the last 24h. */
const feesPerDay = (m: Market) => {
  const t = buildTerms(m, 1000 / m.priceUsd, BALANCED.lowerPct, BALANCED.upperPct);
  return t && Number.isFinite(t.feesPerDayInRangePct) ? t.feesPerDayInRangePct : -1;
};
export const cleanName = (n: string) => n.replace(/,? (Corporation|Corp\.?|Inc\.?|Holdings?|Ltd\.?|plc)$/i, "");

export function StockIcon({ m, size = 28 }: { m: Market; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return m.icon ? <img src={m.icon} alt="" width={size} height={size} className="shrink-0 rounded-full bg-white object-contain ring-1 ring-line" style={{ width: size, height: size }} /> : <span className="shrink-0 rounded-full bg-panel-2" style={{ width: size, height: size }} />;
}

/** Token-selector pattern: a pill on the card, a searchable sheet on tap. */
export function StockPicker({ markets, value, onChange }: { markets: Market[]; value?: Market; onChange: (m: Market) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [open]);
  const list = markets.filter((m) => (m.symbol + m.name).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => feesPerDay(b) - feesPerDay(a));

  return (
    <>
      <button onClick={() => setOpen(true)} className="flex shrink-0 items-center gap-2 rounded-full bg-white py-1.5 pr-3 pl-1.5 font-bold shadow-[0_4px_16px_rgba(20,30,90,.1)] ring-1 ring-line transition hover:ring-base">
        {value ? <StockIcon m={value} /> : <span className="h-7 w-7 rounded-full bg-panel-2" />}
        <span>{value ? value.symbol.replace(/c$/, "") : "Select"}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0a1240]/40 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)} role="dialog" aria-modal aria-label="Choose a stock">
          <div className="sheet-in flex max-h-[82vh] w-full flex-col rounded-t-[28px] bg-white p-4 shadow-2xl sm:max-w-md sm:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Choose a stock</h2>
              <button onClick={() => setOpen(false)} className="rounded-full p-2 text-mute hover:bg-panel-2" aria-label="Close">✕</button>
            </div>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or ticker" className="mb-2 w-full rounded-2xl bg-panel-2 px-4 py-3 outline-none focus:ring-2 focus:ring-base" />
            <ul className="-mx-2 overflow-y-auto">
              {list.map((m) => (
                <li key={m.address}>
                  <button onClick={() => { onChange(m); setOpen(false); setQ(""); }} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-panel-2 ${value?.address === m.address ? "bg-base/8" : ""}`}>
                    <StockIcon m={m} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{m.symbol.replace(/c$/, "")}</span>
                      <span className="block truncate text-xs text-mute">{cleanName(m.name)}</span>
                    </span>
                    <span className="text-right num">
                      <span className="block text-sm font-bold text-earn">{feesPerDay(m) >= 0 ? `${feesPerDay(m).toFixed(2)}%` : "—"}</span>
                      <span className="block text-[11px] text-mute">fees / day</span>
                    </span>
                  </button>
                </li>
              ))}
              {!list.length && <li className="px-3 py-6 text-center text-sm text-mute">No stock found</li>}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
