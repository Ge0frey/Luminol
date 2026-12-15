import type { BaseRate, Edge, Finding, GraphNode, TradeRef, Window } from "@/lib/types";
import { CONCENTRATION_RULE, type Concentration } from "@/lib/rules/concentration";
import { LOOPING_RULE, TOGETHER_RULE, type LoopMatch, type TogetherMatch } from "@/lib/rules/patterns";
import { TRAIL_RULE, type Band, type SellerResult } from "@/lib/rules/trail";
import { EDGE_RULE } from "@/lib/rules/edges";

export const WALLET_RULE = { id: "wallet-profile", version: 1 } as const;
import { createHash } from "node:crypto";

export type Unsigned = Omit<Finding, "proof">;

interface Subject {
  address: string;
  symbol: string | null;
}

/** A stable id from the finding's content, so the same finding pinned twice is the same item. */
function idOf(parts: unknown[]): string {
  return `fnd_${createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 12)}`;
}

/** Signatures that let a reader check a finding: a sample, at most this many. */
const SIG_SAMPLE = 12;
/** Trades kept per named wallet. */
const TRADES_PER_WALLET = 10;

/** The named wallets' trades, newest first, at most TRADES_PER_WALLET each. */
export function namedTrades(trades: TradeRef[], wallets: string[]): TradeRef[] {
  const keep = new Set(wallets);
  const count = new Map<string, number>();
  return [...trades]
    .filter((t) => keep.has(t.wallet))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .filter((t) => {
      const n = count.get(t.wallet) ?? 0;
      count.set(t.wallet, n + 1);
      return n < TRADES_PER_WALLET;
    })
    .map((t) => ({ wallet: t.wallet, side: t.side, at: t.at, usd: t.usd, signature: t.signature, ...(t.roundTrip ? { roundTrip: true } : {}), ...(t.token ? { token: t.token, symbol: t.symbol ?? null } : {}) }));
}

export function concentrationFinding(token: Subject, c: Concentration, signatures: string[], baseRate: BaseRate | null, capturedAt: string, trades: TradeRef[] = []): Unsigned {
  const wallets = c.ranked.slice(0, c.topWallets).map((r) => r.wallet);
  const values = { symbol: token.symbol, topWallets: c.topWallets, topTrades: c.topTrades, trades: c.trades, wallets: c.wallets, sharePct: c.sharePct, counts: c.ranked.map((r) => r.trades) };
  return {
    id: idOf(["trade_concentration", token.address, values, c.window, capturedAt]),
    kind: "trade_concentration",
    subject: { type: "token", ...token },
    values,
    rule: { ...CONCENTRATION_RULE },
    window: c.window,
    baseRate,
    signatures: [...new Set(signatures)].slice(0, SIG_SAMPLE),
    capturedAt,
    wallets,
    trades: namedTrades(trades, wallets),
  };
}

export function trailFinding(token: Subject, results: SellerResult[], b: Band[], window: Window | null, capturedAt: string): Unsigned {
  const human = results.filter((r) => !r.machineLike);
  const top = b.find((x) => x.kind === "next" && x.key !== "other");
  const waits = results.flatMap((r) => (r.outcome.kind === "none" ? [r.outcome.secondsSinceSale] : [])).sort((x, y) => x - y);
  const values = {
    symbol: token.symbol,
    checked: results.length,
    none: results.filter((r) => r.outcome.kind === "none").length,
    history: results.filter((r) => r.outcome.kind === "history").length,
    // How long the typical "no later buy" seller had to buy again before we looked: the finding means little without it.
    sinceSale: waits.length ? waits[Math.floor(waits.length / 2)] : null,
    topSymbol: top?.label ?? null,
    topCount: top?.wallets.length ?? 0,
    checkedHuman: human.length,
    noneHuman: human.filter((r) => r.outcome.kind === "none").length,
    boughtHuman: human.filter((r) => r.outcome.kind === "next").length,
    machine: results.length - human.length,
  };
  const sigs = results.flatMap((r) => [r.lastSaleSignature, ...(r.outcome.kind === "next" ? [r.outcome.signature] : [])]);
  return {
    id: idOf(["seller_trail", token.address, values, window, capturedAt]),
    kind: "seller_trail",
    subject: { type: "token", ...token },
    values,
    rule: { ...TRAIL_RULE },
    window,
    baseRate: null,
    signatures: [...new Set(sigs)].slice(0, SIG_SAMPLE),
    capturedAt,
    wallets: results.map((r) => r.wallet),
    trades: results.flatMap((r): TradeRef[] => [
      { wallet: r.wallet, side: "sell", at: r.lastSaleAt, usd: r.soldUsd, signature: r.lastSaleSignature },
      ...(r.outcome.kind === "next" ? [{ wallet: r.wallet, side: "buy" as const, at: r.outcome.at, usd: null, signature: r.outcome.signature, token: r.outcome.token, symbol: r.outcome.symbol }] : []),
    ]),
  };
}

export function loopingFinding(token: Subject, matches: LoopMatch[], trades: number, window: Window | null, baseRate: BaseRate | null, capturedAt: string, all: TradeRef[] = []): Unsigned {
  const top = matches[0];
  const values = { symbol: token.symbol, found: matches.length > 0, matches: matches.length, trades, loopTrades: top?.trades ?? 0, gapPct: top ? Math.round(top.gap * 1000) / 10 : 0 };
  return {
    id: idOf(["looping", token.address, values, window, capturedAt]),
    kind: "looping",
    subject: { type: "token", ...token },
    values,
    rule: { ...LOOPING_RULE },
    window,
    baseRate,
    signatures: [...new Set(top?.signatures ?? [])].slice(0, SIG_SAMPLE),
    capturedAt,
    wallets: matches.map((m) => m.wallet),
    trades: namedTrades(all, matches.slice(0, 1).map((m) => m.wallet)),
  };
}

export function togetherFinding(token: Subject, matches: TogetherMatch[], trades: number, window: Window | null, baseRate: BaseRate | null, capturedAt: string, all: TradeRef[] = []): Unsigned {
  const top = matches[0];
  const values = { symbol: token.symbol, found: matches.length > 0, pairs: matches.length, trades, seconds: top?.seconds.length ?? 0, side: top?.side ?? null, matchedSeconds: top?.seconds ?? [] };
  return {
    id: idOf(["together", token.address, values, window, capturedAt]),
    kind: "together",
    subject: { type: "token", ...token },
    values,
    rule: { ...TOGETHER_RULE },
    window,
    baseRate,
    signatures: [...new Set(top?.signatures ?? [])].slice(0, SIG_SAMPLE),
    capturedAt,
    wallets: top ? [...top.wallets] : [],
    trades: namedTrades(all, top ? [...top.wallets] : []),
  };
}

export function graphFinding(token: Subject, g: { nodes: GraphNode[]; edges: Edge[]; total: number; removedSwapLegs: number; unchecked?: number; unread?: number }, window: Window | null, capturedAt: string): Unsigned {
  const largest = g.edges.find((e) => e.usdNow !== null) ?? null;
  // Only addresses with a transfer count as "money between": a wallet that was read and moved nothing isn't one.
  const wallets = [...new Set(g.edges.flatMap((e) => [e.from, e.to]))];
  const values = {
    symbol: token.symbol,
    nodes: wallets.length,
    edges: g.edges.length,
    total: g.total,
    removedSwapLegs: g.removedSwapLegs,
    // Wallets whose swaps couldn't be told from transfers, and wallets that couldn't be read at all.
    unchecked: g.unchecked ?? 0,
    unread: g.unread ?? 0,
    solEdges: g.edges.filter((e) => e.kind === "sol").length,
    largestUsd: largest?.usdNow === undefined || largest?.usdNow === null ? null : Math.round(largest.usdNow),
    largestFrom: largest?.from ?? null,
    largestTo: largest?.to ?? null,
  };
  return {
    id: idOf(["graph_view", token.address, values, g.edges.map((e) => e.signatures[0]), capturedAt]),
    kind: "graph_view",
    subject: { type: "token", ...token },
    values,
    rule: { ...EDGE_RULE },
    window,
    baseRate: null,
    signatures: [...new Set(g.edges.flatMap((e) => e.signatures.slice(0, 1)))].slice(0, SIG_SAMPLE),
    capturedAt,
    wallets,
    graph: { nodes: g.nodes, edges: g.edges, total: g.total, removedSwapLegs: g.removedSwapLegs },
  };
}

export interface WalletFacts {
  type: string;
  label: string | null;
  labelSource: string | null;
  days: number;
  trades: number;
  /** Of those, the trades that moved none of its own tokens. */
  paidOnly?: number;
  /** True when the wallet has more trades than one page holds: `trades` is then a lower bound. */
  more: boolean;
  counterparties: number | null;
  holdingsUsd: number | null;
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  solIn: number | null;
  solOut: number | null;
}

/** A wallet as pinned from its panel: CoinGecko's holdings and profit, its trades in the window, Helius's SOL totals. */
export function walletFinding(address: string, w: WalletFacts, signatures: string[], window: Window, capturedAt: string): Unsigned {
  const values = { ...w };
  return {
    id: idOf(["wallet_profile", address, values, window, capturedAt]),
    kind: "wallet_profile",
    subject: { type: "wallet", address, symbol: null },
    values,
    rule: { ...WALLET_RULE },
    window,
    baseRate: null,
    signatures: [...new Set(signatures)].slice(0, SIG_SAMPLE),
    capturedAt,
    wallets: [address],
  };
}

/** Kinds that compare against a sample. The seller trail and graph views are descriptive and carry no base rate. */
export const HAS_BASE_RATE: Record<Finding["kind"], boolean> = {
  trade_concentration: true,
  looping: true,
  together: true,
  seller_trail: false,
  graph_view: false,
  wallet_profile: false,
};
