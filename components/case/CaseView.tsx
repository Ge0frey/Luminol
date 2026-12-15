"use client";
import Link from "next/link";
import { FlowGraph, STACKED_PAD } from "../graph/FlowGraph";
import { Legend } from "../graph/Legend";
import { useMedia } from "@/lib/client/usePart";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { findingText } from "@/lib/text/findings";
import { useDraft, useLast, useMode, usePublished } from "@/lib/client/store";
import { amount, explorerAddress, short, usd, utcDateTime, utcTime } from "@/lib/format";
import type { Case, Edge, Finding, GraphNode, TradeRef } from "@/lib/types";
import { Evidence } from "../FindingCard";
import { Fingerprint } from "../Fingerprint";
import { Sig } from "../Sig";
import { CopyButton, Wal } from "../Wal";

/** SC1: a frozen case. Everything shown comes from the stored case; no data source is called. */
export function CaseView({ c, home = false }: { c: Case; home?: boolean }) {
  const [mode] = useMode();
  const [, setLast] = useLast();
  const [selected, setSelected] = useState<string | null>(null);
  const first = c.items[0]?.finding;
  const subject = first?.subject;
  useEffect(() => {
    if (subject) setLast({ caseId: home ? "home" : c.id, mint: subject.address, symbol: subject.symbol ?? "" });
  }, [c.id, home, subject, setLast]);

  const graph = c.items.find((i) => i.finding.kind === "graph_view")?.finding.graph ?? null;
  const labels = useMemo(() => new Map((graph?.nodes ?? []).map((n) => [n.address, n])), [graph]);
  const headline = first ? findingText(first, mode).head : c.title;
  const wide = useMedia("(min-width: 1000px)");
  const focus = useMemo(() => (first?.kind === "graph_view" ? [] : first?.wallets ?? []), [first]);
  // With a wallet open the evidence panel takes the right side; otherwise only the hint above the graph does.
  const pad = useMemo(() => (wide ? { top: selected ? 110 : 190, right: selected ? 420 : 60, bottom: 140, left: 480 } : STACKED_PAD), [wide, selected]);
  const drawn = useMemo(() => new Set(graph?.edges.flatMap((e) => [e.from, e.to])).size, [graph]);

  return (
    <section className={`sc sc1${graph ? "" : " nograph"}`} data-screen="SC1" data-current-state="success" aria-labelledby="t1">
      <div className="content">
        <header className="chead">
          <p className="by">
            Case on {subject?.symbol ?? short(subject?.address ?? "")}, captured <time dateTime={c.capturedAt}>{utcDateTime(c.capturedAt)}</time>
            {c.previousId ? <> · <Link href={`/case/${c.previousId}`}>earlier version</Link></> : null}
          </p>
          <h2 id="t1">{c.title}</h2>
          <p className="lead">{headline}</p>
        </header>
        {graph ? (
          <div className="cgraph">
            <FlowGraph
              nodes={labels}
              edges={graph.edges}
              focus={focus}
              selected={selected}
              onSelect={(a) => setSelected((s) => (s === a ? null : a))}
              symbol={subject?.symbol ?? ""}
              pad={pad}
              label={`Saved graph: ${drawn} wallets and accounts, ${graph.edges.length} transfers`}
              pourKey={`case:${c.id}`}
            />
            <Legend symbol={subject?.symbol ?? "Token"} />
          </div>
        ) : null}
        <div className="cside">
          {selected ? (
            <WalletEvidence address={selected} c={c} node={labels.get(selected) ?? null} onClose={() => setSelected(null)} />
          ) : (
            <div className="hint">
              <p>{graph ? "Select a wallet or a transfer in the graph to see its evidence." : "Select a wallet to see its evidence."}</p>
            </div>
          )}
          {graph ? <EdgeList edges={graph.edges} total={graph.total} types={labels} onOpen={setSelected} /> : null}
        </div>
        <div className="finds">
          {c.items.map((item, i) => (
            <CaseFinding key={item.finding.id} f={item.finding} note={item.note} ownLabel={item.ownLabel} onOpen={setSelected} selected={selected} headline={i === 0} />
          ))}
        </div>
        <footer className="cfoot">
          <div className="print">
            <p>Fingerprint of this case</p>
            <Fingerprint hash={c.fingerprint} />
            <p className="why">Published {utcDateTime(c.publishedAt)}. Any change to the case would give a different fingerprint.</p>
          </div>
          <div className="acts">
            {subject ? (
              <Link className="btn main" href={subject.type === "wallet" ? `/wallet/${subject.address}` : `/token/${subject.address}`}>
                {subject.type === "wallet" ? "Look at this wallet now" : "Investigate this token now"}
              </Link>
            ) : null}
            {home ? (
              <button type="button" className="btn" onClick={() => document.querySelector<HTMLInputElement>(".top .addr input")?.focus()}>
                Check a token yourself
              </button>
            ) : null}
            <CopyButton text={() => `${location.origin}/case/${home ? "home" : c.id}`} />
            <NewVersion c={c} />
          </div>
        </footer>
      </div>
    </section>
  );
}

/** For cases published from this browser: opens them as a new draft. Asks first when that would replace a draft in progress. */
function NewVersion({ c }: { c: Case }) {
  const router = useRouter();
  const [mine] = usePublished();
  const { draft, from } = useDraft();
  const [asking, setAsking] = useState(false);
  if (!mine.includes(c.id)) return null;
  const go = () => {
    from(c);
    router.push("/draft");
  };
  const start = () => {
    if (!draft.items.length) go();
    else if (draft.previousId === c.id) router.push("/draft"); // Already being edited: go back to it.
    else setAsking(true);
  };
  if (!asking) return <button type="button" className="btn" onClick={start}>New version</button>;
  return (
    <div className="note" role="status">
      <p>Your draft has {draft.items.length} {draft.items.length === 1 ? "finding" : "findings"}. A new version of this case would replace it.</p>
      <div className="acts">
        <button type="button" className="btn main" onClick={go}>Replace the draft</button>
        <button type="button" className="btn" onClick={() => setAsking(false)}>Keep my draft</button>
      </div>
    </div>
  );
}

function CaseFinding({ f, note, ownLabel, onOpen, selected, headline }: { f: Finding; note: string; ownLabel?: string; onOpen: (a: string) => void; selected: string | null; headline: boolean }) {
  const [mode] = useMode();
  const t = findingText(f, mode);
  // The first finding's sentence is the case's headline, already above.
  const named = f.kind === "graph_view" ? [] : f.wallets.slice(0, 5);
  return (
    <article className="find">
      {headline ? <h3 className="vh">{t.head}</h3> : <h3>{t.head}</h3>}
      <p>{t.more}</p>
      {ownLabel ? (
        <p className="anote">
          <b>Author’s label</b> {ownLabel}
        </p>
      ) : null}
      {note ? (
        <p className="anote">
          <b>Author’s note</b> {note}
        </p>
      ) : null}
      {named.length ? (
        <div className="wals" aria-label="Wallets in this finding">
          {named.map((w) => (
            <Wal key={w} address={w} onOpen={onOpen} n={f.trades?.filter((x) => x.wallet === w).length} />
          ))}
          {f.wallets.length > named.length ? <span className="why">and {f.wallets.length - named.length} more</span> : null}
          {selected && named.includes(selected) ? <span className="vh">Selected: {short(selected)}</span> : null}
        </div>
      ) : null}
      <Evidence f={f} />
    </article>
  );
}

/** A wallet's evidence in this case: its trades and transfers, each with a signature. */
function WalletEvidence({ address, c, node, onClose }: { address: string; c: Case; node: GraphNode | null; onClose: () => void }) {
  const trades: (TradeRef & { from: string })[] = c.items.flatMap((i) => (i.finding.trades ?? []).filter((t) => t.wallet === address).map((t) => ({ ...t, from: i.finding.kind })));
  const seen = new Set<string>();
  const uniq = trades.filter((t) => (seen.has(t.signature + t.side) ? false : (seen.add(t.signature + t.side), true)));
  const edges = c.items.flatMap((i) => i.finding.graph?.edges ?? []).filter((e) => e.from === address || e.to === address);
  const label = node?.label ?? null;
  return (
    <div className="evid" role="region" aria-label={`Evidence for ${short(address)}`}>
      <p className="by">{label ? `${label}, label from ${node?.labelSource ?? "CoinGecko"}` : "Wallet, no public label"}</p>
      <h3>{short(address)}</h3>
      <p>
        {uniq.length ? `${uniq.length} trade${uniq.length > 1 ? "s" : ""} in this case. ` : ""}
        {edges.length} transfer{edges.length === 1 ? "" : "s"} in this case.
      </p>
      <ul className="sigs">
        {uniq.slice(0, 8).map((t) => (
          <li key={`t${t.signature}${t.side}`}>
            <span>{utcTime(t.at)}</span>
            <span>
              {t.roundTrip ? "Bought and sold" : t.side === "buy" ? "Bought" : "Sold"} {t.symbol ? `${t.symbol} ` : ""}
              {t.usd !== null ? usd(t.usd) : ""}
            </span>
            <Sig s={t.signature} />
          </li>
        ))}
        {edges.slice(0, 8).map((e) => (
          <li key={`e${e.signatures[0]}${e.from}${e.to}${e.token}`}>
            <span>{utcTime(e.lastAt)}</span>
            <span>
              {e.from === address ? `Sent ${amount(e.amount)} ${e.symbol ?? ""} to ${short(e.to)}` : `Received ${amount(e.amount)} ${e.symbol ?? ""} from ${short(e.from)}`}
            </span>
            <Sig s={e.signatures[0]} />
          </li>
        ))}
      </ul>
      <p className="acts">
        <a className="btn" href={explorerAddress(address)} target="_blank" rel="noreferrer">Open in explorer</a>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </p>
    </div>
  );
}

/** The case's transfers as a list: the graph's accessible form, and its fallback. */
function EdgeList({ edges, total, types, onOpen }: { edges: Edge[]; total: number; types: Map<string, GraphNode>; onOpen: (a: string) => void }) {
  return (
    <details className="edgelist">
      <summary>Transfers in this case, as a list</summary>
      <p className="why">Showing {edges.length} of {total} transfers, largest first.</p>
      <table>
        <thead>
          <tr><th>From</th><th>To</th><th>Amount</th><th>Value now</th><th>Transaction</th></tr>
        </thead>
        <tbody>
          {edges.map((e) => (
            <tr key={e.signatures[0] + e.from + e.to + e.token}>
              <td><Wal address={e.from} type={types.get(e.from)?.type} label={types.get(e.from)?.label} onOpen={onOpen} /></td>
              <td><Wal address={e.to} type={types.get(e.to)?.type} label={types.get(e.to)?.label} onOpen={onOpen} /></td>
              <td>{amount(e.amount)} {e.symbol ?? ""}</td>
              <td>{e.usdNow === null ? "no price" : usd(e.usdNow)}</td>
              <td><Sig s={e.signatures[0]} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function CaseMissing({ reason = "missing" }: { reason?: "missing" | "failed" }) {
  const router = useRouter();
  const [trying, start] = useTransition();
  return (
    <section className="sc sc1" data-screen="SC1" data-current-state="error" aria-labelledby="t1">
      <div className="content">
        <div className="cside">
          <div className="fail" role="status">
            <h3 id="t1">{reason === "failed" ? "The case store didn’t answer" : "No case at this address"}</h3>
            <p>{reason === "failed" ? "Nothing is lost: published cases can’t change." : "The link may be cut short. Case links end in 16 characters."}</p>
            <div className="acts">
              {reason === "failed" ? <button type="button" className="btn main" disabled={trying} onClick={() => start(() => router.refresh())}>{trying ? "Trying again…" : "Try again"}</button> : null}
              <Link className="btn" href="/case/home">Open the home case</Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CaseLoading() {
  return (
    <section className="sc sc1" data-screen="SC1" data-current-state="loading" aria-labelledby="t1">
      <div className="content">
        <header className="chead">
          <h2 id="t1">Opening the case…</h2>
          <div className="bar"><i /></div>
        </header>
      </div>
    </section>
  );
}
