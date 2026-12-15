import { describe, expect, it } from "vitest";
import { together } from "@/lib/rules/patterns";
import { sharedSeconds, spaced } from "@/lib/rules/lanes";
import { trade } from "./helpers";

describe("F11 the lanes show what the rule matched", () => {
  const trades = [
    ...[0, 60, 120].flatMap((s) => [trade("A", "buy", s), trade("B", "buy", s)]),
    trade("A", "sell", 30), trade("B", "buy", 30), // same second, opposite sides
    trade("A", "buy", 90), trade("C", "buy", 90), // another wallet
  ];
  it("joins exactly the seconds the rule counted", () => {
    const [match] = together(trades);
    const shared = sharedSeconds(trades, match.wallets);
    expect(shared.map((s) => s.second)).toEqual(match.seconds);
    expect(new Set(shared.flatMap((s) => s.trades.map((t) => t.signature)))).toEqual(new Set(match.signatures));
  });
  it("labels only the seconds that have room", () => {
    expect(spaced([0, 10, 50, 90, 95], 40)).toEqual([0, 2, 3]);
  });
});
