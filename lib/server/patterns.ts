import "server-only";
import { tokenInfo } from "@/lib/sources/coingecko";
import { looping, together } from "@/lib/rules/patterns";
import { patternRate } from "@/lib/rules/baserate";
import { MIN_TRADES, windowOf } from "@/lib/rules/concentration";
import { loopingFinding, togetherFinding } from "@/lib/findings";
import { cleanName } from "@/lib/format";
import { baselines } from "./baseline";
import { sign } from "./sign";
import { tradesOf } from "./trades";

/** F11: both rules on the last 300 trades, each a finding whether it matched or not. */
export async function patternsFor(mint: string) {
  const [info, trades] = await Promise.all([tokenInfo(mint), tradesOf(mint)]);
  const ts = trades.value;
  if (ts.length < MIN_TRADES) return { tooFew: true as const, count: ts.length };
  const subject = { address: mint, symbol: cleanName(info.value.symbol) || null };
  const window = windowOf(ts.map((t) => t.at));
  const loops = looping(ts);
  const pairs = together(ts);
  // A round trip is on neither side, so no rule matches it and no lane draws it.
  const turned = ts.filter((t) => !t.roundTrip);
  // The lanes: every trade of the wallets each finding names.
  const lanes = (wallets: string[]) => turned.filter((t) => wallets.includes(t.wallet)).map((t) => ({ wallet: t.wallet, side: t.side, at: t.at, usd: t.usd, signature: t.signature }));
  return {
    tooFew: false as const,
    window,
    count: ts.length,
    looping: { finding: sign(loopingFinding(subject, loops, ts.length, window, trades.note ? null : patternRate(baselines.looping), trades.capturedAt, turned), !!trades.note), lanes: lanes(loops.slice(0, 1).map((m) => m.wallet)), matches: loops.slice(0, 6) },
    together: { finding: sign(togetherFinding(subject, pairs, ts.length, window, trades.note ? null : patternRate(baselines.together), trades.capturedAt, turned), !!trades.note), lanes: lanes(pairs[0]?.wallets ?? []), matches: pairs.slice(0, 6) },
    capturedAt: trades.capturedAt,
    // The findings say it themselves when trades are listed by fee payer.
    gaps: trades.stale ? [`CoinGecko didn’t answer; these are the trades saved at ${trades.capturedAt.slice(11, 16)} UTC.`] : [],
  };
}
