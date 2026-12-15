import { isOffCurveAddress, type Address } from "@solana/addresses";
import type { Trade, WalletTrade } from "@/lib/types";

/** A person's address is a point on the ed25519 curve; a pool's or program's account is not. */
export const isWallet = (address: string) => !isOffCurveAddress(address as Address);

/** What one transaction changed: token balances by owner, and SOL by account (in lamports, fees included). */
export interface TxChanges {
  signature: string;
  at: string;
  tokens: { owner: string; token: string; amount: number }[];
  sol: Record<string, number>;
}

/** How many trades every rule looks at. */
export const TRADES_READ = 300;

/** CoinGecko lists a swap once per pool, so 300 trades take more than one page of 300 rows. Reading stops here at the latest. */
export const MAX_PAGES = 4;
export const enoughRows = (rows: Trade[]) => new Set(rows.map((t) => t.signature)).size > TRADES_READ;

/** The rows of the latest transactions, newest first. With more to read, the oldest one may be cut off mid-swap, so it's left out. */
export function latestRows(rows: Trade[], more: boolean): Trade[] {
  const signatures = [...new Set(rows.map((t) => t.signature))];
  const keep = new Set((more ? signatures.slice(0, -1) : signatures).slice(0, TRADES_READ));
  return rows.filter((t) => keep.has(t.signature));
}

const DUST = 1e-9;
/** An arbitrage can leave crumbs of the token behind, so a trade has to keep at least this share of its size. */
const REAL_SHARE = 0.01;
/** Opening a token account costs about 0.002 SOL and closing one returns it, so smaller amounts are not a price. */
const PRICE_LAMPORTS = 2_500_000;

/** Each owner's net change, per token. Dust and amounts that cancel out are dropped. */
function netByOwner(changes: TxChanges, token: string): Map<string, number> {
  const net = new Map<string, number>();
  for (const c of changes.tokens) if (c.token === token) net.set(c.owner, (net.get(c.owner) ?? 0) + c.amount);
  for (const [owner, v] of net) if (Math.abs(v) <= DUST) net.delete(owner);
  return net;
}

/** A pool's fee or a token's tax makes a trader's balance move by a little less or more than the pool reports. */
const SAME_AMOUNT = 0.1;
const fits = (moved: number, traded: number) => Math.abs(moved - traded) <= SAME_AMOUNT * traded;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * Whose trades these are: the wallet whose balance of the token moved that way. CoinGecko names the wallet that paid the
 * network fee, but an app can pay it for its users, and one transaction can hold two wallets' trades: one buys what the
 * other sells. So each side of the transaction is matched on its own. `legs` are the parts of one side.
 *
 * Returns a wallet for each part, or null where nobody's balance moved that way: the token only passed through.
 * Pools and program accounts are never the trader.
 */
function tradersOf(legs: Trade[], payer: string, net: Map<string, number>, isWallet: (address: string) => boolean): (string | null)[] {
  if (!legs.length) return [];
  const way = legs[0].side === "buy" ? 1 : -1;
  const pools = new Set(legs.map((t) => t.pool));
  const moved = [...net].filter(([owner, v]) => v * way > 0 && !pools.has(owner) && isWallet(owner)).map(([owner, v]) => ({ owner, by: Math.abs(v) }));
  const all = sum(legs.map((t) => t.amount));
  const everyone = (wallet: string | null) => legs.map(() => wallet);
  if (!moved.length) return everyone(null);

  // One wallet took the whole side, perhaps through several pools. The rest are fees.
  const whole = moved.filter((m) => fits(m.by, all));
  if (whole.length === 1) return everyone(whole[0].owner);
  // Several wallets traded in this transaction: each part goes to the wallet that moved by its amount.
  if (legs.length > 1) {
    const free = [...moved];
    const each = legs.map((t) => {
      const i = free.findIndex((m) => fits(m.by, t.amount) && free.every((o) => Math.abs(m.by - t.amount) <= Math.abs(o.by - t.amount)));
      return i < 0 ? null : free.splice(i, 1)[0].owner;
    });
    if (each.every((w) => w !== null)) return each;
  }
  // The amounts don't settle it.
  if (moved.some((m) => m.owner === payer)) return everyone(payer);
  // The fee payer traded the other way: a wallet that moved by some other amount isn't known to be this side's trader.
  if (net.has(payer)) return everyone(null);
  return everyone(moved.length === 1 ? moved[0].owner : payer);
}

/**
 * CoinGecko lists a swap once for every pool it passed through. This adds the parts up, so one transaction by one wallet
 * is one trade, under the wallet that traded; the fee payer stays in `paidBy` when it was someone else.
 * The side is what the parts come to: a wallet that bought 100 and sold 40 in one transaction bought 60. When the wallet's
 * balance didn't move that way by at least 1% of the trade, it is a round trip: it counts as a trade but has no side.
 */
export function byTrader(rows: Trade[], token: string, changes: Map<string, TxChanges>, isWallet: (address: string) => boolean): Trade[] {
  const txs = new Map<string, Trade[]>();
  for (const t of rows) txs.set(`${t.signature}|${t.wallet}`, [...(txs.get(`${t.signature}|${t.wallet}`) ?? []), t]);
  const trades = [...txs.values()].flatMap((legs) => {
    const payer = legs[0].wallet;
    const tx = changes.get(legs[0].signature);
    if (!tx) return [oneTrade(legs, payer, payer, null)];
    const net = netByOwner(tx, token);
    const sides = { buy: legs.filter((t) => t.side === "buy"), sell: legs.filter((t) => t.side === "sell") };
    const named = new Map<Trade, string | null>();
    for (const side of [sides.buy, sides.sell]) tradersOf(side, payer, net, isWallet).forEach((w, i) => named.set(side[i], w));
    // A part that only passed through belongs to the trade it was part of: the one trader's, or else the fee payer's.
    const traders = [...new Set([...named.values()].filter((w) => w !== null))];
    const through = traders.length === 1 ? traders[0] : payer;
    const by = new Map<string, Trade[]>();
    for (const t of legs) {
      const wallet = named.get(t) ?? through;
      by.set(wallet, [...(by.get(wallet) ?? []), t]);
    }
    return [...by].map(([wallet, parts]) => oneTrade(parts, wallet, payer, net.get(wallet) ?? 0));
  });
  return trades.slice(0, TRADES_READ);
}

function oneTrade(parts: Trade[], wallet: string, payer: string, net: number | null): Trade {
  const total = (side: "buy" | "sell", of: "amount" | "usd") => parts.filter((t) => t.side === side).reduce((n, t) => n + t[of], 0);
  const listed = total("buy", "amount") - total("sell", "amount");
  const gross = Math.max(total("buy", "amount"), total("sell", "amount"));
  const side = listed >= 0 ? "buy" : "sell";
  const moved = net ?? listed;
  const roundTrip = (side === "buy" ? moved : -moved) < gross * REAL_SHARE;
  return {
    ...parts[0],
    wallet,
    side,
    amount: roundTrip ? gross : Math.abs(listed),
    usd: roundTrip ? Math.max(total("buy", "usd"), total("sell", "usd")) : gross ? (total(side, "usd") * Math.abs(listed)) / total(side, "amount") : total(side, "usd"),
    anomalous: parts.some((t) => t.anomalous),
    ...(wallet === payer ? {} : { paidBy: payer }),
    ...(roundTrip ? { roundTrip: true } : {}),
  };
}

/**
 * A wallet's trades, read from what its transactions changed: tokens that came in while the wallet gave up SOL or
 * another token were bought. Tokens that came in for nothing are transfers or airdrops, and are left out.
 */
export function tradesFromChanges(wallet: string, txs: TxChanges[]): WalletTrade[] {
  return txs.flatMap((tx) => {
    const mine = [...new Set(tx.tokens.filter((c) => c.owner === wallet).map((c) => c.token))].map((token) => ({ token, net: netByOwner(tx, token).get(wallet) ?? 0 }));
    const sol = tx.sol[wallet] ?? 0;
    const paid = mine.some((m) => m.net < 0) || sol < -PRICE_LAMPORTS;
    const received = mine.some((m) => m.net > 0) || sol > PRICE_LAMPORTS;
    return mine
      .filter((m) => (m.net > 0 && paid) || (m.net < 0 && received))
      .map((m) => ({ wallet, side: m.net > 0 ? ("buy" as const) : ("sell" as const), token: m.token, tokenSymbol: null, at: tx.at, usd: 0, signature: tx.signature }));
  });
}

/** The tokens a wallet holds more of after a transaction known to be its trade. Stops on the way to another token drop out. */
export function boughtIn(wallet: string, tx: TxChanges): WalletTrade[] {
  return [...new Set(tx.tokens.filter((c) => c.owner === wallet).map((c) => c.token))]
    .filter((token) => (netByOwner(tx, token).get(wallet) ?? 0) > 0)
    .map((token) => ({ wallet, side: "buy", token, tokenSymbol: null, at: tx.at, usd: 0, signature: tx.signature }));
}
