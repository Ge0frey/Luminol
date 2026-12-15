import { describe, expect, it } from "vitest";
import { buildEdges, BUSY_COUNTERPARTIES, classifyNode, counterpartyCount, expandable, exchangeSignatures, MAX_EDGES } from "@/lib/rules/edges";
import type { Transfer } from "@/lib/types";

const T = "TokenMint1111111111111111111111111111111111";
const SOL = "So11111111111111111111111111111111111111111";
const tr = (from: string, to: string, amount: number, signature: string, source: "coingecko" | "helius" = "coingecko", at = "2026-12-15T10:00:00Z"): Transfer => ({
  from, to, token: source === "helius" ? SOL : T, symbol: source === "helius" ? "SOL" : "TKN", amount, at, signature, source,
});

describe("F4.1 no swap leg appears as an edge", () => {
  it("drops transfers whose signature is one of the wallet's trades", () => {
    const transfers = [tr("A", "Pool", 100, "swap1"), tr("Pool", "A", 50, "swap1"), tr("A", "B", 30, "direct1"), tr("B", "C", 10, "direct2")];
    const r = buildEdges({ transfers, tradeSignatures: new Set(["swap1"]), prices: new Map([[T, 2]]) });
    expect(r.removedSwapLegs).toBe(2);
    expect(r.edges.map((e) => e.signatures).flat()).not.toContain("swap1");
    expect(r.edges.map((e) => `${e.from}>${e.to}`)).toEqual(["A>B", "B>C"]);
  });

  it("drops mints and burns (a missing side) and merges by sender, receiver and token", () => {
    const transfers = [tr("", "A", 5, "mint1"), tr("A", "B", 1, "s1", "coingecko", "2026-12-15T10:00:00Z"), tr("A", "B", 2, "s2", "coingecko", "2026-12-15T11:00:00Z")];
    const r = buildEdges({ transfers, tradeSignatures: new Set(), prices: new Map([[T, 1]]) });
    expect(r.removedMissingSide).toBe(1);
    expect(r.edges).toHaveLength(1);
    expect(r.edges[0]).toMatchObject({ amount: 3, count: 2, usdNow: 3, firstAt: "2026-12-15T10:00:00Z", lastAt: "2026-12-15T11:00:00Z", signatures: ["s1", "s2"] });
  });

  it("counts a transfer seen from both ends once", () => {
    const r = buildEdges({ transfers: [tr("A", "B", 4, "x"), tr("A", "B", 4, "x")], tradeSignatures: new Set(), prices: new Map() });
    expect(r.edges[0].count).toBe(1);
  });
});

describe("F4.3 more than 60 edges", () => {
  it("returns the 60 largest by current value, with the total, unpriced last", () => {
    const transfers: Transfer[] = [];
    for (let i = 0; i < 80; i++) transfers.push(tr(`S${i}`, `R${i}`, i + 1, `sig${i}`));
    const r = buildEdges({ transfers, tradeSignatures: new Set(), prices: new Map([[T, 1]]) });
    expect(r.total).toBe(80);
    expect(r.edges).toHaveLength(MAX_EDGES);
    expect(r.edges[0].amount).toBe(80);
    expect(r.edges.at(-1)!.amount).toBe(21);
  });

  it("places unpriced edges after priced ones", () => {
    const sol = tr("A", "B", 1000, "s", "helius");
    const r = buildEdges({ transfers: [sol, tr("C", "D", 1, "t")], tradeSignatures: new Set(), prices: new Map([[T, 1]]) });
    expect(r.edges.map((e) => e.kind)).toEqual(["token", "sol"]);
  });
});

describe("F6 SOL edges", () => {
  it("are their own kind, sourced from Helius, and dust under $1 is dropped", () => {
    const r = buildEdges({
      transfers: [tr("A", "B", 2, "big", "helius"), tr("A", "C", 0.000005, "dust", "helius")],
      tradeSignatures: new Set(),
      prices: new Map([[SOL, 120]]),
    });
    expect(r.removedDust).toBe(1);
    expect(r.edges).toHaveLength(1);
    expect(r.edges[0]).toMatchObject({ kind: "sol", source: "helius", symbol: "SOL", usdNow: 240 });
  });
});

describe("F4.2 node types", () => {
  it("program accounts and busy addresses can't be expanded", () => {
    expect(classifyNode({ offCurve: true, busy: false, developer: false })).toBe("program");
    expect(classifyNode({ offCurve: false, busy: true, developer: false })).toBe("busy");
    expect(classifyNode({ offCurve: false, busy: false, developer: true })).toBe("developer");
    // The developer stays named when the address is busy, and still can't be expanded.
    expect(classifyNode({ offCurve: false, busy: true, developer: true })).toBe("developer");
    expect(expandable({ type: "developer", busy: true }).reason).toMatch(/busy address/);
    expect(expandable({ type: "program" }).ok).toBe(false);
    expect(expandable({ type: "busy" }).reason).toMatch(/busy address/);
    expect(expandable({ type: "wallet" }).ok).toBe(true);
  });

  it("a trader who swaps through many pools isn't a busy address, but a wallet that deals with many others is", () => {
    const rows = Array.from({ length: 150 }, (_, i) => ({ from: "W", to: `p${i}`, token: "T", symbol: "T", amount: 1, at: "2026-12-15T10:00:00Z", signature: `s${i}`, source: "coingecko" as const }));
    expect(counterpartyCount("W", rows, new Set())).toBe(150);
    expect(counterpartyCount("W", rows, new Set(rows.slice(1).map((r) => r.signature)))).toBe(1);
    expect(counterpartyCount("W", rows, new Set(["s0"]))).toBeGreaterThanOrEqual(BUSY_COUNTERPARTIES);
  });
});

describe("F6 a swap's SOL leg is not a transfer", () => {
  it("finds signatures where the wallet sent one asset and received another", () => {
    const rows = [
      // USDC out, SOL in: a swap routed through a temporary wrapped-SOL account
      { signature: "swap", direction: "out" as const, mint: "USDC" },
      { signature: "swap", direction: "in" as const, mint: "So11111111111111111111111111111111111111111" },
      // plain SOL sent to another wallet
      { signature: "send", direction: "out" as const, mint: "So11111111111111111111111111111111111111111" },
      // SOL in and SOL out in one transaction: same asset, not an exchange
      { signature: "relay", direction: "in" as const, mint: "So11111111111111111111111111111111111111111" },
      { signature: "relay", direction: "out" as const, mint: "So11111111111111111111111111111111111111111" },
    ];
    expect([...exchangeSignatures(rows)]).toEqual(["swap"]);
  });
  it("leaves out SOL a wallet received in a transaction it paid for itself", () => {
    const sol = "So11111111111111111111111111111111111111111";
    const rows = [
      // a temporary wrapped-SOL account closed back to the wallet, which paid the fee
      { signature: "close", direction: "in" as const, mint: sol, feePayer: "W" },
      // SOL another wallet sent and paid for
      { signature: "gift", direction: "in" as const, mint: sol, feePayer: "X" },
      // SOL the wallet sent and paid for
      { signature: "send", direction: "out" as const, mint: sol, feePayer: "W" },
    ];
    expect([...exchangeSignatures(rows, "W")]).toEqual(["close"]);
  });
});
