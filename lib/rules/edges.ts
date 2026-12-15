import type { Edge, GraphNode, NodeType, Transfer } from "@/lib/types";

export const EDGE_RULE = { id: "edges", version: 1 } as const;
export const MAX_EDGES = 60;
/** A wallet with this many counterparties on one page of transfers is a busy address (an exchange, a router). */
export const BUSY_COUNTERPARTIES = 100;
/** Native SOL transfers below this value are fees, rent and dust, not money moving on. */
export const SOL_DUST_USD = 1;

export interface EdgeInput {
  transfers: Transfer[];
  /** Signatures of the wallets' own trades in the window, including anomalous ones: these transfers are swap legs. */
  tradeSignatures: Set<string>;
  /** Current USD price per token address; missing means unpriced. */
  prices: Map<string, number>;
  minUsd?: number;
  limit?: number;
}

export interface EdgeResult {
  edges: Edge[];
  total: number;
  removedSwapLegs: number;
  removedDust: number;
  removedMissingSide: number;
}

/** F4 and F6: turn raw transfers into merged, directed edges, dropping swap legs, mints, burns and SOL dust. */
export function buildEdges(input: EdgeInput): EdgeResult {
  const { transfers, tradeSignatures, prices } = input;
  const minUsd = input.minUsd ?? 0;
  const limit = input.limit ?? MAX_EDGES;
  let removedSwapLegs = 0;
  let removedDust = 0;
  let removedMissingSide = 0;
  const seen = new Set<string>();
  const merged = new Map<string, Edge>();

  for (const t of transfers) {
    // The same transfer can arrive from both ends of an expand; count it once.
    const once = `${t.signature}|${t.from}|${t.to}|${t.token}|${t.amount}`;
    if (seen.has(once)) continue;
    seen.add(once);
    if (tradeSignatures.has(t.signature)) {
      removedSwapLegs++;
      continue;
    }
    if (!t.from || !t.to || t.from === t.to) {
      removedMissingSide++;
      continue;
    }
    const kind = t.source === "helius" ? "sol" : "token";
    const price = prices.get(t.token);
    const usd = price === undefined ? null : t.amount * price;
    if (kind === "sol" && usd !== null && usd < SOL_DUST_USD) {
      removedDust++;
      continue;
    }
    const key = `${t.from}>${t.to}>${t.token}`;
    const e = merged.get(key);
    if (!e) {
      merged.set(key, {
        from: t.from,
        to: t.to,
        token: t.token,
        symbol: t.symbol ?? (kind === "sol" ? "SOL" : "token"),
        kind,
        amount: t.amount,
        usdNow: usd,
        count: 1,
        firstAt: t.at,
        lastAt: t.at,
        signatures: [t.signature],
        source: t.source,
      });
    } else {
      e.amount += t.amount;
      e.usdNow = e.usdNow === null || usd === null ? null : e.usdNow + usd;
      e.count++;
      if (t.at < e.firstAt) e.firstAt = t.at;
      if (t.at > e.lastAt) e.lastAt = t.at;
      if (!e.signatures.includes(t.signature)) e.signatures.push(t.signature);
    }
  }

  const all = [...merged.values()].filter((e) => minUsd <= 0 || (e.usdNow ?? 0) >= minUsd);
  // Largest current value first; unpriced edges last, largest amount first among them.
  all.sort((a, b) => {
    if (a.usdNow === null && b.usdNow === null) return b.amount - a.amount;
    if (a.usdNow === null) return 1;
    if (b.usdNow === null) return -1;
    return b.usdNow - a.usdNow;
  });
  return { edges: all.slice(0, limit), total: all.length, removedSwapLegs, removedDust, removedMissingSide };
}

/** Node type. A developer's address is named as the developer's even when it is also busy: that is what a reader needs to know. */
export function classifyNode(args: { offCurve: boolean; busy: boolean; developer: boolean }): NodeType {
  if (args.offCurve) return "program";
  if (args.developer) return "developer";
  if (args.busy) return "busy";
  return "wallet";
}

/** Program accounts and busy addresses can't be expanded. */
export function expandable(node: Pick<GraphNode, "type"> & { busy?: boolean }): { ok: boolean; reason: string | null } {
  if (node.type === "program") return { ok: false, reason: "A program account (a pool, vault or multisig) holds money for many people, so its transfers don’t belong to one person." };
  if (node.busy || node.type === "busy") return { ok: false, reason: `A busy address: it sent to or received from ${BUSY_COUNTERPARTIES} or more addresses on one page of transfers, like an exchange.` };
  return { ok: true, reason: null };
}

/** Addresses on the other side of a wallet's transfers. Swaps don't count: trading through many pools doesn't make a wallet an exchange. */
export function counterpartyCount(wallet: string, transfers: Transfer[], swaps: ReadonlySet<string>): number {
  const set = new Set<string>();
  for (const t of transfers) if (!swaps.has(t.signature)) set.add(t.from === wallet ? t.to : t.from);
  return set.size;
}

/**
 * Signatures whose SOL rows are not money sent between wallets, so they are left out like swap legs:
 * - an exchange: the wallet sent one asset and received another (a swap, or a wrap or unwrap of SOL);
 * - SOL the wallet received in a transaction it paid for itself: its own operation, such as closing a
 *   temporary token account inside a swap, not a transfer another wallet made.
 */
export function exchangeSignatures(rows: { signature: string; direction: "in" | "out"; mint: string; feePayer?: string | null }[], wallet?: string): Set<string> {
  const ins = new Map<string, Set<string>>();
  const outs = new Map<string, Set<string>>();
  for (const r of rows) {
    const m = r.direction === "in" ? ins : outs;
    if (!m.has(r.signature)) m.set(r.signature, new Set());
    m.get(r.signature)!.add(r.mint);
  }
  const found = new Set<string>();
  if (wallet) for (const r of rows) if (r.direction === "in" && r.feePayer === wallet) found.add(r.signature);
  for (const [sig, got] of ins) {
    const sent = outs.get(sig);
    if (sent && [...got].some((a) => [...sent].some((b) => b !== a))) found.add(sig);
  }
  return found;
}
