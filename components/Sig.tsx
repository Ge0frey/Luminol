import { explorerTx } from "@/lib/format";

/** A transaction signature that opens in a public Solana explorer. */
export function Sig({ s }: { s: string }) {
  return (
    <a className="sig" href={explorerTx(s)} target="_blank" rel="noreferrer" title="Opens this transaction in the Solana Explorer">
      {s.slice(0, 6)}…{s.slice(-4)}
    </a>
  );
}
