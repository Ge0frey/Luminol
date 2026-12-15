"use client";
import { Fragment } from "react";
import Link from "next/link";
import { findingText } from "@/lib/text/findings";
import { useDraft, useMode } from "@/lib/client/store";
import { utcDateTime, utcTime } from "@/lib/format";
import type { Finding } from "@/lib/types";
import { Sig } from "./Sig";

const RULE_ANCHOR: Record<string, string> = { "top5-share": "rule-top5", together: "rule-together", looping: "rule-looping", "seller-trail": "rule-next", edges: "rule-edges", "wallet-profile": "rule-wallet" };

/** A finding: its sentence, its innocent explanation, and "How do we know?" with rule, window, base rate and signatures. */
export function FindingCard({ f, pin = true, note, lead = false, as: As = "article" }: { f: Finding; pin?: boolean; note?: string; lead?: boolean; as?: "article" | "div" }) {
  const [mode] = useMode();
  const t = findingText(f, mode);
  return (
    <As className="find">
      <h3 className={lead ? "lead" : undefined}>{t.head}</h3>
      <p>{t.more}</p>
      {note ? (
        <p className="anote">
          <b>Author’s note</b> {note}
        </p>
      ) : null}
      <Evidence f={f} />
      {pin ? <PinButton f={f} /> : null}
    </As>
  );
}

/** Who made each trade is read from Helius's transactions. Findings made before that, or while Helius was off, say so. */
function madeFrom(f: Finding): string {
  if (f.values.byPayer) return "CoinGecko trades. Helius wasn’t available, so trades are listed under the wallet that paid the network fee";
  return f.rule.version >= 2 || f.kind === "together" ? "CoinGecko trades and Helius transactions" : "CoinGecko trades";
}

export function Evidence({ f }: { f: Finding }) {
  return (
    <details>
      <summary>How do we know?</summary>
      <dl className="how">
        <div>
          <dt>Rule</dt>
          <dd>
            {f.rule.id}, version {f.rule.version}. <Link href={`/method#${RULE_ANCHOR[f.rule.id] ?? ""}`}>Read the rule</Link>
          </dd>
        </div>
        <div>
          <dt>Window</dt>
          <dd>{f.window ? `${utcDateTime(f.window.from)} to ${utcTime(f.window.to)}` : "No window"}</dd>
        </div>
        <div>
          <dt>Captured</dt>
          <dd>{utcDateTime(f.capturedAt)}</dd>
        </div>
        <div>
          <dt>Base rate</dt>
          <dd>
            {f.baseRate
              ? `${f.baseRate.atOrAbove} of ${f.baseRate.sampleSize} sampled tokens, read ${utcDateTime(f.baseRate.sampledAt)}. It says how common this is, not how often the rule is wrong.`
              : f.kind === "seller_trail" || f.kind === "graph_view"
                ? "None claimed: this finding describes one token."
                : f.kind === "wallet_profile"
                  ? "None claimed: this describes one wallet."
                : "None: this count isn’t compared with the sample."}
          </dd>
        </div>
        <div>
          <dt>Transactions</dt>
          <dd>{f.signatures.length ? [...new Set(f.signatures)].slice(0, 8).map((s) => <Fragment key={s}><Sig s={s} /> </Fragment>) : "None: nothing matched."}</dd>
        </div>
        <div>
          <dt>Computed by</dt>
          <dd>{f.kind === "wallet_profile" ? "CoinGecko holdings, profit and trades; Helius SOL transfers." : `Luminol, from ${f.kind === "graph_view" ? "CoinGecko transfers and Helius SOL transfers" : madeFrom(f)}.`}</dd>
        </div>
      </dl>
    </details>
  );
}

export function PinButton({ f, label = "Pin", note = "", ownLabel }: { f: Finding; label?: string; note?: string; ownLabel?: string }) {
  const d = useDraft();
  const on = d.has(f.id);
  if (!f.proof)
    return (
      <span className="pinoff">
        <button type="button" className="btn pin" disabled>{label}</button> <span className="why">Pinning needs publishing, which is off on this server.</span>
      </span>
    );
  return (
    <button type="button" className="btn pin" aria-pressed={on} onClick={() => d.toggle(f, note, ownLabel)}>
      {on ? "Pinned" : label}
    </button>
  );
}
