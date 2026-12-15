import { walletEdges } from "@/lib/server/wallet";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";

/** F4/F6: GET /api/wallet/{address}/edges?token=&sol=1&days=&seed=1 → direct transfers and node types; refuses program accounts and busy addresses. */
export async function GET(req: Request, ctx: RouteContext<"/api/wallet/[address]/edges">) {
  const address = cleanAddress((await ctx.params).address);
  const url = new URL(req.url);
  const token = cleanAddress(url.searchParams.get("token"));
  if (!address || !token) return fail("invalid", "A wallet and a token address are needed.");
  try {
    const r = await walletEdges(address, token, { sol: url.searchParams.get("sol") === "1", days: Number(url.searchParams.get("days") ?? 7) || 7, seed: url.searchParams.get("seed") === "1" });
    return ok(r, { source: ["coingecko", "helius"], capturedAt: r.capturedAt, cached: false, gaps: r.sol.ok ? [] : [r.sol.message ?? "SOL transfers unavailable."] });
  } catch (e) {
    if ((e as { code?: string }).code === "not_expandable") return fail("not_expandable", (e as Error).message, "luminol");
    return fromError(e);
  }
}
