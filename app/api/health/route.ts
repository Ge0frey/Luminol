import { capabilities } from "@/lib/config";
import { coingecko } from "@/lib/sources/coingecko";

/** Which sources this server can use. Calls CoinGecko's key endpoint to prove the key works; returns no key details. */
export async function GET() {
  const caps = capabilities();
  let coingeckoStatus: "ok" | "missing_key" | "error" = "missing_key";
  const client = coingecko();
  if (client) {
    try {
      await client.key.get();
      coingeckoStatus = "ok";
    } catch {
      coingeckoStatus = "error";
    }
  }
  return Response.json({
    data: { coingecko: coingeckoStatus, solEdges: caps.solEdges, publishing: caps.publishing, reasons: caps.reasons },
    meta: { source: "luminol", capturedAt: new Date().toISOString() },
  });
}
