import { signedView, type ViewRequest } from "@/lib/server/flows";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";

/** Pins a graph view: the server recomputes the visible edges from the sources and signs them. */
export async function POST(req: Request) {
  let body: Partial<ViewRequest>;
  try {
    body = await req.json();
  } catch {
    return fail("invalid", "The request body isn’t JSON.");
  }
  const token = cleanAddress(body.token);
  const wallets = (Array.isArray(body.wallets) ? body.wallets : []).map((w) => cleanAddress(String(w))).filter((w): w is string => !!w);
  if (!token || !wallets.length) return fail("invalid", "A token and at least one wallet are needed.");
  try {
    const finding = await signedView({
      token,
      wallets,
      solWallets: (Array.isArray(body.solWallets) ? body.solWallets : []).map(String),
      days: Math.min(30, Math.max(1, Number(body.days) || 7)),
      minUsd: Math.max(0, Number(body.minUsd) || 0),
      asset: body.asset === "token" || body.asset === "sol" ? body.asset : "all",
    });
    return ok(finding, { source: ["coingecko", "helius", "luminol"], capturedAt: finding.capturedAt, cached: false, gaps: [] });
  } catch (e) {
    return fromError(e);
  }
}
