# Hold 2 Earn — Build Plan

Source of truth: the six files in the resource pack (`README`, `PROJECT`, `PRODUCT`, `ARCHITECTURE`, `AGENT`, `RESOURCES`), checked against the official page https://www.base.org/stocksmaxxing and its rules. Last updated 2026-12-09.

## 1. What we are building (one sentence)
Deposit a Base tokenized stock; the product places it as concentrated liquidity in a range **above** the current price so the holder earns fees while holding. One optional long/short view on a single company metric sits on the same screen.

**Track:** Programmable Stock Markets (Base Stocks Maxxing). Entry type: new product. One track only (rules: one submission per track, a project wins in one track).

## 2. The user flow (PRODUCT.md) and where each step stands

| # | Step in the plan | Status | Where |
|---|---|---|---|
| 1 | Connect wallet on Base | Done | `components/WalletButton.tsx` |
| 2 | Select a tokenized stock | Done, **all** stocks with real liquidity (16 today, discovered live) | `lib/markets.ts`, `MarketList.tsx` |
| 3 | Deposit the stock | Done (approve exact amount, then mint) | `Builder.tsx` |
| 4 | Concentrated liquidity position in a range above price | Done, single-sided so no USDC needed | `lib/clmath.ts` |
| 5 | Show range, collateral, estimated fees, upside given up, downside kept | Done | `Builder.tsx` terms panel + payoff table |
| 6 | Fees accrue while price is in the range | Done, with the honest caveat that fees accrue only inside the range | `Positions.tsx` |
| 7 | Long/short on one key company number (quarterly revenue), same screen | Built as a scalar market contract, testnet first (see 5) | `KpiView.tsx` |
| 8 | Close any time, get stock + fees | Done (decrease + collect + burn, one tx) | `Positions.tsx` |

## 3. What the product must show (from Base's guidance, RESOURCES.md)
Premium/fees earned, collateral, maximum obligation, upside given up, downside kept, clear terms and risks. All six are in the terms panel, with a payoff table versus holding and a risks list.

## 4. Explicitly NOT building (PROJECT.md / PRODUCT.md / AGENT.md)
- No full options exchange, no RFQ covered-call vault.
- No agents that trade for the user, no auto-managed ranges.
- No complex portfolio builder, no multi-chain, no multi-market platform.
- No extra features beyond this plan ("do not invent features that make the product harder to explain or demo").

## 5. Long/short on company revenue (Proto-style scalar market)
- **Metric:** one company's reported quarterly revenue. Entry level = analyst consensus when the market is created.
- **Trade:** go Long or Short with USDC collateral and 1x to 5x leverage. Payoff is linear in how far the reported number lands from entry (clamped to ±20%), so max leverage 5x means you can never lose more than your collateral. No liquidation needed.
- **Settlement:** longs and shorts net against each other on the matched amount, no house, no fee. The owner posts the number reported to the SEC (EDGAR, free). If no result within 10 days, everyone is refunded.
- **Funding it:** the fees earned from the liquidity position can be used as collateral.
- **Contract:** `contracts/src/KpiMarket.sol`, 9 tests including a randomized solvency test.
- **Rollout:** Base Sepolia first (free test USDC from the in-app faucet), then Base mainnet once the full flow is tested.
- **Not yet:** price discovery before the print, early exit, SpaceX / SK hynix markets.

## 6. Technical shape (ARCHITECTURE.md)
Next.js + wagmi/viem on Base. Aerodrome Slipstream concentrated liquidity (the pools that hold the stock liquidity; verified). Liquidity position = standard NFPM NFT in the user's wallet. One custom contract: `KpiMarket` for the revenue long/short.

Verified onchain (not assumed): CLFactory `0x9CB2…7a76`; NFPM `0x4857…c60b` (`factory()` matches); stock is always `token1`; mint of 10 NVDAc used 0 USDC; close returns the stock. Fee is dynamic and about 2–5 bps (GeckoTerminal shows it 10x too high).

## 7. Success criteria (PROJECT.md / PRODUCT.md) and status
- Live on Base mainnet: **pending deploy**
- Real deposit → position → fee accrual → close flow: code done; mint and close **simulated on live state**; a real-funds run is **pending** (needs a wallet with funds, see 9)
- Clear one-screen explanation: done
- Optional long/short view present: done
- Public build updates: **pending** (X posts tagging @buildonbase)

## 8. How we are judged (RESOURCES.md): 50% traction, 25% product, 25% build in public
Traction is real onchain usage, so shipping live and getting people to use it matters more than more features. Builder Code attribution is how usage gets credited to us.

## 9. Open items, in order
1. Deploy to Vercel (mainnet), set `NEXT_PUBLIC_BUILDER_CODE` and a dedicated RPC.
2. **Owner action:** register a Builder Code at https://dashboard.base.org.
3. **Owner action:** one real-funds test with a small amount (outside the US; the app blocks US IPs).
4. Public build thread on X tagging @buildonbase; Loom demo; submission form https://forms.gle/VRVdzrCpBsSBXHNQA.
5. **Deadline: 11:59 PM UTC, Dec 12, 2026** (official page and rules). `PROJECT.md` says EST; UTC is 5 hours earlier, so plan to UTC.

## 10. Risks we are carrying, stated plainly
- Traction is 50% and we have no users yet. Code alone does not earn it.
- Income is modest and conditional (fees only while price is in range). The UI says so; marketing must too.
- US users are excluded by the rules; the geo-gate is a compliance aid, not legal advice.
