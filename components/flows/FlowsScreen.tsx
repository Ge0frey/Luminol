"use client";
import { useParams, useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useFlows, type FlowFilters } from "@/lib/client/useFlows";
import { useMedia, usePart } from "@/lib/client/usePart";
import { api, ClientApiError } from "@/lib/client/api";
import { useDraft } from "@/lib/client/store";
import { amount, short, usd, utcDateTime } from "@/lib/format";
import type { Edge, Finding, GraphNode } from "@/lib/types";
import { Failure } from "../States";
import { Sig } from "../Sig";
import { Wal } from "../Wal";
import { WalletPanel } from "../wallet/WalletPanel";
import { FlowGraph, STACKED_PAD } from "../graph/FlowGraph";
import { Legend } from "../graph/Legend";
import { TrailControls, TrailStage, TrailWords, useTrail } from "./Trail";

/** SC3: where the token's money went, as a graph of direct transfers or as the seller trail. */
export function FlowsScreen() {
  const { mint } = useParams<{ mint: string }>();
  const search = useSearchParams();
  const [view, setView] = useState<"graph" | "trail">(search.get("view") === "trail" ? "trail" : "graph");
  const [filters, setFilters] = useState<FlowFilters>({ days: 7, minUsd: 0, asset: "all" });
  const [wallet, setWallet] = useState<string | null>(search.get("wallet"));
  const [identity] = usePart<{ symbol: string }>(`/api/token/${mint}?part=identity`);
  const symbol = identity.status === "ok" ? identity.data.symbol : short(mint);
  const flows = useFlows(mint, filters);
  const trail = useTrail(mint, view === "trail");

  return (
    <>
      <section className="sc sc3" data-screen="SC3" aria-labelledby="t3" data-current-state={view === "graph" ? graphState(flows) : trail.status}>
        <div className="content">
          <header className="fhead">
            <h2 id="t3">Where {symbol}’s money went</h2>
            <div className="views" role="group" aria-label="View">
              <button type="button" aria-pressed={view === "graph"} onClick={() => setView("graph")}>Graph</button>
              <button type="button" aria-pressed={view === "trail"} onClick={() => setView("trail")}>Seller trail</button>
            </div>
            {view === "graph" ? <GraphControls mint={mint} filters={filters} setFilters={setFilters} flows={flows} /> : <TrailControls t={trail} />}
          </header>
          {view === "graph" ? <GraphView mint={mint} flows={flows} symbol={symbol} filters={filters} setFilters={setFilters} wallet={wallet} onOpen={setWallet} toTrail={() => setView("trail")} /> : (
            <>
              <TrailStage t={trail} panelOpen={!!wallet} />
              <TrailWords t={trail} onOpen={setWallet} />
            </>
          )}
        </div>
      </section>
      {wallet ? <WalletPanel address={wallet} token={mint} onClose={() => setWallet(null)} onExpand={view === "graph" ? flows.expand : undefined} /> : null}
    </>
  );
}

type Flows = ReturnType<typeof useFlows>;

function graphState(f: Flows): string {
  if (f.error) return "error";
  if (!f.seeds || f.pending.size) return "loading";
  return f.view.edges.length ? "success" : "empty";
}

function GraphControls({ mint, filters, setFilters, flows }: { mint: string; filters: FlowFilters; setFilters: (f: FlowFilters) => void; flows: Flows }) {
  const draft = useDraft();
  const [pin, setPin] = useState<{ busy: boolean; msg: string; finding: Finding | null }>({ busy: false, msg: "", finding: null });
  async function pinView() {
    setPin({ busy: true, msg: "Checking this view…", finding: null });
    try {
      const r = await api<Finding>("/api/views", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: mint, wallets: [...(flows.seeds ?? []), ...flows.expanded], solWallets: flows.expanded, days: filters.days, minUsd: filters.minUsd, asset: filters.asset }),
      });
      if (!draft.has(r.data.id)) draft.toggle(r.data);
      const recounted = r.data.values.edges !== flows.view.edges.length ? " Luminol read the transfers again to pin them, so the pinned view can differ from the one on screen." : "";
      setPin({ busy: false, msg: `Pinned: ${r.data.values.edges} transfers between ${r.data.values.nodes} wallets.${recounted}`, finding: r.data });
    } catch (e) {
      setPin({ busy: false, msg: e instanceof ClientApiError ? e.body.message : "Pinning failed. Try again.", finding: null });
    }
  }
  return (
    <div className="filters">
      <label>
        From{" "}
        <select value={filters.minUsd} onChange={(e) => setFilters({ ...filters, minUsd: Number(e.target.value) })}>
          <option value={0}>any size</option>
          <option value={100}>$100</option>
          <option value={1000}>$1,000</option>
          <option value={10000}>$10,000</option>
        </select>
      </label>
      <label>
        Asset{" "}
        <select value={filters.asset} onChange={(e) => setFilters({ ...filters, asset: e.target.value as FlowFilters["asset"] })}>
          <option value="all">Token and SOL</option>
          <option value="token">Token only</option>
          <option value="sol">SOL only</option>
        </select>
      </label>
      <label>
        Window{" "}
        <select value={filters.days} onChange={(e) => setFilters({ ...filters, days: Number(e.target.value) as FlowFilters["days"] })}>
          <option value={1}>last 24 hours</option>
          <option value={7}>last 7 days</option>
          <option value={30}>last 30 days</option>
        </select>
      </label>
      {flows.expanded.length ? <button type="button" className="btn" onClick={flows.undo}>Undo expand</button> : null}
      <button type="button" className="btn pin" aria-pressed={!!pin.finding && draft.has(pin.finding.id)} disabled={pin.busy || !flows.view.edges.length} onClick={pinView}>
        {pin.busy ? "Pinning…" : pin.finding && draft.has(pin.finding.id) ? "Pinned" : "Pin this view"}
      </button>
      <FullScreen />
      <p className="why" role="status">{pin.msg}</p>
    </div>
  );
}

const never = () => () => {};
/** Gives the graph, its controls and an open wallet the whole screen. Left out where the browser can't. */
function FullScreen() {
  const can = useSyncExternalStore(never, () => document.fullscreenEnabled, () => false);
  const on = useSyncExternalStore(
    (cb) => {
      document.addEventListener("fullscreenchange", cb);
      return () => document.removeEventListener("fullscreenchange", cb);
    },
    () => !!document.fullscreenElement,
    () => false,
  );
  if (!can) return null;
  return (
    <button type="button" className="btn" aria-pressed={on} onClick={() => void (on ? document.exitFullscreen() : document.querySelector("main")?.requestFullscreen())}>
      {on ? "Leave full screen" : "Full screen"}
    </button>
  );
}

function GraphView({ mint, flows, symbol, filters, setFilters, wallet, onOpen, toTrail }: { mint: string; flows: Flows; symbol: string; filters: FlowFilters; setFilters: (f: FlowFilters) => void; wallet: string | null; onOpen: (w: string) => void; toTrail: () => void }) {
  const v = flows.view;
  const largest = v.edges.find((e) => e.usdNow !== null) ?? v.edges[0];
  const state = graphState(flows);
  const wide = useMedia("(min-width: 1000px)");
  const pad = useMemo(() => (wide ? { top: 110, right: wallet ? 430 : 60, bottom: 150, left: 400 } : STACKED_PAD), [wide, wallet]);
  return (
    <>
      <div className="fstage">
        <FlowGraph
          nodes={v.nodes}
          edges={v.edges}
          seeds={flows.seeds ?? undefined}
          unread={flows.failed}
          selected={wallet}
          onSelect={onOpen}
          symbol={symbol}
          pad={pad}
          label={`Flow graph: ${v.nodes.size} wallets and accounts, ${v.edges.length} transfers`}
          pourKey={`flows:${mint}:${filters.days}`}
        />
        <Legend symbol={symbol} />
      </div>
      <div className="fwords">
        <p className="facts">
          <span>Showing {v.edges.length} of {v.total} transfers</span> <span>{v.removedSwapLegs} swap legs removed</span>
          {v.removedDust ? <span>{v.removedDust} SOL transfers under $1 left out</span> : null}
        </p>
        {state === "error" && flows.error ? <Failure error={flows.error.body} what="The flow graph" /> : null}
        {state === "loading" ? (
          <div role="status">
            <p>{flows.seeds ? `${flows.read} of ${flows.total} wallets read. Transfers appear as they arrive.` : "Choosing the wallets to start from."}</p>
            <span className="bar"><i style={{ width: `${flows.total ? (flows.read / flows.total) * 100 : 8}%` }} /></span>
          </div>
        ) : null}
        {state === "empty" ? (
          <div>
            <p>These wallets traded but didn’t send tokens directly to each other in this window.</p>
            <p className="acts">
              <button type="button" className="btn" onClick={toTrail}>See the seller trail</button>
              {filters.days < 30 ? <button type="button" className="btn" onClick={() => setFilters({ ...filters, days: 30 })}>Look at 30 days</button> : null}
            </p>
          </div>
        ) : null}
        {state === "success" && largest ? (
          <p>
            <strong>Largest transfer:</strong> {amount(largest.amount)} {largest.symbol ?? symbol}
            {largest.usdNow !== null ? ` (${usd(largest.usdNow)} now)` : ""} from {short(largest.from)} to {short(largest.to)}, {utcDateTime(largest.lastAt)}.
          </p>
        ) : null}
        {state !== "loading" && state !== "error" ? <p className="why">Select a wallet to open it, or a transfer to see its transactions.</p> : null}
        {v.swapsUnchecked ? <p className="why" role="status">Helius didn’t answer, so some of these transfers may be swaps whose fee another wallet paid.</p> : null}
        {v.solMissing ? (
          <div className="bad" role="status">
            <p><strong>SOL transfers unavailable.</strong> {v.solMissing} {symbol} transfers are complete.</p>
          </div>
        ) : null}
        {[...flows.failed].map(([w, msg]) => (
          <p key={w} className="bad">
            {short(w)} couldn’t be read: {msg} <button type="button" className="link" onClick={() => flows.retry(w)}>Try again</button>
          </p>
        ))}
      </div>
      <details className="edgelist">
        <summary>Transfers as a list</summary>
        <EdgeTable edges={v.edges} types={v.nodes} onOpen={onOpen} />
      </details>
    </>
  );
}

function EdgeTable({ edges, types, onOpen }: { edges: Edge[]; types: Map<string, GraphNode>; onOpen: (w: string) => void }) {
  if (!edges.length) return <p className="why">No transfers to list.</p>;
  return (
    <table>
      <thead><tr><th>From</th><th>To</th><th>Amount</th><th>Value now</th><th>Times</th><th>Last</th></tr></thead>
      <tbody>
        {edges.map((e) => (
          <tr key={`${e.from}${e.to}${e.token}`}>
            <td><Wal address={e.from} type={types.get(e.from)?.type} label={types.get(e.from)?.label} onOpen={onOpen} /></td>
            <td><Wal address={e.to} type={types.get(e.to)?.type} label={types.get(e.to)?.label} onOpen={onOpen} /></td>
            <td>{amount(e.amount)} {e.kind === "sol" ? "SOL" : e.symbol ?? ""}</td>
            <td>{e.usdNow === null ? "no price" : usd(e.usdNow)}</td>
            <td>{e.count}</td>
            <td><Sig s={e.signatures.at(-1)!} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
