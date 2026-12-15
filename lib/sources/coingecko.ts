import "server-only";
import Coingecko from "@coingecko/coingecko-typescript";
import { config } from "@/lib/config";
import { cached, SourceError, type Fetched } from "./cache";
import { enoughRows, latestRows, MAX_PAGES } from "@/lib/rules/trader";
import { num, toTrade, type RawTrade } from "./shape";
import type { Trade, Transfer, WalletTrade } from "@/lib/types";

const N = "solana";
let client: Coingecko | null = null;

/** The CoinGecko client, or null when no key is configured. Retries are ours (see cache.ts). */
export function coingecko(): Coingecko | null {
  const key = config().coingeckoKey;
  if (!key) return null;
  if (!client) client = new Coingecko({ proAPIKey: key, environment: "pro", maxRetries: 0, timeout: 20_000 });
  return client;
}

function need(): Coingecko {
  const c = coingecko();
  if (!c) throw new SourceError("not_configured", "coingecko", "Live data is off: COINGECKO_API_KEY is not set on this server.");
  return c;
}

/** Turns the SDK's errors into ours, keeping the status and any Retry-After. */
async function call<T>(fn: (c: Coingecko) => Promise<T>): Promise<T> {
  try {
    return await fn(need());
  } catch (e) {
    if (e instanceof SourceError) throw e;
    if (e instanceof Coingecko.APIError) {
      const status = e.status ?? null;
      const after = Number((e.headers as Headers | undefined)?.get?.("retry-after") ?? NaN);
      if (status === 429) throw new SourceError("rate_limited", "coingecko", "CoinGecko’s limit was reached.", Number.isFinite(after) ? after : 30, 429);
      if (status === 404) throw new SourceError("not_found", "coingecko", "CoinGecko has no record of this address.", null, 404);
      throw new SourceError("source_failed", "coingecko", `CoinGecko answered ${status ?? "with an error"}.`, null, status);
    }
    throw new SourceError("source_failed", "coingecko", "CoinGecko could not be reached.");
  }
}

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

/* ---------- token ---------- */

export interface TokenIdentity {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  imageUrl: string | null;
  gtScore: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  developer: string | null;
  developerSharePct: number | null;
  holderCount: number | null;
}

export function tokenInfo(mint: string): Promise<Fetched<TokenIdentity>> {
  return cached(`info:${mint}`, 3600, () =>
    call(async (c) => {
      const r = await c.onchain.networks.tokens.info.get(mint, { network: N });
      const a = r.data.attributes as unknown as Record<string, unknown>;
      const holders = a.holders as { count?: number } | null | undefined;
      return {
        address: mint,
        name: String(a.name ?? ""),
        symbol: String(a.symbol ?? ""),
        decimals: num(a.decimals),
        imageUrl: (a.image_url as string | null) ?? null,
        gtScore: numOrNull(a.gt_score),
        mintAuthority: (a.mint_authority as string | null) ?? null,
        freezeAuthority: (a.freeze_authority as string | null) ?? null,
        developer: (a.developer_address as string | null) ?? null,
        developerSharePct: numOrNull(a.developer_holding_percentage),
        holderCount: holders?.count ?? null,
      };
    }),
  );
}

export interface PoolSummary {
  address: string;
  name: string;
  createdAt: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
}

export interface TokenMarket {
  priceUsd: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  reserveUsd: number | null;
  pools: PoolSummary[];
}

export function tokenMarket(mint: string): Promise<Fetched<TokenMarket>> {
  return cached(`market:${mint}`, 300, () =>
    call(async (c) => {
      const r = (await c.onchain.networks.tokens.getAddress(mint, { network: N, include: "top_pools" } as never)) as unknown as {
        data: { attributes: Record<string, unknown> };
        included?: { attributes: Record<string, unknown> }[];
      };
      const a = r.data.attributes;
      const vol = a.volume_usd as Record<string, unknown> | null;
      return {
        priceUsd: numOrNull(a.price_usd),
        fdvUsd: numOrNull(a.fdv_usd),
        volume24hUsd: vol ? numOrNull(vol.h24) : null,
        reserveUsd: numOrNull(a.total_reserve_in_usd),
        pools: (r.included ?? []).map((p) => ({
          address: String(p.attributes.address),
          name: String(p.attributes.name ?? ""),
          createdAt: (p.attributes.pool_created_at as string | null) ?? null,
          reserveUsd: numOrNull(p.attributes.reserve_in_usd),
          volume24hUsd: numOrNull((p.attributes.volume_usd as Record<string, unknown> | null)?.h24),
        })),
      };
    }),
  );
}

export interface Holder {
  address: string;
  rank: number;
  amount: number;
  sharePct: number;
  valueUsd: number | null;
  label: string | null;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
}

export function topHolders(mint: string, count = 40): Promise<Fetched<{ holders: Holder[]; updatedAt: string | null }>> {
  return cached(`holders:${mint}:${count}`, 3600, () =>
    call(async (c) => {
      const r = await c.onchain.networks.tokens.topHolders.get(mint, { network: N, holders: String(count), include_pnl_details: true });
      return {
        updatedAt: r.data.attributes.last_updated_at ?? null,
        holders: r.data.attributes.holders.map((h) => ({
          address: h.address,
          rank: h.rank,
          amount: num(h.amount),
          sharePct: num(h.percentage),
          valueUsd: numOrNull(h.value),
          label: h.label ?? null,
          realizedPnlUsd: numOrNull(h.realized_pnl_usd),
          unrealizedPnlUsd: numOrNull(h.unrealized_pnl_usd),
        })),
      };
    }),
  );
}

export interface Trader {
  address: string;
  label: string | null;
  buys: number;
  sells: number;
  boughtUsd: number;
  soldUsd: number;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  balance: number | null;
}

export function topTraders(mint: string, count = 50): Promise<Fetched<Trader[]>> {
  return cached(`traders:${mint}:${count}`, 900, () =>
    call(async (c) => {
      const r = await c.onchain.networks.tokens.topTraders.get(mint, { network_id: N, traders: String(count), include_address_label: true });
      return r.data.attributes.traders.map((t) => ({
        address: t.address,
        label: t.name || t.label || null,
        buys: t.total_buy_count,
        sells: t.total_sell_count,
        boughtUsd: num(t.total_buy_usd),
        soldUsd: num(t.total_sell_usd),
        realizedPnlUsd: numOrNull(t.realized_pnl_usd),
        unrealizedPnlUsd: numOrNull(t.unrealized_pnl_usd),
        balance: numOrNull(t.token_balance),
      }));
    }),
  );
}

/** The rows behind a token's last 300 trades, across all pools, anomalous ones included: one row per pool a swap passed through. */
export function tokenTrades(mint: string): Promise<Fetched<Trade[]>> {
  return cached(`trades:v2:${mint}`, 300, () =>
    call(async (c) => {
      const rows: Trade[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const r = await c.onchain.networks.tokens.trades.get(mint, { network: N, per_page: 300, include_anomalous: true, ...(cursor ? { cursor } : {}) });
        rows.push(...(r.data ?? []).map((d) => toTrade(mint, d.attributes as unknown as RawTrade)).filter((t): t is Trade => t !== null));
        cursor = r.meta?.next_cursor ?? undefined;
        if (!cursor || enoughRows(rows)) break;
      }
      return latestRows(rows, Boolean(cursor));
    }),
  );
}

/* ---------- wallet ---------- */

export interface WalletWindow {
  from?: string;
  to?: string;
}

export function walletTransfers(wallet: string, opts: { token?: string } & WalletWindow = {}): Promise<Fetched<{ transfers: Transfer[]; more: boolean }>> {
  return cached(`transfers:${wallet}:${opts.token ?? "all"}:${opts.from ?? ""}:${opts.to ?? ""}`, 300, () =>
    call(async (c) => {
      const r = await c.onchain.networks.wallets.transfers.get(wallet, { network: N, per_page: 300, ...(opts.token ? { token: opts.token } : {}), ...(opts.from && opts.to ? { from: opts.from, to: opts.to } : {}) });
      return {
        more: Boolean(r.meta?.next_cursor),
        transfers: r.data.map((d) => ({
          from: d.attributes.from_address,
          to: d.attributes.to_address,
          token: d.attributes.token_address,
          symbol: d.attributes.symbol || null,
          amount: num(d.attributes.amount),
          at: d.attributes.block_timestamp,
          signature: d.attributes.tx_hash,
          source: "coingecko" as const,
        })),
      };
    }),
  );
}

export interface WalletTradesResult {
  /** Trades of the given token, in the token's terms (null when no token was given). */
  ofToken: Trade[] | null;
  /** Every trade in the page, in the wallet's terms: what it received counts as bought. */
  all: WalletTrade[];
  signatures: string[];
  /** True when older trades exist beyond this page. */
  more: boolean;
  oldestAt: string | null;
}

export function walletTrades(wallet: string, opts: { token?: string } & WalletWindow = {}): Promise<Fetched<WalletTradesResult>> {
  return cached(`wtrades:${wallet}:${opts.token ?? "all"}:${opts.from ?? ""}:${opts.to ?? ""}`, 300, () =>
    call(async (c) => {
      const r = await c.onchain.networks.wallets.trades.get(wallet, { network: N, per_page: 300, include_anomalous: true, ...(opts.token ? { token: opts.token } : {}), ...(opts.from && opts.to ? { from: opts.from, to: opts.to } : {}) });
      const raw = r.data.map((d) => d.attributes as unknown as RawTrade);
      const all: WalletTrade[] = [];
      for (const a of raw) {
        all.push({ wallet, side: "buy", token: a.to_token_address, tokenSymbol: null, at: a.block_timestamp, usd: num(a.volume_in_usd), signature: a.tx_hash });
        all.push({ wallet, side: "sell", token: a.from_token_address, tokenSymbol: null, at: a.block_timestamp, usd: num(a.volume_in_usd), signature: a.tx_hash });
      }
      const times = raw.map((a) => a.block_timestamp).sort();
      return {
        ofToken: opts.token ? raw.map((a) => toTrade(opts.token!, a)).filter((t): t is Trade => t !== null) : null,
        all,
        signatures: raw.map((a) => a.tx_hash),
        more: Boolean(r.meta?.next_cursor),
        oldestAt: times[0] ?? null,
      };
    }),
  );
}

export interface Holding {
  token: string;
  symbol: string;
  name: string;
  amount: number;
  valueUsd: number | null;
  priceUsd: number | null;
}

export function walletBalances(wallet: string): Promise<Fetched<{ totalUsd: number | null; holdings: Holding[] }>> {
  return cached(`balances:${wallet}`, 900, () =>
    call(async (c) => {
      const r = (await c.onchain.wallets.balances.get(wallet, { networks: N, per_page: 50 })) as unknown as { data: { attributes: Record<string, unknown> } };
      const a = r.data.attributes;
      const list = (a.balances as Record<string, unknown>[] | undefined) ?? [];
      return {
        totalUsd: numOrNull(a.total_value_usd),
        holdings: list.map((b) => ({
          token: String(b.token_address ?? b.address ?? ""),
          symbol: String(b.symbol ?? ""),
          name: String(b.name ?? ""),
          amount: num(b.amount ?? b.balance),
          valueUsd: numOrNull(b.value_usd),
          priceUsd: numOrNull(b.price_usd),
        })),
      };
    }),
  );
}

export interface Pnl {
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  tokens: { token: string; symbol: string; realizedUsd: number | null; unrealizedUsd: number | null }[];
}

export function walletPnl(wallet: string): Promise<Fetched<Pnl>> {
  return cached(`pnl:${wallet}`, 900, () =>
    call(async (c) => {
      const r = (await c.onchain.wallets.pnl.get(wallet, { networks: N, per_page: 50 })) as unknown as { data: { attributes: Record<string, unknown> } };
      const a = r.data.attributes;
      const stats = (a.token_stats as Record<string, unknown>[] | undefined) ?? [];
      return {
        realizedUsd: numOrNull(a.total_realized_pnl_usd),
        unrealizedUsd: numOrNull(a.total_unrealized_pnl_usd),
        tokens: stats.map((t) => ({ token: String(t.address ?? ""), symbol: String(t.symbol ?? ""), realizedUsd: numOrNull(t.realized_pnl_usd), unrealizedUsd: numOrNull(t.unrealized_pnl_usd) })),
      };
    }),
  );
}

/* ---------- pools and candles ---------- */

export function poolBaseToken(pool: string): Promise<Fetched<{ base: string; quote: string; name: string } | null>> {
  return cached(`pool:${pool}`, 3600, async () => {
    try {
      const r = (await call((c) => c.onchain.networks.pools.getAddress(pool, { network: N } as never))) as unknown as {
        data: { attributes: Record<string, unknown>; relationships?: Record<string, { data?: { id?: string } }> };
      };
      const id = (k: string) => String(r.data.relationships?.[k]?.data?.id ?? "").replace(/^solana_/, "");
      return { base: id("base_token"), quote: id("quote_token"), name: String(r.data.attributes.name ?? "") };
    } catch (e) {
      if (e instanceof SourceError && e.code === "not_found") return null;
      throw e;
    }
  });
}

export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export function candles(pool: string): Promise<Fetched<Candle[]>> {
  return cached(`candles:${pool}`, 300, () =>
    call(async (c) => {
      const r = (await c.onchain.networks.pools.ohlcv.getTimeframe("minute", { network: N, pool_address: pool, aggregate: "5", limit: 144 } as never)) as unknown as {
        data: { attributes: { ohlcv_list: number[][] } };
      };
      return (r.data.attributes.ohlcv_list ?? []).map(([t, o, h, l, cl, v]) => ({ t, o, h, l, c: cl, v })).sort((a, b) => a.t - b.t);
    }),
  );
}
