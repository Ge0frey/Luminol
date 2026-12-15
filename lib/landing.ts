import type { Case, Edge, Finding, GraphNode } from "@/lib/types";

/** Everything the landing page draws, taken from the finished case: its trades, its graph, the sample and one transaction. */
export interface Scene {
  symbol: string;
  /** Trades per wallet, most first. Their sum is the number of dots. */
  counts: number[];
  /** How many of those wallets are drawn solid, and how many trades they made. */
  top: number;
  topTrades: number;
  trades: number;
  share: number;
  atOrAbove: number;
  sampleSize: number;
  /** The sampled tokens' shares, sorted ascending. */
  sample: number[];
  graph: { nodes: SceneNode[]; edges: SceneEdge[]; removedSwapLegs: number };
  /** How many of the top wallets sent the token to its developer. */
  toDeveloper: number;
  signature: string;
  capturedAt: string;
  /** The concentration finding itself, shown in both wordings. */
  finding: Finding;
}

export interface SceneNode {
  address: string;
  /** Place in the drawing, 0–1 on each axis. */
  x: number;
  y: number;
  program: boolean;
  label: string | null;
  /** Which of `counts` is this wallet's, for the wallets the finding names. */
  wallet: number | null;
}

export interface SceneEdge {
  from: number;
  to: number;
  sol: boolean;
  /** Value against the largest transfer, 0–1. */
  size: number;
}

/** Builds the landing page's scene, or null when the case has no concentration finding with its counts, or no graph. */
export function landingScene(c: Case | null, sample: number[]): Scene | null {
  const findings = c?.items.map((i) => i.finding) ?? [];
  const conc = findings.find((f) => f.kind === "trade_concentration");
  const graph = findings.find((f) => f.kind === "graph_view")?.graph;
  const counts = conc?.values.counts;
  const signature = conc?.trades?.[0]?.signature;
  if (!c || !conc?.baseRate || !graph?.edges.length || !Array.isArray(counts) || !signature) return null;
  const numbers = counts.map(Number);
  const top = Number(conc.values.topWallets);
  const developers = new Set(graph.nodes.filter((n) => n.type === "developer").map((n) => n.address));
  return {
    symbol: conc.subject.symbol ?? "this token",
    counts: numbers,
    top,
    topTrades: Number(conc.values.topTrades),
    trades: Number(conc.values.trades),
    share: Number(conc.values.sharePct),
    atOrAbove: conc.baseRate.atOrAbove,
    sampleSize: conc.baseRate.sampleSize,
    sample,
    graph: { ...sceneGraph(graph.nodes, graph.edges, conc.wallets), removedSwapLegs: graph.removedSwapLegs },
    toDeveloper: new Set(graph.edges.filter((e) => e.kind === "token" && conc.wallets.includes(e.from) && developers.has(e.to)).map((e) => e.from)).size,
    signature,
    capturedAt: c.capturedAt,
    finding: conc,
  };
}

function sceneGraph(nodes: GraphNode[], edges: Edge[], topWallets: string[]) {
  const used = new Set(edges.flatMap((e) => [e.from, e.to]));
  const drawn = nodes.filter((n) => used.has(n.address));
  const at = new Map(drawn.map((n, i) => [n.address, i]));
  const max = Math.max(1, ...edges.map((e) => e.usdNow ?? 0));
  const places = layout(drawn.length, edges.map((e) => [at.get(e.from)!, at.get(e.to)!]));
  // The finding names the top wallets, so only theirs can be told apart in the graph.
  const walletOf = (n: GraphNode): number | null => (topWallets.includes(n.address) ? topWallets.indexOf(n.address) : null);
  return {
    nodes: drawn.map((n, i) => ({ address: n.address, ...places[i], program: n.type === "program", label: n.label ?? (n.type === "developer" ? "Token developer" : null), wallet: walletOf(n) })),
    edges: edges.map((e) => ({ from: at.get(e.from)!, to: at.get(e.to)!, sol: e.kind === "sol", size: Math.sqrt((e.usdNow ?? 0) / max) })),
  };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ROUNDS = 420;

/** A small force layout with a fixed start, so the drawing is the same on every visit. Returns places from 0 to 1. */
export function layout(count: number, links: [number, number][]): { x: number; y: number }[] {
  const P = Array.from({ length: count }, (_, i) => {
    const a = i * 2.39996;
    const r = 0.16 + 0.3 * Math.sqrt(i / count);
    return { x: 0.5 + Math.cos(a) * r * 1.5, y: 0.5 + Math.sin(a) * r, fx: 0, fy: 0 };
  });
  for (let round = 0; round < ROUNDS; round++) {
    const cool = 1 - round / ROUNDS;
    for (const p of P) {
      p.fx = (0.5 - p.x) * 0.04;
      p.fy = (0.5 - p.y) * 0.06;
      for (const q of P) {
        if (p === q) continue;
        const dx = p.x - q.x;
        const dy = (p.y - q.y) * 1.25;
        const f = 0.0026 / (dx * dx + dy * dy + 0.0006);
        p.fx += dx * f;
        p.fy += dy * f;
      }
    }
    for (const [i, j] of links) {
      const a = P[i];
      const b = P[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) + 0.001;
      const f = ((d - 0.27) * 0.05) / d;
      a.fx += dx * f;
      a.fy += dy * f;
      b.fx -= dx * f;
      b.fy -= dy * f;
    }
    for (const p of P) {
      p.x += clamp(p.fx, -0.03, 0.03) * cool * 1.4;
      p.y += clamp(p.fy, -0.03, 0.03) * cool * 1.4;
    }
  }
  // Half by place and half by rank: the drawing fills its box without losing its shape.
  const out = P.map(() => ({ x: 0.5, y: 0.5 }));
  for (const axis of ["x", "y"] as const) {
    const order = P.map((_, i) => i).sort((i, j) => P[i][axis] - P[j][axis]);
    const lo = P[order[0]]?.[axis] ?? 0;
    const span = (P[order[order.length - 1]]?.[axis] ?? 1) - lo || 1;
    order.forEach((i, rank) => {
      const v = (0.5 * (P[i][axis] - lo)) / span + (0.5 * rank) / Math.max(1, order.length - 1);
      out[i][axis] = Math.round(v * 1e4) / 1e4; // the same text on the server and in the browser
    });
  }
  return out;
}
