"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useMedia, usePart } from "@/lib/client/usePart";
import { useMode } from "@/lib/client/store";
import { findingText } from "@/lib/text/findings";
import { bands as bandsOf, type Band, type SellerResult } from "@/lib/rules/trail";
import { duration, short, usd, utcTime } from "@/lib/format";
import type { Finding } from "@/lib/types";
import { Chart } from "../Chart";
import { Evidence, PinButton } from "../FindingCard";
import { Failure, Loading } from "../States";
import { Sig } from "../Sig";
import { Wal } from "../Wal";
import { trailLayout, trailSankey } from "./sankey";

interface TrailData {
  finding: Finding;
  bands: Band[];
  sellers: SellerResult[];
  failed: number;
  /** The earliest time a seller's own trades were read. */
  checkedAt: string;
}

const bandName = (b: Band) => (b.kind === "next" ? `Bought ${b.key === "other" ? "other tokens" : b.label}` : b.label);

/** The seller trail's data and choices, shared by its controls, its chart and the open band. */
export function useTrail(mint: string, on: boolean) {
  const [state, retry] = usePart<TrailData>(on ? `/api/token/${mint}/sellers` : null);
  const [human, setHuman] = useState(false);
  const [band, setBand] = useState<string | null>(null);
  const data = state.status === "ok" ? state.data : null;
  const shown = useMemo(() => {
    if (!data) return [];
    const bands = human ? bandsOf(data.sellers.filter((s) => !s.machineLike)) : data.bands;
    return [...bands].sort((a, b) => b.wallets.length - a.wallets.length);
  }, [data, human]);
  const status = state.status === "loading" ? "loading" : state.status === "error" ? (state.error.code === "too_few_sellers" ? "empty" : "error") : "success";
  return { state, status, retry, data, shown, human, setHuman, band, setBand, open: shown.find((b) => b.key === band) ?? null };
}
type TrailState = ReturnType<typeof useTrail>;

export function TrailControls({ t }: { t: TrailState }) {
  if (!t.data) return null;
  const machine = t.data.sellers.filter((s) => s.machineLike).length;
  return (
    <div className="filters">
      {machine ? (
        <label className="check">
          <input type="checkbox" checked={t.human} onChange={(e) => t.setHuman(e.target.checked)} /> Leave out {machine} machine-like {machine === 1 ? "wallet" : "wallets"}
        </label>
      ) : null}
      <PinButton f={t.data.finding} label="Pin this trail" />
    </div>
  );
}

export function TrailStage({ t, panelOpen }: { t: TrailState; panelOpen: boolean }) {
  const [mode] = useMode();
  const { state } = t;
  const cls = `fstage trail${panelOpen ? " beside" : ""}`;
  if (state.status === "loading") return <div className={cls}><Loading text="Checking what the 25 largest sellers bought next." slow={state.slow} retry={t.retry} /></div>;
  if (state.status === "error")
    return (
      <div className={cls}>
        {state.error.code === "too_few_sellers" ? (
          <div className="note"><h3>Too few sellers to follow</h3><p>{state.error.message}</p></div>
        ) : (
          <Failure error={state.error} retry={t.retry} what="The seller trail" />
        )}
      </div>
    );
  const text = findingText(state.data.finding, mode);
  return (
    <div className={cls}>
      <p className="lead">{text.head}</p>
      <p>{text.more}</p>
      {t.shown.length ? (
        <Sankey bands={t.shown} open={t.band} onOpen={t.setBand} />
      ) : (
        <div className="note" role="status"><p>All {state.data.sellers.length} sellers trade like machines, so nothing is left to draw. Clear “Leave out” to see them.</p></div>
      )}
      <Evidence f={state.data.finding} />
      <p className="why"><Link href="/method#rule-next">How the trail is counted</Link></p>
    </div>
  );
}

/** One band per outcome, as high as its number of sellers. The labels are buttons that open a band's wallets. */
function Sankey({ bands, open, onOpen }: { bands: Band[]; open: string | null; onOpen: (key: string | null) => void }) {
  const [over, setOver] = useState<number | null>(null);
  const narrow = useMedia("(max-width: 999px)");
  const labelWidth = narrow ? 168 : 250;
  const picked = bands.findIndex((b) => b.key === open);
  const active = over ?? (picked >= 0 ? picked : null);
  const total = bands.reduce((n, b) => n + b.wallets.length, 0);
  const shapes = useMemo(() => trailLayout(bands.map((b) => b.wallets.length)), [bands]);
  const option = useMemo(() => trailSankey(bands.map((b) => ({ count: b.wallets.length, quiet: b.kind !== "next" })), active, labelWidth), [bands, active, labelWidth]);
  const toggle = (i: number) => onOpen(bands[i].key === open ? null : bands[i].key);
  return (
    <div className="sank" role="group" aria-label={`What ${total} sellers did next`}>
      <Chart className="sankchart" option={option} summary={bands.map((b) => `${b.wallets.length} of ${total} sellers: ${bandName(b)}.`).join(" ")} onClick={(p) => p.dataIndex !== undefined && toggle(p.dataIndex)} onHover={setOver} />
      {bands.map((b, i) => (
        <button
          key={b.key}
          type="button"
          className="band"
          style={{ top: `${((shapes[i].to[0] + shapes[i].to[1]) / 2) * 100}%`, width: labelWidth - 12 }}
          aria-pressed={b.key === open}
          aria-label={`${bandName(b)}: ${b.wallets.length} of ${total} sellers`}
          onClick={() => toggle(i)}
          onPointerEnter={() => setOver(i)}
          onPointerLeave={() => setOver(null)}
        >
          <b className="num">{b.wallets.length}</b> <span>{bandName(b)}</span>
        </button>
      ))}
    </div>
  );
}

/** The facts, and the wallets of the open band with the transactions behind each. */
export function TrailWords({ t, onOpen }: { t: TrailState; onOpen: (w: string) => void }) {
  if (t.state.status !== "ok") return null;
  const { data, meta } = t.state;
  const by = new Map(data.sellers.map((s) => [s.wallet, s]));
  const n = t.open?.wallets.length ?? 0;
  return (
    <div className="fwords">
      <p className="facts">
        <span>{data.sellers.length} sellers checked</span> <span>Next buys checked until {utcTime(data.checkedAt)}</span>
      </p>
      {meta.gaps.map((g) => <p key={g} className="why">{g}</p>)}
      <p role="status">{t.open ? <><strong>{n} {n === 1 ? "wallet" : "wallets"}:</strong> {bandName(t.open).replace(/^[NB]/, (c) => c.toLowerCase())}.</> : "Select a band to see its wallets."}</p>
      {t.open ? (
        <ul className="sellers" aria-label={`Wallets: ${bandName(t.open)}`}>
          {t.open.wallets.map((w) => {
            const s = by.get(w)!;
            return (
              <li key={w}>
                <Wal address={w} onOpen={onOpen} />
                <p>Net sales {usd(s.soldUsd)}, last at <span className="nb">{utcTime(s.lastSaleAt)}</span> <Sig s={s.lastSaleSignature} /></p>
                {s.paidBy ? <p>Network fee paid by <Wal address={s.paidBy} onOpen={onOpen} /></p> : null}
                <p><Outcome s={s} /></p>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function Outcome({ s }: { s: SellerResult }) {
  const o = s.outcome;
  if (o.kind === "next") return <>Bought {o.symbol ?? short(o.token)} at <span className="nb">{utcTime(o.at)}</span> <Sig s={o.signature} /></>;
  if (o.kind === "none") return <>No later buy seen, {duration(o.secondsSinceSale)} after the sale</>;
  return <>It trades too much to read every trade back to the sale</>;
}
