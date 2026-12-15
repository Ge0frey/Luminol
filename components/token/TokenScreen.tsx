"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMedia, usePart, type PartState } from "@/lib/client/usePart";
import { useDraft, useLast, useMode } from "@/lib/client/store";
import { findingText } from "@/lib/text/findings";
import { ago, amount, pct, price, short, usd, utcTime } from "@/lib/format";
import type { Candle, Holder, PoolSummary, TokenIdentity, TokenMarket, Trader } from "@/lib/sources/coingecko";
import type { Finding, Trade } from "@/lib/types";
import { Chart } from "../Chart";
import { Evidence, PinButton } from "../FindingCard";
import { Failure, Loading, Stamp } from "../States";
import { Sig } from "../Sig";
import { Wal } from "../Wal";
import { WalletPanel } from "../wallet/WalletPanel";
import { baseStrip, priceCandles, traderBars } from "./charts";

type Identity = TokenIdentity & { market: TokenMarket; firstPoolAt: string | null };
interface ConcentrationData {
  finding: Finding | null;
  ranked: { wallet: string; trades: number }[];
  trades: Trade[];
  count: number;
  anomalous: number;
  distribution: number[];
}

function authority(v: string | null): string {
  if (v === null || v === "no") return "None";
  if (v === "yes") return "Set";
  return short(v);
}

/** SC2: who holds a token and who trades it. Each panel loads on its own, identity first. */
export function TokenScreen() {
  const { mint } = useParams<{ mint: string }>();
  const [identity, retryIdentity] = usePart<Identity>(`/api/token/${mint}?part=identity`);
  const [conc, retryConc] = usePart<ConcentrationData>(`/api/token/${mint}?part=concentration`);
  const [traders, retryTraders] = usePart<{ traders: Trader[]; fromRecentTrades: { wallet: string; trades: number }[] | null }>(`/api/token/${mint}?part=traders`);
  const [holders, retryHolders] = usePart<{ holders: Holder[]; updatedAt: string | null }>(`/api/token/${mint}?part=holders`);
  const [candles, retryCandles] = usePart<{ pool: PoolSummary | null; candles: Candle[] }>(`/api/token/${mint}?part=candles`);
  const [wallet, setWallet] = useState<string | null>(null);
  const [, setLast] = useLast();
  const symbol = identity.status === "ok" ? identity.data.symbol : null;
  useEffect(() => {
    if (symbol !== null) setLast({ mint, symbol });
  }, [mint, symbol, setLast]);

  if (identity.status === "error" && identity.error.code === "not_token") return <NotToken mint={mint} />;
  const state = identity.status === "loading" || conc.status === "loading" ? "loading" : conc.status === "ok" && !conc.data.finding ? "empty" : "success";

  return (
    <>
      <section className="sc sc2" data-screen="SC2" data-current-state={state} aria-labelledby="t2">
        <div className="content">
          <Ident state={identity} mint={mint} retry={retryIdentity} />
          <Concentration state={conc} retry={retryConc} mint={mint} symbol={symbol} onOpen={setWallet} />
          <Traders state={traders} retry={retryTraders} onOpen={setWallet} />
          <Holders state={holders} retry={retryHolders} onOpen={setWallet} />
          <Price state={candles} retry={retryCandles} />
        </div>
      </section>
      {wallet ? <WalletPanel address={wallet} token={mint} onClose={() => setWallet(null)} showInGraph={`/token/${mint}/flows?wallet=${wallet}`} /> : null}
    </>
  );
}

function NotToken({ mint }: { mint: string }) {
  return (
    <section className="sc sc2" data-screen="SC2" data-current-state="error" aria-labelledby="t2">
      <div className="content">
        <div className="note bad" role="status">
          <h3 id="t2">This isn’t a token CoinGecko knows</h3>
          <p>It may be a wallet. <code>{mint}</code></p>
          <Link className="btn" href={`/wallet/${mint}`}>Open it as a wallet</Link>
        </div>
      </div>
    </section>
  );
}

function Ident({ state, mint, retry }: { state: PartState<Identity>; mint: string; retry: () => void }) {
  if (state.status === "error") return <Failure error={state.error} retry={retry} what="The token’s identity" />;
  const d = state.status === "ok" ? state.data : null;
  const age = d?.firstPoolAt ? ago(d.firstPoolAt).replace(" ago", "") : null;
  return (
    <header className="ident">
      <h2 id="t2">
        {d ? d.name || short(mint) : "Reading the token…"} {d?.symbol ? <span>{d.symbol}</span> : null}
      </h2>
      <p className="mint"><code>{mint}</code></p>
      {d ? (
        <dl>
          <div><dt>Price</dt><dd>{d.market.priceUsd === null ? "no price" : price(d.market.priceUsd)}</dd></div>
          <div><dt>Age</dt><dd title="The age of its oldest top pool; the token may be older.">{age ? `at least ${age}` : "unknown"}</dd></div>
          <div><dt>Pools</dt><dd>{d.market.pools.length}</dd></div>
          <div><dt>Mint authority</dt><dd>{authority(d.mintAuthority)}</dd></div>
          <div><dt>Freeze authority</dt><dd>{authority(d.freezeAuthority)}</dd></div>
          <div>
            <dt>Developer holds</dt>
            <dd>{d.developerSharePct === null ? "unknown" : pct(d.developerSharePct)}</dd>
          </div>
          <div><dt>GT Score, by CoinGecko</dt><dd>{d.gtScore === null ? "none" : Math.round(d.gtScore)}</dd></div>
        </dl>
      ) : (
        <Loading text="Reading the token’s identity." />
      )}
      {d?.developer ? <p className="mint">Developer wallet: <Wal address={d.developer} /></p> : null}
    </header>
  );
}

function Concentration({ state, retry, mint, symbol, onOpen }: { state: PartState<ConcentrationData>; retry: () => void; mint: string; symbol: string | null; onOpen: (w: string) => void }) {
  const [mode] = useMode();
  const draft = useDraft();
  const narrow = useMedia("(max-width: 519px)");
  const bars = useMemo(() => traderBars(state.status === "ok" ? state.data.ranked : [], narrow), [state, narrow]);
  const f = state.status === "ok" ? state.data.finding : null;
  const strip = useMemo(() => (f && state.status === "ok" && state.data.distribution.length ? baseStrip(state.data.distribution, Number(f.values.sharePct), `${symbol ?? ""} ${f.values.sharePct}%`) : null), [f, state, symbol]);
  const noop = useCallback(() => {}, []);

  if (state.status === "loading") return <Loading text="Identity is in. Reading holders, traders and the last 300 trades." slow={state.slow} retry={retry} />;
  if (state.status === "error") return <Failure error={state.error} retry={retry} what="The trades" />;
  const d = state.data;
  if (!f)
    return (
      <section className="who trad" aria-labelledby="h-few">
        <div className="note">
          <h3 id="h-few">Too few trades to compare</h3>
          <p>{symbol ?? "This token"} has {d.count} trades in this window; the rule needs 30. They are listed below instead.</p>
          {state.meta.gaps.map((g) => <p key={g}>{g}</p>)}
        </div>
        <table>
          <thead><tr><th>Wallet</th><th>Side</th><th>Value</th><th>Time</th><th>Transaction</th></tr></thead>
          <tbody>
            {d.trades.map((t) => (
              <tr key={t.signature + t.wallet}>
                <td><Wal address={t.wallet} onOpen={onOpen} /></td>
                <td>{t.roundTrip ? "Both" : t.side === "buy" ? "Buy" : "Sell"}</td>
                <td>{usd(t.usd)}</td>
                <td>{utcTime(t.at)}</td>
                <td><Sig s={t.signature} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Stamp capturedAt={state.meta.capturedAt} />
      </section>
    );
  const t = findingText(f, mode);
  const others = d.ranked.slice(5);
  const otherTrades = d.count - Number(f.values.topTrades);
  return (
    <>
      {draft.has(f.id) ? (
        <div className="note ok" role="status">
          Pinned to your draft. <Link className="link" href="/draft">Open the draft</Link>
        </div>
      ) : null}
      <section className="conc onfield" aria-labelledby="h-conc">
        <div className="says">
          <p className="numeral">{Math.round(Number(f.values.sharePct))}%</p>
          <h3 id="h-conc" className="lead">{t.head}</h3>
          <p>{t.more}</p>
          {state.meta.gaps.map((g) => <p key={g} className="why">{g}</p>)}
          <div className="wals" aria-label="The five busiest wallets">
            {f.wallets.map((w) => (
              <Wal key={w} address={w} onOpen={onOpen} n={d.ranked.find((r) => r.wallet === w)?.trades} />
            ))}
          </div>
          <div className="acts">
            <Link className="btn main" href={`/token/${mint}/flows`}>Follow the money</Link>
            <Link className="btn" href={`/token/${mint}/patterns`}>Check patterns</Link>
            <PinButton f={f} />
          </div>
          <Evidence f={f} />
        </div>
        <figure className="bars">
          <Chart option={bars} onClick={noop} summary={`Trades per wallet, ranked. The top five made ${d.ranked.slice(0, 5).map((r) => r.trades).join(", ")}; ${others.length} other wallets made ${otherTrades}.`} />
          <figcaption>
            Trades per wallet, last {d.count} trades{f.window ? `, ${utcTime(f.window.from)} to ${utcTime(f.window.to)}` : ""}. {d.ranked.length - 5 > 0 ? `${Number(f.values.wallets) - 5} other wallets made ${otherTrades} trades.` : ""}
            {d.anomalous ? ` ${d.anomalous === 1 ? "1 trade CoinGecko flags as anomalous is" : `${d.anomalous} trades CoinGecko flags as anomalous are`} counted.` : ""}
          </figcaption>
        </figure>
        <figure className="base">
          {strip && f.baseRate ? (
            <>
              <Chart option={strip} summary={`${f.baseRate.sampleSize} sampled tokens by top-five share. ${symbol} is at ${f.values.sharePct}%; ${f.baseRate.atOrAbove} sampled tokens are at or above it.`} />
              <figcaption>How common is this? {f.baseRate.sampleSize} sampled tokens, {f.baseRate.atOrAbove} at or above {f.values.sharePct}%</figcaption>
            </>
          ) : (
            <figcaption>How common is this? This count isn’t compared with the sample.</figcaption>
          )}
        </figure>
      </section>
    </>
  );
}

function Traders({ state, retry, onOpen }: { state: PartState<{ traders: Trader[]; fromRecentTrades: { wallet: string; trades: number }[] | null }>; retry: () => void; onOpen: (w: string) => void }) {
  return (
    <section className="who trad" aria-labelledby="h-tr">
      <h3 id="h-tr">Top traders</h3>
      {state.status === "loading" ? <Loading text="Reading top traders." slow={state.slow} retry={retry} /> : null}
      {state.status === "error" ? <Failure error={state.error} retry={retry} what="Top traders" /> : null}
      {state.status === "ok" ? (
        <>
          <Stamp capturedAt={state.meta.capturedAt} beta />
          {state.meta.gaps.map((g) => <p key={g} className="why">{g}</p>)}
          {!state.data.traders.length && !state.data.fromRecentTrades?.length ? (
            <p className="why">No trades in CoinGecko’s recent list for this token, so there is no one to rank.</p>
          ) : state.data.fromRecentTrades ? (
            <table>
              <thead><tr><th>Wallet</th><th>Trades in the last 300</th></tr></thead>
              <tbody>
                {state.data.fromRecentTrades.slice(0, 15).map((r) => (
                  <tr key={r.wallet}><td><Wal address={r.wallet} onOpen={onOpen} n={r.trades} /></td><td>{r.trades}</td></tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table>
              <thead><tr><th>Wallet</th><th>Trades</th><th>Bought</th><th>Sold</th><th>Realized profit</th></tr></thead>
              <tbody>
                {state.data.traders.slice(0, 15).map((r) => (
                  <tr key={r.address}>
                    <td><Wal address={r.address} label={r.label} onOpen={onOpen} n={r.buys + r.sells} /></td>
                    <td>{r.buys + r.sells}</td>
                    <td>{usd(r.boughtUsd)}</td>
                    <td>{usd(r.soldUsd)}</td>
                    <td>{r.realizedPnlUsd === null ? "unknown" : usd(r.realizedPnlUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      ) : null}
    </section>
  );
}

function Holders({ state, retry, onOpen }: { state: PartState<{ holders: Holder[]; updatedAt: string | null }>; retry: () => void; onOpen: (w: string) => void }) {
  return (
    <section className="who hold" aria-labelledby="h-ho">
      <h3 id="h-ho">Top holders</h3>
      {state.status === "loading" ? <Loading text="Reading top holders." slow={state.slow} retry={retry} /> : null}
      {state.status === "error" ? <Failure error={state.error} retry={retry} what="Top holders" /> : null}
      {state.status === "ok" ? (
        <>
          <Stamp capturedAt={state.data.updatedAt ?? state.meta.capturedAt} beta />
          {state.meta.gaps.map((g) => <p key={g} className="why">{g}</p>)}
          {!state.data.holders.length && !state.meta.gaps.length ? <p className="why">CoinGecko lists no holders for this token yet.</p> : null}
          <table hidden={!state.data.holders.length}>
            <thead><tr><th>Wallet</th><th>Share</th><th>Value</th></tr></thead>
            <tbody>
              {state.data.holders.slice(0, 15).map((h) => (
                <tr key={h.address}>
                  <td><Wal address={h.address} label={h.label} onOpen={onOpen} /></td>
                  <td>{pct(h.sharePct)}</td>
                  <td>{h.valueUsd === null ? "no price" : usd(h.valueUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {state.data.holders[0] ? <p className="why">Amounts in tokens: the largest holds {amount(state.data.holders[0].amount)}.</p> : null}
        </>
      ) : null}
    </section>
  );
}

function Price({ state, retry }: { state: PartState<{ pool: PoolSummary | null; candles: Candle[] }>; retry: () => void }) {
  const option = useMemo(() => (state.status === "ok" ? priceCandles(state.data.candles) : null), [state]);
  return (
    <figure className="pricef">
      <h3>Price</h3>
      {state.status === "loading" ? <Loading text="Reading candles." slow={state.slow} retry={retry} /> : null}
      {state.status === "error" ? <Failure error={state.error} retry={retry} what="The price chart" /> : null}
      {state.status === "ok" && option && state.data.candles.length ? (
        <>
          <Chart option={option} summary={`Five-minute candles for the ${state.data.pool?.name ?? "main"} pool, from ${utcTime(new Date(state.data.candles[0].t * 1000).toISOString())} to ${utcTime(new Date(state.data.candles.at(-1)!.t * 1000).toISOString())}.`} />
          <figcaption>Five-minute candles, {state.data.pool?.name ?? "main pool"}. Hollow candles rose, solid ones fell.</figcaption>
        </>
      ) : null}
      {state.status === "ok" && !state.data.candles.length ? <p className="why">{state.meta.gaps[0] ?? "No candles for this pool yet."}</p> : null}
    </figure>
  );
}
