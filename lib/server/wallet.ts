import "server-only";
import { isOffCurveAddress, type Address } from "@solana/addresses";
import { tokenInfo, topHolders, topTraders, walletBalances, walletPnl, walletTrades, walletTransfers, type WalletWindow } from "@/lib/sources/coingecko";
import { solTransfers } from "@/lib/sources/helius";
import { cached, SourceError } from "@/lib/sources/cache";
import { BUSY_COUNTERPARTIES, classifyNode, counterpartyCount, expandable } from "@/lib/rules/edges";
import { walletFinding } from "@/lib/findings";
import type { GraphNode, NodeType, Transfer } from "@/lib/types";
import { sign } from "./sign";
import { hiddenTrades } from "./trades";

export type Section<T> = { ok: true; data: T; capturedAt: string; stale: boolean } | { ok: false; source: string; message: string };

async function section<T>(source: string, load: () => Promise<{ value: T; capturedAt: string; stale: boolean }>): Promise<Section<T>> {
  try {
    const r = await load();
    return { ok: true, data: r.value, capturedAt: r.capturedAt, stale: r.stale };
  } catch (e) {
    return { ok: false, source, message: e instanceof SourceError ? e.message : `${source} failed.` };
  }
}

/** Labels from CoinGecko for the token's holders and traders, when a token is in view. */
export async function labelsFor(token: string | null): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  if (!token) return m;
  const [h, t] = await Promise.allSettled([topHolders(token, 40), topTraders(token, 50)]);
  if (t.status === "fulfilled") for (const x of t.value.value) if (x.label) m.set(x.address, x.label);
  if (h.status === "fulfilled") for (const x of h.value.value.holders) if (x.label && !m.has(x.address)) m.set(x.address, x.label);
  return m;
}

async function developerOf(token: string | null): Promise<string | null> {
  if (!token) return null;
  try {
    return (await tokenInfo(token)).value.developer;
  } catch {
    return null;
  }
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Whether an address deals with so many others that it's no one person's wallet, like an exchange. Read from its latest page
 * of transfers of any token over 7 days, whatever the screen shows, so the graph, the panel and a saved graph always agree.
 * Swaps are looked up only for the few addresses that could be busy. When that fails, nothing is claimed.
 */
async function isBusy(address: string): Promise<boolean> {
  try {
    const r = await cached(`busy:v1:${address}`, 3600, async () => {
      const to = new Date();
      const win = { from: new Date(to.getTime() - 7 * 86400_000).toISOString().slice(0, 16), to: to.toISOString().slice(0, 16) };
      const transfers = await walletTransfers(address, win);
      if (counterpartyCount(address, transfers.value.transfers, NONE) < BUSY_COUNTERPARTIES) return false;
      const listed = new Set((await walletTrades(address, win)).value.signatures);
      const hidden = await hiddenTrades(address, "all:7", transfers, listed);
      if (!hidden.checked) throw new SourceError("source_failed", "helius", "Swaps couldn’t be told from transfers.");
      return counterpartyCount(address, transfers.value.transfers, new Set([...listed, ...hidden.trades.map((t) => t.signature)])) >= BUSY_COUNTERPARTIES;
    });
    return r.value;
  } catch {
    return false;
  }
}

/** F3: the wallet panel, section by section, each with its own time or its own failure. */
export async function walletPanel(address: string, token: string | null, days: 7 | 30) {
  const to = new Date();
  const win = { from: new Date(to.getTime() - days * 86400_000).toISOString().slice(0, 16), to: to.toISOString().slice(0, 16) } satisfies WalletWindow;
  const [balances, pnl, trades, transfers, sol, labels] = await Promise.all([
    section("CoinGecko balances", () => walletBalances(address)),
    section("CoinGecko profit", () => walletPnl(address)),
    section("CoinGecko trades", () => walletTrades(address, win)),
    section("CoinGecko transfers", () => walletTransfers(address, win)),
    section("Helius", () => solTransfers(address, 2)),
    labelsFor(token),
  ]);

  const listed = trades.ok ? new Set(trades.data.signatures) : new Set<string>();
  const hidden = transfers.ok ? await hiddenTrades(address, `all:${days}`, { value: transfers.data, capturedAt: transfers.capturedAt, cached: false, stale: false }, listed) : { trades: [], checked: true };
  const tradeSigs = new Set([...listed, ...hidden.trades.map((t) => t.signature)]);
  // Trades it paid for that moved none of its own tokens: they have no transfer. Counted as far back as its transfers were read.
  const moves = transfers.ok ? transfers.data.transfers : [];
  const moved = new Set(moves.map((t) => t.signature));
  const readFrom = !transfers.ok ? null : transfers.data.more ? moves.reduce((a, t) => (t.at < a ? t.at : a), win.to) : "";
  const paidOnly = trades.ok && readFrom !== null ? new Set(trades.data.all.filter((t) => t.at > readFrom && !moved.has(t.signature)).map((t) => t.signature)).size : 0;
  const all = trades.ok ? [...trades.data.all.map((t) => ({ ...t, usd: t.usd as number | null })), ...hidden.trades.map((t) => ({ ...t, usd: null }))] : [];
  const bySignature = new Map<string, typeof all>();
  for (const t of all) bySignature.set(t.signature, [...(bySignature.get(t.signature) ?? []), t]);
  const direct = transfers.ok ? transfers.data.transfers.filter((t) => !tradeSigs.has(t.signature)) : [];
  const counterparties = transfers.ok
    ? Object.entries(
        transfers.data.transfers
          .filter((t) => !tradeSigs.has(t.signature))
          .reduce<Record<string, { count: number; tokens: Set<string> }>>((acc, t) => {
            const cp = t.from === address ? t.to : t.from;
            if (!cp) return acc;
            acc[cp] ??= { count: 0, tokens: new Set() };
            acc[cp].count++;
            acc[cp].tokens.add(t.symbol ?? t.token.slice(0, 4));
            return acc;
          }, {}),
      )
        .map(([a, v]) => ({ address: a, transfers: v.count, tokens: [...v.tokens].slice(0, 3), label: labels.get(a) ?? null }))
        .sort((a, b) => b.transfers - a.transfers)
        .slice(0, 8)
    : [];

  // Hour by weekday, UTC, from the trades in the window.
  const hours = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  if (trades.ok)
    for (const [t] of bySignature.values()) {
      const d = new Date(t.at);
      hours[(d.getUTCDay() + 6) % 7][d.getUTCHours()]++;
    }

  const solSummary = sol.ok
    ? {
        // In and out over the same window as the trades; the earliest sender needs the full history.
        in: sol.data.transfers.filter((t) => t.to === address && t.at >= win.from).reduce((s, t) => s + t.amount, 0),
        out: sol.data.transfers.filter((t) => t.from === address && t.at >= win.from).reduce((s, t) => s + t.amount, 0),
        count: sol.data.transfers.filter((t) => t.at >= win.from).length,
        windowComplete: !sol.data.more || sol.data.transfers.some((t) => t.at < win.from),
        fullHistory: !sol.data.more,
        earliestSender: !sol.data.more ? [...sol.data.transfers].filter((t) => t.to === address).sort((a, b) => (a.at < b.at ? -1 : 1))[0]?.from ?? null : null,
      }
    : null;

  const recentTrades = trades.ok
    ? [...bySignature].sort(([, a], [, b]) => (a[0].at < b[0].at ? 1 : a[0].at > b[0].at ? -1 : 0)).slice(0, 12).map(([sig, legs]) => {
        const bought = legs.find((x) => x.side === "buy");
        const sold = legs.find((x) => x.side === "sell");
        return { signature: sig, at: bought?.at ?? sold?.at ?? "", usd: bought?.usd ?? sold?.usd ?? null, bought: bought?.token ?? null, sold: sold?.token ?? null };
      })
    : [];

  const offCurve = isOffCurveAddress(address as Address);
  const [busy, developer] = await Promise.all([offCurve ? false : isBusy(address), developerOf(token)]);
  const type: NodeType = classifyNode({ offCurve, busy, developer: developer === address });
  const label = labels.get(address) ?? null;
  const signatures = trades.ok ? [...tradeSigs] : [];
  const finding = sign(
    walletFinding(
      address,
      {
        type,
        label,
        labelSource: label ? "CoinGecko" : null,
        days,
        trades: signatures.length,
        paidOnly,
        more: trades.ok ? trades.data.more : false,
        counterparties: transfers.ok ? counterpartyCount(address, direct, tradeSigs) : null,
        holdingsUsd: balances.ok ? balances.data.totalUsd : null,
        realizedUsd: pnl.ok ? pnl.data.realizedUsd : null,
        unrealizedUsd: pnl.ok ? pnl.data.unrealizedUsd : null,
        solIn: solSummary?.windowComplete ? Math.round(solSummary.in * 1e4) / 1e4 : null,
        solOut: solSummary?.windowComplete ? Math.round(solSummary.out * 1e4) / 1e4 : null,
      },
      signatures,
      { from: `${win.from}:00Z`, to: `${win.to}:00Z` },
      new Date().toISOString(),
    ),
  );
  return {
    finding,
    address,
    type,
    expand: expandable({ type, busy }),
    label: labels.get(address) ?? null,
    labelSource: labels.has(address) ? ("CoinGecko" as const) : null,
    days,
    balances,
    pnl,
    trades: trades.ok ? { ok: true as const, capturedAt: trades.capturedAt, stale: trades.stale, data: recentTrades } : trades,
    paidOnly,
    swapsChecked: hidden.checked,
    counterparties: transfers.ok ? { ok: true as const, capturedAt: transfers.capturedAt, stale: transfers.stale, data: counterparties } : transfers,
    hours: trades.ok ? { ok: true as const, capturedAt: trades.capturedAt, stale: trades.stale, data: hours } : trades,
    sol: sol.ok ? { ok: true as const, capturedAt: sol.capturedAt, stale: sol.stale, data: solSummary } : sol,
    empty: trades.ok && transfers.ok && trades.data.signatures.length === 0 && transfers.data.transfers.length === 0,
  };
}

export interface WalletEdges {
  wallet: GraphNode;
  nodes: GraphNode[];
  /** Direct transfers only: swap legs are already removed. */
  transfers: Transfer[];
  removedSwapLegs: number;
  sol: { ok: boolean; message: string | null };
  /** False when some of these transfers may be swaps whose fee another wallet paid. */
  swapsChecked: boolean;
  capturedAt: string;
}

/**
 * F4 and F6: one wallet's direct transfers of the token (and its plain SOL transfers when asked), with node types.
 * Throws "not_expandable" for program accounts and busy addresses.
 */
export async function walletEdges(address: string, token: string, opts: { sol: boolean; days: number; seed: boolean }): Promise<WalletEdges> {
  const to = new Date();
  const win = { from: new Date(to.getTime() - Math.min(30, opts.days) * 86400_000).toISOString().slice(0, 16), to: to.toISOString().slice(0, 16) };
  const offCurve = isOffCurveAddress(address as Address);
  const [busy, transfers, trades, labels, developer] = await Promise.all([
    offCurve ? false : isBusy(address),
    walletTransfers(address, { token, ...win }),
    walletTrades(address, { token, ...win }),
    labelsFor(token),
    developerOf(token),
  ]);
  const hidden = await hiddenTrades(address, `${token}:${opts.days}`, transfers, new Set(trades.value.signatures));
  const type = classifyNode({ offCurve, busy, developer: developer === address });
  const wallet: GraphNode = { address, type, label: labels.get(address) ?? null, labelSource: labels.has(address) ? "CoinGecko" : null, trades: (trades.value.ofToken?.length ?? 0) + hidden.trades.filter((t) => t.token === token).length, seed: opts.seed };
  const expand = expandable({ type, busy });
  if (!expand.ok && !opts.seed) throw Object.assign(new Error(expand.reason ?? "Not expandable"), { code: "not_expandable", node: wallet });

  const tradeSigs = new Set([...trades.value.signatures, ...hidden.trades.map((t) => t.signature)]);
  let solResult = { ok: true, message: null as string | null };
  let solRows: Transfer[] = [];
  if (opts.sol && expand.ok) {
    try {
      const s = await solTransfers(address, 1);
      solRows = s.value.transfers.filter((t) => t.at >= win.from);
      for (const sig of s.value.exchanges ?? []) tradeSigs.add(sig);
    } catch (e) {
      solResult = { ok: false, message: e instanceof SourceError ? e.message : "SOL transfers unavailable." };
    }
  }
  // A busy address that trades this token still shows its transfers of it, unless those alone would crowd out everyone else's.
  const crowded = counterpartyCount(address, transfers.value.transfers, tradeSigs) >= BUSY_COUNTERPARTIES;
  const all = offCurve || crowded ? [] : [...transfers.value.transfers, ...solRows];
  const direct = all.filter((t) => !tradeSigs.has(t.signature));
  const removedSwapLegs = all.length - direct.length;
  const others = new Set(direct.flatMap((t) => [t.from, t.to]).filter((a) => a && a !== address));
  const nodes: GraphNode[] = [...others].map((a) => ({
    address: a,
    type: classifyNode({ offCurve: isOffCurveAddress(a as Address), busy: false, developer: a === developer }),
    label: labels.get(a) ?? null,
    labelSource: labels.has(a) ? "CoinGecko" : null,
    trades: 0,
    seed: false,
  }));
  return { wallet, nodes, transfers: direct, removedSwapLegs, sol: solResult, swapsChecked: hidden.checked, capturedAt: transfers.capturedAt };
}
