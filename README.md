# Hold 2 Earn

**Hold tokenized stocks. Earn trading fees while your price range is active. Use fees to buy more.**

Hold 2 Earn is a non-custodial app on Base for eligible holders of Coinbase tokenized stocks. It lets you place a stock in a concentrated-liquidity range above its current market price. When trading happens inside that range, the position may earn swap fees. You can collect eligible fees, use USDC fees to buy more of the same stock, move the range yourself, or close the position.

The product is designed to make the trade-off visible before a deposit: fees are conditional, a price rally through your range sells your stock for USDC, and a falling stock price remains your risk.

> **Important:** This is experimental software, not investment, legal, or tax advice. Fees and token prices can change, and you can lose value compared with simply holding the token. Read [Risks and limitations](#risks-and-limitations) before using it.

## At a glance

- **Network:** Base
- **Assets:** Coinbase tokenized stocks with a supported USDC pool on Aerodrome Slipstream
- **Collateral:** The selected stock token; the default ranges are above spot and require no USDC deposit
- **Position:** A concentrated-liquidity position represented by an Aerodrome NonfungiblePositionManager (NFPM) NFT
- **Custody:** The app does not take custody of your wallet or assets. You connect your wallet and authorize each onchain action.
- **Fees:** Variable swap fees, earned only while the market price is inside your position's range
- **Availability:** Only for eligible persons outside the United States and other blocked regions; see [Eligibility](#eligibility)

## Who it is for

Hold 2 Earn is for people who:

- Are eligible to use Coinbase tokenized stocks in their jurisdiction.
- Already hold a supported tokenized-stock token on Base.
- Understand that concentrated liquidity can sell deposited tokens as the market moves through a chosen range.
- Want to inspect the range, estimated fees, and downside/upside trade-offs before signing a transaction.

It is **not** designed for people looking for guaranteed yield, a risk-free way to hold stocks, ownership or voting rights in a company, or a product that automatically manages their portfolio.

## Why we built it

Holding a tokenized stock and earning trading fees are usually separate activities. Hold 2 Earn explores a simple way to put a stock token to work in a market range while keeping the position visible and user-controlled.

The idea is to make the important choices explicit: choose where selling may begin, see what could be sold and what upside could be given up, then decide whether the possible fees are worth that trade-off. Any range changes are initiated by the user; the app does not move a position automatically.

## How it works

1. **Connect a wallet on Base.** Your wallet remains in your control and is used to authorize transactions.
2. **Choose a supported stock.** The app discovers Coinbase tokenized stocks that have a supported USDC Aerodrome Slipstream pool with liquidity.
3. **Choose a price range.** Select Tight, Balanced, or Wide. The presets place the range above the current price. Since the stock is the position's only starting asset, a deposit does not require USDC.
4. **Review the terms.** Check the deposit amount, range, estimated fees, maximum amount that could be sold, upside given up, downside kept, and a payoff comparison with simply holding.
5. **Deposit the stock.** The wallet approves the exact amount when needed and mints a liquidity position. The resulting position is represented by an NFT.
6. **Monitor the position.** It may earn fees while the price is inside its range. Below the range, it remains stock-only and earns no fees. If the price passes through the range, stock is sold for USDC according to the pool mechanics.
7. **Choose what to do next.** Collect available fees, use eligible USDC fees to buy more of the same stock, move the range to a new preset, or close and withdraw the position.

### Range presets

The range percentages are target distances above the current price; pool tick spacing can make the final displayed prices differ slightly from the target percentages.

| Preset | Target range above current price | Intended trade-off |
| --- | ---: | --- |
| Tight | +1% to +4% | Closer to the current price; a smaller rally can enter the range. |
| Balanced | +3% to +10% | The default middle-ground range. |
| Wide | +8% to +25% | Further from the current price; more room before the position starts selling. |

These are not forecasts or recommendations. A range can earn no fees if the market does not trade through it.

## Understanding the economics

### When fees accrue

Fees depend on trading activity and your share of the pool's active liquidity. A position earns fees only while the pool price is inside its range. Below or above the range, it does not earn fees.

The displayed daily estimate uses the pool's observed fee growth over roughly the previous 24 hours, adjusted for the position's estimated liquidity and dilution. It describes recent activity, not expected future income. Tomorrow's fees may be lower, zero, or otherwise different.

### What happens as the price moves

- **Below the range:** The position holds the deposited stock and earns no fees.
- **Inside the range:** The position may earn fees; as price rises through the range, some stock is exchanged for USDC.
- **Above the range:** The position can be entirely in USDC. It no longer benefits from further stock-price increases unless you choose to move or reopen the position.
- **If the stock price falls:** You remain exposed to the stock's downside. Fees, if any, may not offset that loss.

The payoff comparison in the app excludes fees and is not a prediction. It is intended to show the range's trade-off against simply holding the token.

## Using the app

### Start a position

1. Open the app and connect a compatible wallet.
2. Make sure the wallet is on Base and holds the stock token you want to deposit, plus ETH for network gas.
3. Select the stock and enter an amount.
4. Choose a range and review all terms and risks, including the fee estimate and payoff comparison.
5. If you choose to proceed, review each request in your wallet and confirm the exact-amount approval and deposit.

Connecting a wallet does not itself deposit funds. Do not approve or sign a request you do not understand.

### Manage an existing position

Open **Positions** to see discovered positions, their current range/status, estimated pending fees, and available actions:

- **Collect fees** to collect fees without closing the position.
- **Buy more [stock] with fees** to collect eligible USDC fees and swap them for the same stock through the pool.
- **Move range** to close the old position and open a new range above the current price. This is a user-triggered onchain action, not an automatic adjustment.
- **Close & withdraw** to remove liquidity, collect proceeds and fees, and burn the position NFT. The returned assets depend on the position's current state and may include stock and USDC.

Transaction details and prompts vary by wallet. Smart wallets that support atomic calls may be able to combine steps into fewer confirmations; other wallets may ask for separate approvals and transactions.

## Eligibility

Coinbase tokenized stocks are available only to eligible persons outside the United States. The app also blocks selected jurisdictions using the country header supplied by the hosting platform. This geographic check is a compliance aid and may not detect every case; it is not legal advice and does not determine your eligibility.

Tokenized stocks are issued under the issuer's terms. Holding a token does **not** give you direct ownership of, or voting rights in, the underlying company. Review the issuer's terms and local requirements before using tokenized assets.

## Risks and limitations

- **No guaranteed yield:** Fee estimates use recent pool activity. Fees can fall to zero, and actual results can differ substantially.
- **Market and opportunity risk:** If the price rises through your range, stock is sold for USDC and you give up further upside above the range. If the price falls, you retain the downside exposure.
- **Pool and liquidity risk:** Pool liquidity, trading volume, fees, and prices can change. Thin liquidity or market dislocation can affect execution.
- **Tokenized-asset risk:** Token operation, transfers, redemptions, and availability are subject to issuer rules. An issuer may restrict or pause a token, which can affect your ability to use or close a position.
- **Smart-contract and transaction risk:** The app interacts with onchain contracts and depends on wallet, RPC, and pool availability. Bugs, failed transactions, gas costs, or network issues may cause loss or delay.
- **Reference-price risk:** Tokenized-stock pool prices may differ from an official reference or net-asset-value price, and reference data may be stale or unavailable.
- **Regulatory and tax risk:** Availability and obligations vary by location and individual circumstances. You are responsible for understanding applicable rules.

Only use funds you can afford to lose. Consider independent professional advice where appropriate.

## Run locally

### Requirements

- Node.js and npm
- A wallet for interactive onchain use
- A Base RPC endpoint is recommended for reliable market and position reads

### Setup

```bash
npm ci
cp .env.example .env.local
```

Set the optional values in `.env.local` as needed:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_BASE_RPC` | Dedicated Base RPC endpoint. If unset, the app uses public RPC endpoints, which may be rate-limited. |
| `NEXT_PUBLIC_BUILDER_CODE` | Base Builder Code used for transaction attribution. |
| `NEXT_PUBLIC_WC_PROJECT_ID` | WalletConnect/Reown project ID; enables the phone-wallet option. |

Never put private keys, seed phrases, access tokens, or other secrets in `NEXT_PUBLIC_*` variables. Next.js exposes variables with this prefix to the browser. Do not commit `.env.local`.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local development may not have the hosting platform's country headers, so it should not be treated as confirmation of eligibility or availability.

### Checks

```bash
npm test
npm run typecheck
```

The optional live market discovery test makes network requests to Coinbase, Base RPCs, and DexScreener:

```bash
LIVE=1 npx vitest run tests/live.test.ts
```

The scripts under `scripts/` include live-state simulations and fee-estimate checks. Read each script before running it; do not assume a script is a dry run unless its implementation confirms that.

## Architecture

- **Next.js, React, TypeScript:** application and API routes.
- **wagmi and viem:** wallet connections, contract reads, simulations, and transaction requests.
- **Base:** network used by the app.
- **Aerodrome Slipstream:** concentrated-liquidity pools used for supported stock/USDC markets.
- **Coinbase Tokenized Stocks API:** token metadata and reference data.
- **DexScreener:** pool liquidity and volume data used in market discovery.
- **No app-specific position contract:** the application uses the existing Aerodrome factory, position manager, and swap router; positions are standard NFPM NFTs.

Market discovery is implemented in `lib/markets.ts`; range and amount math in `lib/clmath.ts`; fee estimates and payoff terms in `lib/economics.ts`; the deposit and position-management flows in `components/Builder.tsx` and `components/Positions.tsx`.

## Project scope

The current app focuses on creating, reviewing, and managing individual concentrated-liquidity positions in supported tokenized-stock pools. Range changes are manual. A separate experimental contract in `contracts/src/KpiMarket.sol` is not part of the deployed app flow.

## Contributing

Contributions should preserve the product's core principles: show material trade-offs before a transaction, distinguish estimates from guarantees, keep wallet actions user-authorized, and avoid implying direct ownership of the underlying stocks. Run `npm test` and `npm run typecheck` before submitting changes.

## Disclaimer

Hold 2 Earn is experimental software and is not an offer, solicitation, or recommendation to buy, sell, or hold any asset. Nothing in the application or this repository is investment, legal, or tax advice. Tokenized assets and onchain positions carry substantial risk, including loss of value. The app is not affiliated with, endorsed by, or partnered with Coinbase, Base, Aerodrome, or any issuer.
