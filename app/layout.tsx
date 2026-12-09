import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "Hold 2 Earn · Earn fees on tokenized stocks you already hold",
  description:
    "Deposit a Base tokenized stock. Hold 2 Earn places it as concentrated liquidity above the current price so you earn fees while you hold. Clear terms, one screen, close any time.",
  openGraph: { title: "Hold 2 Earn", description: "Put your tokenized stocks to work on Base.", type: "website" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
