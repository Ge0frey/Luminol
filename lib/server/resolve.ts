import "server-only";
import { isOffCurveAddress, type Address } from "@solana/addresses";
import { poolBaseToken, tokenInfo } from "@/lib/sources/coingecko";
import { SourceError } from "@/lib/sources/cache";

export type Resolved =
  | { kind: "token"; address: string; token: string; name: string; symbol: string }
  | { kind: "pool"; address: string; token: string; name: string }
  | { kind: "wallet"; address: string }
  | { kind: "program"; address: string };

/** F1: what is this address? A token, a pool (opens its base token), a wallet, or a program account. */
export async function resolveAddress(address: string): Promise<Resolved> {
  try {
    const info = await tokenInfo(address);
    if (info.value.symbol || info.value.name) return { kind: "token", address, token: address, name: info.value.name, symbol: info.value.symbol };
  } catch (e) {
    if (!(e instanceof SourceError && e.code === "not_found")) throw e;
  }
  const pool = await poolBaseToken(address);
  if (pool.value?.base) return { kind: "pool", address, token: pool.value.base, name: pool.value.name };
  return isOffCurveAddress(address as Address) ? { kind: "program", address } : { kind: "wallet", address };
}
