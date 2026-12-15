"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api, ClientApiError } from "./api";
import type { ApiError, Meta } from "@/lib/types";

export type PartState<T> =
  | { status: "loading"; slow: boolean }
  | { status: "ok"; data: T; meta: Meta }
  | { status: "error"; error: ApiError };

const SLOW_MS = 10_000;

/** One panel's data. After 10 seconds the panel says so and offers a retry. */
export function usePart<T>(path: string | null): [PartState<T>, () => void] {
  const [nonce, setNonce] = useState(0);
  const key = `${path}#${nonce}`;
  const [result, setResult] = useState<{ key: string; state: PartState<T> } | null>(null);
  const [slowKey, setSlowKey] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    const slow = setTimeout(() => live && setSlowKey(key), SLOW_MS);
    api<T>(path)
      .then((r) => live && setResult({ key, state: { status: "ok", data: r.data, meta: r.meta } }))
      .catch((e: unknown) => live && setResult({ key, state: { status: "error", error: e instanceof ClientApiError ? e.body : { code: "source_failed", message: "Something failed.", source: null, retryAfter: null } } }))
      .finally(() => clearTimeout(slow));
    return () => {
      live = false;
      clearTimeout(slow);
    };
  }, [path, key]);
  const state: PartState<T> = result && result.key === key ? result.state : { status: "loading", slow: slowKey === key };
  return [state, useCallback(() => setNonce((n) => n + 1), [])];
}

/** A media query as state, without a render on mount. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
