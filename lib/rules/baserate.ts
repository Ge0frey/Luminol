import type { BaseRate, Baseline } from "@/lib/types";

/** How many sampled tokens were at or above this value. A measure of how common, not of how often the rule is wrong. */
export function baseRateFor(baseline: Baseline | null, value: number): BaseRate | null {
  if (!baseline || !baseline.sampleSize) return null;
  return {
    rule: baseline.rule,
    sampleSize: baseline.sampleSize,
    atOrAbove: baseline.distribution.filter((v) => v >= value).length,
    sampledAt: baseline.sampledAt,
  };
}

/** For pattern rules: how many sampled tokens showed the pattern at all. */
export function patternRate(baseline: Baseline | null): BaseRate | null {
  if (!baseline || !baseline.sampleSize) return null;
  return { rule: baseline.rule, sampleSize: baseline.sampleSize, atOrAbove: baseline.matched ?? 0, sampledAt: baseline.sampledAt };
}
