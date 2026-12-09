import { AppShell } from "@/components/AppShell";
import { WalletProviders } from "@/components/WalletProviders";
export default function Home() {
  return (
    <WalletProviders>
      <AppShell />
    </WalletProviders>
  );
}
