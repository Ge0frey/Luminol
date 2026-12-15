# Luminol

Luminol is an investigation tool for Solana tokens. It shows you which wallets are trading a token and where the money goes, then turns what you find into a shareable link so that anyone can view the breakdown.

Checking one token today means moving between an explorer, a holder list, a risk checker and a chart, and none of them shows where the money went next. Luminol starts from a token address, shows who trades it, draws who sent what to whom, and lets you publish any finding as a frozen page. A reader opens that page without an account and checks every claim through its transaction signatures.

**Built for** Long Tail (CoinGecko API × Superteam), Analytics, Data & Media · **Try it:** https://luminol.vercel.app · **A finished case:** https://luminol.vercel.app/case/home

![A published case: findings on the left, the saved money graph on the right](docs/case.png)

## Demo: try it in two minutes
1. Open the [finished case](https://luminol.vercel.app/case/home) and select any wallet in the graph to see its trades and signatures.
2. Paste a token address, for example `7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump`, and open **Flows** to follow the money.
3. Pin something, open **Draft**, and publish. Your case gets its own link. No wallet or sign-in is needed.

## What works
| Part | What it does | Proof |
|---|---|---|
| Open any address | A token, pool or wallet opens the right screen; anything else is explained without an API call | `lib/server/resolve.ts` |
| Token | Holders, traders, price, and how much of the last 300 trades five wallets made | `lib/rules/concentration.ts`, `tests/concentration.test.ts` |
| Flows | Direct transfers as a graph, with swaps and pools taken out | `lib/rules/edges.ts`, `tests/edges.test.ts` |
| Seller trail | What the 25 largest sellers bought next | `lib/rules/trail.ts`, `tests/trail.test.ts` |
| Patterns | Wallets that trade in the same second, and wallets that trade in a loop | `lib/rules/patterns.ts`, `tests/patterns.test.ts` |
| Base rates | Each share and pattern is compared with 100 sampled tokens | `data/baseline/`, `scripts/baseline.ts`, `tests/baseline.test.ts` |
| Cases | Pin, order, annotate, publish; the page is frozen and carries a fingerprint | `lib/server/cases.ts`, `lib/findings.ts`, `tests/findings.test.ts` |
| Plain and technical wording | One switch rewords every finding; the numbers stay the same | `lib/text/findings.ts` |

Nothing on these screens is simulated. The two cases inside the app (`data/cases/`) are real investigations of live tokens, captured on the date they show, so they also open when no data source answers.

## Judging criteria
| Criterion | What we built | Where to look |
|---|---|---|
| Usefulness | From a token address to a shareable case, without an account | The three steps above |
| CoinGecko data at work | Eleven CoinGecko endpoints in the app, each behind a visible part of it, and one more for the sample | [How Coingecko API is used](#how-coingecko-api-is-used) |
| Execution | Typed rules with unit tests; every panel fails alone and says why | `npm test`, `components/States.tsx` |
| Solana integration | Every finding points to Solana transactions; trades are assigned from on-chain balance changes | [How Solana is used](#how-solana-is-used) |
| Design and demo | The landing page draws a real finding, dot by dot: one dot is one trade | https://luminol.vercel.app |
| Original and accurate insight | Findings say how common they are and name the innocent explanation | https://luminol.vercel.app/method |

## How Coingecko API is used
All calls run on the server through the official TypeScript SDK, in `lib/sources/coingecko.ts`.

| Data (`/onchain/...`) | What it drives |
|---|---|
| Token info; token with top pools | Name, price, developer address, pools |
| Top holders, with profit | Holder bars, graph starting points |
| Top traders, with labels | Trader table, graph starting points, wallet names |
| Token trades, paged back to 300 trades | Trade concentration, both patterns, largest sellers |
| Pool; pool OHLCV | Opening a pool address; the price chart |
| Wallet transfers | The streams in the money graph |
| Wallet trades | The seller trail and the wallet panel |
| Wallet balances; wallet profit and loss | The wallet panel |
| Pools filter, by volume and reserves | The 100-token sample behind the base rates (`scripts/baseline.ts`) |

Two things CoinGecko's trade list doesn't settle by itself, and how Luminol handles them (`lib/rules/trader.ts`, `tests/trader.test.ts`):
- A swap is listed once per pool it passed through, so its parts are added up into one trade.
- It names the wallet that paid the fee, which can be an app paying for others. Luminol gives each side of a trade to the wallet whose balance really moved.

## How Solana is used
- **Every finding rests on Solana transactions.** "How do we know?" lists signatures that open in Solana Explorer.
- **Who traded** comes from each transaction's token balance changes, read through Helius.
- **SOL transfers** from Helius join the graph when you expand a wallet, because token data alone stops at the sale.
- **Pools and vaults** have addresses no private key exists for. Luminol tests for that with `@solana/addresses`, draws them as program accounts, and won’t follow money through them.

Code: `lib/sources/helius.ts`, `lib/rules/edges.ts`, `lib/server/wallet.ts`.

![Where a token's money went](docs/flows.png)

## How it works
The browser asks the app's own API routes. The server reads CoinGecko and Helius, runs plain TypeScript rules over the result, and signs each finding. Publishing accepts only signed findings, so a changed number is refused. A published case is stored once and never edited; a correction makes a new version that links to the old one.

Start here: `lib/rules/trader.ts` → `lib/rules/concentration.ts` → `lib/rules/edges.ts` → `lib/findings.ts` → `lib/server/cases.ts`.

![Patterns, with their base rates](docs/patterns.png)

## Code layout
| Folder | What's in it |
|---|---|
| `app/` | Pages, and the API routes under `app/api/` |
| `components/` | Screens, the graph, the landing page |
| `lib/rules/` | Every rule and threshold, as pure functions |
| `lib/sources/` | CoinGecko and Helius clients |
| `lib/server/` | What the API routes do: token, wallet, flows, sellers, patterns, cases |
| `lib/text/` | Plain and technical wording |
| `data/` | The two bundled cases and the base rates |
| `scripts/` | `baseline.ts` retakes the sample; `key-usage.ts` shows your CoinGecko quota |
| `tests/` | Unit tests |

Tags such as F4 or SC2 in test names and comments are our feature and screen numbers.

## Tech stack
Next.js 16, React 19 and TypeScript · `@coingecko/coingecko-typescript` · Helius API · `@solana/addresses` · `react-force-graph-2d` · Apache ECharts · Vercel hosting, Blob and Runtime Cache · Vitest

## Prerequisites
Node.js 22.12 or later in the 22 line, or 24 and up (tested on 22.15.1, Linux), and npm.

## Setup
```bash
npm install
cp .env.example .env    # then fill it in
```
With an empty `.env`, the landing page, the two finished cases and the Method page still open.

## Run
```bash
npm run dev             # http://localhost:3000
npm run build && npm start   # or a production build
```

## Environment variables
| Variable | Required | What it's for | Without it |
|---|---|---|---|
| `COINGECKO_API_KEY` | For live data | Token and wallet data (Analyst plan or higher) | Only the bundled cases open |
| `HELIUS_API_KEY` | Recommended | Who really traded, and SOL transfers (free plan works) | Trades stay under the fee payer and the finding says so |
| `CASE_SIGNING_SECRET` | To publish | Signs findings | Publishing is off and says why |
| `BLOB_READ_WRITE_TOKEN` | To publish, outside Vercel | Stores cases in a private Vercel Blob store | Publishing is off and says why |

All four stay on the server. `.env.example` says where to get each one.

## Tests
```bash
npm test            # the rules, findings, base-rate files and bundled cases
npm run typecheck
npm run lint
```

## Known limitations
- Luminol reads a token's last 300 trades. On a busy token that covers only a few minutes; each finding gives its window.
- The free Helius plan answers about two calls a second, so a graph can come back partly checked. The screen and the pinned finding both say so.
- Some addresses trade through an app without signing each transaction. They count as wallets.
- CoinGecko marks its holder and trader data as beta.
- Luminol doesn't know who owns a wallet or why it traded, and gives no risk score.

## Credits
Token, wallet, trade and transfer data: [Powered by CoinGecko API](https://www.coingecko.com/en/api). SOL transfers and parsed transactions: [Helius](https://www.helius.dev). Findings are computed by Luminol.
