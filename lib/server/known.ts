import { NATIVE_SOL_MINT, STABLECOINS, WRAPPED_SOL_MINT } from "@/lib/known-tokens";

/** The seller trail ignores the token itself, SOL and stablecoins when looking for the next buy. */
export function trailIgnore(): Set<string> {
  return new Set([NATIVE_SOL_MINT, WRAPPED_SOL_MINT, "11111111111111111111111111111111", ...STABLECOINS]);
}
