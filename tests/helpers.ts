import type { Trade } from "@/lib/types";

let seq = 0;
/** A synthetic trade. Times are seconds after 2026-12-15T10:00:00Z. */
export function trade(wallet: string, side: "buy" | "sell", second: number, usd = 100): Trade {
  seq++;
  return {
    wallet,
    side,
    at: new Date(Date.UTC(2026, 11, 15, 10, 0, 0) + second * 1000).toISOString().replace(".000Z", "Z"),
    usd,
    amount: usd * 10,
    signature: `sig${seq}`,
    pool: "pool1",
    anomalous: false,
  };
}
