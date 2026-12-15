import { resolveAddress } from "@/lib/server/resolve";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";

/** F1: GET /api/resolve?address= → token, pool (with its base token), wallet or program account. */
export async function GET(req: Request) {
  const address = cleanAddress(new URL(req.url).searchParams.get("address"));
  if (!address) return fail("invalid", "That isn’t a Solana address. Addresses are 32 to 44 letters and digits, without 0, O, I or l.");
  try {
    const r = await resolveAddress(address);
    return ok(r, { source: "coingecko", capturedAt: new Date().toISOString(), cached: false, gaps: [] });
  } catch (e) {
    return fromError(e);
  }
}
