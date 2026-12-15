"use client";
import Link from "next/link";
import { useState } from "react";
import { ClientApiError } from "@/lib/client/api";
import { useDraft, useLast, usePublished } from "@/lib/client/store";
import { findingText } from "@/lib/text/findings";
import { utcDateTime } from "@/lib/format";
import { Fingerprint } from "../Fingerprint";
import { CopyButton } from "../Wal";

type Phase =
  | { k: "edit"; why?: string }
  | { k: "confirm" }
  | { k: "loading" }
  | { k: "success"; id: string; fingerprint: string; capturedAt: string }
  | { k: "failed"; findingId: string | null; message: string }
  | { k: "storage"; message: string };

/** SC5: the case being assembled, kept in this browser until it is published. */
export function DraftScreen() {
  const { draft, set, clear } = useDraft();
  const [last] = useLast();
  const [, published] = usePublished();
  const [phase, setPhase] = useState<Phase>({ k: "edit" });
  const items = draft.items;
  const empty = !items.length && phase.k !== "success";

  function move(i: number, d: -1 | 1) {
    const next = [...items];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    set({ ...draft, items: next });
  }

  function ask() {
    if (!draft.title.trim()) return setPhase({ k: "edit", why: "Add a title first." });
    if (!items.length) return setPhase({ k: "edit", why: "Pin at least one finding first." });
    setPhase({ k: "confirm" });
  }

  async function publish() {
    setPhase({ k: "loading" });
    try {
      const r = await fetch("/api/cases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: draft.title, items: items.map((i) => ({ finding: i.finding, note: i.note, ownLabel: i.ownLabel })), previousId: draft.previousId }),
      });
      const body = await r.json();
      if (!r.ok) throw new ClientApiError(body, r.status);
      clear();
      published(body.data.id);
      setPhase({ k: "success", id: body.data.id, fingerprint: body.data.fingerprint, capturedAt: body.data.capturedAt });
    } catch (e) {
      const b = e instanceof ClientApiError ? e.body : null;
      if (b?.code === "bad_proof") setPhase({ k: "failed", findingId: b.findingId ?? null, message: b.message });
      else setPhase({ k: "storage", message: b?.message ?? "The network didn’t answer. Your draft is kept; try again." });
    }
  }

  const failedItem = phase.k === "failed" ? items.find((i) => i.finding.id === phase.findingId) : null;
  const state = empty ? "empty" : phase.k === "success" ? "success" : phase.k === "loading" ? "loading" : phase.k === "failed" || phase.k === "storage" ? "error" : phase.k === "confirm" ? "confirm" : "default";

  return (
    <section className="sc sc5" data-screen="SC5" data-current-state={state} aria-labelledby="t5">
      <div className="content">
        <header className="dhead">
          <h2 id="t5">Your case</h2>
          <p>Saved in this browser until you publish.</p>
        </header>
        {!empty && phase.k !== "success" ? (
          <div className="dform">
            <label className="title" htmlFor="ctitle">Title</label>
            <input id="ctitle" type="text" placeholder={`Who is trading ${last?.symbol || "this token"}?`} maxLength={90} value={draft.title} onChange={(e) => set({ ...draft, title: e.target.value })} />
            {draft.previousId ? <p className="why">A new version of <Link href={`/case/${draft.previousId}`}>case {draft.previousId}</Link>. The earlier one stays as it was.</p> : null}
            <ol className="pins">
              {items.map((item, i) => (
                <li key={item.finding.id} className={failedItem?.finding.id === item.finding.id ? "bad" : undefined}>
                  <div className="pi">
                    <p>{findingText(item.finding, "plain").head}</p>
                    <div className="pact">
                      <button type="button" disabled={i === 0} onClick={() => move(i, -1)}>Move up</button>
                      <button type="button" disabled={i === items.length - 1} onClick={() => move(i, 1)}>Move down</button>
                      <button type="button" onClick={() => set({ ...draft, items: items.filter((x) => x.finding.id !== item.finding.id) })}>Remove</button>
                    </div>
                  </div>
                  <p className="why">
                    {item.finding.subject.symbol ? `${item.finding.subject.symbol} · ` : ""}captured {utcDateTime(item.finding.capturedAt)}
                    {item.ownLabel ? ` · your label “${item.ownLabel}”` : ""}
                  </p>
                  <label className="own">
                    Author’s note
                    <input type="text" maxLength={1000} placeholder="What a reader should notice" value={item.note} onChange={(e) => set({ ...draft, items: items.map((x) => (x.finding.id === item.finding.id ? { ...x, note: e.target.value } : x)) })} />
                  </label>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        <div className="dside onfield">
          {state === "empty" ? (
            <div>
              <h3>Pin something from a token or graph</h3>
              <p>Findings and graph views can be pinned.</p>
              {last?.mint ? <Link className="btn main" href={`/token/${last.mint}`}>Open {last.symbol || "the token"}</Link> : null}{" "}
              <Link className="btn" href="/case/home">See a finished case</Link>
            </div>
          ) : null}
          {state === "default" ? (
            <div>
              <p>Readers see each finding with its evidence, and your notes marked “Author’s note”.</p>
              <button type="button" className="btn main" onClick={ask}>Publish</button>
              <p className="why" role="status">{phase.k === "edit" ? phase.why ?? "" : ""}</p>
            </div>
          ) : null}
          {state === "confirm" ? (
            <div>
              <h3>Publish this case?</h3>
              <p>Anyone with the link can read it. A published case can’t be edited; changes make a new version.</p>
              <button type="button" className="btn main" onClick={publish}>Publish the case</button>{" "}
              <button type="button" className="btn" onClick={() => setPhase({ k: "edit" })}>Keep editing</button>
            </div>
          ) : null}
          {state === "loading" ? (
            <div>
              <p role="status">Freezing the case…</p>
              <span className="bar"><i /></span>
              <button type="button" className="btn main" disabled>Publishing…</button>
            </div>
          ) : null}
          {phase.k === "success" ? (
            <div className="done">
              <h3>Published</h3>
              <p className="linkrow">
                <code>/case/{phase.id}</code>
                <CopyButton text={() => `${location.origin}/case/${phase.id}`} />
              </p>
              <Fingerprint hash={phase.fingerprint} />
              <p>Captured {utcDateTime(phase.capturedAt)}. Any change would give a different fingerprint.</p>
              <Link className="btn main" href={`/case/${phase.id}`}>Open it as a reader</Link>
              <button type="button" className="btn" onClick={() => setPhase({ k: "edit" })}>Start a new case</button>
            </div>
          ) : null}
          {phase.k === "failed" ? (
            <div className="bad">
              <h3>One finding didn’t pass its check</h3>
              <p>{failedItem ? `“${findingText(failedItem.finding, "plain").head}” ` : ""}no longer matches its signature. Nothing was published.</p>
              {failedItem ? <Link className="btn" href={refreshHref(failedItem.finding)}>Refresh that finding</Link> : null}{" "}
              <button type="button" className="btn" onClick={() => setPhase({ k: "edit" })}>Back to the draft</button>
            </div>
          ) : null}
          {phase.k === "storage" ? (
            <div className="bad">
              <h3>The case wasn’t published</h3>
              <p>{phase.message}</p>
              <button type="button" className="btn" onClick={publish}>Try again</button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function refreshHref(f: { kind: string; subject: { address: string } }): string {
  const base = `/token/${f.subject.address}`;
  if (f.kind === "graph_view") return `${base}/flows`;
  if (f.kind === "seller_trail") return `${base}/flows?view=trail`;
  if (f.kind === "looping" || f.kind === "together") return `${base}/patterns`;
  return base;
}
