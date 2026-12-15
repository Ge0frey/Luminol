import { walletPanel } from "@/lib/server/wallet";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";

/** F3: GET /api/wallet/{address}?token=&days=7|30 → the wallet panel, section by section. */
export async function GET(req: Request, ctx: RouteContext<"/api/wallet/[address]">) {
  const address = cleanAddress((await ctx.params).address);
  if (!address) return fail("invalid", "That isn’t a Solana address.");
  const url = new URL(req.url);
  const token = cleanAddress(url.searchParams.get("token"));
  const days = url.searchParams.get("days") === "30" ? 30 : 7;
  try {
    const r = await walletPanel(address, token, days);
    return ok(r, { source: ["coingecko", "helius"], capturedAt: new Date().toISOString(), cached: false, gaps: [] });
  } catch (e) {
    return fromError(e);
  }
}
