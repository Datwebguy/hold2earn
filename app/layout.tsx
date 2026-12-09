import type { Metadata } from "next";
import { Manrope, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";

const head = Space_Grotesk({ subsets: ["latin"], variable: "--font-head", weight: ["500", "600", "700"] });
const body = Manrope({ subsets: ["latin"], variable: "--font-body", weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://hold2earn-base.vercel.app"),
  title: "Hold 2 Earn · Hold stocks. Earn fees. Get more stocks.",
  description:
    "Deposit a tokenized stock on Base and earn fees while you hold it. One tap turns those fees into more of the stock. Clear terms before you sign. Close any time.",
  openGraph: { title: "Hold 2 Earn", description: "Hold stocks. Earn fees. Get more stocks.", type: "website" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${head.variable} ${body.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
