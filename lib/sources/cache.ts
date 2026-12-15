import "server-only";
import { getCache } from "@vercel/functions";
import type { Source } from "@/lib/types";

/** A failed source call, with what the screen needs to say about it. */
export class SourceError extends Error {
  constructor(
    public code: "rate_limited" | "source_failed" | "not_configured" | "not_found",
    public source: Source,
    message: string,
    public retryAfter: number | null = null,
    public status: number | null = null,
  ) {
    super(message);
  }
}

export interface Fetched<T> {
  value: T;
  capturedAt: string;
  cached: boolean;
  /** True when the source failed and this is the last saved copy. */
  stale: boolean;
}

interface Entry<T> {
  value: T;
  capturedAt: string;
}

/** Saved copies live at most 24 hours, as CoinGecko's data terms ask; freshness per call is shorter. */
const KEEP_SECONDS = 24 * 3600;
const RETRY_DELAYS = [1000, 3000];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryable(e: unknown): boolean {
  return e instanceof SourceError && (e.code === "rate_limited" || (e.code === "source_failed" && (e.status === null || e.status >= 500)));
}

/**
 * Cached read with two spaced retries on 429 or 5xx, then the last saved copy with its time, then the error.
 * `freshSeconds`: 300 for trades and transfers, 3600 for identity and holders.
 */
export async function cached<T>(key: string, freshSeconds: number, load: () => Promise<T>): Promise<Fetched<T>> {
  const cache = getCache({ namespace: "luminol" });
  let saved: Entry<T> | null = null;
  try {
    saved = (await cache.get(key)) as Entry<T> | null;
  } catch {
    saved = null;
  }
  if (saved && Date.now() - Date.parse(saved.capturedAt) < freshSeconds * 1000) return { value: saved.value, capturedAt: saved.capturedAt, cached: true, stale: false };

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    try {
      const value = await load();
      const entry: Entry<T> = { value, capturedAt: new Date().toISOString() };
      try {
        await cache.set(key, entry, { ttl: KEEP_SECONDS, name: key.split(":")[0] });
      } catch {
        // A cache that can't store (an item over 2 MB, a cold region) only costs a refetch.
      }
      return { value, capturedAt: entry.capturedAt, cached: false, stale: false };
    } catch (e) {
      lastError = e;
      if (!retryable(e) || attempt === RETRY_DELAYS.length) break;
      const hinted = e instanceof SourceError && e.retryAfter ? Math.min(e.retryAfter * 1000, 5000) : 0;
      await sleep(Math.max(RETRY_DELAYS[attempt], hinted));
    }
  }
  if (saved) return { value: saved.value, capturedAt: saved.capturedAt, cached: true, stale: true };
  throw lastError;
}
