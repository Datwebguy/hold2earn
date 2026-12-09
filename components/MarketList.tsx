"use client";

import type { Market } from "@/lib/types";

export function MarketList({ markets, selected, onSelect }: { markets: Market[]; selected?: string; onSelect: (m: Market) => void }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold tracking-wide text-mute uppercase">Choose a stock</h2>
        <span className="text-xs text-mute">{markets.length} stocks</span>
      </div>
      <ul className="no-scrollbar flex gap-3 overflow-x-auto p-3 snap-x scroll-px-3 lg:block lg:max-h-[620px] lg:space-y-1 lg:overflow-y-auto">
        {markets.map((m) => {
          const fees24 = m.volume24hUsd * (m.feePips / 1e6);
          const yieldPct = m.tvlUsd > 0 ? (fees24 / m.tvlUsd) * 100 : 0;
          const active = selected === m.address;
          return (
            <li key={m.address} className="min-w-[210px] snap-start lg:min-w-0">
              <button
                onClick={() => onSelect(m)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-all hover:bg-panel-2 ${active ? "bg-base/8 ring-2 ring-inset ring-base" : ""}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.icon ? <img src={m.icon} alt="" className="h-10 w-10 rounded-full bg-white object-contain p-1 ring-1 ring-line" /> : <div className="h-9 w-9 rounded-full bg-panel-2" />}
                  <div className="min-w-0">
                    <div className="font-semibold">{m.symbol}</div>
                    <div className="truncate text-xs text-mute">{m.name.replace(/ (Corporation|Corp\.?|Inc\.?|Holdings?|Ltd\.?)$/i, "")}</div>
                    <span className="chip mt-1 bg-earn/10 text-[11px] font-bold text-earn num" title="Fees paid to the pool in the last 24 hours, as a share of the money in it">{yieldPct.toFixed(2)}% fees/day</span>
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      
    </div>
  );
}
