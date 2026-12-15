# Luminol

**See which wallets trade a Solana token and where the money goes, then share the breakdown as a link anyone can check.**

Luminol is an investigation tool for Solana tokens. It shows you which wallets are trading a token and where the money goes, then turns what you find into a shareable link so that anyone can view the breakdown. It's built for people who check a token before they write or post about it: researchers, reporters and onchain analysts. Every trade, transfer and pattern it reports links to its Solana transactions, and nobody needs an account or a connected wallet, including your readers.

## The problem
A token is suddenly busy. The price chart looks the same whether a crowd is trading it or five wallets are.

The answer is public, but slow to reach. You open transactions one by one, separate swaps from real transfers, and match addresses by hand. Raw trade lists can mislead you on the way: they repeat a swap for every pool it passed through, and they name the wallet that sent the transaction, which isn't always the one that traded. When you finally publish, your readers have to take your word for it.

Luminol gives the investigator those answers from one pasted address, and gives the reader a page they can check without trusting the author.

## How Coingecko API is used
CoinGecko API supplies all of Luminol's market, holder, trade and wallet data, and the token transfers in the graph. Helius adds only each transaction's balance changes and plain SOL transfers. Eleven onchain endpoints run in the app and a twelfth picks the sample. All calls run on the server through the official TypeScript SDK (`lib/sources/coingecko.ts`).

| Endpoint (under `/onchain`) | What Luminol gets from it | Code |
|---|---|---|
| `/networks/solana/tokens/{address}/info` | Name, developer wallet, mint and freeze authority, GT Score | `lib/server/token.ts` |
| `/networks/solana/tokens/{address}` with top pools | Price, volume, liquidity, the token's pools | `lib/server/token.ts` |
| `/networks/solana/tokens/{address}/top_holders` | Holder bars with profit; starting points for the graph | `lib/server/token.ts`, `lib/server/flows.ts` |
| `/networks/solana/tokens/{address}/top_traders` | Trader table and wallet labels; starting points for the graph | `lib/server/token.ts`, `lib/server/flows.ts` |
| `/networks/solana/tokens/{address}/trades` | Trade concentration, both patterns, the largest sellers | `lib/server/trades.ts` |
| `/networks/solana/wallets/{address}/transfers` | The streams in the money graph | `lib/server/wallet.ts` |
| `/networks/solana/wallets/{address}/trades` | What sellers bought next; telling swaps from transfers | `lib/server/sellers.ts`, `lib/server/wallet.ts` |
| `/wallets/{address}/balances` | Holdings in the wallet panel | `lib/server/wallet.ts` |
| `/wallets/{address}/pnl` | Realized and unrealized profit in the wallet panel | `lib/server/wallet.ts` |
| `/networks/solana/pools/{address}` | Opening a pool address at its token | `lib/server/resolve.ts` |
| `/networks/solana/pools/{address}/ohlcv/minute` | The price chart | `lib/server/token.ts` |
| `/pools/megafilter` | Choosing the 100 sampled tokens | `scripts/baseline.ts` |

- **Counting trades:** CoinGecko returns one row for each pool a swap passed through. Luminol adds them up into one trade per wallet and transaction, and reads back until there are 300.
- **Naming the trader:** the rows give the address that sent the transaction. Luminol credits the wallet whose token balance moved, even when an app paid the fee.
- **Drawing the money:** wallet transfers include both halves of every swap. Luminol removes those and merges what's left by sender and receiver.
- **Comparing:** shares and patterns are set against the same measurement on 100 other tokens, so a finding says how common it is.
- **Fetching:** trades and transfers are cached for 5 minutes and holders for an hour. No CoinGecko response is kept for more than 24 hours. Retries and saved copies keep pages available, and each one shows when its data was read.
- **Attribution:** "Powered by Coingecko API" is on every page (`components/Frame.tsx`, `components/landing/Landing.tsx`).

## How Solana is used
Luminol reads Solana mainnet. It never asks for a wallet connection or a signature.

- **Transactions are the evidence.** "How do we know?" under a finding lists its signatures, which open in Solana Explorer.
- **Balance changes decide who traded.** Luminol reads what each transaction did to every token balance, through Helius, and gives each side of a trade to the wallet that moved that way (`lib/rules/trader.ts`, `lib/sources/helius.ts`).
- **SOL transfers continue the trail.** Token data stops at the sale. Expanding a wallet adds its plain SOL transfers (`lib/rules/edges.ts`, `lib/server/wallet.ts`).
- **Program accounts aren't treated as people.** Pool and vault addresses sit off the ed25519 curve, so they have no private key. Luminol tests for that with `@solana/addresses`, draws them as squares and doesn't follow money through them.

## Demo
[Luminol on YouTube](https://youtu.be/j-udMIXwEH8): the finished case, a live token, its money graph and seller trail, then publishing a case.

[The finished case on PHman](https://luminol.vercel.app/case/home) is a real investigation, made with Luminol on 15 December 2026:

- **Five wallets made 218 of the last 300 trades**, or 72.7%. Only 13 wallets made all 300.
- **In 148 of the 152 transactions behind those trades, one wallet bought while another sold.**
- **All five sent 22 to 28 million PHman to the wallet CoinGecko lists as the token's developer**, in [one transaction](https://explorer.solana.com/tx/3ZGHotD7mJgavz1znuTpPjBNFpTH7i8DLVueHm7SNaL9G5V2v4AqYxqqSzmQpGGcz8hbu84iG3Roqc8vkuPFQRkp). Two more wallets sent theirs in the same transaction.
- **27 of 100 sampled tokens were this concentrated or more**, so it's uncommon, but not rare.

The case makes no accusation. It gives the ordinary explanation beside the finding: the five could be one team or one market maker.

## Screenshots
![A published case on PHman. On the left, the finding "Five wallets made 218 of the last 300 trades" with its explanation. On the right, a graph in which all five wallets send tokens to one address, labeled Token developer.](docs/case.png)
<sub>A published case: findings and the author's notes on the left, the saved money graph on the right. The blue streams are SOL.</sub>

| Follow the money | See what sellers bought next | Look for patterns |
|---|---|---|
| ![The money graph for USELESS: 45 direct transfers after 1,497 swap legs were removed](docs/flows.png) | ![The seller trail for USELESS: 17 of 25 sellers bought another token, and one open band lists each wallet's sale and next buy](docs/trail.png) | ![Patterns in USELESS: two wallets traded on the same side in the same second 14 times; 33 of 100 sampled tokens have such a pair](docs/patterns.png) |

<sub>All from the live app, on real tokens. 45 transfers remain after 1,497 swap legs are removed; 17 of 25 sellers bought another token; two wallets traded in the same second 14 times.</sub>

## What Luminol does
**The investigator** pastes a token, pool or wallet address:
1. **Who trades it.** The token page shows holders, traders, price and pools, and how many of the last 300 trades the five busiest wallets made.
2. **Where the money went.** The graph draws who sent the token directly to whom, with swaps taken out. Expand a wallet to add its SOL transfers, or select a stream for its amount, source and signatures.
3. **What sellers bought next.** Luminol takes up to 25 of the largest recent sellers and finds the first token each one bought after selling. Wallets that trade like machines can be left out.
4. **Whether wallets move together.** Two rules look for wallets that trade on the same side in the same second, and for wallets whose buys and sales almost cancel out. "Not found" is a result too.
5. **Publish it.** Pin any finding, graph or wallet, add notes, and publish. The case is frozen under its own link; a new version links back to the one before it.

**The reader** needs nothing installed:
1. Open the link. The findings, notes and graph are as they were when the case was made, with the capture time.
2. Open "How do we know?" to see the rule, the time window, how common the result is and the transactions behind it.
3. Switch between **Plain** and **Technical** wording. The numbers stay the same.

## Try it in two minutes, no wallet needed
1. Open the [finished case](https://luminol.vercel.app/case/home), select a wallet in the graph to see its trades, and open "How do we know?" for the signatures.
2. On the [home page](https://luminol.vercel.app), paste `7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump` and press **Open**. Holders, traders and the five busiest wallets' share load live.
3. Open **Flows** for the money graph, select a wallet and press **Expand one step** to add its SOL transfers. Then switch to **Seller trail** and open a band to see each sale and the next buy.
4. Open **Patterns** to run both rules on the last 300 trades.
5. Pin something, open **Draft**, give it a title and publish. Your case is frozen under its own public link.

## What works
Everything below runs on real data in the live app, including the two bundled cases, which are real investigations shown with their capture time.

| Part | Status | Proof |
|---|---|---|
| Open any token, pool or wallet address | Works | `lib/server/resolve.ts` |
| Holders, traders, price, and the five busiest wallets' share of 300 trades | Works | `lib/rules/concentration.ts`, `tests/concentration.test.ts` |
| Trades credited to the wallet that traded | Works | `lib/rules/trader.ts`, `tests/trader.test.ts` |
| Money graph without swaps; SOL transfers on expand | Works | `lib/rules/edges.ts`, `tests/edges.test.ts` |
| Seller trail: what up to 25 sellers bought next | Works | `lib/rules/trail.ts`, `tests/trail.test.ts` |
| Patterns: same-second and near-level trading | Works | `lib/rules/patterns.ts`, `tests/patterns.test.ts` |
| Comparison with 100 sampled tokens | Works | `scripts/baseline.ts`, `data/baseline/`, `tests/baseline.test.ts` |
| Wallet panel: holdings, profit, trades, counterparties | Works | `lib/server/wallet.ts`, `components/wallet/WalletPanel.tsx` |
| Cases: pin, order, annotate, publish; an altered finding is refused | Works | `lib/server/cases.ts`, `lib/rules/proof.ts`, `tests/findings.test.ts` |
| Plain and technical wording with the same numbers | Works | `lib/text/findings.ts`, `tests/findings.test.ts` |
| Two finished cases bundled with the app | Works | `data/cases/`, `tests/landing.test.ts` |

## Architecture
```mermaid
flowchart LR
  A[Token, pool or wallet address] --> B[Server routes]
  C[CoinGecko API<br/>trades, transfers, holders, wallets] --> B
  H[Helius<br/>balance changes, SOL transfers] --> B
  B --> R[Rules<br/>plain TypeScript functions]
  S[Sample of 100 tokens] --> R
  R --> F[Signed findings]
  F --> D[Draft in the browser]
  D --> P{Signature still valid?}
  P -- yes --> K[Frozen case with its own link]
  P -- no --> X[Refused]
```

Decisions that shape it:
- **Rules are separate from data access.** Everything in `lib/rules/` is a pure function, so the app and the sampling script run the same code, and the tests need no network.
- **Findings are signed** with HMAC-SHA-256 over all of their fields. Publishing refuses a finding that was altered.
- **A case's link is its fingerprint.** The ID is the start of a SHA-256 hash of its content, and the content is checked against that hash on every read from storage.
- **Comparisons must match.** A finding is compared with the sample only if both used the same version of the rule.
- **Panels are independent.** Each one loads, refreshes and reports its source and time on its own.
- **Context instead of a risk score.** Each pattern comes with how common it is and its ordinary explanation, such as market making or arbitrage.

How raw rows become findings, and how the numbers were checked on-chain, is in [docs/accuracy.md](docs/accuracy.md).

## Quick links

**Live app:** https://luminol.vercel.app

**Demo video:** https://youtu.be/j-udMIXwEH8

**A finished case, on PHman:** https://luminol.vercel.app/case/home

**A second case, on USELESS, with a seller trail:** https://luminol.vercel.app/case/backup

**A live token's money graph and seller trail:** https://luminol.vercel.app/token/Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk/flows

**The same token's patterns:** https://luminol.vercel.app/token/Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk/patterns

**Every rule, threshold and the 100-token sample:** https://luminol.vercel.app/method

**Live status of the data sources:** https://luminol.vercel.app/api/health

**How the numbers were checked:** [docs/accuracy.md](docs/accuracy.md)

**Source code:** https://github.com/Ge0frey/Luminol

### On chain
These are the mainnet addresses and transactions behind the PHman case.

**PHman token:** [AQJSs2ZY8TXAjc9L882AfSrqMbkMiBUpFhCwbUYwse1i](https://explorer.solana.com/address/AQJSs2ZY8TXAjc9L882AfSrqMbkMiBUpFhCwbUYwse1i)

**The five busiest wallets, most trades first:**
1. [DeafsZ1RH4pZygMLSeuSuYFLo5ut3my5HSMiqC4Q22TJ](https://explorer.solana.com/address/DeafsZ1RH4pZygMLSeuSuYFLo5ut3my5HSMiqC4Q22TJ)
2. [7LhJmg2cgMzQFZRnq5bFEZoLQrn1pjxXzgb31X4jLcy2](https://explorer.solana.com/address/7LhJmg2cgMzQFZRnq5bFEZoLQrn1pjxXzgb31X4jLcy2)
3. [FBkWM9rkHJG3WgqP7DYk7831FRUTVLvabnQCZpgJdThu](https://explorer.solana.com/address/FBkWM9rkHJG3WgqP7DYk7831FRUTVLvabnQCZpgJdThu)
4. [5NFkCtQqgcpX7Cssao2eLBYiUBh84vFsdEPgqoBLP4bL](https://explorer.solana.com/address/5NFkCtQqgcpX7Cssao2eLBYiUBh84vFsdEPgqoBLP4bL)
5. [7mmYMzf32PgLCFR8SwfMduouU1caNGKMgfx5aytQ5riF](https://explorer.solana.com/address/7mmYMzf32PgLCFR8SwfMduouU1caNGKMgfx5aytQ5riF)

**The wallet CoinGecko lists as the token's developer:** [7iMt9Wehvi5xU9RogbD5wdxDbH1YY2bN7s7qPwkAaq5L](https://explorer.solana.com/address/7iMt9Wehvi5xU9RogbD5wdxDbH1YY2bN7s7qPwkAaq5L)

**All five send PHman to it, in one transaction:** [3ZGHotD7mJgavz1znuTpPjBNFpTH7i8DLVueHm7SNaL9G5V2v4AqYxqqSzmQpGGcz8hbu84iG3Roqc8vkuPFQRkp](https://explorer.solana.com/tx/3ZGHotD7mJgavz1znuTpPjBNFpTH7i8DLVueHm7SNaL9G5V2v4AqYxqqSzmQpGGcz8hbu84iG3Roqc8vkuPFQRkp)

**One of the five receives 32.999995 SOL later that day, as each of the others did:** [2haMdpNYbToUwozHu6D8FpSu1uasQ7W5tXhrnzciFHs2YEipx5Dfw8yHvWeVwU6RbfAfAGFcJVhKAV1wUWUfW4vL](https://explorer.solana.com/tx/2haMdpNYbToUwozHu6D8FpSu1uasQ7W5tXhrnzciFHs2YEipx5Dfw8yHvWeVwU6RbfAfAGFcJVhKAV1wUWUfW4vL)

---

## What a case proves
A published Luminol case establishes, from public data:
- **What happened:** each trade and transfer it lists is a Solana transaction you can open.
- **Who traded:** the wallet whose token balance moved, not the one that paid the fee.
- **How common it is:** shares and patterns are compared with 100 busy tokens, all measured the same way.
- **That the numbers are Luminol's:** the server only publishes findings it computed and signed.

We compared what the app shows with the transactions themselves, read from a public Solana RPC instead of the app's own data sources, on 15 December 2026:

| What was checked | Result |
|---|---|
| Trades: the right wallet, on the right side (7 tokens) | 54 of 54 match; 43 more were round trips, which count as neither a buy nor a sale |
| Every trade and transfer sampled from the two finished cases | 35 of 35 match |
| Sellers with a next buy: their sale and that buy (2 tokens) | 24 of 24 match |

## Run it locally
**Prerequisites:** Node.js 22 (22.12+) or 24+, and npm. For live data, a CoinGecko API key on the Analyst plan or higher and a free Helius key. For publishing, a Vercel Blob store.

```bash
git clone https://github.com/Ge0frey/Luminol.git
cd Luminol
npm install
cp .env.example .env   # then fill in the keys
npm run dev            # http://localhost:3000
```
The landing page, both finished cases (`/case/home`, `/case/backup`) and `/method` open right away, before you add any keys. Open http://localhost:3000/api/health to see which parts are configured.

**Environment variables** (names only; [`.env.example`](.env.example) says where to get each). All four stay on the server:
- `COINGECKO_API_KEY` (required for live data): tokens, trades, transfers and wallets.
- `HELIUS_API_KEY` (recommended): who really traded, and SOL transfers.
- `CASE_SIGNING_SECRET` (required to publish): signs findings.
- `BLOB_READ_WRITE_TOKEN` (required to publish; set for you on Vercel): stores cases in a private Vercel Blob store.

**Tests and other commands:**
```bash
npm test                     # 71 unit tests in 10 files
npm run typecheck
npm run lint
npm run build && npm start   # production build
npm run baseline             # take the 100-token sample again (needs both API keys)
```
The tests cover who each trade belongs to, the swap and transfer rules, the seller trail, both patterns, the sample files, signing and publishing, both wordings, and the bundled cases.

**Where to start reading:** `lib/rules/trader.ts` → `lib/rules/concentration.ts` → `lib/rules/edges.ts` → `lib/rules/trail.ts` → `lib/findings.ts` → `lib/server/cases.ts`. Tags such as F4 or SC2 in comments are our feature and screen numbers.

## Long Tail criteria: where to look
Built during Long Tail: Analytics, Data & Media with Coingecko Data (Superteam Earn), in December 2026. Luminol is a new project.

| Criterion | What Luminol does | Where to look |
|---|---|---|
| Usefulness | Takes a researcher or reporter from a token address to a page they can publish and readers can check | [The finished case](https://luminol.vercel.app/case/home); [Try it in two minutes](#try-it-in-two-minutes-no-wallet-needed) |
| CoinGecko data at work | Eleven onchain endpoints drive the screens; a twelfth picks the sample every share and pattern is compared with | [How Coingecko API is used](#how-coingecko-api-is-used); `lib/sources/coingecko.ts` |
| Execution | Address to published case, end to end in the live app; 71 unit tests | [What works](#what-works); `npm test` |
| Solana integration | Transactions are the evidence, balance changes decide who traded, SOL transfers continue the trail | [How Solana is used](#how-solana-is-used); [On chain](#on-chain) |
| Design and demo | The landing page draws a real finding, where one dot is one trade; findings read in plain or technical wording | [Demo video](https://youtu.be/j-udMIXwEH8); [Live app](https://luminol.vercel.app); [Screenshots](#screenshots) |
| Original, accurate insight people would share | Says how common a finding is, gives its ordinary explanation, and was checked on-chain | [What a case proves](#what-a-case-proves); [docs/accuracy.md](docs/accuracy.md) |

## Tech stack
Next.js 16, React 19, TypeScript · `@coingecko/coingecko-typescript` · Helius API · `@solana/addresses` · `react-force-graph-2d`, Apache ECharts · Vercel hosting, Blob and Runtime Cache · Vitest.

## Credits and licenses
- **Data:** token, wallet, trade and transfer data, [Powered by CoinGecko API](https://www.coingecko.com/en/api). SOL transfers and parsed transactions from [Helius](https://www.helius.dev). Findings are computed by Luminol.
- **Fonts:** Anybody and Archivo (SIL Open Font License), via Google Fonts.
- **Libraries:** Next.js, React, `react-force-graph-2d`, `@solana/addresses`, Vitest, `tsx` (MIT); `@coingecko/coingecko-typescript`, Apache ECharts, `@vercel/blob`, `@vercel/functions` (Apache-2.0).
