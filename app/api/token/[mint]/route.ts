import { candlesPart, concentrationPart, holdersPart, identityPart, tradersPart } from "@/lib/server/token";
import { cleanAddress, fail, fromError, ok } from "@/lib/server/http";
import { SourceError } from "@/lib/sources/cache";

const PARTS = { identity: identityPart, holders: holdersPart, traders: tradersPart, concentration: concentrationPart, candles: candlesPart };

/** SC2: GET /api/token/{mint}?part=identity|holders|traders|concentration|candles. Each panel loads on its own. */
export async function GET(req: Request, ctx: RouteContext<"/api/token/[mint]">) {
  const mint = cleanAddress((await ctx.params).mint);
  if (!mint) return fail("invalid", "That isn’t a Solana address.");
  const part = (new URL(req.url).searchParams.get("part") ?? "identity") as keyof typeof PARTS;
  if (!(part in PARTS)) return fail("invalid", "Unknown part.");
  try {
    const r = await PARTS[part](mint);
    return ok(r.data, r.meta);
  } catch (e) {
    if (part === "identity" && e instanceof SourceError && e.code === "not_found") return fail("not_token", "This isn’t a token CoinGecko knows. It may be a wallet.", "coingecko");
    return fromError(e);
  }
}
