import "server-only";
import { tokenTrades } from "@/lib/sources/coingecko";
import { txChanges } from "@/lib/sources/helius";
import { cached, SourceError, type Fetched } from "@/lib/sources/cache";
import { byTrader, isWallet, tradesFromChanges } from "@/lib/rules/trader";
import type { Trade, Transfer, WalletTrade } from "@/lib/types";

export interface TokenTrades extends Fetched<Trade[]> {
  /** Why the trades are listed by fee payer instead of by trader, when they are. */
  note: string | null;
}

/** The screen asks for several parts of a token at once; they share one lookup. */
const running = new Map<string, Promise<TokenTrades>>();

/** The token's last 300 trades, one per transaction, each under the wallet that traded rather than the one that paid the network fee. */
export async function tradesOf(mint: string): Promise<TokenTrades> {
  const trades = await tokenTrades(mint);
  const key = `traders:v6:${mint}:${trades.capturedAt}`;
  const going = running.get(key);
  if (going) return going;
  const job = (async (): Promise<TokenTrades> => {
    try {
      const r = await cached(key, 24 * 3600, async () => {
        const txs = await txChanges([...new Set(trades.value.map((t) => t.signature))]);
        return byTrader(trades.value, mint, new Map(txs.map((x) => [x.signature, x])), isWallet);
      });
      return { ...trades, value: r.value, note: null };
    } catch (e) {
      const why = e instanceof SourceError && e.code === "not_configured" ? "Helius isn’t set up on this server" : "Helius didn’t answer";
      return { ...trades, value: byTrader(trades.value, mint, new Map(), isWallet), note: `${why}, so each trade is listed under the wallet that paid its network fee. Some traders let an app pay it for them.` };
    }
  })();
  running.set(key, job);
  try {
    return await job;
  } finally {
    running.delete(key);
  }
}

/**
 * The wallet's own trades hidden among its transfers: CoinGecko lists a wallet's trades only where it paid the fee,
 * so a swap an app paid for looks like a transfer to or from a pool. `known` are the trades CoinGecko does list.
 * `checked` is false when Helius couldn't say, and some of the transfers may then be swaps.
 */
export async function hiddenTrades(wallet: string, scope: string, transfers: Fetched<{ transfers: Transfer[] }>, known: ReadonlySet<string>): Promise<{ trades: WalletTrade[]; checked: boolean }> {
  const signatures = [...new Set(transfers.value.transfers.map((t) => t.signature))].filter((x) => !known.has(x));
  if (!signatures.length) return { trades: [], checked: true };
  try {
    const r = await cached(`hidden:v1:${wallet}:${scope}:${transfers.capturedAt}`, 24 * 3600, async () => tradesFromChanges(wallet, await txChanges(signatures)));
    return { trades: r.value, checked: true };
  } catch {
    return { trades: [], checked: false };
  }
}
