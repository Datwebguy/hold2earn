"use client";

import type { Market } from "@/lib/types";
import { usd } from "@/lib/format";

export function MarketList({ markets, selected, onSelect }: { markets: Market[]; selected?: string; onSelect: (m: Market) => void }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold tracking-wide text-mute uppercase">Choose a stock</h2>
        <span className="text-xs text-mute">{markets.length} stocks</span>
      </div>
      <ul className="flex gap-2 overflow-x-auto p-2 snap-x lg:block lg:max-h-[620px] lg:space-y-1 lg:overflow-y-auto">
        {markets.map((m) => {
          const fees24 = m.volume24hUsd * (m.feePips / 1e6);
          const yieldPct = m.tvlUsd > 0 ? (fees24 / m.tvlUsd) * 100 : 0;
          const active = selected === m.address;
          return (
            <li key={m.address} className="min-w-[250px] snap-start lg:min-w-0">
              <button
                onClick={() => onSelect(m)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left transition-all hover:bg-panel-2 ${active ? "bg-base/8 ring-2 ring-base" : ""}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.icon ? <img src={m.icon} alt="" className="h-9 w-9 rounded-full bg-panel-2" /> : <div className="h-9 w-9 rounded-full bg-panel-2" />}
                  <div className="min-w-0">
                    <div className="font-semibold">{m.symbol}</div>
                    <div className="max-w-[130px] truncate text-xs text-mute">{m.name}</div>
                  </div>
                </div>
                <div className="flex flex-col items-end text-sm font-bold num">
                  <div>{usd(m.priceUsd)}</div>
                  <span className="chip mt-0.5 bg-earn/10 text-earn">{yieldPct.toFixed(2)}% today</span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      
    </div>
  );
}
