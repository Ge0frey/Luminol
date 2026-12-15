"use client";
import { short } from "@/lib/format";
import { useOwnLabels } from "@/lib/client/store";
import type { NodeType } from "@/lib/types";

/** A wallet's face: a pool of dye, larger for more trades. */
export function Face({ n = 0 }: { n?: number }) {
  const q = Math.min(24, Math.max(8, 8 + Math.sqrt(n) * 1.7));
  return <span className="pool" style={{ width: q, height: q }} aria-hidden="true" />;
}

const TYPE_WORD: Record<NodeType, string> = { wallet: "", program: "program account", busy: "busy address", developer: "developer" };

/**
 * A wallet in a table or list: its pool (a hollow square for a program account) and its name:
 * own label, then source label, then the short address.
 */
export function Wal({ address, label, n, type = "wallet", onOpen }: { address: string; label?: string | null; n?: number; type?: NodeType; onOpen?: (a: string) => void }) {
  const [own] = useOwnLabels();
  const name = own[address] ?? label ?? short(address);
  const inner = (
    <>
      {type === "program" ? <span className="prog" aria-hidden="true" /> : <Face n={n} />}
      <span>
        {name}
        {TYPE_WORD[type] ? <span className="vh">, {TYPE_WORD[type]}</span> : null}
      </span>
    </>
  );
  return onOpen ? (
    <button type="button" className="wal" onClick={() => onOpen(address)} title={TYPE_WORD[type] ? `${address}, ${TYPE_WORD[type]}` : address} data-address={address} data-type={type}>
      {inner}
    </button>
  ) : (
    <span className="wal" title={address} data-address={address} data-type={type}>
      {inner}
    </span>
  );
}

export function CopyButton({ text, label = "Copy link" }: { text: () => string; label?: string }) {
  return (
    <button
      type="button"
      className="btn"
      onClick={async (e) => {
        const b = e.currentTarget;
        try {
          await navigator.clipboard.writeText(text());
          b.textContent = "Copied";
        } catch {
          b.textContent = "Copy failed: select the link and copy it";
        }
        setTimeout(() => (b.textContent = label), 1800);
      }}
    >
      {label}
    </button>
  );
}
