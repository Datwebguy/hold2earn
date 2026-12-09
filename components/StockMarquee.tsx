"use client";

import { useQuery } from "@tanstack/react-query";
import type { Market } from "@/lib/types";

export function StockMarquee() {
  const { data } = useQuery({
    queryKey: ["markets"],
    queryFn: async (): Promise<Market[]> => (await (await fetch("/api/markets")).json()).markets,
  });
  const items = (data ?? []).filter((m) => m.icon);
  if (!items.length) return <div className="h-[76px]" />;
  const row = [...items, ...items];
  return (
    <div className="marquee relative overflow-hidden py-2" aria-label="Stocks you can earn on">
      <div className="marquee__track flex w-max gap-3">
        {row.map((m, i) => (
          <div key={i} className="flex items-center gap-3 rounded-full border border-[var(--lp-line)] bg-white py-2 pl-2 pr-5 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.icon} alt="" width={40} height={40} className="h-10 w-10 rounded-full bg-[#f1f4fc] object-contain" />
            <div className="leading-tight">
              <div className="font-display font-bold">{m.symbol.replace(/c$/, "")}</div>
              <div className="max-w-[140px] truncate text-xs text-[var(--lp-mute)]">{m.name}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
