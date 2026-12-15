import "server-only";
import { candles, tokenInfo, tokenMarket, topHolders, topTraders } from "@/lib/sources/coingecko";
import { concentration, MIN_TRADES } from "@/lib/rules/concentration";
import { baseRateFor } from "@/lib/rules/baserate";
import { concentrationFinding } from "@/lib/findings";
import { cleanName } from "@/lib/format";
import { SourceError } from "@/lib/sources/cache";
import { baselines } from "./baseline";
import { sign } from "./sign";
import { tradesOf } from "./trades";
import type { Meta } from "@/lib/types";

const meta = (capturedAt: string, cached: boolean, gaps: string[] = [], window: Meta["window"] = null): Meta => ({ source: "coingecko", capturedAt, cached, gaps, window });

export async function identityPart(mint: string) {
  const [info, market] = await Promise.all([tokenInfo(mint), tokenMarket(mint)]);
  const created = market.value.pools.map((p) => p.createdAt).filter((x): x is string => !!x).sort()[0] ?? null;
  const gaps: string[] = [];
  if (info.stale || market.stale) gaps.push(`CoinGecko didn’t answer; this is saved data from ${(info.stale ? info : market).capturedAt.slice(11, 16)} UTC.`);
  return {
    data: { ...info.value, name: cleanName(info.value.name), symbol: cleanName(info.value.symbol), market: market.value, firstPoolAt: created },
    meta: meta(info.capturedAt < market.capturedAt ? info.capturedAt : market.capturedAt, info.cached && market.cached, gaps),
  };
}

export async function holdersPart(mint: string) {
  let h;
  try {
    h = await topHolders(mint, 40);
  } catch (e) {
    if (!(e instanceof SourceError && e.code === "not_found")) throw e;
    return { data: { holders: [], updatedAt: null }, meta: meta(new Date().toISOString(), false, ["CoinGecko has no holder data for this token."]) };
  }
  return { data: h.value, meta: meta(h.capturedAt, h.cached, h.stale ? [`CoinGecko didn’t answer; this is saved data from ${h.capturedAt.slice(11, 16)} UTC.`] : []) };
}

/** Top traders; when CoinGecko has none (old tokens, stablecoins), the wallets of the recent trades are ranked instead. */
export async function tradersPart(mint: string) {
  // CoinGecko answers "not found" when it keeps no trader data for a token: that is a gap, not a failure.
  const t = await topTraders(mint, 50).catch((e) => {
    if (e instanceof SourceError && e.code === "not_found") return null;
    throw e;
  });
  if (t?.value.length) return { data: { traders: t.value, fromRecentTrades: null }, meta: meta(t.capturedAt, t.cached, t.stale ? [`CoinGecko didn’t answer; this is saved data from ${t.capturedAt.slice(11, 16)} UTC.`] : []) };
  const trades = await tradesOf(mint);
  const c = concentration(trades.value);
  return {
    data: { traders: [], fromRecentTrades: c.ranked.slice(0, 50) },
    meta: meta(trades.capturedAt, trades.cached, ["CoinGecko has no trader data for this token. That happens for tokens older than September 2023 and for stablecoins. Wallets are ranked from the recent trades instead."]),
  };
}

/** F2: the concentration finding, signed, with its base rate. Under 30 trades the trades are listed instead. */
export async function concentrationPart(mint: string) {
  const [info, trades] = await Promise.all([tokenInfo(mint), tradesOf(mint)]);
  const c = concentration(trades.value);
  const subject = { address: mint, symbol: cleanName(info.value.symbol) || null };
  const enough = c.trades >= MIN_TRADES;
  const finding = enough
    ? sign(concentrationFinding(subject, c, trades.value.filter((t) => c.ranked.slice(0, 5).some((r) => r.wallet === t.wallet)).map((t) => t.signature), trades.note ? null : baseRateFor(baselines.concentration, c.sharePct), trades.capturedAt, trades.value), !!trades.note)
    : null;
  const gaps: string[] = [];
  if (trades.stale) gaps.push(`CoinGecko didn’t answer; these are the trades saved at ${trades.capturedAt.slice(11, 16)} UTC.`);
  // The sample counts trades by trader, so a count by fee payer can't be compared with it.
  // The finding says that itself; without one, the list of trades needs the line.
  if (trades.note && !finding) gaps.push(trades.note);
  if (!baselines.concentration) gaps.push("The base-rate sample hasn’t been built yet.");
  return {
    data: {
      finding,
      ranked: c.ranked.slice(0, 50),
      trades: enough ? [] : trades.value,
      count: c.trades,
      anomalous: trades.value.filter((t) => t.anomalous).length,
      distribution: trades.note ? [] : (baselines.concentration?.distribution ?? []),
    },
    meta: meta(trades.capturedAt, trades.cached, gaps, c.window),
  };
}

export async function candlesPart(mint: string) {
  const market = await tokenMarket(mint);
  const pool = market.value.pools[0];
  if (!pool) return { data: { pool: null, candles: [] }, meta: meta(market.capturedAt, market.cached, ["No pool found for this token."]) };
  const cs = await candles(pool.address);
  return { data: { pool, candles: cs.value }, meta: meta(cs.capturedAt, cs.cached) };
}
