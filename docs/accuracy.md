# How Luminol counts, and how the numbers were checked

Luminol says things like "five wallets made 218 of the last 300 trades". This page shows how raw trade and transfer rows become a sentence like that, and how the results compare with the transactions on Solana. The rules and their thresholds are on the [Method page](https://luminol.vercel.app/method).

## From raw rows to findings

| What the raw data does | What Luminol does | Why it matters |
|---|---|---|
| Lists a swap once for every pool it passed through | Adds the rows up into one trade per wallet and transaction, and reads back until there are 300 | On five busy tokens, 300 rows were only 204 to 258 trades |
| Names the address that sent the transaction, which can be an app paying for its users | Gives the trade to the wallet whose token balance moved | On one token, a single app's address was listed for 47 of 300 trades made by at least 21 other wallets |
| Puts two wallets' trades in one transaction, when one buys what the other sells | Matches each side of the transaction separately, by direction and amount | In 148 of the 152 transactions behind the PHman finding, one wallet bought while another sold |
| Includes transactions that buy and sell at once and leave the balance where it was | Counts a round trip as a trade, but as neither a buy nor a sale | Arbitrage doesn't look like wallets trading together |
| Lists each stop of a longer swap as a trade | Confirms a next buy against the wallet's own balance | A token the wallet only passed through isn't its next buy |
| Lists both halves of a swap as transfers | Removes them, also when an app paid for the swap | On PHman, 1,507 swap legs come out and 13 direct transfers remain |

The code is in [`lib/rules/trader.ts`](../lib/rules/trader.ts), [`lib/rules/edges.ts`](../lib/rules/edges.ts) and [`lib/rules/trail.ts`](../lib/rules/trail.ts), with tests of the same names in [`tests/`](../tests).

## Checked against Solana

We compared what the app shows with the transactions themselves, read from a public Solana RPC rather than from CoinGecko or Helius, which the app uses. These runs are from 15 December 2026:

| What was checked | Result |
|---|---|
| Transfers drawn in the graph, 2 tokens | 13 of 13 match |
| Trades: the right wallet, on the right side, 7 tokens | 54 of 54 match; 43 more were round trips, which count as neither a buy nor a sale |
| Trades and transfers sampled from the two finished cases | 35 of 35 match |
| Every seller with a next buy, 2 tokens, in the live app | 24 of 24 match |

## The sample behind "27 of 100"

[`scripts/baseline.ts`](../scripts/baseline.ts) reads the 100 most traded Solana tokens over 24 hours, from pools holding $10,000 or more, and runs the app's own rules on each. That threshold keeps out near-empty pools where a few wallets trade large volume back and forth. The results are in [`data/baseline/`](../data/baseline):

| Measurement | Sampled tokens |
|---|---|
| Five wallets made 72.7% of the trades or more, as on PHman | 27 of 100 |
| At least one pair of wallets trading together | 33 of 100 |
| At least one wallet whose buys and sales almost cancel out | 56 of 100 |

A finding is compared with the sample only when both used the same version of the rule.

## Check one yourself
1. Open the [finished case](https://luminol.vercel.app/case/home), then "How do we know?" under any finding.
2. Open a signature in Solana Explorer.
3. Compare the token balance changes with what Luminol says the wallet did.

For the transfer at the center of that case, [this transaction](https://explorer.solana.com/tx/3ZGHotD7mJgavz1znuTpPjBNFpTH7i8DLVueHm7SNaL9G5V2v4AqYxqqSzmQpGGcz8hbu84iG3Roqc8vkuPFQRkp) shows:

| Wallet | PHman sent |
|---|---|
| `FBkW…dThu` | 27,833,755 |
| `5NFk…P4bL` | 25,597,894 |
| `7LhJ…Lcy2` | 24,982,455 |
| `7mmY…5riF` | 23,090,833 |
| `Deaf…22TJ` | 22,129,668 |

Two more wallets, `5XDh…6fbk` and `2mGj…bCz5`, sent 32,463,636 and 20,554,794. Everything went to `7iMt…aq5L`, the address CoinGecko lists as the developer.
