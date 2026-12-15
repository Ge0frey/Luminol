import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { baseRateFor, patternRate } from "@/lib/rules/baserate";
import { CONCENTRATION_RULE } from "@/lib/rules/concentration";
import { LOOPING_RULE, TOGETHER_RULE } from "@/lib/rules/patterns";
import type { Baseline } from "@/lib/types";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../data/baseline/${name}.json`, import.meta.url), "utf8")) as Baseline;

describe("F7.2 the committed base-rate files", () => {
  it.each([["top5-share", CONCENTRATION_RULE], ["looping", LOOPING_RULE], ["together", TOGETHER_RULE]] as const)("%s holds totals only, for the rule the app runs today", (name, rule) => {
    const b = read(name);
    expect({ rule: b.rule, version: b.version }).toEqual({ rule: rule.id, version: rule.version });
    expect(b.sampleSize).toBeGreaterThanOrEqual(100);
    expect(b.distribution).toHaveLength(b.sampleSize);
    expect(b.distribution).toEqual([...b.distribution].sort((x, y) => x - y));
    expect(Date.parse(b.sampledAt)).not.toBeNaN();
    expect(b.selection).toMatch(/CoinGecko/);
    // No trades, wallets or tokens: only these fields, and no address anywhere.
    expect(Object.keys(b).filter((k) => !["rule", "version", "sampleSize", "sampledAt", "selection", "distribution", "matched"].includes(k))).toEqual([]);
    expect(JSON.stringify(b)).not.toMatch(/[1-9A-HJ-NP-Za-km-z]{32,}/);
  });
});

describe("base rates", () => {
  const b: Baseline = { rule: "x", version: 1, sampleSize: 4, sampledAt: "2026-12-15T00:00:00Z", selection: "", distribution: [10, 20, 20, 60], matched: 3 };
  it("counts the sampled tokens at or above a value, and those that showed a pattern", () => {
    expect(baseRateFor(b, 20)).toMatchObject({ sampleSize: 4, atOrAbove: 3 });
    expect(baseRateFor(b, 60.1)).toMatchObject({ atOrAbove: 0 });
    expect(patternRate(b)).toMatchObject({ atOrAbove: 3 });
    expect(baseRateFor(null, 20)).toBeNull();
    expect(patternRate({ ...b, sampleSize: 0 })).toBeNull();
  });
});
