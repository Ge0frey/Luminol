import { describe, expect, it } from "vitest";
import { withoutStops, bands, machineLike, nextMove, topSellers, type SellerResult } from "@/lib/rules/trail";
import type { WalletTrade } from "@/lib/types";
import { trailLayout } from "@/components/flows/sankey";
import { trailFinding } from "@/lib/findings";
import { findingText } from "@/lib/text/findings";
import { trade } from "./helpers";

const wt = (side: "buy" | "sell", token: string, at: string, signature = `${token}-${at}`): WalletTrade => ({ wallet: "w", side, token, tokenSymbol: token.toUpperCase(), at, usd: 10, signature });

describe("F5.1 seller trail bands", () => {
  it("puts each of 25 sellers in exactly one band, and the bands sum to 25", () => {
    const results: SellerResult[] = Array.from({ length: 25 }, (_, i) => ({
      wallet: `s${i}`,
      soldUsd: 100 - i,
      lastSaleAt: "2026-12-15T10:00:00Z",
      lastSaleSignature: `sale${i}`,
      machineLike: i % 4 === 0,
      outcome:
        i < 6 ? { kind: "next", token: "kssl", symbol: "KSSL", at: "2026-12-15T10:05:00Z", signature: `b${i}` }
        : i < 14 ? { kind: "next", token: `t${i}`, symbol: `T${i}`, at: "2026-12-15T10:05:00Z", signature: `b${i}` }
        : i < 22 ? { kind: "none", secondsSinceSale: 600 }
        : { kind: "history" },
    }));
    const b = bands(results);
    const all = b.flatMap((x) => x.wallets);
    expect(all).toHaveLength(25);
    expect(new Set(all).size).toBe(25);
    expect(b.reduce((s, x) => s + x.wallets.length, 0)).toBe(25);
    expect(b[0]).toMatchObject({ label: "KSSL", wallets: expect.arrayContaining(["s0", "s5"]) });
    expect(b.find((x) => x.key === "other")?.wallets).toHaveLength(4);
    expect(b.find((x) => x.key === "none")?.wallets).toHaveLength(8);
    expect(b.find((x) => x.key === "history")?.wallets).toHaveLength(3);
  });
});

describe("seller rules", () => {
  it("ranks net sellers and keeps the last sale", () => {
    const sellers = topSellers([trade("a", "sell", 0, 500), trade("a", "sell", 10, 100), trade("a", "buy", 5, 50), trade("b", "sell", 3, 200), trade("c", "buy", 1, 999)]);
    expect(sellers.map((s) => s.wallet)).toEqual(["a", "b"]);
    expect(sellers[0].soldUsd).toBe(550);
    expect(sellers[0].lastSaleAt).toBe("2026-12-15T10:00:10Z");
  });

  it("finds the first buy after the sale, ignoring the token, SOL and stablecoins", () => {
    const trades = [wt("buy", "sol", "2026-12-15T10:01:00Z"), wt("buy", "tok", "2026-12-15T10:02:00Z"), wt("buy", "bonk", "2026-12-15T10:04:00Z"), wt("buy", "wif", "2026-12-15T10:03:00Z"), wt("buy", "pepe", "2026-12-15T09:00:00Z")];
    const r = nextMove({ token: "tok", lastSaleAt: "2026-12-15T10:00:00Z", walletTrades: trades, ignore: new Set(["sol"]), reachesSale: true, now: "2026-12-15T11:00:00Z" });
    expect(r).toMatchObject({ kind: "next", token: "wif" });
  });

  it("says no later buy, or not enough history when the trades don't reach the sale", () => {
    const base = { token: "tok", lastSaleAt: "2026-12-15T10:00:00Z", walletTrades: [], ignore: new Set<string>(), now: "2026-12-15T10:10:00Z" };
    expect(nextMove({ ...base, reachesSale: true })).toEqual({ kind: "none", secondsSinceSale: 600 });
    expect(nextMove({ ...base, reachesSale: false })).toEqual({ kind: "history" });
  });

  it("marks machine-like wallets", () => {
    expect(machineLike(10, [])).toBe(true);
    expect(machineLike(1, ["a", "b", "c", "d", "e"].map((t, i) => wt("buy", t, `2026-12-15T10:0${i}:00Z`)))).toBe(true);
    expect(machineLike(1, [wt("buy", "a", "2026-12-15T10:00:00Z"), wt("sell", "a", "2026-12-15T10:00:30Z")])).toBe(true);
    expect(machineLike(1, [wt("buy", "a", "2026-12-15T10:00:00Z"), wt("sell", "a", "2026-12-15T10:00:31Z")])).toBe(false);
  });

  it("doesn't count the two legs of one swap, or SOL and stablecoins, as machine-like", () => {
    const swap = [wt("buy", "sol", "2026-12-15T10:00:00Z", "tx1"), wt("sell", "two", "2026-12-15T10:00:00Z", "tx1")];
    expect(machineLike(1, swap, new Set(["sol"]))).toBe(false);
    const stables = ["sol", "usdc", "usdt", "a", "b"].map((t, i) => wt("buy", t, `2026-12-15T10:0${i}:00Z`));
    expect(machineLike(1, stables, new Set(["sol", "usdc", "usdt"]))).toBe(false);
    expect(machineLike(1, stables)).toBe(true);
  });
});

describe("what isn't a sale or a buy", () => {
  it("doesn't call a wallet a seller for round trips that left its balance unchanged", () => {
    const arb = [1, 2, 3].flatMap((i) => [{ ...trade("arb", "buy", i, 100), roundTrip: true }, { ...trade("arb", "sell", i, 101), roundTrip: true }]);
    expect(topSellers([...arb, trade("ann", "sell", 9, 50)]).map((s) => s.wallet)).toEqual(["ann"]);
  });
  it("drops the stops of a longer swap", () => {
    const leg = (side: "buy" | "sell", token: string) => ({ wallet: "ann", side, token, tokenSymbol: null, at: "2026-12-15T10:00:00Z", usd: 1, signature: "route" });
    expect(withoutStops([leg("sell", "USDC"), leg("buy", "BONK"), leg("sell", "BONK"), leg("buy", "NEW")]).map((t) => t.token)).toEqual(["USDC", "NEW"]);
  });
});

describe("F5 the trail's drawing", () => {
  it("gives every seller the same height, so the bands add up to the sellers checked", () => {
    const counts = [22, 1, 1, 1];
    const shapes = trailLayout(counts);
    const unit = (shapes[0].to[1] - shapes[0].to[0]) / 22;
    shapes.forEach((s, i) => {
      expect(s.to[1] - s.to[0]).toBeCloseTo(unit * counts[i]);
      expect(s.from[1] - s.from[0]).toBeCloseTo(unit * counts[i]);
    });
    // The sellers' side is one unbroken column; the outcomes never overlap and stay inside the chart.
    for (let i = 1; i < shapes.length; i++) {
      expect(shapes[i].from[0]).toBeCloseTo(shapes[i - 1].from[1]);
      expect(shapes[i].to[0]).toBeGreaterThan(shapes[i - 1].to[1]);
    }
    expect(shapes.at(-1)!.to[1]).toBeLessThanOrEqual(1);
  });
});

describe("F5 the trail's sentence", () => {
  const seller = (i: number, outcome: SellerResult["outcome"]): SellerResult => ({ wallet: `s${i}`, soldUsd: 10, lastSaleAt: "2026-12-15T10:00:00Z", lastSaleSignature: `x${i}`, machineLike: false, outcome });
  const said = (rs: SellerResult[], mode: "plain" | "technical") => {
    const t = findingText({ ...trailFinding({ address: "m", symbol: "HLDN" }, rs, bands(rs), null, "2026-12-15T10:03:00Z"), proof: "" }, mode);
    return `${t.head} ${t.more}`;
  };
  it("says how long the sellers had to buy again, in both modes", () => {
    const rs = [120, 150, 180].map((s, i) => seller(i, { kind: "none", secondsSinceSale: s }));
    expect(said(rs, "plain")).toContain("sold about 3 minutes before we looked, so a later buy may still come");
    expect(said(rs, "technical")).toContain("Median time since the sale where none is seen: 3 minutes");
  });
  it("leads with the larger group", () => {
    const next = (i: number, symbol: string) => seller(i, { kind: "next", token: symbol, symbol, at: "2026-12-15T10:01:00Z", signature: `b${i}` });
    const rs = [next(0, "KSSL"), next(1, "KSSL"), next(2, "HLDN"), seller(3, { kind: "none", secondsSinceSale: 150 })];
    expect(said(rs, "plain")).toMatch(/^After selling, 3 of 4 sellers bought another token\. KSSL drew the most, with 2\. For 1 we see no later buy\./);
    expect(said(rs, "technical")).toContain("3 of 4 bought another token, 1 with no later buy seen, 2 to KSSL");
    expect(said([next(0, "A"), next(1, "B")], "plain")).toContain("No two of them chose the same one.");
  });
});
