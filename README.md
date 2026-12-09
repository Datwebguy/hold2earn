# Hold 2 Earn

**Hold stocks. Earn fees. Get more stocks.** Deposit a Coinbase tokenized stock (NVDAc, GOOGLc, AAPLc, …). Hold 2 Earn lists it as concentrated liquidity in a price range *above* today's price, so it earns swap fees while you hold. One tap then uses those fees to buy more of the same stock. Close any time and get your stock (and any fees) back.

Built for **Base Stocks Maxxing → Programmable Stock Markets** (an options-income-desk primitive built from concentrated liquidity, in the spirit of Panoptic perpetual covered calls). No custom contracts, no custody, no liquidation. Earned fees can be used in one tap to buy more of the same stock, and a range that the price has left behind can be moved back above the price in one step.

## How it works

| Step | What happens onchain |
|---|---|
| Pick a stock | App discovers every Coinbase B20 stock that has a USDC pool on Aerodrome Slipstream with real liquidity |
| Choose a range | Presets at +1→4%, +3→10%, +8→25% above spot. The range is converted to ticks and guaranteed to sit entirely above price, so it needs **only the stock, zero USDC** |
| Deposit | `approve(exact amount)` then `NonfungiblePositionManager.mint` (single-sided token1). You receive the position NFT |
| Earn | Fees accrue only while price trades inside the range. Pending fees are read by simulating `collect` |
| Buy more with fees | `collect` the USDC fees, then `SwapRouter.exactInputSingle` USDC → the same stock through the same pool. One signature on smart wallets (EIP-5792), otherwise three |
| Move range | When the price has fallen away from the range: `multicall[decreaseLiquidity, collect, burn]`, then `mint` the same stock into a new range above today's price (Tight / Balanced / Wide). One signature on smart wallets |
| Close | `multicall[decreaseLiquidity, collect, burn]` in one transaction |

Every deposit shows its terms on one screen: **range, collateral, fees (estimate), maximum obligation, upside given up, downside kept**, plus a payoff table versus simply holding (ex-fees) and the risks.

### The honest economics
- Out of range (price below your range) the position earns **nothing**. You simply still own the stock.
- If the stock rallies through the range, the pool sells your tokens for USDC at prices inside the range. Above the range you hold only USDC and miss further upside. Ex-fees, the position never beats holding (this is tested: `tests/economics.test.ts`).
- Fee income is an *estimate*: what the pool actually paid per unit of liquidity over the last 24 hours (`feeGrowthGlobal` now vs one day of blocks ago, read onchain), times your liquidity, diluted by your own size. It repeats yesterday; it is not a promise. An earlier volume-based estimate was audited against this and dropped (`scripts/check-fee-estimate.mts`).

## Verified onchain facts (Base mainnet)

| Item | Value | How verified |
|---|---|---|
| Aerodrome Slipstream CLFactory | `0x9CB220581b91b0C83223012FE69688b92aD07a76` | Aero docs + `pool.factory()` |
| NonfungiblePositionManager | `0x4857db576ee0e45f10525ec59527bfd10beec60b` | `NFPM.factory()` equals the CLFactory; `gauge.nft()` equals it |
| Slipstream SwapRouter | `0x9Ee35Bf1bd69a03c6F0393582030fCe8Bb93D418` | Aero docs + `router.factory()` equals the CLFactory |
| USDC | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` | Circle |
| NVDAc / USDC pool | `0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC` (tickSpacing 10) | `getPool` |
| Stock is always `token1` | B20 addresses start `0xb2…`, above USDC `0x83…` | by address sort order |

Stocks, decimals, multipliers and NAV references come from Coinbase's public Tokenized Stocks API. Pools are discovered onchain via `CLFactory.getPool`.

Lifecycle simulation on live state (`scripts/simulate-lifecycle.mts`, `eth_simulateV1`): mint of 10 NVDAc used exactly 10 NVDAc and 0 USDC; close returned 999,999,999 of 1,000,000,000 raw units (1-unit rounding).

Move range on live state (`scripts/simulate-move-range.mts`): deposit 10 NVDAc in Balanced, then close and re-deposit in Tight at the live price; every step succeeds, 0 USDC used, 0.1% of the stock stays in the wallet as a safety buffer.

Buy more with fees (`scripts/sim-swap.js`): a $5 USDC → GOOGLc swap through the router on live Base returns stock.

## Base tooling used
- **Builder Codes (ERC-8021):** set `NEXT_PUBLIC_BUILDER_CODE`; the suffix is attached to every `approve`, `mint`, `collect` and `multicall` the app sends (`lib/attribution.ts`).
- **Tokenized Stocks API** and **Chainlink NAV feeds** for token metadata, multipliers and a pool-vs-NAV sanity check.
- Multipliers handled per the B20 integrator rules: settle in raw units, show share-equivalents.

## Eligibility and compliance
Coinbase tokenized stocks are for eligible persons outside the United States, and the contest excludes projects that enable trading for US users. `proxy.ts` returns HTTP 451 for US (and OFAC-sanctioned) countries using the host's country header. Not investment advice.

## Run it
```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_BASE_RPC and NEXT_PUBLIC_BUILDER_CODE
npm run dev
npm test                     # math + economics
LIVE=1 npx vitest run tests/live.test.ts   # live market discovery
node --experimental-strip-types scripts/simulate-lifecycle.mts   # mint + close on live state
node --experimental-strip-types scripts/simulate-move-range.mts  # move range on live state
node scripts/sim-swap.js                                         # fees -> stock swap on live state
```

## Layout
- `lib/clmath.ts` tick/price/range/amount math (stock is token1, so higher USD = lower tick)
- `lib/economics.ts` terms, payoff table, fee estimate, NAV check
- `lib/markets.ts` live market discovery (server)
- `components/Builder.tsx`, `components/Positions.tsx` the deposit and manage flows
- `proxy.ts` geo-gate

## Not in this version
Gauge staking for AERO emissions: staked positions hand their trading fees to AERO voters, which would change the product's meaning; left out deliberately. A revenue long/short contract (`contracts/src/KpiMarket.sol`, tested, not deployed) is kept for later; it needs traders on both sides before it can work.
