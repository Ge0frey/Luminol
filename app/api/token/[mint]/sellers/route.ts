import { sellerTrail } from "@/lib/server/sellers";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";

export const maxDuration = 60;

/** F5: GET /api/token/{mint}/sellers → bands, sellers checked and the trail finding. */
export async function GET(_req: Request, ctx: RouteContext<"/api/token/[mint]/sellers">) {
  const mint = cleanAddress((await ctx.params).mint);
  if (!mint) return fail("invalid", "That isn’t a Solana address.");
  try {
    const r = await sellerTrail(mint);
    if (r.tooFew) return fail("too_few_sellers", `${r.sellers === 0 ? "No wallet" : r.sellers === 1 ? "Only 1 wallet" : `Only ${r.sellers} wallets`} sold more than ${r.sellers > 1 ? "they" : "it"} bought in the last 300 trades; the trail needs 5 or more.`, "luminol");
    const gaps = r.failed ? [`${r.failed} seller${r.failed > 1 ? "s" : ""} couldn’t be read and ${r.failed > 1 ? "are" : "is"} left out.`] : [];
    if (r.note) gaps.push(r.note);
    return ok(r, { source: ["coingecko", "helius", "luminol"], capturedAt: r.capturedAt, cached: false, gaps, window: r.window });
  } catch (e) {
    return fromError(e);
  }
}
