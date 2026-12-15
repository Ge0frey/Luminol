"use client";
import type { ApiError, Meta } from "@/lib/types";

export class ClientApiError extends Error {
  constructor(public body: ApiError & { findingId?: string }, public status: number) {
    super(body.message);
  }
}

/** Fetches a Luminol route; errors come back as the contract's error body. */
export async function api<T>(path: string, init?: RequestInit): Promise<{ data: T; meta: Meta }> {
  let r: Response;
  try {
    r = await fetch(path, init);
  } catch {
    throw new ClientApiError({ code: "source_failed", message: "The network didn’t answer.", source: null, retryAfter: null }, 0);
  }
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) throw new ClientApiError(body ?? { code: "source_failed", message: `The server answered ${r.status}.`, source: "luminol", retryAfter: null }, r.status);
  return body as { data: T; meta: Meta };
}
