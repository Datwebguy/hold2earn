"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/Brand";
import { StockMarquee } from "@/components/StockMarquee";
import { MeshGradient } from "@paper-design/shaders-react";

const faqs: [string, string][] = [
  ["What is Hold 2 Earn?", "A way to earn fees on tokenized stocks you already own, then turn those fees into more of the same stock. You deposit a stock, choose how far above today's price you'd be happy to sell, and it earns fees from traders while you hold."],
  ["Do I have to sell my stock?", "No. While the price stays below your range, you keep all of your stock. Only if the price rises into your range does some of it get sold, at prices higher than today's."],
  ["What do I give up?", "Some of the upside. If the price rockets past your range, you'd have made more by simply holding. You see this number before you sign, as 'upside given up'."],
  ["Can I lose money?", "Yes. If the stock falls you keep the stock and its full downside, and fees only partly offset that. Fees are not guaranteed and stop when the price is outside your range."],
  ["Can I take my stock back?", "Any time. Close your position and you get back your stock, any dollars from sales, and the fees you earned. There is no lock-up."],
  ["Who holds my money?", "You do. Every step is signed in your own wallet and Hold 2 Earn never holds your funds."],
  ["Who can use it?", "People outside the United States and sanctioned regions. Tokenized stocks are issued by Coinbase and do not give you ownership or voting rights in the company."],
];

const steps: [string, string, string][] = [
  ["01", "Pick a stock", "Choose from every tokenized stock on Base that has a live market."],
  ["02", "Review the terms", "See your range, what you earn, the most you could sell and what you give up. Then choose a range: tight, balanced or wide."],
  ["03", "Earn, then grow", "Fees build while the price trades through your range. One tap buys more of the same stock with them, or collect them, or close any time."],
];

const terms: [string, string][] = [
  ["Your range", "The prices above today's where your stock can be sold."],
  ["Collateral", "The stock you deposit. Nothing else is needed."],
  ["Fees earned", "What traders pay to your position, updated as it grows."],
  ["Most you can sell", "The maximum amount of stock that can leave your position."],
  ["Upside given up", "The price above which you no longer benefit from a rally."],
  ["Downside kept", "If the stock falls, you still hold it. This is stated up front."],
];

function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>(".reveal");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
      { threshold: 0.15 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

export function Landing() {
  useReveal();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="lp">
      <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden text-white">
        <MeshGradient
          className="absolute inset-0 -z-10 h-full w-full"
          colors={["#0a1240", "#0052ff", "#4a5dff", "#14d99a", "#061a3a"]}
          distortion={0.85}
          swirl={0.6}
          grainOverlay={0.06}
          speed={0.35}
        />
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(5,10,40,.55))]" />
        <div className="mx-auto w-full max-w-6xl px-5">
          <header className="navbar mt-4 !border-white/20 !bg-white/10 text-white">
            <Logo />
            <nav className="flex items-center gap-2">
              <a href="#how" className="hidden px-3 text-sm font-semibold text-white/75 hover:text-white sm:block">How it works</a>
              <a href="#faq" className="hidden px-3 text-sm font-semibold text-white/75 hover:text-white sm:block">FAQ</a>
              <a href="/" className="lp-pill !bg-white !py-2.5 text-sm !text-[#0a1240]">Launch app</a>
            </nav>
          </header>
        </div>
        <div className="mx-auto flex max-w-4xl flex-1 flex-col items-center justify-center px-5 pb-24 text-center">
          <div className="hero-in rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-bold tracking-[0.16em] uppercase backdrop-blur">Tokenized stocks on Base</div>
          <h1 className="hero-in mt-6 text-6xl leading-[0.95] font-bold md:text-8xl" style={{ animationDelay: "120ms" }}>
            Hold stocks.
            <br />
            Earn fees.
            <br />
            Get more stocks.
          </h1>
          <p className="hero-in mt-6 max-w-xl text-lg text-white/80" style={{ animationDelay: "240ms" }}>
            Your stocks earn while you keep them, and one tap turns the fees into more of the stock.
          </p>
          <div className="hero-in mt-10 flex flex-wrap justify-center gap-3" style={{ animationDelay: "360ms" }}>
            <a href="/" className="lp-pill !bg-white !text-[#0a1240] shadow-2xl">Launch app →</a>
            <a href="#how" className="lp-pill border border-white/30 bg-white/10 text-white backdrop-blur">How it works</a>
          </div>
        </div>
      </section>

      <section className="py-10">
        <div className="mb-5 text-center text-xs font-bold tracking-[0.16em] text-[var(--lp-mute)] uppercase">Earn on the stocks you know</div>
        <StockMarquee />
      </section>

      <div className="relative mx-auto max-w-6xl px-5 pt-12">
        {/* Trust row */}
        <section className="reveal grid grid-cols-2 gap-4 pb-24 md:grid-cols-4">
          {[
            ["Every stock", "on Base with a live market"],
            ["Your wallet", "signs every step"],
            ["Close any time", "no lock-up"],
            ["Clear terms", "shown before you sign"],
          ].map(([t, d]) => (
            <div key={t} className="lp-card px-5 py-4">
              <div className="text-lg font-extrabold">{t}</div>
              <div className="text-sm text-[var(--lp-mute)]">{d}</div>
            </div>
          ))}
        </section>

        {/* How it works */}
        <section id="how" className="pb-24">
          <div className="reveal lp-eyebrow">How it works</div>
          <h2 className="reveal mt-3 max-w-2xl text-4xl leading-tight font-bold md:text-6xl">
            Deposit once.
            <br />
            Earn while you hold.
          </h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {steps.map(([n, t, d], i) => (
              <li key={n} className="reveal lp-card p-7" style={{ ["--d" as string]: `${i * 120}ms` }}>
                <div className="text-sm font-extrabold text-[var(--lp-blue)]">{n}</div>
                <div className="mt-3 text-2xl font-extrabold">{t}</div>
                <p className="mt-2 text-[var(--lp-mute)]">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Terms */}
        <section className="pb-24">
          <div className="reveal lp-eyebrow">Before you sign</div>
          <h2 className="reveal mt-3 max-w-2xl text-4xl leading-tight font-bold md:text-6xl">
            Know exactly what
            <br />
            you&apos;re agreeing to.
          </h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {terms.map(([t, d], i) => (
              <div key={t} className="reveal lp-card p-6" style={{ ["--d" as string]: `${(i % 3) * 100}ms` }}>
                <div className="text-lg font-extrabold">{t}</div>
                <p className="mt-1.5 text-[var(--lp-mute)]">{d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* View */}
        <section className="pb-24">
          <div className="lp-card reveal grid items-center gap-8 p-8 md:grid-cols-[1.2fr_1fr] md:p-12">
            <div>
              <div className="lp-eyebrow">Your view</div>
              <h2 className="mt-3 text-4xl leading-tight font-bold md:text-6xl">Back your view on the company.</h2>
              <p className="mt-4 max-w-lg text-lg text-[var(--lp-mute)]">
                Think a company will beat or miss what analysts expect for its quarterly revenue? Call it, right next to your earning position. It is optional and never gets in the way.
              </p>
            </div>
            <div className="flex gap-3 md:flex-col">
              <div className="flex-1 rounded-2xl bg-[#e6faf1] p-5 text-center text-xl font-extrabold text-[#0a9a5c]">Long · beats</div>
              <div className="flex-1 rounded-2xl bg-[#ffecef] p-5 text-center text-xl font-extrabold text-[#e0274a]">Short · misses</div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="pb-24">
          <div className="reveal lp-eyebrow">Common questions</div>
          <h2 className="reveal mt-3 text-4xl leading-tight font-bold md:text-6xl">A few good questions.</h2>
          <div className="mt-8 max-w-3xl space-y-3">
            {faqs.map(([q, a], i) => (
              <div key={q} className="reveal lp-card overflow-hidden" style={{ ["--d" as string]: `${i * 40}ms` }}>
                <button className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-lg font-bold" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  {q}
                  <span className="text-2xl text-[var(--lp-blue)] transition-transform" style={{ transform: open === i ? "rotate(45deg)" : "none" }}>+</span>
                </button>
                <div className="grid transition-all duration-300" style={{ gridTemplateRows: open === i ? "1fr" : "0fr" }}>
                  <div className="overflow-hidden">
                    <p className="px-6 pb-5 text-[var(--lp-mute)]">{a}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Closing CTA */}
        <section className="pb-20">
          <div className="reveal lp-cta rounded-[32px] p-10 text-center text-white md:p-16">
            <h2 className="mx-auto max-w-2xl text-4xl leading-tight font-extrabold md:text-6xl">Your stocks are sitting still.</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-white/70">Put them to work and keep holding.</p>
            <a href="/" className="lp-pill lp-pill-primary mt-8">Launch app →</a>
          </div>
        </section>

        <footer className="space-y-2 border-t border-[var(--lp-line)] py-8 text-xs leading-relaxed text-[var(--lp-mute)]">
          <p>
            Coinbase tokenized stocks are issued by Coinbase and available only to eligible persons outside the United States. This app is not available to users in the US or in sanctioned regions. Holding a tokenized stock does not give you ownership of, or voting rights in, the company.
          </p>
          <p>Nothing here is investment, legal or tax advice or an offer. Earning fees can lose value compared with simply holding. You are responsible for your own compliance. Not affiliated with, endorsed by, or partnered with Base, Coinbase or any issuer.</p>
        </footer>
      </div>
    </div>
  );
}
