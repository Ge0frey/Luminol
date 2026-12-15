"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ClientApiError } from "./api";
import { buildEdges } from "@/lib/rules/edges";
import type { GraphNode, Transfer } from "@/lib/types";

interface WalletEdges {
  wallet: GraphNode;
  nodes: GraphNode[];
  transfers: Transfer[];
  removedSwapLegs: number;
  sol: { ok: boolean; message: string | null };
  swapsChecked: boolean;
}

export interface FlowFilters {
  days: 1 | 7 | 30;
  minUsd: number;
  asset: "all" | "token" | "sol";
}

const CONCURRENCY = 3;

/**
 * F4 and F6 in the browser: read the seed wallets' edges a few at a time, show them as they arrive,
 * expand wallets one step (with SOL), undo the last expand. Edges are built with the same rule the server signs.
 */
export function useFlows(mint: string, filters: FlowFilters) {
  const [seeds, setSeeds] = useState<string[] | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [results, setResults] = useState<Map<string, WalletEdges>>(new Map());
  const [failed, setFailed] = useState<Map<string, string>>(new Map());
  const [expanded, setExpanded] = useState<string[]>([]);
  const [error, setError] = useState<ClientApiError | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const gen = useRef(0);

  const read = useCallback(
    async (wallets: string[], opts: { sol: boolean; seed: boolean }, run: number) => {
      const queue = [...wallets];
      setPending((p) => new Set([...p, ...wallets]));
      const worker = async () => {
        while (queue.length) {
          const w = queue.shift()!;
          try {
            const r = await api<WalletEdges>(`/api/wallet/${w}/edges?token=${mint}&days=${filters.days}${opts.sol ? "&sol=1" : ""}${opts.seed ? "&seed=1" : ""}`);
            if (run !== gen.current) return;
            setResults((m) => new Map(m).set(w, r.data));
            setFailed((m) => {
              const n = new Map(m);
              n.delete(w);
              return n;
            });
          } catch (e) {
            if (run !== gen.current) return;
            setFailed((m) => new Map(m).set(w, e instanceof ClientApiError ? e.body.message : "Couldn’t be read."));
          } finally {
            if (run === gen.current)
              setPending((p) => {
                const n = new Set(p);
                n.delete(w);
                return n;
              });
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    },
    [mint, filters.days],
  );

  useEffect(() => {
    const run = ++gen.current;
    setSeeds(null);
    setResults(new Map());
    setFailed(new Map());
    setExpanded([]);
    setError(null);
    setPending(new Set());
    api<{ seeds: string[]; prices: Record<string, number> }>(`/api/token/${mint}/flows`)
      .then((r) => {
        if (run !== gen.current) return;
        setSeeds(r.data.seeds);
        setPrices(r.data.prices);
        return read(r.data.seeds, { sol: false, seed: true }, run);
      })
      .catch((e) => run === gen.current && setError(e instanceof ClientApiError ? e : null));
  }, [mint, read]);

  const expand = useCallback(
    (w: string) => {
      if (expanded.includes(w)) return;
      setExpanded((x) => [...x, w]);
      // Re-read with SOL included: the seed read was token transfers only.
      void read([w], { sol: true, seed: true }, gen.current);
    },
    [expanded, read],
  );

  const undo = useCallback(() => {
    const last = expanded.at(-1);
    if (!last) return;
    setExpanded((x) => x.slice(0, -1));
    if (!seeds?.includes(last))
      setResults((m) => {
        const n = new Map(m);
        n.delete(last);
        return n;
      });
    else void read([last], { sol: false, seed: true }, gen.current);
  }, [expanded, seeds, read]);

  const retry = useCallback((w: string) => void read([w], { sol: expanded.includes(w), seed: true }, gen.current), [read, expanded]);

  const view = useMemo(() => {
    const nodes = new Map<string, GraphNode>();
    const transfers: Transfer[] = [];
    let removedSwapLegs = 0;
    let solMissing: string | null = null;
    let swapsUnchecked = false;
    for (const r of results.values()) {
      nodes.set(r.wallet.address, r.wallet);
      for (const n of r.nodes) if (!nodes.has(n.address)) nodes.set(n.address, n);
      transfers.push(...r.transfers);
      removedSwapLegs += r.removedSwapLegs;
      if (!r.sol.ok) solMissing = r.sol.message;
      if (!r.swapsChecked) swapsUnchecked = true;
    }
    const built = buildEdges({
      transfers: transfers.filter((t) => filters.asset === "all" || (filters.asset === "sol") === (t.source === "helius")),
      tradeSignatures: new Set(),
      prices: new Map(Object.entries(prices)),
      minUsd: filters.minUsd,
    });
    return { nodes, ...built, removedSwapLegs, solMissing, swapsUnchecked };
  }, [results, prices, filters.asset, filters.minUsd]);

  return {
    seeds,
    expanded,
    read: results.size,
    total: (seeds?.length ?? 0) + expanded.filter((w) => !seeds?.includes(w)).length,
    pending,
    failed,
    error,
    view,
    expand,
    undo,
    retry,
  };
}
