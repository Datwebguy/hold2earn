"use client";

import type { Market } from "@/lib/types";
import { compactUsd, usd } from "@/lib/format";

export function MarketList({ markets, selected, onSelect }: { markets: Market[]; selected?: string; onSelect: (m: Market) => void }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold tracking-wide text-mute uppercase">Pick a stock</h2>
        <span className="text-xs text-mute">{markets.length} live pools</span>
      </div>
      <ul className="max-h-[560px] overflow-y-auto">
        {markets.map((m) => {
          const fees24 = m.volume24hUsd * (m.feePips / 1e6);
          const yieldPct = m.tvlUsd > 0 ? (fees24 / m.tvlUsd) * 100 : 0;
          const active = selected === m.address;
          return (
            <li key={m.address}>
              <button
                onClick={() => onSelect(m)}
                className={`flex w-full items-center justify-between gap-3 border-b border-line/60 px-4 py-3 text-left transition-colors hover:bg-panel-2 ${active ? "bg-panel-2 ring-1 ring-inset ring-base" : ""}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.icon ? <img src={m.icon} alt="" className="h-8 w-8 rounded-full bg-panel-2" /> : <div className="h-8 w-8 rounded-full bg-panel-2" />}
                  <div className="min-w-0">
                    <div className="font-semibold">{m.symbol}</div>
                    <div className="truncate text-xs text-mute">{m.name}</div>
                  </div>
                </div>
                <div className="text-right text-sm num">
                  <div>{usd(m.priceUsd)}</div>
                  <div className="text-xs text-mute">
                    {compactUsd(m.volume24hUsd)} vol · <span className="text-earn">{yieldPct.toFixed(2)}%/d fees</span>
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="px-4 py-3 text-[11px] leading-snug text-mute">
        “%/d fees” = last-24h pool fees ÷ pool liquidity. It is what the whole pool earned, not what your range will earn. Price is per token; see share-equivalents in the terms.
      </p>
    </div>
  );
}
