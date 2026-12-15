"use client";
import type { ApiError } from "@/lib/types";

const SOURCE: Record<string, string> = { coingecko: "CoinGecko", helius: "Helius", luminol: "Luminol", bundled: "Luminol" };

/** Loading in words, with a retry once it runs long. */
export function Loading({ text, slow, retry }: { text: string; slow?: boolean; retry?: () => void }) {
  return (
    <div className="note" role="status">
      {slow ? <>Still waiting after 10 seconds. {retry ? <button type="button" className="link" onClick={retry}>Try again</button> : null}</> : text}
      <span className="bar"><i /></span>
    </div>
  );
}

/** A product error: what failed, where, and a retry. Never used for a finding. */
export function Failure({ error, retry, what }: { error: ApiError; retry?: () => void; what?: string }) {
  const source = error.source ? SOURCE[error.source] ?? error.source : null;
  return (
    <div className="note bad" role="status">
      <h3>{error.code === "rate_limited" ? `${source ?? "The source"}’s limit was reached` : `${what ?? "This panel"} didn’t load`}</h3>
      <p>
        {error.message}
        {error.retryAfter ? ` Try again in ${error.retryAfter} seconds.` : ""}
      </p>
      {retry ? <button type="button" className="btn" onClick={retry}>Try again</button> : null}
    </div>
  );
}

/** Where a panel's data came from and when. A saved copy served while the source is down says so in the panel's gaps. */
export function Stamp({ capturedAt, source = "CoinGecko", beta = false }: { capturedAt: string; source?: string; beta?: boolean }) {
  return (
    <p className="beta">
      {beta ? "Beta data from " : "From "}
      {source}, {capturedAt.slice(11, 16)} UTC
    </p>
  );
}
