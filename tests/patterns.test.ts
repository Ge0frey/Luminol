import { describe, expect, it } from "vitest";
import { looping, together } from "@/lib/rules/patterns";
import { trade } from "./helpers";

describe("F11.1 each rule fires only above its threshold", () => {
  it("looping: 6 trades within 10% fires; 5 trades, or 11% apart, does not", () => {
    const six = [1, 2, 3].flatMap((i) => [trade("L", "buy", i * 10, 100), trade("L", "sell", i * 10 + 5, 91)]); // gap 9%
    expect(looping(six)).toHaveLength(1);
    expect(looping(six)[0]).toMatchObject({ wallet: "L", trades: 6 });

    const five = six.slice(0, 5);
    expect(looping(five)).toHaveLength(0);

    const apart = [1, 2, 3].flatMap((i) => [trade("L", "buy", i * 10, 100), trade("L", "sell", i * 10 + 5, 89)]); // gap 11%
    expect(looping(apart)).toHaveLength(0);

    const edge = [1, 2, 3].flatMap((i) => [trade("L", "buy", i * 10, 100), trade("L", "sell", i * 10 + 5, 90)]); // gap exactly 10%
    expect(looping(edge)).toHaveLength(1);
  });

  it("looping: an arbitrage that buys and sells in one transaction doesn't count", () => {
    const arb = [1, 2, 3].flatMap((i) => [{ ...trade("L", "buy", i * 10, 100), roundTrip: true }, { ...trade("L", "sell", i * 10, 99), roundTrip: true }]);
    expect(looping(arb)).toHaveLength(0);
  });

  it("together: a round trip is on neither side, so it matches nobody", () => {
    const bot = [0, 60, 120].flatMap((s) => [trade("A", "buy", s), { ...trade("arb", "buy", s), roundTrip: true }]);
    expect(together(bot)).toHaveLength(0);
  });

  it("together: 3 shared seconds on the same side fires; 2 does not; opposite sides don't count", () => {
    const three = [0, 60, 120].flatMap((s) => [trade("A", "buy", s), trade("B", "buy", s)]);
    expect(together(three)).toHaveLength(1);
    expect(together(three)[0]).toMatchObject({ wallets: ["A", "B"], side: "buy" });
    expect(together(three)[0].seconds).toHaveLength(3);

    const two = three.slice(0, 4);
    expect(together(two)).toHaveLength(0);

    const opposite = [0, 60, 120].flatMap((s) => [trade("A", "buy", s), trade("B", "sell", s)]);
    expect(together(opposite)).toHaveLength(0);

    const repeated = [0, 0, 60].flatMap((s) => [trade("A", "buy", s), trade("B", "buy", s)]); // the same second twice counts once
    expect(together(repeated)).toHaveLength(0);
  });
});
