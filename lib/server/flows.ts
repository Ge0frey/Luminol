import "server-only";
import { isOffCurveAddress, type Address } from "@solana/addresses";
import { tokenInfo, tokenMarket, topHolders, topTraders } from "@/lib/sources/coingecko";
import { buildEdges } from "@/lib/rules/edges";
import { concentration, windowOf } from "@/lib/rules/concentration";
import { graphFinding } from "@/lib/findings";
import { NATIVE_SOL_MINT, WRAPPED_SOL_MINT } from "@/lib/known-tokens";
import { cleanName } from "@/lib/format";
import { walletEdges } from "./wallet";
import { sign } from "./sign";
import { tradesOf } from "./trades";
import type { Edge, GraphNode, Transfer } from "@/lib/types";

export const SEED_COUNT = 10;

/**
 * The wallets a token's graph starts from: the five wallets the concentration finding names, then top holders,
 * then the top traders by realized profit. The busiest alone can be bots that only swap.
 */
export async function seedsFor(mint: string): Promise<{ seeds: string[]; capturedAt: string; prices: Record<string, number> }> {
  const [trades, holders, traders] = await Promise.all([tradesOf(mint), topHolders(mint, 40), topTraders(mint, 50).catch(() => null)]);
  const out: string[] = [];
  // CoinGecko's top traders can include an app's fee payer, credited with its users' trades.
  const traded = new Set(trades.value.map((t) => t.wallet));
  const payers = new Set(trades.value.flatMap((t) => (t.paidBy && !traded.has(t.paidBy) ? [t.paidBy] : [])));
  const add = (a: string) => {
    if (out.length < SEED_COUNT && !out.includes(a) && !payers.has(a) && !isOffCurveAddress(a as Address)) out.push(a);
  };
  const { ranked, topWallets } = concentration(trades.value);
  ranked.slice(0, topWallets).forEach((r) => add(r.wallet));
  holders.value.holders.filter((h) => !h.label).slice(0, 6).forEach((h) => { if (out.length < 8) add(h.address); });
  (traders?.value ?? []).forEach((t) => add(t.address));
  ranked.forEach((r) => add(r.wallet));
  return { seeds: out, capturedAt: trades.capturedAt, prices: Object.fromEntries(await pricesFor(mint)) };
}

export async function pricesFor(mint: string): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  const [t, s] = await Promise.allSettled([tokenMarket(mint), tokenMarket(WRAPPED_SOL_MINT)]);
  if (t.status === "fulfilled" && t.value.value.priceUsd !== null) prices.set(mint, t.value.value.priceUsd);
  if (s.status === "fulfilled" && s.value.value.priceUsd !== null) {
    prices.set(NATIVE_SOL_MINT, s.value.value.priceUsd);
    prices.set(WRAPPED_SOL_MINT, s.value.value.priceUsd);
  }
  return prices;
}

export interface ViewRequest {
  token: string;
  /** Wallets read for token edges (seeds and expanded wallets). */
  wallets: string[];
  /** Wallets expanded with SOL. */
  solWallets: string[];
  days: number;
  minUsd: number;
  asset: "all" | "token" | "sol";
}

/** Recomputes a graph view from the sources (mostly cached) and signs it, so a pinned graph holds only computed edges. */
export async function signedView(req: ViewRequest) {
  const wallets = [...new Set(req.wallets)].slice(0, 40);
  const results = await Promise.all(
    wallets.map((w) => walletEdges(w, req.token, { sol: req.solWallets.includes(w), days: req.days, seed: true }).catch(() => null)),
  );
  const transfers: Transfer[] = [];
  const nodes = new Map<string, GraphNode>();
  let removedSwapLegs = 0;
  let unchecked = 0;
  let unread = 0;
  for (const r of results) {
    if (!r) {
      unread++;
      continue;
    }
    if (!r.swapsChecked) unchecked++;
    removedSwapLegs += r.removedSwapLegs;
    nodes.set(r.wallet.address, r.wallet);
    for (const n of r.nodes) if (!nodes.has(n.address)) nodes.set(n.address, n);
    transfers.push(...r.transfers);
  }
  const prices = await pricesFor(req.token);
  const built = buildEdges({
    transfers: transfers.filter((t) => req.asset === "all" || (req.asset === "sol") === (t.source === "helius")),
    tradeSignatures: new Set(),
    prices,
    minUsd: req.minUsd,
  });
  const onEdges = new Set(built.edges.flatMap((e: Edge) => [e.from, e.to]));
  const kept = [...nodes.values()].filter((n) => onEdges.has(n.address) || wallets.includes(n.address));
  const info = await tokenInfo(req.token);
  const capturedAt = new Date().toISOString();
  return sign(
    graphFinding(
      { address: req.token, symbol: cleanName(info.value.symbol) || null },
      { nodes: kept, edges: built.edges, total: built.total, removedSwapLegs, unchecked, unread },
      windowOf(built.edges.flatMap((e) => [e.firstAt, e.lastAt])),
      capturedAt,
    ),
  );
}
