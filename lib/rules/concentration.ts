import type { Trade, Window } from "@/lib/types";

export const CONCENTRATION_RULE = { id: "top5-share", version: 4 } as const;
/** Below this many trades the share is not compared with the sample. */
export const MIN_TRADES = 30;

export interface Concentration {
  topWallets: number;
  topTrades: number;
  trades: number;
  wallets: number;
  /** Share of trades made by the top wallets, 0–100, one decimal. */
  sharePct: number;
  ranked: { wallet: string; trades: number }[];
  window: Window | null;
}

/** F2: "N wallets made X% of the last trades". Counts trades per wallet; anomalous trades count too. */
export function concentration(trades: Trade[], topWallets = 5): Concentration {
  const counts = new Map<string, number>();
  for (const t of trades) counts.set(t.wallet, (counts.get(t.wallet) ?? 0) + 1);
  const ranked = [...counts.entries()]
    .map(([wallet, n]) => ({ wallet, trades: n }))
    .sort((a, b) => b.trades - a.trades || a.wallet.localeCompare(b.wallet));
  const topTrades = ranked.slice(0, topWallets).reduce((sum, r) => sum + r.trades, 0);
  return {
    topWallets,
    topTrades,
    trades: trades.length,
    wallets: ranked.length,
    sharePct: trades.length ? Math.round((1000 * topTrades) / trades.length) / 10 : 0,
    ranked,
    window: windowOf(trades.map((t) => t.at)),
  };
}

export function windowOf(times: string[]): Window | null {
  if (!times.length) return null;
  const sorted = [...times].sort();
  return { from: sorted[0], to: sorted[sorted.length - 1] };
}
