import type { TxChanges } from "@/lib/rules/trader";
import type { Trade } from "@/lib/types";

/** Turns the sources' rows into Luminol's own types. Shared by the server and the baseline script, so both read alike. */

export const num = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};

export interface RawTrade {
  tx_from_address: string;
  from_token_address: string;
  to_token_address: string;
  from_token_amount: string;
  to_token_amount: string;
  volume_in_usd: string;
  block_timestamp: string;
  tx_hash: string;
  pool_address: string;
  is_anomalous: boolean;
}

/** Buy or sell is read from which side the token is on, not from the pool-relative `kind`. */
export function toTrade(mint: string, a: RawTrade): Trade | null {
  const buy = a.to_token_address === mint;
  const sell = a.from_token_address === mint;
  if (!buy && !sell) return null;
  return {
    wallet: a.tx_from_address,
    side: buy ? "buy" : "sell",
    at: a.block_timestamp,
    usd: num(a.volume_in_usd),
    amount: num(buy ? a.to_token_amount : a.from_token_amount),
    signature: a.tx_hash,
    pool: a.pool_address,
    anomalous: Boolean(a.is_anomalous),
  };
}

export interface ParsedTx {
  signature: string;
  timestamp: number;
  accountData?: { account: string; nativeBalanceChange?: number; tokenBalanceChanges?: { userAccount: string; mint: string; rawTokenAmount: { tokenAmount: string; decimals: number } }[] }[];
}

/** What one transaction changed, from Helius's parsed form. */
export function toChanges(x: ParsedTx): TxChanges {
  return {
    signature: x.signature,
    at: new Date(x.timestamp * 1000).toISOString().replace(".000Z", "Z"),
    tokens: (x.accountData ?? []).flatMap((a) => a.tokenBalanceChanges ?? []).map((c) => ({ owner: c.userAccount, token: c.mint, amount: Number(c.rawTokenAmount.tokenAmount) / 10 ** c.rawTokenAmount.decimals })),
    sol: Object.fromEntries((x.accountData ?? []).filter((a) => a.nativeBalanceChange).map((a) => [a.account, a.nativeBalanceChange!])),
  };
}
