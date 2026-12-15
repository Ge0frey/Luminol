import "server-only";
import { exchangeSignatures } from "@/lib/rules/edges";
import { config } from "@/lib/config";
import { cached, SourceError, type Fetched } from "./cache";
import type { TxChanges } from "@/lib/rules/trader";
import { toChanges, type ParsedTx } from "./shape";
import type { Transfer } from "@/lib/types";

/** Native SOL as Helius marks it; wrapped SOL (…112) is an ordinary token transfer. */
export const NATIVE_SOL = "So11111111111111111111111111111111111111111";
const BASE = "https://api.helius.xyz/v1/wallet";

/** The free plan allows 2 Wallet API calls a second; space calls from this instance. */
let nextSlot = 0;
async function pace() {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 550;
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

const TRIES = 4;
/** Sends a paced call, and sends it again when the connection drops or the per-second limit is reached. */
async function send(call: () => Promise<Response>): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    await pace();
    let r: Response | null = null;
    try {
      r = await call();
    } catch {
      // The error itself can carry the address with the key in it, so it is never passed on.
      if (attempt >= 2) throw new SourceError("source_failed", "helius", "Helius could not be reached.");
    }
    if (r && (r.status !== 429 || attempt === TRIES)) return r;
    await new Promise((done) => setTimeout(done, attempt * 700));
  }
}

interface Row {
  signature: string;
  timestamp: number;
  direction: "in" | "out";
  counterparty: string;
  mint: string;
  symbol: string | null;
  amount: number;
  feePayer?: string | null;
}

/**
 * F6: a wallet's plain SOL transfers, newest first, up to `pages` × 100 rows, and the signatures in which
 * the wallet exchanged one asset for another (their SOL legs are swaps, not transfers).
 */
export function solTransfers(wallet: string, pages = 2): Promise<Fetched<{ transfers: Transfer[]; exchanges: string[]; more: boolean }>> {
  return cached(`sol:v3:${wallet}:${pages}`, 300, async () => {
    const key = config().heliusKey;
    if (!key) throw new SourceError("not_configured", "helius", "SOL transfers are unavailable: HELIUS_API_KEY is not set on this server.");
    const out: Transfer[] = [];
    const rows: Row[] = [];
    let cursor: string | null = null;
    let more = false;
    for (let p = 0; p < pages; p++) {
      const url = new URL(`${BASE}/${wallet}/transfers`);
      url.searchParams.set("limit", "100");
      if (cursor) url.searchParams.set("cursor", cursor);
      const r = await send(() => fetch(url, { headers: { "X-Api-Key": key }, signal: AbortSignal.timeout(15_000) }));
      if (r.status === 429) throw new SourceError("rate_limited", "helius", "Helius’s limit was reached.", Number(r.headers.get("retry-after")) || 2, 429);
      if (!r.ok) throw new SourceError("source_failed", "helius", `Helius answered ${r.status}.`, null, r.status);
      const body = (await r.json()) as { data?: Row[]; pagination?: { hasMore?: boolean; nextCursor?: string | null } };
      rows.push(...(body.data ?? []));
      for (const x of body.data ?? []) {
        if (x.mint !== NATIVE_SOL) continue;
        out.push({
          from: x.direction === "out" ? wallet : x.counterparty,
          to: x.direction === "out" ? x.counterparty : wallet,
          token: NATIVE_SOL,
          symbol: "SOL",
          amount: Number(x.amount) || 0,
          at: new Date(x.timestamp * 1000).toISOString().replace(".000Z", "Z"),
          signature: x.signature,
          source: "helius",
        });
      }
      more = Boolean(body.pagination?.hasMore);
      cursor = body.pagination?.nextCursor ?? null;
      if (!more || !cursor) break;
    }
    return { transfers: out, exchanges: [...exchangeSignatures(rows, wallet)], more };
  });
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const key = config().heliusKey;
  if (!key) throw new SourceError("not_configured", "helius", "HELIUS_API_KEY is not set on this server.");
  const r = await send(() => fetch(`${url}${url.includes("?") ? "&" : "?"}api-key=${key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) }));
  if (r.status === 429) throw new SourceError("rate_limited", "helius", "Helius’s limit was reached.", Number(r.headers.get("retry-after")) || 2, 429);
  if (!r.ok) throw new SourceError("source_failed", "helius", `Helius answered ${r.status}.`, null, r.status);
  return (await r.json()) as T;
}

/** What each transaction changed, 100 transactions a call. Transactions Helius doesn't know yet are left out. */
export async function txChanges(signatures: string[]): Promise<TxChanges[]> {
  const parts: string[][] = [];
  for (let i = 0; i < signatures.length; i += 100) parts.push(signatures.slice(i, i + 100));
  const rows = await Promise.all(parts.map((transactions) => post<ParsedTx[]>("https://api.helius.xyz/v0/transactions?commitment=confirmed", { transactions })));
  return rows.flat().filter(Boolean).map(toChanges);
}

const SINCE_LIMIT = 100;
/** The wallet's successful transactions after the given one, newest first. `more` when there are too many to read. */
export async function signaturesSince(wallet: string, signature: string): Promise<{ signatures: string[]; more: boolean }> {
  const r = await post<{ result?: { signature: string; err: unknown }[]; error?: { message: string } }>("https://mainnet.helius-rpc.com/", { jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: [wallet, { until: signature, limit: SINCE_LIMIT, commitment: "confirmed" }] });
  if (!r.result) throw new SourceError("source_failed", "helius", "Helius couldn’t list this wallet’s transactions.");
  return { signatures: r.result.filter((x) => !x.err).map((x) => x.signature), more: r.result.length === SINCE_LIMIT };
}
