"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { useLast, useMode } from "@/lib/client/store";
import { usePart } from "@/lib/client/usePart";
import { sharedSeconds, type LaneTrade } from "@/lib/rules/lanes";
import { findingText } from "@/lib/text/findings";
import { short, usd } from "@/lib/format";
import type { LoopMatch, TogetherMatch } from "@/lib/rules/patterns";
import type { Finding, Window } from "@/lib/types";
import { Chart } from "../Chart";
import { Evidence, PinButton } from "../FindingCard";
import { Failure, Loading, Stamp } from "../States";
import { Sig } from "../Sig";
import { Wal } from "../Wal";
import { WalletPanel } from "../wallet/WalletPanel";
import { HundredDrops } from "./HundredDrops";
import { loopingLane, togetherLanes } from "./lanes";

interface PatternsData {
  window: Window;
  count: number;
  looping: { finding: Finding; lanes: LaneTrade[]; matches: LoopMatch[] };
  together: { finding: Finding; lanes: LaneTrade[]; matches: TogetherMatch[] };
  capturedAt: string;
}

const clock = (iso: string) => iso.slice(11, 19);

/** SC6: both pattern rules on a token's last trades. "Not found" is a result too, with its base rate, and can be pinned. */
export function PatternsScreen() {
  const { mint } = useParams<{ mint: string }>();
  const [state, retry] = usePart<PatternsData>(`/api/token/${mint}/patterns`);
  const [wallet, setWallet] = useState<string | null>(null);
  const [last, setLast] = useLast();
  const read = state.status === "ok" ? state.data.together.finding.subject.symbol : undefined;
  useEffect(() => {
    if (read !== undefined) setLast({ mint, symbol: read ?? "" });
  }, [mint, read, setLast]);
  const symbol = read ?? (last?.mint === mint ? last.symbol : "");
  const few = state.status === "error" && state.error.code === "too_few_trades";
  return (
    <>
      <section className="sc sc6" data-screen="SC6" data-current-state={state.status === "loading" ? "loading" : few ? "empty" : state.status === "error" ? "error" : "success"} aria-labelledby="t6">
        <div className="content">
          <header className="pagehead">
            <h2 id="t6">Patterns in {symbol ? `${symbol}’s` : "this token’s"} trades</h2>
            <p>Two rules, run on {state.status === "ok" ? `the last ${state.data.count}` : "the last 300"} trades. A match is a finding, with how common it is; it doesn’t say why it happened.</p>
            {state.status === "ok" ? <Stamp capturedAt={state.data.capturedAt} source="CoinGecko and Helius" /> : null}
            {state.status === "ok" ? state.meta.gaps.map((g) => <p key={g} className="why">{g}</p>) : null}
          </header>
          {state.status === "loading" ? <Loading text="Reading the last 300 trades." slow={state.slow} retry={retry} /> : null}
          {few ? (
            <div className="note">
              <h3>Too few trades to look for patterns</h3>
              <p>{state.error.message}</p>
              <Link className="btn" href={`/token/${mint}`}>See its trades</Link>
            </div>
          ) : state.status === "error" ? (
            <Failure error={state.error} retry={retry} what="The trades" />
          ) : null}
          {state.status === "ok" ? (
            <>
              <Together d={state.data.together} window={state.data.window} onOpen={setWallet} />
              <Looping d={state.data.looping} window={state.data.window} onOpen={setWallet} />
            </>
          ) : null}
        </div>
      </section>
      {wallet ? <WalletPanel address={wallet} token={mint} onClose={() => setWallet(null)} showInGraph={`/token/${mint}/flows?wallet=${wallet}`} /> : null}
    </>
  );
}

function Together({ d, window, onOpen }: { d: PatternsData["together"]; window: Window; onOpen: (w: string) => void }) {
  const top = d.matches[0];
  const shared = useMemo(() => (top ? sharedSeconds(d.lanes, top.wallets) : []), [top, d.lanes]);
  const count = (w: string) => d.lanes.filter((t) => t.wallet === w).length;
  const option = useMemo(() => {
    if (!top) return null;
    const name = (w: string) => `${short(w)}, ${d.lanes.filter((t) => t.wallet === w).length} trades`;
    return togetherLanes(d.lanes, top.wallets, [name(top.wallets[0]), name(top.wallets[1])], window);
  }, [top, d.lanes, window]);
  return (
    <Pattern
      f={d.finding}
      className="pair onfield"
      rule="together"
      chart={option && top ? <Chart option={option} className="chart lanes" summary={`Two lanes of trades from ${clock(window.from)} to ${clock(window.to)} UTC. The wallets traded on the same side in the same second at ${top.seconds.map(clock).join(", ")}.`} /> : null}
      caption={`One lane per wallet. Drops above a line are buys, below it are sales; a bigger drop is a bigger trade.${top ? ` The ${top.seconds.length} shared seconds are listed with the transactions.` : ""}`}
      wallets={top ? top.wallets.map((w) => <Wal key={w} address={w} n={count(w)} onOpen={onOpen} />) : null}
      signatures={[...new Set(shared.flatMap((s) => s.trades.map((t) => t.signature)))].length}
      list={
        <ul>
          {shared.map((s) => (
            <li key={`${s.second}${s.side}`}>
              <time dateTime={`${s.second}Z`}>{clock(s.second)} UTC</time>
              <span>Both {s.side === "buy" ? "bought" : "sold"}</span>
              {s.trades.map((t) => <span key={`${t.signature}${t.wallet}`}>{short(t.wallet)} <Sig s={t.signature} /></span>)}
            </li>
          ))}
        </ul>
      }
      others={
        d.matches.length > 1 ? (
          <>
            <h4>{Number(d.finding.values.pairs) > d.matches.length ? `The next ${d.matches.length - 1} of ${Number(d.finding.values.pairs) - 1} other pairs` : `${d.matches.length - 1} other ${d.matches.length === 2 ? "pair" : "pairs"}`}</h4>
            <ul className="others">
              {d.matches.slice(1).map((m) => (
                <li key={m.wallets.join()}>{m.wallets.map((w) => <Wal key={w} address={w} onOpen={onOpen} />)}<span>{m.seconds.length} shared seconds</span></li>
              ))}
            </ul>
          </>
        ) : null
      }
    />
  );
}

function Looping({ d, window, onOpen }: { d: PatternsData["looping"]; window: Window; onOpen: (w: string) => void }) {
  const top = d.matches[0];
  const option = useMemo(() => (top ? loopingLane(d.lanes, `${short(top.wallet)}, ${top.trades} trades`, window) : null), [top, d.lanes, window]);
  const byTime = useMemo(() => [...d.lanes].sort((a, b) => (a.at < b.at ? -1 : 1)), [d.lanes]);
  return (
    <Pattern
      f={d.finding}
      className="loop"
      rule="looping"
      chart={option && top ? <Chart option={option} className="chart lanes" summary={`One lane of ${top.trades} trades from ${clock(window.from)} to ${clock(window.to)} UTC: ${d.lanes.filter((t) => t.side === "buy").length} buys for ${usd(top.boughtUsd)} and ${d.lanes.filter((t) => t.side === "sell").length} sales for ${usd(top.soldUsd)}.`} /> : null}
      caption={top ? `The line follows the wallet’s trades in order, over for a buy and under for a sale. It bought for ${usd(top.boughtUsd)} and sold for ${usd(top.soldUsd)}.` : ""}
      wallets={top ? <Wal address={top.wallet} n={top.trades} onOpen={onOpen} /> : null}
      signatures={new Set(d.lanes.map((t) => t.signature)).size}
      list={
        <ul>
          {byTime.map((t) => (
            <li key={`${t.signature}${t.side}`}><time dateTime={t.at}>{clock(t.at)} UTC</time><span>{t.side === "buy" ? "Bought" : "Sold"} {usd(t.usd)}</span><Sig s={t.signature} /></li>
          ))}
        </ul>
      }
      others={
        d.matches.length > 1 ? (
          <>
            <h4>{d.matches.length - 1} other {d.matches.length === 2 ? "wallet" : "wallets"}</h4>
            <ul className="others">
              {d.matches.slice(1).map((m) => <li key={m.wallet}><Wal address={m.wallet} n={m.trades} onOpen={onOpen} /><span>{m.trades} trades</span></li>)}
            </ul>
          </>
        ) : null
      }
    />
  );
}

/** One rule's result: sentence, lanes, explanation, and how common it is among the sampled tokens. */
function Pattern({ f, className, rule, chart, caption, wallets, signatures, list, others }: { f: Finding; className: string; rule: "together" | "looping"; chart: React.ReactNode; caption: string; wallets: React.ReactNode; signatures: number; list: React.ReactNode; others: React.ReactNode }) {
  const [mode] = useMode();
  const [open, setOpen] = useState(false);
  const id = useId();
  const t = findingText(f, mode);
  const found = Boolean(f.values.found);
  const b = f.baseRate;
  return (
    <section className={`pat ${className}`} aria-labelledby={`h-${rule}`} data-rule={rule} data-found={found}>
      <h3 className="lead" id={`h-${rule}`}>{t.head}</h3>
      {chart ? <figure>{chart}<figcaption>{caption}</figcaption></figure> : null}
      <div className="words">
        <p>{t.more}</p>
        {wallets ? <div className="wals">{wallets}</div> : null}
        <div className="acts">
          <PinButton f={f} label={found ? "Pin" : "Pin this result"} />
          {found ? <button type="button" className="btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? "Hide the transactions" : `Show the ${signatures} transactions`}</button> : null}
          <Link className="btn" href={`/method#rule-${rule}`}>Read the rule</Link>
        </div>
        <Evidence f={f} />
      </div>
      <div className="proof">
        <div>
          <h4>{b ? `${found ? "How common is this? " : "Found in "}${b.atOrAbove} of ${b.sampleSize} sampled tokens` : "How common is this?"}</h4>
          {b ? <HundredDrops n={b.atOrAbove} total={b.sampleSize} /> : <p>This count isn’t compared with the sample.</p>}
        </div>
        {others ? <div>{others}</div> : null}
      </div>
      <div className="sigbox" id={id} hidden={!open}>
        {found ? <><h4>{rule === "together" ? "Transactions in the shared seconds" : "The wallet’s trades, oldest first"}</h4>{list}</> : null}
      </div>
    </section>
  );
}
