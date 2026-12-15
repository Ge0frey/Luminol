import type { Trade, WalletTrade } from "@/lib/types";

export const TRAIL_RULE = { id: "seller-trail", version: 4 } as const;
export const SELLERS_CHECKED = 25;

export type TrailOutcome =
  | { kind: "next"; token: string; symbol: string | null; at: string; signature: string }
  | { kind: "none"; secondsSinceSale: number }
  | { kind: "history" };

export interface SellerResult {
  wallet: string;
  soldUsd: number;
  lastSaleAt: string;
  lastSaleSignature: string;
  /** The wallet that paid the last sale's network fee, when it wasn't the seller. */
  paidBy?: string;
  machineLike: boolean;
  outcome: TrailOutcome;
}

export interface Band {
  key: string;
  label: string;
  kind: "next" | "none" | "history";
  wallets: string[];
}

/** The 25 largest net sellers of the token in the window, largest first. A round trip sells nothing, so it only counts as activity. */
export function topSellers(trades: Trade[], n = SELLERS_CHECKED): { wallet: string; soldUsd: number; lastSaleAt: string; lastSaleSignature: string; paidBy?: string; tradesOfToken: number }[] {
  const by = new Map<string, { sold: number; bought: number; last: Trade | null; count: number }>();
  for (const t of trades) {
    const r = by.get(t.wallet) ?? { sold: 0, bought: 0, last: null, count: 0 };
    r.count++;
    if (t.roundTrip) {
      // Counted above; nothing left the wallet.
    } else if (t.side === "sell") {
      r.sold += t.usd;
      if (!r.last || t.at > r.last.at) r.last = t;
    } else r.bought += t.usd;
    by.set(t.wallet, r);
  }
  return [...by.entries()]
    .filter(([, r]) => r.last && r.sold - r.bought > 0)
    .map(([wallet, r]) => ({ wallet, soldUsd: r.sold - r.bought, lastSaleAt: r.last!.at, lastSaleSignature: r.last!.signature, ...(r.last!.paidBy ? { paidBy: r.last!.paidBy } : {}), tradesOfToken: r.count }))
    .sort((a, b) => b.soldUsd - a.soldUsd || a.wallet.localeCompare(b.wallet))
    .slice(0, n);
}

/** Buys after the sale that could be the next move, oldest first: not the token itself, SOL or a stablecoin. */
export function laterBuys(token: string, lastSaleAt: string, trades: WalletTrade[], ignore: Set<string>): WalletTrade[] {
  return trades.filter((t) => t.side === "buy" && t.at > lastSaleAt && t.token !== token && !ignore.has(t.token)).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** Drops the stops of a longer swap: tokens the wallet both bought and sold in one transaction. */
export function withoutStops(trades: WalletTrade[]): WalletTrade[] {
  const sides = new Map<string, Set<string>>();
  const key = (t: WalletTrade) => `${t.signature}|${t.token}`;
  for (const t of trades) sides.set(key(t), (sides.get(key(t)) ?? new Set()).add(t.side));
  return trades.filter((t) => sides.get(key(t))!.size === 1);
}

/**
 * F5: what a seller bought next. The first buy after the last sale of the token, ignoring the token itself, SOL and stablecoins.
 * `reachesSale` is false when we couldn't read every trade back to that sale, so we can't see what came right after.
 */
export function nextMove(args: {
  token: string;
  lastSaleAt: string;
  walletTrades: WalletTrade[];
  ignore: Set<string>;
  reachesSale: boolean;
  now: string;
}): TrailOutcome {
  const after = laterBuys(args.token, args.lastSaleAt, args.walletTrades, args.ignore);
  if (after.length) return { kind: "next", token: after[0].token, symbol: after[0].tokenSymbol, at: after[0].at, signature: after[0].signature };
  if (!args.reachesSale) return { kind: "history" };
  return { kind: "none", secondsSinceSale: Math.max(0, Math.round((Date.parse(args.now) - Date.parse(args.lastSaleAt)) / 1000)) };
}

/**
 * Machine-like: 10 or more trades of the token, or 5 or more tokens traded (this one included), or a buy and a sale of
 * the same token within 30 seconds in separate transactions. Pass the wallet's trades in the analysis window;
 * SOL and stablecoins in `ignore` don't count as tokens. The two legs of one swap share a signature and never count.
 */
export function machineLike(tradesOfToken: number, walletTrades: WalletTrade[], ignore: Set<string> = new Set()): boolean {
  if (tradesOfToken >= 10) return true;
  const legs = walletTrades.filter((t) => !ignore.has(t.token));
  if (new Set(legs.map((t) => t.token)).size >= 5) return true;
  const byToken = new Map<string, WalletTrade[]>();
  for (const t of legs) byToken.set(t.token, [...(byToken.get(t.token) ?? []), t]);
  for (const list of byToken.values()) {
    const sorted = [...list].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1];
      const b = sorted[i];
      if (a.side !== b.side && a.signature !== b.signature && Date.parse(b.at) - Date.parse(a.at) <= 30_000) return true;
    }
  }
  return false;
}

/** Every seller lands in exactly one band: a next token, "no later buy seen" or "not enough history". */
export function bands(results: SellerResult[], maxTokens = 5): Band[] {
  const byToken = new Map<string, { symbol: string | null; wallets: string[] }>();
  const none: string[] = [];
  const history: string[] = [];
  for (const r of results) {
    if (r.outcome.kind === "next") {
      const b = byToken.get(r.outcome.token) ?? { symbol: r.outcome.symbol, wallets: [] };
      b.wallets.push(r.wallet);
      byToken.set(r.outcome.token, b);
    } else if (r.outcome.kind === "none") none.push(r.wallet);
    else history.push(r.wallet);
  }
  const tokens = [...byToken.entries()].sort((a, b) => b[1].wallets.length - a[1].wallets.length || a[0].localeCompare(b[0]));
  const out: Band[] = tokens.slice(0, maxTokens).map(([token, b]) => ({ key: token, label: b.symbol ?? `${token.slice(0, 4)}…${token.slice(-4)}`, kind: "next", wallets: b.wallets }));
  const rest = tokens.slice(maxTokens).flatMap(([, b]) => b.wallets);
  if (rest.length) out.push({ key: "other", label: "Other tokens", kind: "next", wallets: rest });
  if (none.length) out.push({ key: "none", label: "No later buy seen", kind: "none", wallets: none });
  if (history.length) out.push({ key: "history", label: "Not enough history", kind: "history", wallets: history });
  return out;
}
