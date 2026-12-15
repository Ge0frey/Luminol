"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type MutableRefObject } from "react";
import type { ForceGraphMethods, ForceGraphProps, LinkObject, NodeObject } from "react-force-graph-2d";
import { useMedia } from "@/lib/client/usePart";
import { amount, short, usd, utcDateTime } from "@/lib/format";
import type { Edge, GraphNode } from "@/lib/types";
import { Sig } from "../Sig";
import { along, bow, dyeField, type Point } from "./dye";

type GNode = NodeObject<{ id: string; node: GraphNode }>;
type GLink = LinkObject<{ id: string; node: GraphNode }, { id: string; edge: Edge }>;
type FG = ComponentType<ForceGraphProps<GNode, GLink> & { ref?: MutableRefObject<ForceGraphMethods<GNode, GLink> | undefined> }>;

export interface Pad {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const EMPTY = { nodes: [] as GNode[], links: [] as GLink[] };
/** One shared empty list: a fresh `[]` on each render would rebuild the graph data and rerun the layout every time. */
const NONE: string[] = [];
/** The whole pour, and how much of it a single stream takes to fill. */
const POUR_MS = 1800;
const STREAM_MS = POUR_MS * 0.4;
const edgeId = (e: Edge) => `${e.from}>${e.to}>${e.token}`;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TYPE_WORD: Record<string, string> = { program: "Program account", busy: "Busy address", developer: "Token developer", wallet: "Wallet" };

const tokens = new Map<string, string>();
/** A design token's value, read once from the page. */
function token(name: string): string {
  if (!tokens.has(name)) tokens.set(name, getComputedStyle(document.body).getPropertyValue(name).trim());
  return tokens.get(name)!;
}

/**
 * Pushes apart nodes closer than `min` (in layout units), so no node's button covers another's centre.
 * Mutates the shared node objects, which the library also draws from.
 */
function spread(ns: GNode[], min: number) {
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (let i = 0; i < ns.length; i++)
      for (let j = i + 1; j < ns.length; j++) {
        const a = ns[i];
        const b = ns[j];
        let dx = (b.x ?? 0) - (a.x ?? 0);
        let dy = (b.y ?? 0) - (a.y ?? 0);
        let d = Math.hypot(dx, dy);
        if (d >= min) continue;
        if (d < 1e-6) [dx, dy, d] = [Math.cos(i + j), Math.sin(i + j), 1];
        const push = ((min - d) / d) * 0.5;
        a.x = (a.x ?? 0) - dx * push;
        a.y = (a.y ?? 0) - dy * push;
        b.x = (b.x ?? 0) + dx * push;
        b.y = (b.y ?? 0) + dy * push;
        moved = true;
      }
    if (!moved) return;
  }
}

/** The word a node's label leads with: its public label, or what kind of account it is. */
function word(n: GraphNode): string | null {
  return n.label ? n.label : n.type !== "wallet" ? TYPE_WORD[n.type] : null;
}

/** Swaps a settled layout's axes in place; the library draws from the same node objects. */
function turn(ns: GNode[]) {
  for (const n of ns) [n.x, n.y] = [n.y, n.x];
}

const PHONE = 620;
/** The room pools and labels need at the edges when panels stack around the graph instead of floating over it. */
export const STACKED_PAD: Pad = { top: 44, right: 46, bottom: 64, left: 46 };
/** The part of the box no panel covers. */
function freeWater(size: { w: number; h: number }, pad: Pad) {
  return { left: pad.left, top: pad.top, w: Math.max(80, size.w - pad.left - pad.right), h: Math.max(80, size.h - pad.top - pad.bottom) };
}
function bounds(ps: Iterable<{ x?: number; y?: number }>) {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of ps) {
    x0 = Math.min(x0, p.x ?? 0);
    x1 = Math.max(x1, p.x ?? 0);
    y0 = Math.min(y0, p.y ?? 0);
    y1 = Math.max(y1, p.y ?? 0);
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}
/** The scale at which a layout of `w` by `h` fills the free water, at most 3. */
const fitScale = (free: { w: number; h: number }, w: number, h: number) => Math.min(3, free.w / w, free.h / h);

/** When each stream starts to pour, by graph: a stream pours once, not on every revisit within the session. */
const pours = new Map<string, Map<string, number>>();
/** One node object per address and graph, so a new transfer moves the layout a little instead of starting it over. */
const held = new Map<string, Map<string, GNode>>();
/** Graphs whose streams have been laid out once, so a later turn would be seen as a jump. */
const laid = new Set<string>();
function nodeObject(graph: string, id: string, node: GraphNode): GNode {
  let m = held.get(graph);
  if (!m) held.set(graph, (m = new Map()));
  const o = m.get(id) ?? { id, node };
  o.node = node;
  m.set(id, o);
  return o;
}

/**
 * F4: wallets as pools of dye and transfers as streams. The force layout comes from react-force-graph-2d;
 * the streams are merged into one dye field under its canvas; nodes are buttons above it.
 */
export function FlowGraph({
  nodes,
  edges,
  seeds = NONE,
  focus = NONE,
  unread,
  selected,
  onSelect,
  symbol,
  pad,
  label,
  pourKey,
}: {
  nodes: Map<string, GraphNode>;
  edges: Edge[];
  /** Always drawn, even before their transfers arrive. */
  seeds?: string[];
  /** Kept at full strength when nothing is selected (a case's headline wallets). */
  focus?: string[];
  /** Wallets whose transfers couldn't be read: marked on the graph, so a gap doesn't look like "no transfers". */
  unread?: ReadonlyMap<string, string>;
  selected: string | null;
  onSelect: (address: string) => void;
  symbol: string;
  /** The free water: room the floating panels take on each side. */
  pad: Pad;
  label: string;
  pourKey: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dyeCanvas = useRef<HTMLCanvasElement>(null);
  const fg = useRef<ForceGraphMethods<GNode, GLink> | undefined>(undefined);
  const [Graph, setGraph] = useState<FG | null>(null);
  const [armed, setArmed] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [layout, setLayout] = useState<Map<string, Point>>(new Map());
  const [edgeSel, setEdgeSel] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const small = size.w > 0 && size.w < PHONE;

  // The graph library touches `window` when it loads, so it loads in the browser only.
  useEffect(() => {
    let live = true;
    import("react-force-graph-2d").then((m) => live && setGraph(() => m.default as unknown as FG));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setSize({ w: Math.round(entry.contentRect.width), h: Math.round(entry.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Forces are set before the first data goes in: repulsion, springy transfers, and a weak pull to the
  // middle so a wallet with no transfers yet stays near the others. The graph mounts only once the box
  // has a size, so this runs again when it does.
  const mounted = !!Graph && size.w > 0;
  useEffect(() => {
    const g = fg.current;
    if (!Graph || !g || armed) return;
    const charge = g.d3Force("charge") as unknown as { strength: (s: number) => { distanceMax: (d: number) => void } } | undefined;
    charge?.strength(-140).distanceMax(420);
    const link = g.d3Force("link") as unknown as { distance: (d: number) => void } | undefined;
    link?.distance(70);
    let held: GNode[] = [];
    const pull = Object.assign(
      (alpha: number) => {
        for (const n of held) {
          n.vx = (n.vx ?? 0) - (n.x ?? 0) * 0.05 * alpha;
          n.vy = (n.vy ?? 0) - (n.y ?? 0) * 0.05 * alpha;
        }
      },
      { initialize: (ns: GNode[]) => void (held = ns) },
    );
    g.d3Force("pull", pull);
    const id = requestAnimationFrame(() => setArmed(true));
    return () => cancelAnimationFrame(id);
  }, [Graph, armed, mounted]);

  const data = useMemo(() => {
    const ids = new Set<string>(seeds);
    for (const e of edges) ids.add(e.from).add(e.to);
    const ns = [...ids].map((id) => {
      const node = nodes.get(id) ?? { address: id, type: "wallet" as const, label: null, labelSource: null, trades: 0, seed: seeds.includes(id) };
      return nodeObject(pourKey, id, node);
    });
    return { nodes: ns, links: edges.map((e): GLink => ({ id: edgeId(e), source: e.from, target: e.to, edge: e })) };
  }, [nodes, edges, seeds, pourKey]);

  const settle = useCallback(() => {
    if (size.w && size.h && data.nodes.length > 1) {
      const free = freeWater(size, pad);
      let b = bounds(data.nodes);
      // A layout that would fill the block better on its side is turned (a wide one on a phone). Once streams are
      // on screen that is a jump, so it takes a much better fit.
      const gain = fitScale(free, b.h, b.w) / fitScale(free, b.w, b.h);
      if (gain > (laid.has(pourKey) ? 1.5 : 1.05)) {
        turn(data.nodes);
        b = bounds(data.nodes);
      }
      if (data.links.length) laid.add(pourKey);
      // At the scale the fit will use, keep every two nodes at least 34 px apart.
      spread(data.nodes, 34 / fitScale(free, b.w, b.h));
    }
    setLayout(new Map(data.nodes.map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }])));
  }, [data, size, pad, pourKey]);

  // Fit the layout into the free water: the same scale on both axes, centered between the panels.
  const fit = useMemo(() => {
    if (!layout.size || !size.w || !size.h) return null;
    const free = freeWater(size, pad);
    const b = bounds(layout.values());
    return { k: fitScale(free, b.w, b.h), gc: { x: b.cx, y: b.cy }, fc: { x: free.left + free.w / 2, y: free.top + free.h / 2 } };
  }, [layout, size, pad]);

  const screen = useMemo(() => {
    const out = new Map<string, Point>();
    if (!fit) return out;
    for (const [id, p] of layout) out.set(id, { x: fit.fc.x + (p.x - fit.gc.x) * fit.k, y: fit.fc.y + (p.y - fit.gc.y) * fit.k });
    return out;
  }, [layout, fit]);

  // Keep the library's own canvas (chevrons and the click areas of streams) on the same transform.
  useEffect(() => {
    const g = fg.current;
    if (!g || !fit) return;
    g.zoom(fit.k, 0);
    g.centerAt(fit.gc.x + (size.w / 2 - fit.fc.x) / fit.k, fit.gc.y + (size.h / 2 - fit.fc.y) / fit.k, 0);
  }, [fit, size]);

  const shown = useMemo(() => edges.filter((e) => screen.has(e.from) && screen.has(e.to)), [edges, screen]);
  const maxUsd = useMemo(() => Math.max(1, ...edges.map((e) => e.usdNow ?? 0)), [edges]);
  const maxTrades = useMemo(() => Math.max(1, ...data.nodes.map((n) => n.node.trades)), [data]);
  const width = useCallback((e: Edge) => (6 + 20 * Math.sqrt((e.usdNow ?? 0) / maxUsd)) * (small ? 0.7 : 1), [maxUsd, small]);
  const radius = useCallback((n: GraphNode) => (11 + 16 * Math.sqrt(n.trades / maxTrades)) * (small ? 0.7 : 1), [maxTrades, small]);

  // Seeds, named addresses and the selection keep their label; the rest show it on hover and focus.
  // On a phone only named addresses and the selection keep it, so labels don't pile up.
  const keepsLabel = useCallback(
    (n: GNode) => !!n.node.label || n.id === selected || !!unread?.has(n.id) || (!small && (n.node.seed || focus.includes(n.id) || (n.node.type !== "wallet" && n.node.type !== "program"))),
    [selected, small, focus, unread],
  );

  // A kept label that would overlap one of higher rank (the selection, then named addresses, then the busiest)
  // waits for hover or focus instead.
  const crowded = useMemo(() => {
    const rank = (n: GNode) => (n.id === selected ? 3 : n.node.label ? 2 : focus.includes(n.id) ? 1 : 0);
    const boxes: { l: number; t: number; r: number; b: number }[] = [];
    const out = new Set<string>();
    const kept = data.nodes.filter((n) => screen.has(n.id) && keepsLabel(n)).sort((a, b) => rank(b) - rank(a) || b.node.trades - a.node.trades);
    for (const n of kept) {
      const p = screen.get(n.id)!;
      const named = word(n.node);
      const w = 18 + 6.6 * Math.max(11, named?.length ?? 0);
      const top = p.y + Math.max(14, radius(n.node)) + 2;
      const box = { l: p.x - w / 2, t: top, r: p.x + w / 2, b: top + (named ? 34 : 20) };
      if (n.id !== selected && boxes.some((o) => box.l < o.r + 2 && box.r > o.l - 2 && box.t < o.b + 2 && box.b > o.t - 2)) out.add(n.id);
      else boxes.push(box);
    }
    return out;
  }, [data, screen, keepsLabel, selected, focus, radius]);

  /** What stays at full strength: the selected wallet and its streams, a selected stream, or the case's wallets. */
  const hot = useMemo(() => {
    const set = new Set<string>();
    const sel = edgeSel ? edges.find((e) => edgeId(e) === edgeSel) : null;
    if (sel) return set.add(edgeSel!).add(sel.from).add(sel.to);
    if (selected && screen.has(selected)) {
      set.add(selected);
      for (const e of edges) if (e.from === selected || e.to === selected) set.add(edgeId(e)).add(e.from).add(e.to);
      return set;
    }
    const inGraph = focus.filter((a) => screen.has(a));
    if (inGraph.length) {
      for (const a of inGraph) set.add(a);
      for (const e of edges) if (set.has(e.from) && set.has(e.to)) set.add(edgeId(e));
      return set;
    }
    return null;
  }, [edgeSel, selected, focus, edges, screen]);

  // Streams pour in the order the transfers happened. Those that arrive later, while wallets are still being
  // read or after one is expanded, pour as they come and leave the finished ones alone.
  useEffect(() => {
    if (!shown.length) return;
    const starts = pours.get(pourKey) ?? new Map<string, number>();
    pours.set(pourKey, starts);
    const fresh = shown.filter((e) => !starts.has(edgeId(e))).sort((a, b) => (a.firstAt < b.firstAt ? -1 : 1));
    const t0 = performance.now();
    fresh.forEach((e, i) => starts.set(edgeId(e), t0 + (fresh.length > 1 ? i / (fresh.length - 1) : 0) * (POUR_MS - STREAM_MS)));
    const end = Math.max(...starts.values()) + STREAM_MS;
    let raf = 0;
    const step = () => {
      const t = performance.now();
      setClock(t);
      if (t < end) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [shown, pourKey]);
  /** How far a stream has poured, 0 to 1. */
  const progress = useCallback((id: string) => (reduced ? 1 : clamp((clock - (pours.get(pourKey)?.get(id) ?? Infinity)) / STREAM_MS, 0, 1)), [clock, pourKey, reduced]);
  const pouring = shown.some((e) => progress(edgeId(e)) < 1);

  const painter = useRef<{ scale: number; paint: ReturnType<typeof dyeField> } | null>(null);
  useEffect(() => {
    const canvas = dyeCanvas.current;
    if (!canvas || !size.w || !size.h) return;
    const scale = small ? 0.6 : 0.5;
    if (painter.current?.scale !== scale) painter.current = { scale, paint: dyeField(canvas, scale) };
    painter.current.paint(
      size.w,
      size.h,
      (ctx, channel) => {
        for (const e of shown) {
          if ((channel === "sol") !== (e.kind === "sol")) continue;
          const a = screen.get(e.from)!;
          const b = screen.get(e.to)!;
          const q = bow(a, b);
          const on = !hot || hot.has(edgeId(e));
          const pr = progress(edgeId(e));
          if (!pr) continue;
          const lw = width(e);
          ctx.lineWidth = lw;
          // A picked stream runs at full strength. SOL has no pools to feed it, so it starts denser to stay
          // above the ramp's threshold once blurred.
          const floor = e.kind === "sol" ? 0.8 : 0.5;
          ctx.globalAlpha = !on ? 0.34 : hot ? 1 : clamp(floor + ((1 - floor) * (e.usdNow ?? 0)) / maxUsd, floor, 1);
          // SOL is a broken stream, the token an unbroken one, so the two differ without color.
          ctx.setLineDash(e.kind === "sol" ? [lw + 12, lw * 0.7 + 10] : []);
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const p = along(a, q, b, (pr * i) / 24);
            if (i) ctx.lineTo(p.x, p.y);
            else ctx.moveTo(p.x, p.y);
          }
          ctx.stroke();
        }
        ctx.setLineDash([]);
        if (channel === "sol") return;
        for (const n of data.nodes) {
          const p = screen.get(n.id);
          if (!p || n.node.type === "program") continue;
          const on = !hot || hot.has(n.id);
          ctx.globalAlpha = (on ? 1 : 0.5) * (n.node.seed ? 0.95 : 0.8);
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius(n.node), 0, Math.PI * 2);
          ctx.fill();
        }
      },
      small ? 5 : 7,
    );
  }, [size, shown, screen, hot, progress, data, width, radius, maxUsd, small]);

  // The library's canvas: a chevron on each stream for its direction, and each stream's click area.
  const chevron = useCallback(
    (l: GLink, ctx: CanvasRenderingContext2D, scale: number) => {
      if (progress(l.id) < 1) return;
      const e = l.edge;
      if (hot && !hot.has(l.id)) return;
      const a = l.source as GNode;
      const b = l.target as GNode;
      if (a.x === undefined || b.x === undefined) return;
      const A = { x: a.x, y: a.y! };
      const B = { x: b.x, y: b.y! };
      const q = bow(A, B);
      const p = along(A, q, B, 0.56);
      const p2 = along(A, q, B, 0.6);
      const an = Math.atan2(p2.y - p.y, p2.x - p.x);
      const z = (6.5 * (small ? 0.8 : 1)) / scale;
      ctx.lineWidth = 2.2 / scale;
      ctx.lineCap = ctx.lineJoin = "round";
      // Ink on thin streams, white on the strong dye of large ones.
      ctx.strokeStyle = token((e.usdNow ?? 0) > maxUsd * 0.3 ? "--color-raised" : "--color-text");
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(an + 2.4) * z, p.y + Math.sin(an + 2.4) * z);
      ctx.lineTo(p.x + Math.cos(an) * z * 0.5, p.y + Math.sin(an) * z * 0.5);
      ctx.lineTo(p.x + Math.cos(an - 2.4) * z, p.y + Math.sin(an - 2.4) * z);
      ctx.stroke();
    },
    [progress, hot, small, maxUsd],
  );
  const hitArea = useCallback(
    (l: GLink, color: string, ctx: CanvasRenderingContext2D, scale: number) => {
      const a = l.source as GNode;
      const b = l.target as GNode;
      if (a.x === undefined || b.x === undefined) return;
      const A = { x: a.x, y: a.y! };
      const B = { x: b.x, y: b.y! };
      const q = bow(A, B);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(14, width(l.edge)) / scale;
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.quadraticCurveTo(q.x, q.y, B.x, B.y);
      ctx.stroke();
    },
    [width],
  );

  const picked = edgeSel ? edges.find((e) => edgeId(e) === edgeSel) ?? null : null;

  return (
    <div className="graph" role="group" aria-label={label} aria-busy={pouring || (data.nodes.length > 0 && !screen.size)} ref={box}>
      <canvas ref={dyeCanvas} aria-hidden="true" />
      {Graph && size.w ? (
        <div className="fgc" aria-hidden="true">
          <Graph
            ref={fg}
            width={size.w}
            height={size.h}
            graphData={armed ? data : EMPTY}
            backgroundColor="rgba(0,0,0,0)"
            nodeLabel={() => ""}
            linkLabel={() => ""}
            nodeCanvasObjectMode={() => "replace"}
            nodeCanvasObject={() => {}}
            nodePointerAreaPaint={() => {}}
            linkCanvasObjectMode={() => "replace"}
            linkCanvasObject={chevron}
            linkPointerAreaPaint={hitArea}
            onLinkClick={(l) => setEdgeSel((s) => (s === l.id ? null : l.id))}
            onLinkHover={(l) => box.current?.style.setProperty("cursor", l ? "pointer" : "")}
            onBackgroundClick={() => setEdgeSel(null)}
            enableZoomInteraction={false}
            enablePanInteraction={false}
            enableNodeDrag={false}
            warmupTicks={260}
            cooldownTicks={0}
            onEngineStop={settle}
          />
        </div>
      ) : null}
      <div className="nodes">
        {data.nodes.map((n) => {
          const p = screen.get(n.id);
          if (!p) return null;
          const r = radius(n.node);
          const missing = !!unread?.has(n.id);
          const named = missing ? "Couldn’t be read" : word(n.node);
          const quiet = !keepsLabel(n) || crowded.has(n.id);
          return (
            <button
              key={n.id}
              type="button"
              className={`node ${n.node.type}${hot && !hot.has(n.id) ? " dim" : ""}${selected === n.id ? " sel" : ""}${quiet ? " quiet" : ""}${missing ? " unread" : ""}`}
              style={{ left: p.x, top: p.y }}
              aria-pressed={selected === n.id}
              aria-label={`${named ?? TYPE_WORD[n.node.type]} ${short(n.id)}${n.node.label && n.node.type !== "wallet" ? `, ${TYPE_WORD[n.node.type].toLowerCase()}` : ""}`}
              data-address={n.id}
              data-type={n.node.type}
              onClick={() => {
                setEdgeSel(null);
                onSelect(n.id);
              }}
            >
              {n.node.type === "program" ? <i className="prog" /> : <i className="well" style={{ width: Math.max(28, r * 2), height: Math.max(28, r * 2) }} />}
              <span className="lab">
                {named ? <b>{named}</b> : null}
                <span className="ad">{short(n.id)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="readout" aria-live="polite">
        {picked ? (
          <>
            <strong>
              {short(picked.from)} sent {short(picked.to)} {amount(picked.amount)} {picked.kind === "sol" ? "SOL" : picked.symbol || symbol}
              {picked.usdNow !== null ? ` (${usd(picked.usdNow)} now)` : ""}
            </strong>{" "}
            {picked.count} {picked.count === 1 ? "transfer" : "transfers"}, {utcDateTime(picked.firstAt)} to {utcDateTime(picked.lastAt)}. Source: {picked.source === "helius" ? "Helius" : "CoinGecko"}.{" "}
            {picked.signatures.slice(0, 3).map((s) => (
              <Sig key={s} s={s} />
            ))}
          </>
        ) : null}
      </p>
    </div>
  );
}
