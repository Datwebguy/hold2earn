"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Builder } from "@/components/Builder";
import { KpiView } from "@/components/KpiView";
import { MarketList } from "@/components/MarketList";
import { Positions } from "@/components/Positions";
import { WalletButton } from "@/components/WalletButton";
import { compactUsd, usd } from "@/lib/format";
import type { Market } from "@/lib/types";

export default function Home() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["markets"],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Market[]> => {
      const r = await fetch("/api/markets");
      if (!r.ok) throw new Error("Could not load markets");
      return (await r.json()).markets;
    },
  });
  const [picked, setPicked] = useState<string | undefined>();
  const markets = data ?? [];
  const selected = markets.find((m) => m.address === picked) ?? markets[0];
  const vol = markets.reduce((s, m) => s + m.volume24hUsd, 0);
  const feesToday = markets.reduce((s, m) => s + m.volume24hUsd * (m.feePips / 1e6), 0);
  // Observed, not projected: what each pool actually paid liquidity providers in the last 24h, per $1,000 of pool liquidity.
  const ranked = markets
    .filter((m) => m.tvlUsd >= 100_000)
    .map((m) => ({ symbol: m.symbol, perThousand: (m.volume24hUsd * (m.feePips / 1e6) / m.tvlUsd) * 1000 }))
    .sort((a, b) => b.perThousand - a.perThousand);
  const top = ranked[0];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24">
      <header className="flex items-center justify-between py-5">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-base text-lg font-black">H</div>
          <div>
            <div className="text-lg leading-none font-bold">Hold 2 Earn</div>
            <div className="text-[11px] text-mute">Tokenized stocks on Base · mainnet</div>
          </div>
        </div>
        <WalletButton />
      </header>

      <section className="mb-10 mt-4">
        <h1 className="max-w-3xl text-4xl leading-tight font-extrabold tracking-tight md:text-5xl">
          Earn fees on the stocks you already hold. <span className="text-base-soft">Keep holding them.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-mute">
          Deposit a tokenized stock on Base. It earns trading fees while the price moves through your range. Close any time and get your stock and fees back.
        </p>
        {top && (
          <a href="#start" className="mt-6 inline-flex items-center gap-3 rounded-2xl border border-line bg-panel px-5 py-3 text-left transition-colors hover:bg-panel-2">
            <div>
              <div className="text-xs text-mute">Highest fees paid, last 24h · {top.symbol} pool</div>
              <div className="text-2xl font-bold num text-earn">{usd(top.perThousand)} <span className="text-sm font-medium text-mute">paid per $1,000 of liquidity</span></div>
            </div>
            <span className="btn btn-primary">Start earning ↓</span>
          </a>
        )}
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            ["1", "Deposit a stock", "Pick any Base tokenized stock with a live pool. Choose a range above today’s price."],
            ["2", "It earns fees", "While price trades through your range, traders pay fees to your position. Fees are shown, not promised."],
            ["3", "Close any time", "Get your stock and fees back in one click. No lock-up, no custody, no liquidation."],
          ].map(([n, t, d]) => (
            <li key={n} className="card p-4">
              <div className="mb-2 grid h-7 w-7 place-items-center rounded-full bg-base text-sm font-bold">{n}</div>
              <div className="font-semibold">{t}</div>
              <div className="mt-1 text-sm text-mute">{d}</div>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-6 text-sm num">
          <div><div className="text-2xl font-bold">{markets.length || "—"}</div><div className="text-xs text-mute">stocks with live pools</div></div>
          <div><div className="text-2xl font-bold">{vol ? compactUsd(vol) : "—"}</div><div className="text-xs text-mute">24h pool volume</div></div>
          <div><div className="text-2xl font-bold">{feesToday ? compactUsd(feesToday) : "—"}</div><div className="text-xs text-mute">fees paid to liquidity in 24h</div></div>
        </div>
      </section>
      <div id="start" />

      {error && <div className="card mb-4 p-4 text-sm text-loss">Could not load live markets. Refresh in a moment.</div>}

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <div className="lg:sticky lg:top-4 lg:self-start">
          {isLoading ? <div className="card p-6 text-sm text-mute">Finding live stock pools on Base…</div> : <MarketList markets={markets} selected={selected?.address} onSelect={(m) => setPicked(m.address)} />}
        </div>
        <div className="space-y-6">
          {selected && <Builder key={selected.address} market={selected} />}
          {selected && <KpiView key={`kpi-${selected.address}`} market={selected} />}
          <Positions markets={markets} />
        </div>
      </div>

      <footer className="mt-12 space-y-2 border-t border-line pt-6 text-xs leading-relaxed text-mute">
        <p>
          Hold 2 Earn is an interface to Aerodrome Slipstream concentrated-liquidity pools on Base. Coinbase tokenized stocks are issued by Coinbase and are available only to eligible persons outside the United States; this app is not available to US users. Holding tokenized stocks does not confer ownership of, or voting rights in, the underlying company.
        </p>
        <p>Nothing here is investment, legal or tax advice or an offer or solicitation. Liquidity provision can lose value versus holding. You are responsible for your own compliance and for verifying every transaction before you sign it. Not affiliated with, endorsed by, or partnered with Base, Coinbase, Aerodrome or any issuer.</p>
      </footer>
    </div>
  );
}
