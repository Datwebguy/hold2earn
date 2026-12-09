import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "Hold 2 Earn · Hold stocks. Earn fees.",
  description:
    "Hold tokenized stocks on Base and earn fees while you keep them. Clear terms before you sign. Close any time.",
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
