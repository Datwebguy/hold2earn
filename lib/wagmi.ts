import { createConfig, http } from "wagmi";
import { base, baseSepolia } from "wagmi/chains";
import { coinbaseWallet, injected, walletConnect } from "wagmi/connectors";
import { BASE_RPC } from "./config";

/** Free project id from cloud.reown.com. Without it, the "Any phone wallet" option is simply hidden. */
export const WC_ID = process.env.NEXT_PUBLIC_WC_PROJECT_ID || "";

export const config = createConfig({
  chains: [base, baseSepolia],
  connectors: [
    // smartWalletOnly: passkey account (Face ID / fingerprint), no app or seed phrase needed
    coinbaseWallet({ appName: "Hold 2 Earn", preference: { options: "all" } }),
    injected(),
    ...(WC_ID ? [walletConnect({ projectId: WC_ID, showQrModal: true, metadata: { name: "Hold 2 Earn", description: "Earn fees on tokenized stocks", url: "https://hold2earn-base.vercel.app", icons: ["https://hold2earn-base.vercel.app/logo.svg"] } })] : []),
  ],
  transports: { [base.id]: http(BASE_RPC), [baseSepolia.id]: http() },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
