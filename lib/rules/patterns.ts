import type { Trade } from "@/lib/types";

export const LOOPING_RULE = { id: "looping", version: 4 } as const;
export const TOGETHER_RULE = { id: "together", version: 3 } as const;
export const LOOP_MIN_TRADES = 6;
export const LOOP_MAX_GAP = 0.1;
export const TOGETHER_MIN_SECONDS = 3;

export interface LoopMatch {
  wallet: string;
  trades: number;
  boughtUsd: number;
  soldUsd: number;
  /** |bought − sold| / larger side, 0–1. */
  gap: number;
  signatures: string[];
}

/**
 * Looping: one wallet, 6+ trades, total bought and sold within 10% of each other in USD. A transaction that buys
 * and sells at once (an arbitrage) leaves the wallet's balance as it was, so it isn't one of the trades counted here.
 */
export function looping(trades: Trade[]): LoopMatch[] {
  const by = new Map<string, Trade[]>();
  for (const t of trades) if (!t.roundTrip) by.set(t.wallet, [...(by.get(t.wallet) ?? []), t]);
  const out: LoopMatch[] = [];
  for (const [wallet, ts] of by) {
    if (ts.length < LOOP_MIN_TRADES) continue;
    const bought = ts.filter((t) => t.side === "buy").reduce((s, t) => s + t.usd, 0);
    const sold = ts.filter((t) => t.side === "sell").reduce((s, t) => s + t.usd, 0);
    if (bought <= 0 || sold <= 0) continue;
    const gap = Math.abs(bought - sold) / Math.max(bought, sold);
    if (gap <= LOOP_MAX_GAP) out.push({ wallet, trades: ts.length, boughtUsd: bought, soldUsd: sold, gap, signatures: ts.map((t) => t.signature) });
  }
  return out.sort((a, b) => b.trades - a.trades || a.wallet.localeCompare(b.wallet));
}

export interface TogetherMatch {
  wallets: [string, string];
  side: "buy" | "sell" | "both";
  seconds: string[];
  signatures: string[];
}

/**
 * Together: two wallets on the same side in the same second, in 3+ separate seconds. A transaction that buys and sells at
 * once is on neither side, so it matches nothing.
 */
export function together(trades: Trade[]): TogetherMatch[] {
  const bySecond = new Map<string, Trade[]>();
  for (const t of trades) {
    if (t.roundTrip) continue;
    const key = `${t.at.slice(0, 19)}|${t.side}`;
    bySecond.set(key, [...(bySecond.get(key) ?? []), t]);
  }
  const pairs = new Map<string, { seconds: Set<string>; sides: Set<string>; signatures: Set<string> }>();
  for (const [key, ts] of bySecond) {
    const wallets = [...new Set(ts.map((t) => t.wallet))].sort();
    for (let i = 0; i < wallets.length; i++)
      for (let j = i + 1; j < wallets.length; j++) {
        const id = `${wallets[i]}|${wallets[j]}`;
        const p = pairs.get(id) ?? { seconds: new Set(), sides: new Set(), signatures: new Set() };
        const [second, side] = key.split("|");
        p.seconds.add(second);
        p.sides.add(side);
        for (const t of ts) if (t.wallet === wallets[i] || t.wallet === wallets[j]) p.signatures.add(t.signature);
        pairs.set(id, p);
      }
  }
  const out: TogetherMatch[] = [];
  for (const [id, p] of pairs) {
    if (p.seconds.size < TOGETHER_MIN_SECONDS) continue;
    const [a, b] = id.split("|");
    out.push({ wallets: [a, b], side: p.sides.size > 1 ? "both" : (([...p.sides][0]) as "buy" | "sell"), seconds: [...p.seconds].sort(), signatures: [...p.signatures] });
  }
  return out.sort((x, y) => y.seconds.length - x.seconds.length || x.wallets[0].localeCompare(y.wallets[0]));
}
