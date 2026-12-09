import { createConfig, http } from "wagmi";
import { base } from "wagmi/chains";
import { coinbaseWallet, injected } from "wagmi/connectors";
import { BASE_RPC } from "./config";

export const config = createConfig({
  chains: [base],
  connectors: [coinbaseWallet({ appName: "Hold 2 Earn", preference: { options: "all" } }), injected()],
  transports: { [base.id]: http(BASE_RPC) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
