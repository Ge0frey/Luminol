import { patternsFor } from "@/lib/server/patterns";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";

/** F11: GET /api/token/{mint}/patterns → one finding per rule, found or not. */
export async function GET(_req: Request, ctx: RouteContext<"/api/token/[mint]/patterns">) {
  const mint = cleanAddress((await ctx.params).mint);
  if (!mint) return fail("invalid", "That isn’t a Solana address.");
  try {
    const r = await patternsFor(mint);
    if (r.tooFew) return fail("too_few_trades", `Only ${r.count} trades; the rules need 30 or more.`, "luminol");
    return ok(r, { source: ["coingecko", "luminol"], capturedAt: r.capturedAt, cached: false, gaps: r.gaps, window: r.window });
  } catch (e) {
    return fromError(e);
  }
}
