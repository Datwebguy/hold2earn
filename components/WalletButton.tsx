"use client";

import { useEffect, useState } from "react";
import { useConnect, useConnection, useDisconnect, useSwitchChain } from "wagmi";
import { base } from "wagmi/chains";
import { short } from "@/lib/format";

export function WalletButton() {
  const { address, isConnected, chainId } = useConnection();
  const { connect, connectors, isPending, error, reset } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const o = () => setOpen(true);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("h2e:connect", o);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("h2e:connect", o);
      window.removeEventListener("keydown", esc);
    };
  }, []);

  const label = (c: { id: string; name: string }) =>
    c.id === "coinbaseWalletSDK" ? { title: "Coinbase", sub: "Passkey, no app needed" }
    : c.id === "walletConnect" ? { title: "Phone wallet", sub: "MetaMask, Rainbow, Trust…" }
    : { title: "Browser wallet", sub: "Already installed here" };
  const order = ["coinbaseWalletSDK", "injected", "walletConnect"];
  // hide "Browser wallet" when the browser has none (avoids a dead button on phones)
  const options = connectors
    .filter((c) => c.id !== "injected" || (typeof window !== "undefined" && !!(window as any).ethereum))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    .map((c) => ({ c, ...label(c) }));

  if (isConnected && address) {
    const wrong = chainId !== base.id;
    return (
      <div className="flex items-center gap-2">
        {wrong && (
          <button className="btn btn-primary !py-2 text-sm" onClick={() => switchChain({ chainId: base.id })}>
            Switch to Base
          </button>
        )}
        <button className="btn btn-ghost !py-2 text-sm num" onClick={() => disconnect()} title="Disconnect">
          {short(address)}
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <button className="btn btn-primary !py-2 text-sm" onClick={() => { reset(); setOpen((o) => !o); }} disabled={isPending}>
        {isPending ? "Connecting…" : "Connect"}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="card absolute right-0 z-50 mt-2 w-64 p-2 shadow-2xl">
            {options.map((o) => (
              <button
                key={o.c.uid}
                className="flex w-full flex-col rounded-xl px-3 py-2.5 text-left hover:bg-panel-2"
                onClick={() => {
                  connect({ connector: o.c });
                  setOpen(false);
                }}
              >
                <span className="text-sm font-bold">{o.title}</span>
                <span className="text-xs text-mute">{o.sub}</span>
              </button>
            ))}
            {!options.some((o) => o.c.id !== "coinbaseWalletSDK") && (
              <p className="px-3 pt-1 pb-2 text-xs text-mute">Use MetaMask, Rainbow or Trust? Open this site in that wallet&apos;s own browser.</p>
            )}
          </div>
        </>
      )}
      {error && !open && (
        <p className="absolute right-0 z-50 mt-2 w-64 rounded-xl bg-white p-3 text-xs text-loss shadow-xl">
          {/rejected|denied|closed/i.test(error.message) ? "Connection cancelled." : "Could not connect. Try again or pick another wallet."}
        </p>
      )}
    </div>
  );
}
