"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/Brand";
import { Builder } from "@/components/Builder";
import { KpiView } from "@/components/KpiView";
import { Positions } from "@/components/Positions";
import { StockPicker } from "@/components/StockPicker";
import { WalletButton } from "@/components/WalletButton";
import type { Market } from "@/lib/types";

type Tab = "earn" | "positions";
const connect = () => window.dispatchEvent(new Event("h2e:connect"));

export function AppShell() {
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
  const [prefill, setPrefill] = useState(0);
  const markets = data ?? [];
  const selected = markets.find((m) => m.address === picked) ?? markets.find((m) => m.symbol === "NVDAc") ?? markets[0];

  return (
    <div className="mx-auto max-w-6xl px-3 pb-20 sm:px-4">
      <div className="pt-3">
        <nav className="navbar !gap-2 !py-2" aria-label="App">
          <Logo />
          <div className="flex items-center gap-1">
            {(["earn", "positions"] as Tab[]).map((id) => (
              <button key={id} className="tab !px-3 capitalize max-sm:hidden" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{id}</button>
            ))}
            <Link href="/learn" className="tab !px-3 max-md:hidden">How it works</Link>
            <WalletButton />
          </div>
        </nav>
      </div>

      <main className="mx-auto mt-6 w-full max-w-[480px] sm:mt-10">
        <div className="mb-3 flex gap-1 sm:hidden">
          {(["earn", "positions"] as Tab[]).map((id) => (
            <button key={id} className="tab capitalize" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{id}</button>
          ))}
        </div>

        {error && <div className="card mb-3 p-4 text-sm text-loss">Could not load stocks. Refresh in a moment.</div>}

        {tab === "earn" && (
          <div key="earn" className="fade-in space-y-3">
            {isLoading || !selected ? (
              <div className="earn-card h-[480px] animate-pulse" />
            ) : (
              <>
                <Builder
                  key={selected.address}
                  market={selected}
                  onConnect={connect}
                  picker={<StockPicker markets={markets} value={selected} onChange={(m) => setPicked(m.address)} />}
                />
                <KpiView key={`kpi-${selected.address}-${prefill}`} market={selected} prefill={prefill} />
              </>
            )}
          </div>
        )}

        {tab === "positions" && (
          <div key="positions" className="fade-in">
            <Positions
              markets={markets}
              onStart={() => setTab("earn")}
              onCall={(symbol, usdcFees) => {
                const m = markets.find((x) => x.symbol === symbol);
                if (m) setPicked(m.address);
                setPrefill(usdcFees);
                setTab("earn");
              }}
            />
          </div>
        )}

        <p className="mt-8 px-2 text-center text-[11px] leading-relaxed text-mute">
          Not for US users · Not investment advice · <Link href="/learn" className="underline">How it works</Link>
        </p>
      </main>
    </div>
  );
}
