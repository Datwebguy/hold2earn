"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Logo } from "@/components/Brand";
import { Builder } from "@/components/Builder";
import { KpiView } from "@/components/KpiView";
import { MarketList } from "@/components/MarketList";
import { Positions } from "@/components/Positions";
import { WalletButton } from "@/components/WalletButton";
import type { Market } from "@/lib/types";

type Tab = "earn" | "positions" | "view";
const TABS: [Tab, string][] = [
  ["earn", "Earn"],
  ["positions", "Positions"],
  ["view", "Your view"],
];

export default function AppPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["markets"],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Market[]> => {
      const r = await fetch("/api/markets");
      if (!r.ok) throw new Error("Could not load stocks");
      return (await r.json()).markets;
    },
  });
  const [picked, setPicked] = useState<string | undefined>();
  const [tab, setTab] = useState<Tab>("earn");
  const markets = data ?? [];
  const selected = markets.find((m) => m.address === picked) ?? markets[0];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24">
      <div className="pt-4">
        <nav className="navbar" aria-label="App">
          <Logo />
          <div className="hidden items-center gap-1 md:flex">
            {TABS.map(([id, label]) => (
              <button key={id} className="tab" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <WalletButton />
        </nav>
        <div className="mt-3 flex justify-center gap-1 md:hidden">
          {TABS.map(([id, label]) => (
            <button key={id} className="tab" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <header className="fade-in mb-8 mt-10">
        <div className="text-xs font-extrabold tracking-[0.16em] text-base uppercase">{tab === "earn" ? "Earn" : tab === "positions" ? "Positions" : "Your view"}</div>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">
          {tab === "earn" && <>Put a stock <span className="highlight">to work</span></>}
          {tab === "positions" && <>Your <span className="highlight">earnings</span></>}
          {tab === "view" && <>Call the <span className="highlight">quarter</span></>}
        </h1>
      </header>

      {error && <div className="card mb-4 p-4 text-sm text-loss">Could not load stocks. Refresh in a moment.</div>}

      {tab === "earn" && (
        <div key="earn" className="fade-in grid gap-6 lg:grid-cols-[340px_1fr]">
          <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            {isLoading ? <div className="card p-6 text-sm text-mute">Loading stocks…</div> : <MarketList markets={markets} selected={selected?.address} onSelect={(m) => setPicked(m.address)} />}
          </div>
          <div className="min-w-0">{selected && <Builder key={selected.address} market={selected} />}</div>
        </div>
      )}

      {tab === "positions" && (
        <div key="positions" className="fade-in">
          <Positions markets={markets} onStart={() => setTab("earn")} />
        </div>
      )}

      {tab === "view" && (
        <div key="view" className="fade-in grid gap-6 lg:grid-cols-[340px_1fr]">
          <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            {isLoading ? <div className="card p-6 text-sm text-mute">Loading stocks…</div> : <MarketList markets={markets} selected={selected?.address} onSelect={(m) => setPicked(m.address)} />}
          </div>
          <div className="min-w-0">{selected && <KpiView key={`kpi-${selected.address}`} market={selected} />}</div>
        </div>
      )}

      <footer className="mt-16 border-t border-line pt-6 text-xs leading-relaxed text-mute">
        Not available in the US or sanctioned regions. Tokenized stocks are issued by Coinbase and carry no ownership or voting rights. Not investment advice. Earning fees can lose value compared with holding.
      </footer>
    </div>
  );
}
