"use client";

import { WagmiProvider } from "wagmi";
import { config } from "@/lib/wagmi";

/** Wallet connection. Only the app screen loads this. */
export function WalletProviders({ children }: { children: React.ReactNode }) {
  return <WagmiProvider config={config}>{children}</WagmiProvider>;
}
