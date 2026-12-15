import "server-only";

/** Server-side configuration. Values never leave the server; only the derived switches do. */
function read(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

export function config() {
  return {
    coingeckoKey: read("COINGECKO_API_KEY"),
    heliusKey: read("HELIUS_API_KEY"),
    signingSecret: read("CASE_SIGNING_SECRET"),
    blobToken: read("BLOB_READ_WRITE_TOKEN"),
  };
}

/** What works with the configuration at hand, and why not when it doesn't. */
export function capabilities() {
  const c = config();
  return {
    liveData: c.coingeckoKey !== null,
    solEdges: c.heliusKey !== null,
    publishing: c.signingSecret !== null && c.blobToken !== null,
    reasons: {
      liveData: c.coingeckoKey ? null : "Live token and wallet data is off: COINGECKO_API_KEY is not set on this server.",
      solEdges: c.heliusKey ? null : "SOL transfers are unavailable: HELIUS_API_KEY is not set on this server.",
      publishing:
        c.signingSecret && c.blobToken
          ? null
          : `Publishing is off on this server: ${[!c.signingSecret && "CASE_SIGNING_SECRET", !c.blobToken && "BLOB_READ_WRITE_TOKEN"].filter(Boolean).join(" and ")} not set.`,
    },
  };
}
