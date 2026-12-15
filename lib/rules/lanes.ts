/** A trade as the time lanes draw it. */
export interface LaneTrade {
  wallet: string;
  side: "buy" | "sell";
  at: string;
  usd: number | null;
  signature: string;
}

export interface SharedSecond {
  /** The second, as YYYY-MM-DDTHH:MM:SS in UTC. */
  second: string;
  side: "buy" | "sell";
  trades: LaneTrade[];
}

/** The seconds in which both wallets traded on the same side, oldest first, with the trades that match. */
export function sharedSeconds(trades: LaneTrade[], [a, b]: readonly [string, string]): SharedSecond[] {
  const by = new Map<string, LaneTrade[]>();
  for (const t of trades) {
    if (t.wallet !== a && t.wallet !== b) continue;
    const key = `${t.at.slice(0, 19)}|${t.side}`;
    by.set(key, [...(by.get(key) ?? []), t]);
  }
  return [...by]
    .filter(([, ts]) => ts.some((t) => t.wallet === a) && ts.some((t) => t.wallet === b))
    .map(([key, ts]) => ({ second: key.slice(0, 19), side: ts[0].side, trades: ts }))
    .sort((x, y) => (x.second < y.second ? -1 : x.second > y.second ? 1 : x.side.localeCompare(y.side)));
}

/** Which labels fit: from the left, each one that clears the last by `gap`. */
export function spaced(xs: number[], gap: number): number[] {
  const kept: number[] = [];
  let last = -Infinity;
  xs.forEach((x, i) => {
    if (x - last < gap) return;
    kept.push(i);
    last = x;
  });
  return kept;
}
