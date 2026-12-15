import { describe, expect, it } from "vitest";
import { concentration } from "@/lib/rules/concentration";
import { trade } from "./helpers";

describe("F2.1 top-five share", () => {
  it("equals a separate count from the same trades", () => {
    // 300 trades: wallets w0..w4 make 50, 49, 48, 47, 46 trades (240); 60 other wallets make 1 each.
    const trades = [];
    let t = 0;
    for (let i = 0; i < 5; i++) for (let k = 0; k < 50 - i; k++) trades.push(trade(`w${i}`, k % 2 ? "buy" : "sell", t++));
    for (let i = 0; i < 60; i++) trades.push(trade(`other${i}`, "buy", t++));
    expect(trades).toHaveLength(300);

    // A separate count, written independently of the rule.
    const counts: Record<string, number> = {};
    for (const x of trades) counts[x.wallet] = (counts[x.wallet] ?? 0) + 1;
    const top5 = Object.values(counts).sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0);

    const c = concentration(trades);
    expect(c.topTrades).toBe(top5);
    expect(c.topTrades).toBe(240);
    expect(c.trades).toBe(300);
    expect(c.wallets).toBe(65);
    expect(c.sharePct).toBe(80);
    expect(c.window?.from).toBe("2026-12-15T10:00:00Z");
  });

  it("counts anomalous trades and handles an empty list", () => {
    const a = trade("w", "buy", 0);
    a.anomalous = true;
    expect(concentration([a]).topTrades).toBe(1);
    expect(concentration([]).sharePct).toBe(0);
  });
});
