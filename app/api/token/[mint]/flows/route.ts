import { seedsFor } from "@/lib/server/flows";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";

/** SC3: GET /api/token/{mint}/flows → the seed wallets; the screen reads each one's edges and reports progress. */
export async function GET(_req: Request, ctx: RouteContext<"/api/token/[mint]/flows">) {
  const mint = cleanAddress((await ctx.params).mint);
  if (!mint) return fail("invalid", "That isn’t a Solana address.");
  try {
    const r = await seedsFor(mint);
    return ok(r, { source: "coingecko", capturedAt: r.capturedAt, cached: false, gaps: [] });
  } catch (e) {
    return fromError(e);
  }
}
