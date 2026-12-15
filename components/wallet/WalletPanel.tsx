"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { usePart } from "@/lib/client/usePart";
import { useOwnLabels } from "@/lib/client/store";
import { amount, explorerAddress, short, usd, utcTime } from "@/lib/format";
import type { Holding, Pnl } from "@/lib/sources/coingecko";
import type { Finding, NodeType } from "@/lib/types";
import { PinButton } from "../FindingCard";
import { Chart, type Tokens } from "../Chart";
import { Failure, Loading } from "../States";
import { Sig } from "../Sig";
import { Face, Wal } from "../Wal";

type Section<T> = { ok: true; data: T; capturedAt: string; stale: boolean } | { ok: false; source: string; message: string };
interface PanelData {
  finding: Finding;
  address: string;
  type: NodeType;
  expand: { ok: boolean; reason: string | null };
  label: string | null;
  labelSource: string | null;
  days: 7 | 30;
  balances: Section<{ totalUsd: number | null; holdings: Holding[] }>;
  pnl: Section<Pnl>;
  trades: Section<{ signature: string; at: string; usd: number | null; bought: string | null; sold: string | null }[]>;
  counterparties: Section<{ address: string; transfers: number; tokens: string[]; label: string | null }[]>;
  hours: Section<number[][]>;
  sol: Section<{ in: number; out: number; count: number; fullHistory: boolean; earliestSender: string | null } | null>;
  paidOnly: number;
  swapsChecked: boolean;
  empty: boolean;
}

const KIND: Record<NodeType, string> = {
  wallet: "Wallet",
  program: "Program account: a pool, vault or multisig",
  busy: "Busy address: 100 or more counterparties",
  developer: "The token’s developer wallet",
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function hoursChart(grid: number[][]) {
  const max = Math.max(1, ...grid.flat());
  const data = grid.flatMap((row, d) => row.map((v, h) => [h, d, v / max]));
  return (t: Tokens): EChartsCoreOption => ({
    grid: { left: 34, right: 0, top: 0, bottom: 18 },
    xAxis: { type: "category", data: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.muted, interval: 5 }, splitArea: { show: false } },
    yAxis: { type: "category", data: DAYS, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.muted } },
    visualMap: { show: false, min: 0, max: 1, dimension: 2, inRange: { color: [t.text], colorAlpha: [0.05, 1] } },
    series: [{ type: "heatmap", data, itemStyle: { borderRadius: 4, borderColor: t.raised, borderWidth: 2 }, silent: true }],
  });
}

/** Each section says where it came from and when; a failed one says which source failed. */
function Part<T>({ s, source, children }: { s: Section<T>; source: string; children: (d: T) => React.ReactNode }) {
  if (!s.ok) return <p className="note bad">{s.source} didn’t return this section: {s.message} Everything else is complete.</p>;
  return (
    <>
      <p className="beta">{source}, {utcTime(s.capturedAt)}{s.stale ? ", saved copy" : ""}</p>
      {children(s.data)}
    </>
  );
}

/** SC4: who this wallet is. Opens beside the graph, or as its own page for a pasted wallet. */
export function WalletPanel({ address, token, onClose, onExpand, showInGraph, standalone = false }: { address: string; token: string | null; onClose?: () => void; onExpand?: (address: string) => void; showInGraph?: string; standalone?: boolean }) {
  const [days, setDays] = useState<7 | 30>(7);
  const [state, retry] = usePart<PanelData>(`/api/wallet/${address}?days=${days}${token ? `&token=${token}` : ""}`);
  const [own, setOwn] = useOwnLabels();
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!standalone) close.current?.focus();
  }, [address, standalone]);
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const d = state.status === "ok" ? state.data : null;
  const hours = useMemo(() => (d?.hours.ok ? hoursChart(d.hours.data) : null), [d]);
  const current = state.status === "loading" ? "loading" : state.status === "error" ? "error" : d?.empty ? "empty" : "success";

  return (
    <aside className="sc sc4" data-screen="SC4" data-current-state={current} aria-labelledby="t4">
      {onClose ? <button ref={close} type="button" className="close" onClick={onClose} aria-label="Close wallet panel">Close</button> : null}
      <header className="whead">
        <h2 id="t4" title={address}>{own[address] ?? d?.label ?? short(address)}</h2>
        <p>
          {d ? KIND[d.type] : "Reading the wallet…"}
          {d?.label ? `, label from ${d.labelSource}` : d ? ", no public label" : ""}
        </p>
        <div className="wface"><Face n={d?.trades.ok ? d.trades.data.length * 3 : 0} /></div>
        <label className="own">
          Your label
          <input type="text" placeholder="Only in this browser" maxLength={32} defaultValue={own[address] ?? ""} key={address} onBlur={(e) => setOwn(address, e.target.value)} />
        </label>
        <div className="acts">
          {onExpand ? (
            <button type="button" className="btn main" disabled={!d?.expand.ok} onClick={() => onExpand(address)}>Expand one step</button>
          ) : showInGraph && d?.expand.ok !== false ? (
            <Link className="btn main" href={showInGraph}>Show in graph</Link>
          ) : null}
          {d ? <PinButton f={d.finding} ownLabel={own[address]} /> : null}
          <a className="btn" href={explorerAddress(address)} target="_blank" rel="noreferrer">Explorer</a>
        </div>
        {d && !d.expand.ok ? <p className="why" role="status">{d.expand.reason}</p> : null}
        <p className="mint"><code>{address}</code></p>
      </header>
      {state.status === "loading" ? <Loading text="Reading holdings, profit, trades and transfers." slow={state.slow} retry={retry} /> : null}
      {state.status === "error" ? <Failure error={state.error} retry={retry} what="This wallet" /> : null}
      {d?.empty ? (
        <div className="note">
          <p>No trades or transfers in the last {days} days.</p>
          {days === 7 ? <button type="button" className="btn" onClick={() => setDays(30)}>Look at 30 days</button> : null}
        </div>
      ) : null}
      {d ? (
        <div className="wbody">
          <dl className="pl">
            <div><dt>Realized profit</dt><dd>{d.pnl.ok ? (d.pnl.data.realizedUsd === null ? "unknown" : usd(d.pnl.data.realizedUsd)) : "unavailable"}</dd></div>
            <div><dt>Unrealized</dt><dd>{d.pnl.ok ? (d.pnl.data.unrealizedUsd === null ? "unknown" : usd(d.pnl.data.unrealizedUsd)) : "unavailable"}</dd></div>
            <div><dt>SOL in</dt><dd>{d.sol.ok && d.sol.data ? `${amount(d.sol.data.in)} SOL` : "unavailable"}</dd></div>
            <div><dt>SOL out</dt><dd>{d.sol.ok && d.sol.data ? `${amount(d.sol.data.out)} SOL` : "unavailable"}</dd></div>
          </dl>
          <p className="beta">
            {d.pnl.ok ? `Profit: CoinGecko, ${utcTime(d.pnl.capturedAt)}` : ""}
            {d.sol.ok ? ` · SOL: Helius, ${utcTime(d.sol.capturedAt)}, last ${days} days` : ""}
          </p>
          {!d.pnl.ok ? <p className="note bad">{d.pnl.source} didn’t return profit for this wallet. Everything else is complete.</p> : null}
          {!d.sol.ok ? <p className="note bad">SOL transfers unavailable: {d.sol.message}</p> : null}
          {d.sol.ok && d.sol.data?.earliestSender ? (
            <p className="why">Earliest SOL sender in its full history: <Wal address={d.sol.data.earliestSender} /></p>
          ) : null}

          <h3>Holdings</h3>
          <Part s={d.balances} source="CoinGecko">
            {(b) => (
              <table>
                <thead><tr><th>Token</th><th>Amount</th><th>Value</th></tr></thead>
                <tbody>
                  {b.holdings.slice(0, 8).map((h) => (
                    <tr key={h.token}>
                      <td><Link href={`/token/${h.token}`}>{h.symbol || short(h.token)}</Link></td>
                      <td>{amount(h.amount)}</td>
                      <td>{h.valueUsd === null ? "no price" : usd(h.valueUsd)}</td>
                    </tr>
                  ))}
                  {!b.holdings.length ? <tr><td colSpan={3}>No holdings.</td></tr> : null}
                </tbody>
              </table>
            )}
          </Part>

          <h3>Sends to and receives from</h3>
          {!d.swapsChecked ? <p className="why">Helius didn’t answer, so some of these may be swaps whose fee another wallet paid.</p> : null}
          <Part s={d.counterparties} source="CoinGecko transfers, swaps left out">
            {(cp) =>
              cp.length ? (
                <table>
                  <thead><tr><th>Wallet</th><th>Transfers</th><th>Tokens</th></tr></thead>
                  <tbody>
                    {cp.map((c) => (
                      <tr key={c.address}><td><Wal address={c.address} label={c.label} /></td><td>{c.transfers}</td><td>{c.tokens.join(", ")}</td></tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="why">No direct transfers in the last {days} days; swaps are left out.</p>
              )
            }
          </Part>

          <h3>Last trades</h3>
          {d.paidOnly ? <p className="why">At least {d.paidOnly} of its trades moved none of its own tokens: it paid the fee for another wallet, or ended where it started.</p> : null}
          <Part s={d.trades} source="CoinGecko">
            {(ts) =>
              ts.length ? (
                <table>
                  <thead><tr><th>Time</th><th>Value</th><th>Transaction</th></tr></thead>
                  <tbody>
                    {ts.map((t) => (
                      <tr key={t.signature}><td>{utcTime(t.at)}</td><td>{t.usd === null ? "no price" : usd(t.usd)}</td><td><Sig s={t.signature} /></td></tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="why">No trades in the last {days} days.</p>
              )
            }
          </Part>

          <h3>Active hours, UTC</h3>
          {hours && d.hours.ok ? (
            <Chart option={hours} height={150} summary={`Trades by hour and weekday in UTC over the last ${days} days: ${d.hours.data.flat().reduce((a, b) => a + b, 0)} trades.`} />
          ) : (
            <p className="why">No trades to place.</p>
          )}
          <p className="beta">From the trades above, last {days} days.</p>
        </div>
      ) : null}
    </aside>
  );
}
