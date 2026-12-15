import "server-only";
import { CONCENTRATION_RULE } from "@/lib/rules/concentration";
import { LOOPING_RULE, TOGETHER_RULE } from "@/lib/rules/patterns";
import type { Baseline } from "@/lib/types";
import concentration from "@/data/baseline/top5-share.json";
import loopingFile from "@/data/baseline/looping.json";
import togetherFile from "@/data/baseline/together.json";

/**
 * The committed baseline files, written by scripts/baseline.ts. An empty sample means "not built yet". A sample taken
 * with another version of the rule isn't used: it would compare two different counts.
 */
function ready(b: Baseline, rule: { version: number }): Baseline | null {
  return b.sampleSize > 0 && b.version === rule.version ? b : null;
}

export const baselines = {
  concentration: ready(concentration as Baseline, CONCENTRATION_RULE),
  looping: ready(loopingFile as Baseline, LOOPING_RULE),
  together: ready(togetherFile as Baseline, TOGETHER_RULE),
};
