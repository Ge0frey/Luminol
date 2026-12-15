import { describe, expect, it } from "vitest";
import { boughtIn, byTrader, enoughRows, latestRows, tradesFromChanges, type TxChanges } from "@/lib/rules/trader";
import { walletFinding } from "@/lib/findings";
import { findingText } from "@/lib/text/findings";
import { looping } from "@/lib/rules/patterns";
import { trade } from "./helpers";

const tx = (signature: string, tokens: [owner: string, token: string, amount: number][], sol: Record<string, number> = {}): TxChanges => ({
  signature,
  at: "2026-12-15T10:05:00Z",
  tokens: tokens.map(([owner, token, amount]) => ({ owner, token, amount })),
  sol,
});
const isWallet = (a: string) => !a.startsWith("program");
const who = (t: ReturnType<typeof trade>, changes: [string, string, number][]) => byTrader([t], "TOK", new Map([[t.signature, tx(t.signature, changes)]]), isWallet)[0];

describe("who traded", () => {
  it("gives a trade to the wallet whose balance it changed, and keeps the fee payer", () => {
    const t = who(trade("app", "sell", 0), [["ann", "TOK", -50], ["program-pool", "TOK", 50], ["app", "USDC", 1]]);
    expect(t).toMatchObject({ wallet: "ann", paidBy: "app" });
  });
  it("leaves a trade alone when the fee payer traded for itself", () => {
    const t = who(trade("ann", "buy", 0), [["ann", "TOK", 50], ["bob", "TOK", 1]]);
    expect(t.wallet).toBe("ann");
    expect(t.paidBy).toBeUndefined();
  });
  it("never names a pool or program, or a wallet on the other side of the trade", () => {
    expect(who(trade("bot", "buy", 0), [["program-vault", "TOK", 50], ["pool1", "TOK", 9], ["maker", "TOK", -59]]).wallet).toBe("bot");
  });
  it("keeps the fee payer when several wallets moved, when amounts cancel out, or when the transaction is unknown", () => {
    expect(who(trade("app", "buy", 0), [["ann", "TOK", 50], ["bob", "TOK", 50]]).wallet).toBe("app");
    expect(who(trade("bot", "buy", 0), [["ann", "TOK", 50], ["ann", "TOK", -50]]).wallet).toBe("bot");
    expect(byTrader([trade("app", "buy", 0)], "TOK", new Map(), isWallet)[0].wallet).toBe("app");
  });
  it("marks a round trip, and only a round trip", () => {
    expect(who(trade("bot", "buy", 0), [["program-a", "TOK", -9], ["program-b", "TOK", 9]]).roundTrip).toBe(true);
    expect(who(trade("ann", "buy", 0), [["ann", "TOK", 900]]).roundTrip).toBeUndefined();
    // An arbitrage that ends with a crumb more than it began sold nothing.
    expect(who(trade("bot", "sell", 0), [["bot", "TOK", 0.003]]).roundTrip).toBe(true);
    expect(who(trade("bot", "sell", 0), [["bot", "TOK", -0.003]]).roundTrip).toBe(true);
    expect(byTrader([trade("ann", "buy", 0)], "TOK", new Map(), isWallet)[0].roundTrip).toBeUndefined();
  });
  it("counts a swap split over several pools as one trade", () => {
    const leg = trade("ann", "sell", 0, 100);
    const split = [leg, { ...leg, pool: "pool2", usd: 60, amount: 600 }, { ...leg, pool: "pool3", usd: 40, amount: 400 }];
    const [one, ...rest] = byTrader(split, "TOK", new Map([[leg.signature, tx(leg.signature, [["ann", "TOK", -2000]])]]), isWallet);
    expect(rest).toHaveLength(0);
    expect(one).toMatchObject({ wallet: "ann", side: "sell", amount: 2000, usd: 200 });
    expect(one.roundTrip).toBeUndefined();
    // Three swaps in three parts each are three trades, not nine.
    const loop = ["sell", "buy", "sell"].flatMap((side, i) => { const t = trade("ann", side as "buy" | "sell", i * 60); return [t, { ...t, pool: "pool2" }, { ...t, pool: "pool3" }]; });
    expect(byTrader(loop, "TOK", new Map(), isWallet)).toHaveLength(3);
  });
  it("reads exactly the last 300 trades, and none cut off at the end of a page", () => {
    const swaps = Array.from({ length: 310 }, (_, i) => trade(`w${i}`, "buy", 1000 - i)).flatMap((t) => [t, { ...t, pool: "pool2" }]);
    expect(enoughRows(swaps.slice(0, 600))).toBe(false);
    expect(enoughRows(swaps)).toBe(true);
    expect(byTrader(latestRows(swaps, true), "TOK", new Map(), isWallet).map((t) => t.wallet)).toEqual(Array.from({ length: 300 }, (_, i) => `w${i}`));
    // A page that ends between the two parts of a swap: the half-read one is dropped.
    expect(new Set(latestRows(swaps.slice(0, 101), true).map((t) => t.wallet)).size).toBe(50);
    expect(new Set(latestRows(swaps.slice(0, 101), false).map((t) => t.wallet)).size).toBe(51);
  });
  it("gives a transaction that bought and sold the side it came to, or none", () => {
    const buy = trade("ann", "buy", 0, 100);
    const sell = { ...buy, side: "sell" as const, usd: 40, amount: 400 };
    expect(byTrader([buy, sell], "TOK", new Map([[buy.signature, tx(buy.signature, [["ann", "TOK", 600]])]]), isWallet)).toMatchObject([{ side: "buy", amount: 600, usd: 60 }]);
    const back = { ...sell, usd: 101, amount: 1000 };
    expect(byTrader([buy, back], "TOK", new Map(), isWallet)).toMatchObject([{ roundTrip: true }]);
  });
  it("keeps two wallets' trades apart when one buys what the other sells in a single transaction", () => {
    // The shape of a real one: the fee payer buys 4,423,317 while another signer sells 4,478,480, and two fee accounts take crumbs.
    const buy = { ...trade("ann", "buy", 0), amount: 4_425_535, usd: 576 };
    const sell = { ...buy, side: "sell" as const, amount: 4_478_480, usd: 577 };
    const changes = tx(buy.signature, [["ann", "TOK", 4_423_317], ["program-pool", "TOK", 52_944], ["fee1", "TOK", 2226], ["fee2", "TOK", 2226], ["bob", "TOK", -4_480_713]]);
    const both = byTrader([sell, buy], "TOK", new Map([[buy.signature, changes]]), isWallet);
    expect(both).toHaveLength(2);
    expect(both).toContainEqual(expect.objectContaining({ wallet: "ann", side: "buy", usd: 576 }));
    expect(both).toContainEqual(expect.objectContaining({ wallet: "bob", side: "sell", usd: 577, paidBy: "ann" }));
    expect(both.some((t) => t.roundTrip)).toBe(false);
  });
  it("gives each wallet its own part when several buy in one transaction", () => {
    const a = { ...trade("ann", "buy", 0), amount: 1000 };
    const b = { ...a, amount: 700 };
    const changes = tx(a.signature, [["bob", "TOK", 693], ["ann", "TOK", 990], ["fee", "TOK", 17]]);
    expect(byTrader([a, b], "TOK", new Map([[a.signature, changes]]), isWallet).map((t) => [t.wallet, t.side, t.amount])).toEqual([["ann", "buy", 1000], ["bob", "buy", 700]]);
  });
  it("doesn't take a market maker on the route for a second trader", () => {
    // Ann buys 1000 and sells 400 back in one route; a maker elsewhere gives 580.
    const buy = { ...trade("ann", "buy", 0), amount: 1000 };
    const sell = { ...buy, side: "sell" as const, amount: 400 };
    const changes = tx(buy.signature, [["ann", "TOK", 600], ["maker", "TOK", -580]]);
    expect(byTrader([buy, sell], "TOK", new Map([[buy.signature, changes]]), isWallet)).toMatchObject([{ wallet: "ann", side: "buy", amount: 600 }]);
  });
  it("names the trader when only one part of the swap points at them", () => {
    const pass = trade("app", "sell", 0, 40);
    const rows = [{ ...pass, side: "buy" as const, usd: 100, amount: 1000 }, pass];
    expect(byTrader(rows, "TOK", new Map([[pass.signature, tx(pass.signature, [["ann", "TOK", 600]])]]), isWallet)).toMatchObject([{ wallet: "ann", paidBy: "app", side: "buy" }]);
  });
  it("doesn't let an app that pays for its users look like one wallet buying and selling in a loop", () => {
    const trades = Array.from({ length: 12 }, (_, i) => trade("app", i % 2 ? "sell" : "buy", i * 10));
    const changes = new Map(trades.map((t, i) => [t.signature, tx(t.signature, [[`user${i}`, "TOK", t.side === "buy" ? 5 : -5]])]));
    expect(looping(trades)).toHaveLength(1);
    expect(looping(byTrader(trades, "TOK", changes, isWallet))).toHaveLength(0);
  });
});

describe("a wallet that pays for others", () => {
  it("says how many of its trades moved none of its own tokens, in both modes", () => {
    const facts = { type: "wallet", label: null, labelSource: null, days: 7, trades: 160, paidOnly: 147, more: true, counterparties: 3, holdingsUsd: 10, realizedUsd: 1, unrealizedUsd: 0, solIn: null, solOut: null };
    const f = { ...walletFinding("app", facts, [], null as never, "2026-12-15T10:00:00Z"), proof: "" };
    expect(findingText(f, "plain").more).toContain("At least 147 of those moved none of its own tokens");
    expect(findingText(f, "technical").more).toContain("no change to its own token balances: 147 or more");
  });
});

describe("a wallet's trades from its transactions", () => {
  it("counts a token as bought only when the wallet paid for it", () => {
    const bought = tx("b", [["ann", "NEW", 10], ["ann", "USDC", -5]]);
    const withSol = tx("s", [["ann", "NEW", 10]], { ann: -50_000_000 });
    const airdrop = tx("a", [["ann", "FREE", 10]]);
    const accountOnly = tx("r", [["ann", "FREE", 10]], { ann: -2_044_280 });
    expect(tradesFromChanges("ann", [bought, withSol, airdrop, accountOnly]).filter((t) => t.side === "buy").map((t) => [t.signature, t.token])).toEqual([["b", "NEW"], ["s", "NEW"]]);
  });
  it("takes the token that stayed in the wallet, not a stop on the way to it", () => {
    expect(boughtIn("ann", tx("route", [["ann", "USDC", -94], ["program", "BONK", 5], ["ann", "NEW", 117]])).map((t) => t.token)).toEqual(["NEW"]);
  });
  it("reads a sale for SOL as a sale, and a token sent away as neither", () => {
    expect(tradesFromChanges("ann", [tx("x", [["ann", "OLD", -10]], { ann: 80_000_000 })]).map((t) => t.side)).toEqual(["sell"]);
    expect(tradesFromChanges("ann", [tx("y", [["ann", "OLD", -10], ["bob", "OLD", 10]], { ann: -5000 })])).toEqual([]);
    // Sending everything and closing the empty account returns about 0.002 SOL. That is not a price.
    expect(tradesFromChanges("ann", [tx("z", [["ann", "OLD", -10], ["bob", "OLD", 10]], { ann: 2_034_280 })])).toEqual([]);
  });
});
