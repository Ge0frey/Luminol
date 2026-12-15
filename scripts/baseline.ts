/**
 * Builds the base rates: runs each rule on a sample of Solana tokens and writes one file per rule to data/baseline.
 * The files hold the sample's size, date, how it was chosen and one number per token. No trades, wallets or token names.
 *
 * Run: npm run baseline            (about 100 tokens; needs COINGECKO_API_KEY and HELIUS_API_KEY in .env)
 *      npm run baseline -- 20      (a smaller sample, printed but not written)
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import Coingecko from "@coingecko/coingecko-typescript";
import { STABLECOINS, WRAPPED_SOL_MINT } from "@/lib/known-tokens";
import { concentration, CONCENTRATION_RULE, MIN_TRADES } from "@/lib/rules/concentration";
import { looping, LOOPING_RULE, together, TOGETHER_RULE } from "@/lib/rules/patterns";
import { byTrader, enoughRows, isWallet, latestRows, MAX_PAGES, type TxChanges } from "@/lib/rules/trader";
import { toChanges, toTrade, type ParsedTx, type RawTrade } from "@/lib/sources/shape";
import type { Baseline, Trade } from "@/lib/types";

const FULL = 100;
const want = Number(process.argv[2] ?? FULL);
const coingeckoKey = process.env.COINGECKO_API_KEY?.trim();
const heliusKey = process.env.HELIUS_API_KEY?.trim();
if (!coingeckoKey || !heliusKey || !Number.isInteger(want) || want < 2) {
  console.error("Needs COINGECKO_API_KEY and HELIUS_API_KEY in .env, and a sample size of 2 or more.");
  process.exit(1);
}
const client = new Coingecko({ proAPIKey: coingeckoKey, environment: "pro", maxRetries: 3 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Helius's free plan takes 2 of these calls a second, so calls start at least 550 ms apart, however many are waiting. */
let nextSlot = 0;
async function pace() {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(Date.now(), nextSlot) + 550;
  await sleep(wait);
}
const AT_ONCE = 6;

/**
 * The least money a sampled token's pool must hold. Most of a day's busiest pools are empty ones, with millions in
 * volume from wallets trading with each other: next to those, nothing would look unusual.
 */
const MIN_RESERVE_USD = 10_000;

/** Tokens of Solana's most traded pools over 24 hours that hold real money, busiest first, without SOL and stablecoins. */
async function candidates(): Promise<string[]> {
  const skip = new Set([WRAPPED_SOL_MINT, ...STABLECOINS]);
  const out = new Set<string>();
  for (let page = 1; page <= 25 && out.size < want * 2; page++) {
    const r = (await client.onchain.pools.megafilter.get({ networks: "solana", sort: "h24_volume_usd_desc", reserve_in_usd_min: MIN_RESERVE_USD, page })) as unknown as { data?: { relationships?: { base_token?: { data?: { id?: string } } } }[] };
    if (!r.data?.length) break;
    for (const p of r.data) {
      const mint = p.relationships?.base_token?.data?.id?.replace("solana_", "");
      if (mint && !skip.has(mint)) out.add(mint);
    }
  }
  return [...out];
}

async function changesOf(signatures: string[]): Promise<Map<string, TxChanges>> {
  const out = new Map<string, TxChanges>();
  for (let i = 0; i < signatures.length; i += 100) {
    let done = false;
    for (let attempt = 0; attempt < 4 && !done; attempt++) {
      await sleep(attempt * 2000);
      await pace();
      try {
        const r = await fetch(`https://api.helius.xyz/v0/transactions?commitment=confirmed&api-key=${heliusKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactions: signatures.slice(i, i + 100) }), signal: AbortSignal.timeout(30_000) });
        if (!r.ok) continue;
        for (const x of (await r.json()) as ParsedTx[]) if (x) out.set(x.signature, toChanges(x));
        done = true;
      } catch {
        // Tried again above. The error can hold the address with the key in it, so it isn't printed.
      }
    }
    if (!done) throw new Error("Helius didn’t answer");
  }
  return out;
}

async function tradesOf(mint: string): Promise<Trade[]> {
  const rows: Trade[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await client.onchain.networks.tokens.trades.get(mint, { network: "solana", per_page: 300, include_anomalous: true, ...(cursor ? { cursor } : {}) });
    rows.push(...(r.data ?? []).map((d) => toTrade(mint, d.attributes as unknown as RawTrade)).filter((t): t is Trade => t !== null));
    cursor = r.meta?.next_cursor ?? undefined;
    if (!cursor || enoughRows(rows)) break;
  }
  const trades = latestRows(rows, Boolean(cursor));
  if (trades.length < MIN_TRADES) return trades;
  return byTrader(trades, mint, await changesOf([...new Set(trades.map((t) => t.signature))]), isWallet);
}

async function main() {
  const mints = await candidates();
  const sample: { share: number; loops: number; pairs: number }[] = [];
  const left = { few: 0, failed: 0 };
  while (mints.length && sample.length < want) {
    // Never more than are still needed, so the sample stays the busiest tokens in order.
    const group = mints.splice(0, Math.min(AT_ONCE, want - sample.length));
    const results = await Promise.all(group.map((mint) => tradesOf(mint).catch(() => null)));
    for (const trades of results) {
      if (!trades) left.failed++;
      else if (trades.length < MIN_TRADES) left.few++;
      else sample.push({ share: concentration(trades).sharePct, loops: looping(trades).length, pairs: together(trades).length });
    }
    console.log(`${sample.length} of ${want} tokens`);
  }
  console.log(`Left out: ${left.few} with under ${MIN_TRADES} trades, ${left.failed} that couldn’t be read.`);
  if (sample.length < 2) throw new Error("Too few tokens could be read.");

  const selection = `The ${sample.length} most traded Solana tokens over 24 hours on CoinGecko, from pools holding $10,000 or more, with ${MIN_TRADES} or more recent trades. SOL and stablecoins are left out.`;
  const sampledAt = new Date().toISOString();
  const file = (rule: { id: string; version: number }, values: number[], pattern: boolean): Baseline => ({
    rule: rule.id,
    version: rule.version,
    sampleSize: sample.length,
    sampledAt,
    selection,
    distribution: [...values].sort((a, b) => a - b),
    ...(pattern ? { matched: values.filter((v) => v > 0).length } : {}),
  });
  const files = {
    "top5-share": file(CONCENTRATION_RULE, sample.map((s) => s.share), false),
    looping: file(LOOPING_RULE, sample.map((s) => s.loops), true),
    together: file(TOGETHER_RULE, sample.map((s) => s.pairs), true),
  };

  // Is the sample large enough? Its two halves (every other token) should say about the same.
  const half = (k: 0 | 1) => sample.filter((_, i) => i % 2 === k);
  const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  for (const [name, part] of [["all", sample], ["half A", half(0)], ["half B", half(1)]] as const) {
    const rate = (k: "loops" | "pairs") => `${Math.round((100 * part.filter((s) => s[k] > 0).length) / part.length)}%`;
    console.log(`${name}: ${part.length} tokens, median top-5 share ${median(part.map((s) => s.share))}%, looping in ${rate("loops")}, together in ${rate("pairs")}`);
  }
  if (want < FULL) return console.log("A small sample is only printed. Run without a number to write the files.");
  for (const [name, data] of Object.entries(files)) writeFileSync(join(import.meta.dirname, "../data/baseline", `${name}.json`), `${JSON.stringify(data)}\n`);
  console.log("Wrote data/baseline/top5-share.json, looping.json and together.json.");
}
main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
