import "server-only";
import { isAddress } from "@solana/addresses";
import { SourceError } from "@/lib/sources/cache";
import type { ApiError, ErrorCode, Meta, Source } from "@/lib/types";

const STATUS: Record<ErrorCode, number> = {
  invalid: 400, unknown: 404, not_token: 404, not_wallet: 404, not_expandable: 409, rate_limited: 429, no_transfers: 404,
  too_few_sellers: 404, too_few_trades: 404, bad_proof: 422, too_large: 413, not_found: 404, source_failed: 502, not_configured: 503,
};

export function fail(code: ErrorCode, message: string, source: Source | null = null, retryAfter: number | null = null): Response {
  const body: ApiError = { code, message, source, retryAfter };
  return Response.json(body, { status: STATUS[code] });
}

export function ok<T>(data: T, meta: Meta): Response {
  return Response.json({ data, meta });
}

/** Any thrown error, as the contract's error body. */
export function fromError(e: unknown): Response {
  if (e instanceof SourceError) {
    if (e.code === "not_configured") return fail("not_configured", e.message, e.source);
    if (e.code === "rate_limited") return fail("rate_limited", e.message, e.source, e.retryAfter);
    if (e.code === "not_found") return fail("not_found", e.message, e.source);
    return fail("source_failed", e.message, e.source);
  }
  console.error(e);
  return fail("source_failed", "Something failed on the server.", "luminol");
}

/** Trims, strips invisible characters, and checks the address shape. No API call is made for bad input. */
export function cleanAddress(raw: string | null | undefined): string | null {
  const a = (raw ?? "").replace(/[\s​-‏⁠﻿]/g, "");
  return isAddress(a) ? a : null;
}

/** "from" and "to" query values: a window of at most 30 days, ending now by default. */
export function windowParam(url: URL, defaultDays = 7): { from: string; to: string } {
  const to = url.searchParams.get("to") ?? new Date().toISOString();
  const days = Math.min(30, Math.max(1, Number(url.searchParams.get("days") ?? defaultDays) || defaultDays));
  const from = url.searchParams.get("from") ?? new Date(Date.parse(to) - days * 86400_000).toISOString();
  return { from: from.slice(0, 16), to: to.slice(0, 16) };
}
