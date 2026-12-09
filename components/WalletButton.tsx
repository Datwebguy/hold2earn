"use client";

import { useEffect, useState } from "react";
import { useConnect, useConnection, useDisconnect, useSwitchChain } from "wagmi";
import { base } from "wagmi/chains";
import { short } from "@/lib/format";

export function WalletButton() {
  const { address, isConnected, chainId } = useConnection();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const o = () => setOpen(true);
    window.addEventListener("h2e:connect", o);
    return () => window.removeEventListener("h2e:connect", o);
  }, []);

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
      <button className="btn btn-primary !py-2 text-sm" onClick={() => setOpen((o) => !o)} disabled={isPending}>
        {isPending ? "Connecting…" : "Connect"}
      </button>
      {open && (
        <div className="card absolute right-0 z-20 mt-2 w-56 p-2 shadow-2xl">
          {connectors.map((c) => (
            <button
              key={c.uid}
              className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-panel-2"
              onClick={() => {
                connect({ connector: c });
                setOpen(false);
              }}
            >
              {c.name === "Injected" ? "Browser wallet" : c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
