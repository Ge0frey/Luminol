/**
 * Prints the CoinGecko key's plan, rate limit and monthly credits (never the key itself).
 * Run: npx tsx --env-file=.env scripts/key-usage.ts
 */
import Coingecko from "@coingecko/coingecko-typescript";

const key = process.env.COINGECKO_API_KEY?.trim();
if (!key) {
  console.error("COINGECKO_API_KEY is not set. Add it to .env (see .env.example).");
  process.exit(1);
}
async function main(apiKey: string) {
  const usage = await new Coingecko({ proAPIKey: apiKey, environment: "pro" }).key.get();
  console.log(JSON.stringify(usage, null, 2));
}
main(key).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
