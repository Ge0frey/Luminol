import { readCase } from "@/lib/server/cases";
import { fail, fromError } from "@/lib/server/http";

/** SC1: GET /api/cases/{id} → the frozen case; no CoinGecko or Helius call. */
export async function GET(_req: Request, ctx: RouteContext<"/api/cases/[id]">) {
  const { id } = await ctx.params;
  try {
    const c = await readCase(id);
    if (!c) return fail("not_found", "No case at this address.", "luminol");
    return Response.json({ data: c, meta: { source: "luminol", capturedAt: c.capturedAt, cached: true, gaps: [] } });
  } catch (e) {
    return fromError(e);
  }
}
