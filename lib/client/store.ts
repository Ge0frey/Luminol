"use client";
import { useCallback, useSyncExternalStore } from "react";
import type { Case, CaseItem, Finding } from "@/lib/types";
import type { Mode } from "@/lib/text/findings";

/** Browser-only state: the wording mode, the draft case, the reader's own labels and the token in view. */
const KEYS = { mode: "luminol:mode", draft: "luminol:draft", labels: "luminol:labels", last: "luminol:last", published: "luminol:published" } as const;
type Key = (typeof KEYS)[keyof typeof KEYS];

const listeners = new Set<() => void>();
const cache = new Map<Key, { raw: string | null; value: unknown }>();

function read<T>(key: Key, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const raw = window.localStorage.getItem(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  let value: T = fallback;
  try {
    value = raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    value = fallback;
  }
  cache.set(key, { raw, value });
  return value;
}

function write(key: Key, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value));
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = () => l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

function useStored<T>(key: Key, fallback: T): T {
  return useSyncExternalStore(subscribe, () => read(key, fallback), () => fallback);
}

const PLAIN: Mode = "plain";
export function useMode(): [Mode, (m: Mode) => void] {
  const mode = useStored<Mode>(KEYS.mode, PLAIN);
  return [mode, useCallback((m: Mode) => write(KEYS.mode, m), [])];
}

export interface Draft {
  title: string;
  items: CaseItem[];
  previousId: string | null;
}
const EMPTY: Draft = { title: "", items: [], previousId: null };

export function useDraft() {
  const draft = useStored<Draft>(KEYS.draft, EMPTY);
  const set = useCallback((d: Draft) => write(KEYS.draft, d), []);
  const current = () => read<Draft>(KEYS.draft, EMPTY);
  return {
    draft,
    set,
    has: (id: string) => draft.items.some((i) => i.finding.id === id),
    toggle: (f: Finding, note = "", ownLabel?: string) => {
      const d = current();
      set(d.items.some((i) => i.finding.id === f.id) ? { ...d, items: d.items.filter((i) => i.finding.id !== f.id) } : { ...d, items: [...d.items, { finding: f, note, ...(ownLabel ? { ownLabel } : {}) }] });
    },
    replace: (oldId: string, f: Finding) => {
      const d = current();
      set({ ...d, items: d.items.map((i) => (i.finding.id === oldId ? { ...i, finding: f } : i)) });
    },
    clear: () => set(EMPTY),
    /** Starts a new version: the published findings and notes as a draft that links back to the case. */
    from: (c: Case) => set({ title: c.title, items: c.items, previousId: c.id }),
  };
}

const NO_CASES: string[] = [];
/** The cases published from this browser, newest first. There are no accounts, so this is what "your own case" means. */
export function usePublished(): [string[], (id: string) => void] {
  const ids = useStored<string[]>(KEYS.published, NO_CASES);
  return [ids, useCallback((id: string) => write(KEYS.published, [id, ...read<string[]>(KEYS.published, NO_CASES).filter((x) => x !== id)].slice(0, 100)), [])];
}

export function useOwnLabels(): [Record<string, string>, (address: string, label: string) => void] {
  const labels = useStored<Record<string, string>>(KEYS.labels, {});
  return [
    labels,
    useCallback((address: string, label: string) => {
      const next = { ...read<Record<string, string>>(KEYS.labels, {}) };
      if (label.trim()) next[address] = label.trim().slice(0, 32);
      else delete next[address];
      write(KEYS.labels, next);
    }, []),
  ];
}

export interface LastToken {
  mint: string;
  symbol: string;
  caseId: string | null;
}
export function useLast(): [LastToken | null, (t: Partial<LastToken>) => void] {
  const last = useStored<LastToken | null>(KEYS.last, null);
  return [last, useCallback((t: Partial<LastToken>) => write(KEYS.last, { ...(read<LastToken | null>(KEYS.last, null) ?? { mint: "", symbol: "", caseId: null }), ...t }), [])];
}
