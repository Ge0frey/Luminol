import "server-only";
import { tokenInfo, walletTrades } from "@/lib/sources/coingecko";
import { signaturesSince, txChanges } from "@/lib/sources/helius";
import { boughtIn, tradesFromChanges } from "@/lib/rules/trader";
import type { WalletTrade } from "@/lib/types";
import { bands, laterBuys, machineLike, nextMove, topSellers, withoutStops, type SellerResult } from "@/lib/rules/trail";
import { windowOf } from "@/lib/rules/concentration";
import { trailFinding } from "@/lib/findings";
import { cleanName } from "@/lib/format";
import { trailIgnore } from "./known";
import { sign } from "./sign";
import { tradesOf } from "./trades";

const MIN_SELLERS = 5;

async function inBatches<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/**
 * What a wallet traded after its sale, read from its own transactions. CoinGecko lists a wallet's trades only
 * where it paid the fee, so this is for sellers whose fees an app pays, and for the fee payers themselves.
 */
async function tradesSince(wallet: string, sale: string) {
  const { signatures, more } = await signaturesSince(wallet, sale);
  return { trades: tradesFromChanges(wallet, signatures.length ? await txChanges(signatures) : []), more };
}

const ROUNDS = 3;
/**
 * Keeps only the buys that raised the wallet's own balance. CoinGecko lists each stop of a longer swap as a trade,
 * so a token can look bought when the wallet never held it. Each round reads up to 100 transactions, shared by the
 * wallets still without a confirmed buy. `all` is false when some of a wallet's buys were left unread.
 */
async function confirmBuys(sellers: { wallet: string; buys: WalletTrade[] }[], counts: (t: WalletTrade) => boolean) {
  const left = sellers.map((s) => ({ wallet: s.wallet, queue: [...new Set(s.buys.map((t) => t.signature))], trades: [] as WalletTrade[] }));
  let note: string | null = null;
  for (let round = 0; round < ROUNDS; round++) {
    const open = left.filter((s) => s.queue.length && !s.trades.length);
    if (!open.length) break;
    const each = Math.floor(100 / open.length);
    const asked = open.map((s) => ({ s, signatures: s.queue.splice(0, each) }));
    try {
      const txs = new Map((await txChanges([...new Set(asked.flatMap((a) => a.signatures))])).map((x) => [x.signature, x]));
      for (const { s, signatures } of asked) s.trades = signatures.flatMap((x) => (txs.has(x) ? boughtIn(s.wallet, txs.get(x)!) : [])).filter(counts);
    } catch {
      note = "Helius didn’t answer, so a next token may be a stop on the way to another one.";
      for (const s of left) if (!s.trades.length) Object.assign(s, { queue: [], trades: sellers.find((x) => x.wallet === s.wallet)!.buys });
      break;
    }
  }
  return { byWallet: new Map(left.map((s) => [s.wallet, { trades: s.trades, all: s.trades.length > 0 || !s.queue.length }])), note };
}

/** F5: what each of the 25 largest net sellers bought next, or that no later buy is seen. */
export async function sellerTrail(mint: string) {
  const [info, trades] = await Promise.all([tokenInfo(mint), tradesOf(mint)]);
  const sellers = topSellers(trades.value);
  if (sellers.length < MIN_SELLERS) return { tooFew: true as const, sellers: sellers.length };
  const ignore = trailIgnore();
  const window = windowOf(trades.value.map((t) => t.at));
  const inWindow = (at: string) => !window || (at >= window.from && at <= window.to);
  const payers = new Set(trades.value.flatMap((t) => (t.paidBy ? [t.paidBy] : [])));
  const helped = new Set(trades.value.flatMap((t) => (t.paidBy ? [t.wallet] : [])));
  const symbols = new Map<string, string>();
  let failed = 0;
  // Each seller is timed from when their own trades were read, which can be later than the token's.
  const reads: string[] = [];
  const read = await inBatches(sellers, 5, async (s) => {
    try {
      const wt = await walletTrades(s.wallet);
      const chain = payers.has(s.wallet) || helped.has(s.wallet) ? await tradesSince(s.wallet, s.lastSaleSignature) : null;
      reads.push(wt.capturedAt);
      // A fee payer's history at CoinGecko is its users' trades, not its own.
      const listed = payers.has(s.wallet) ? [] : withoutStops(wt.value.all);
      const reachesSale = chain ? !chain.more : !wt.value.more || (wt.value.oldestAt !== null && wt.value.oldestAt <= s.lastSaleAt);
      return { s, now: wt.capturedAt, listed, chain, reachesSale };
    } catch {
      failed++;
      return null;
    }
  });
  const readable = read.filter((r) => r !== null);
  const confirmed = await confirmBuys(
    readable.filter((r) => !r.chain).map((r) => ({ wallet: r.s.wallet, buys: laterBuys(mint, r.s.lastSaleAt, r.listed, ignore) })),
    (t) => t.token !== mint && !ignore.has(t.token),
  );
  const ok = readable.map(({ s, now, listed, chain, reachesSale }): SellerResult => {
    const real = chain ? { trades: chain.trades, all: true } : confirmed.byWallet.get(s.wallet)!;
    const outcome = nextMove({ token: mint, lastSaleAt: s.lastSaleAt, walletTrades: real.trades, ignore, reachesSale: reachesSale && real.all, now });
    const active = [...listed, ...(chain?.trades ?? [])].filter((t) => inWindow(t.at));
    return { wallet: s.wallet, soldUsd: s.soldUsd, lastSaleAt: s.lastSaleAt, lastSaleSignature: s.lastSaleSignature, ...(s.paidBy ? { paidBy: s.paidBy } : {}), machineLike: machineLike(s.tradesOfToken, active, ignore), outcome };
  });
  // Name the next tokens.
  const nextTokens = [...new Set(ok.flatMap((r) => (r.outcome.kind === "next" ? [r.outcome.token] : [])))];
  await inBatches(nextTokens, 5, async (t) => {
    try {
      symbols.set(t, cleanName((await tokenInfo(t)).value.symbol));
    } catch {
      // Unnamed tokens show their shortened address.
    }
  });
  for (const r of ok) if (r.outcome.kind === "next") r.outcome.symbol = symbols.get(r.outcome.token) || null;
  const b = bands(ok);
  const finding = sign(trailFinding({ address: mint, symbol: cleanName(info.value.symbol) || null }, ok, b, window, trades.capturedAt), !!trades.note);
  return { tooFew: false as const, finding, bands: b, sellers: ok, failed, checkedAt: reads.sort()[0] ?? trades.capturedAt, capturedAt: trades.capturedAt, window, note: trades.note ?? confirmed.note };
}
