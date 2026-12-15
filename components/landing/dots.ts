import { along, bow, dyeField, type Point } from "@/components/graph/dye";
import { pct, short } from "@/lib/format";
import type { Scene } from "@/lib/landing";

/**
 * The landing page's drawing: one canvas holds the case's 300 trades, and scrolling rearranges the same dots.
 * 0 the number, 1 the wallets, 2 the transfers, 3 the sample, 4 one transaction.
 */

interface Dot {
  /** Index into the scene's counts. */
  wallet: number;
  solid: boolean;
  /** When this dot leaves, so they go one by one. */
  lag: number;
  /** Place in the number and the column: solid dots first. */
  seq: number;
}
interface Place extends Point {
  r: number;
}

export interface Forms {
  W: number;
  H: number;
  small: boolean;
  places: Place[][];
  /** The graph's nodes, in page pixels. */
  nodes: Point[];
  streams: HTMLCanvasElement;
  wallets: Point[];
  pitch: number;
  sample: { shares: number[]; own: number; x0: number; y1: number; h: number; col: number; ownWidth: number };
}

export interface Palette {
  field: string;
  ink: string;
  dot: string;
  onDot: string;
  display: string;
  text: string;
}

export const STEPS = 5;
const PHONE = 760;
const TURN = 2.39996;

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One dot per trade. The first belongs to the busiest wallet: it is the one that grows at the end. */
export function makeDots(scene: Scene): Dot[] {
  const r = seeded(77);
  const dots = scene.counts.flatMap((n, wallet) => Array.from({ length: n }, () => ({ wallet, solid: wallet < scene.top, lag: r() * 0.34, seq: 0, order: r() })));
  [...dots].sort((a, b) => Number(b.solid) - Number(a.solid) || a.order - b.order).forEach((d, i) => (d.seq = i));
  return dots;
}

/** Sizes a canvas to its box and returns a context in page pixels. */
export function fit(canvas: HTMLCanvasElement): { c: CanvasRenderingContext2D; w: number; h: number } | null {
  const r = canvas.getBoundingClientRect();
  const w = Math.round(r.width);
  const h = Math.round(r.height);
  if (!w || !h) return null;
  const d = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== w * d || canvas.height !== h * d) {
    canvas.width = w * d;
    canvas.height = h * d;
  }
  const c = canvas.getContext("2d")!;
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

interface Cell extends Point {
  /** How many of the five sample points fall inside the numeral. */
  inside: number;
  col: number;
  row: number;
}

/** Exactly `count` grid points inside the drawn number, on the grid whose outline leaves the fewest dots hanging loose. */
function numeral(text: string, count: number, W: number, H: number, box: { x: number; y: number; w: number; h: number }, font: string): { pitch: number; cells: Cell[] } {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.font = `900 100px ${font}`;
  if ("fontStretch" in c) c.fontStretch = "ultra-expanded";
  const ascent = c.measureText(text).actualBoundingBoxAscent || 72;
  c.font = `900 ${(100 * box.h) / ascent}px ${font}`;
  const m = c.measureText(text);
  const left = m.actualBoundingBoxLeft;
  const sx = box.w / (left + m.actualBoundingBoxRight);
  c.setTransform(sx, 0, 0, 1, box.x + left * sx, box.y + box.h);
  c.fillText(text, 0, 0);
  const pixels = c.getImageData(0, 0, W, H).data;

  const inkAt = (x: number, y: number) => x > 0 && y > 0 && x < W && y < H && pixels[(Math.round(y) * W + Math.round(x)) * 4 + 3] > 120;
  const grid = (p: number, ox: number, oy: number) => {
    const out: Cell[] = [];
    for (let row = 0, y = box.y + oy; y < box.y + box.h + p; y += p, row++)
      for (let col = 0, x = box.x + ox; x < box.x + box.w; x += p, col++) {
        const inside = [[0, 0], [-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]].filter(([dx, dy]) => inkAt(x + dx * p, y + dy * p)).length;
        if (inside >= 3) out.push({ x, y, inside, col, row });
      }
    return out;
  };
  const key = (col: number, row: number) => (col + 5) * 1000 + row + 5;
  const taken = (cells: Cell[]) => new Set(cells.map((q) => key(q.col, q.row)));
  const near = (q: Cell, s: Set<number>) => Number(s.has(key(q.col - 1, q.row))) + Number(s.has(key(q.col + 1, q.row))) + Number(s.has(key(q.col, q.row - 1))) + Number(s.has(key(q.col, q.row + 1)));
  const loose = (cells: Cell[]) => {
    const s = taken(cells);
    return cells.reduce((sum, q) => {
      const row = 1 + [-2, -1, 1, 2].filter((d) => s.has(key(q.col + d, q.row))).length;
      return sum + (near(q, s) < 2 ? 4 : 0) + (row < 3 ? 2 : 0);
    }, 0);
  };

  let best: { pitch: number; cells: Cell[]; score: number } | null = null;
  let seen = 0;
  for (let p = box.h / 5; p > 4 && seen < 14; p -= 0.5) {
    let hit = false;
    for (const oy of [0.3, 0.45, 0.55, 0.7])
      for (const ox of [0.35, 0.55, 0.75]) {
        const cells = grid(p, p * ox, p * oy);
        if (cells.length < count || cells.length > count * 1.06) continue;
        hit = true;
        while (cells.length > count) {
          const s = taken(cells);
          let worst = 0;
          let low = Infinity;
          cells.forEach((q, i) => {
            const v = near(q, s) * 10 + q.inside;
            if (v < low) [low, worst] = [v, i];
          });
          cells.splice(worst, 1);
        }
        const score = loose(cells);
        if (!best || score < best.score) best = { pitch: p, cells, score };
      }
    if (hit) seen++;
    else if (best) break;
  }
  if (!best) return { pitch: 10, cells: [] };
  // The grid rarely ends at the box's edges: center the dots between the margins.
  const xs = best.cells.map((q) => q.x);
  const shift = box.x + box.w / 2 - (Math.min(...xs) + Math.max(...xs)) / 2;
  return { pitch: best.pitch, cells: best.cells.map((q) => ({ ...q, x: q.x + shift })) };
}

/** Where the big wallets gather, as shares of the stage; the rest share a band under them. */
const BIG = {
  wide: [[0.5, 0.3], [0.69, 0.25], [0.86, 0.36], [0.58, 0.66], [0.77, 0.66]],
  small: [[0.28, 0.15], [0.72, 0.17], [0.17, 0.34], [0.52, 0.35], [0.84, 0.34]],
};

/** All five arrangements for this window, and the transfers poured once into a picture so scrolling stays smooth. */
export function makeForms(canvas: HTMLCanvasElement, scene: Scene, dots: Dot[], font: string): Forms | null {
  const r = canvas.getBoundingClientRect();
  const W = Math.round(r.width);
  const H = Math.round(r.height);
  if (!W || !H) return null;
  const small = W < PHONE;

  // 0: the number. The solid dots fill it from the left, so the hollow ones end it.
  const box = small ? { x: 16, y: 92, w: W - 32, h: H * 0.3 } : { x: 40, y: 96, w: W - 80, h: Math.min(H * 0.56, W * 0.34) };
  const num = numeral(String(dots.length), dots.length, W, H, box, font);
  const cells = [...num.cells].sort((a, b) => a.x - b.x || a.y - b.y);
  const number = dots.map((d) => ({ x: cells[d.seq]?.x ?? W / 2, y: cells[d.seq]?.y ?? H / 2, r: num.pitch * 0.43 }));

  // 1: gathered by wallet.
  const pitch = small ? 8.5 : Math.min(15.5, W / 92);
  const band = small ? { x: 0.05, y: 0.455, w: 0.9, h: 0.13 } : { x: 0.41, y: 0.835, w: 0.535, h: 0.125 };
  const rest = Math.max(1, scene.counts.length - scene.top);
  const cols = Math.max(1, Math.ceil(Math.sqrt((rest * band.w * W) / (band.h * H))));
  const rows = Math.ceil(rest / cols);
  const cell = Math.min((band.w * W) / cols, (band.h * H) / rows);
  // The largest of the others still fits its place.
  const restPitch = Math.min(pitch * 0.42, (cell * 0.48) / Math.sqrt(Math.max(1, scene.counts[scene.top] ?? 1)));
  const wallets = scene.counts.map((_, w) => {
    if (w < scene.top) {
      const [x, y] = BIG[small ? "small" : "wide"][w % 5];
      return { x: x * W, y: y * H };
    }
    const q = w - scene.top;
    return { x: band.x * W + ((q % cols) + 0.5) * ((band.w * W) / cols), y: band.y * H + (Math.floor(q / cols) + 0.5) * ((band.h * H) / rows) };
  });
  const turn = counter();
  const gathered = dots.map((d) => {
    const i = turn(d.wallet);
    const R = (d.solid ? pitch * 0.571 : restPitch) * Math.sqrt(i - 0.5);
    return { x: wallets[d.wallet].x + Math.cos(i * TURN) * R, y: wallets[d.wallet].y + Math.sin(i * TURN) * R, r: d.solid ? pitch * 0.39 : clamp(restPitch * 0.76, 1.6, pitch * 0.32) };
  });

  // 2: the graph. Wallets outside it thin out to the margin.
  const g = small ? { x0: W * 0.1, x1: W * 0.9, y0: H * 0.1, y1: H * 0.56 } : { x0: W * 0.42, x1: W * 0.94, y0: H * 0.13, y1: H * 0.84 };
  const nodes = scene.graph.nodes.map((n) => ({ x: g.x0 + n.x * (g.x1 - g.x0), y: g.y0 + n.y * (g.y1 - g.y0) }));
  const home = new Map(scene.graph.nodes.flatMap((n, i) => (n.wallet === null ? [] : [[n.wallet, nodes[i]] as const])));
  const pool = pitch * 0.74;
  const turn2 = counter();
  const followed = dots.map((d) => {
    const i = turn2(d.wallet);
    const at = home.get(d.wallet);
    if (!at) return { x: g.x0 + (((d.wallet * 37) % 100) / 100) * (g.x1 - g.x0), y: H * (small ? 0.6 : 0.955) + (i % 3) * 5, r: pool * 0.2 };
    const R = pool * 0.56 * Math.sqrt(i - 0.5);
    return { x: at.x + Math.cos(i * TURN) * R, y: at.y + Math.sin(i * TURN) * R, r: pool * 0.39 };
  });

  // 3: one filled column among the sampled tokens.
  const shares = [...scene.sample, scene.share].sort((a, b) => a - b);
  const own = shares.indexOf(scene.share);
  const col = (small ? W - 32 : W * 0.58) / shares.length;
  const x0 = small ? 16 : W * 0.385;
  const y1 = H * (small ? 0.6 : 0.86);
  const h = H * (small ? 0.46 : 0.66);
  const ownWidth = col * (small ? 4 : 5);
  const across = small ? 5 : 6;
  const down = h / Math.ceil(dots.length / across);
  const sampled = dots.map((d) => ({
    x: x0 + own * col + col / 2 - ownWidth / 2 + ((d.seq % across) + 0.5) * (ownWidth / across),
    y: y1 - (Math.floor(d.seq / across) + 0.5) * down,
    r: Math.min(ownWidth / across, down) * 0.42,
  }));

  // 4: one dot stays and grows; the others leave past the edges.
  const center = { x: W * (small ? 0.5 : 0.7), y: H * (small ? 0.36 : 0.48) };
  const one = dots.map((_, i) =>
    i === 0 ? { ...center, r: Math.min(W, H) * (small ? 0.3 : 0.34) } : { x: sampled[i].x + (sampled[i].x - W * 0.7) * 1.6, y: sampled[i].y + (sampled[i].y - H * 0.48) * 2.4, r: 0 },
  );

  return {
    W,
    H,
    small,
    places: [number, gathered, followed, sampled, one],
    nodes,
    streams: pour(scene, nodes, W, H, small),
    wallets,
    pitch,
    sample: { shares, own, x0, y1, h, col, ownWidth },
  };
}

/** Counts 1, 2, 3… separately for each key. */
function counter() {
  const n = new Map<number, number>();
  return (k: number) => {
    const v = (n.get(k) ?? 0) + 1;
    n.set(k, v);
    return v;
  };
}

const streamWidth = (e: Scene["graph"]["edges"][number], small: boolean) => ((e.sol ? 9 : 7) + 15 * e.size) * (small ? 0.5 : 1);

/** The transfers as streams that swell into the wallet they reach; SOL is broken. */
function pour(scene: Scene, nodes: Point[], W: number, H: number, small: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  dyeField(canvas, Math.min(0.5, 760 / W), true)(
    W,
    H,
    (a, channel) => {
      for (const e of scene.graph.edges) {
        if ((channel === "sol") !== e.sol) continue;
        const A = nodes[e.from];
        const B = nodes[e.to];
        const q = bow(A, B);
        const w = streamWidth(e, small);
        const pieces = e.sol ? Math.max(4, Math.round(Math.hypot(B.x - A.x, B.y - A.y) / 34)) : 1;
        a.globalAlpha = e.sol ? 1 : 0.75 + 0.25 * e.size;
        for (let n = 0; n < pieces; n++) {
          const u0 = n / pieces;
          const u1 = e.sol ? u0 + 0.5 / pieces : 1;
          const points = e.sol ? 3 : 26;
          const left: [number, number][] = [];
          const right: [number, number][] = [];
          for (let m = 0; m <= points; m++) {
            const u = u0 + ((u1 - u0) * m) / points;
            const p = along(A, q, B, 0.06 + 0.86 * u);
            const p1 = along(A, q, B, 0.07 + 0.86 * u);
            const d = Math.hypot(p1.x - p.x, p1.y - p.y) || 1;
            const half = (w * (0.35 + 0.65 * u)) / 2;
            const nx = (-(p1.y - p.y) / d) * half;
            const ny = ((p1.x - p.x) / d) * half;
            left.push([p.x + nx, p.y + ny]);
            right.unshift([p.x - nx, p.y - ny]);
          }
          a.beginPath();
          [...left, ...right].forEach(([x, y], k) => (k ? a.lineTo(x, y) : a.moveTo(x, y)));
          a.fill();
        }
      }
      if (channel === "sol") return;
      // Only the named wallets have dots to gather here; the rest get a small pool.
      scene.graph.nodes.forEach((n, i) => {
        if (n.program || n.wallet !== null) return;
        a.globalAlpha = 0.7;
        a.beginPath();
        a.arc(nodes[i].x, nodes[i].y, small ? 7 : 13, 0, 2 * Math.PI);
        a.fill();
      });
    },
    small ? 3 : 5,
  );
  return canvas;
}

/** Draws the stage at scroll position `v`: whole numbers are the steps, the last 0.6 is the dot growing into the next section. */
export function drawStage(canvas: HTMLCanvasElement, f: Forms, scene: Scene, dots: Dot[], v: number, p: Palette) {
  const area = fit(canvas);
  if (!area) return;
  const { c } = area;
  const i = Math.min(STEPS - 1, Math.floor(v));
  const part = v - i;
  const last = i === STEPS - 1;
  const travel = last ? 0 : smooth(0.52, 1, part);
  const from = f.places[i];
  const to = f.places[Math.min(STEPS - 1, i + 1)];
  const grow = last ? smooth(0.45, 1, part) : 0;
  const shown = (n: number) => (i === n ? 1 - smooth(0.5, 0.72, part) : i === n - 1 ? smooth(0.86, 1, part) : 0);

  const byWallet = shown(1);
  const graph = shown(2);
  const sample = shown(3);
  if (graph > 0) drawStreams(c, f, scene, graph, p);
  if (sample > 0) drawSample(c, f, scene, sample, p);
  if (byWallet > 0 && !f.small) {
    c.globalAlpha = byWallet;
    c.fillStyle = p.ink;
    c.font = `900 26px ${p.display}`;
    c.textAlign = "center";
    scene.counts.slice(0, scene.top).forEach((n, w) => c.fillText(String(n), f.wallets[w].x, f.wallets[w].y + f.pitch * 0.58 * Math.sqrt(n) + 38));
  }

  c.globalAlpha = 1;
  c.fillStyle = p.dot;
  dots.forEach((d, k) => {
    const a = from[k];
    const b = to[k];
    const t = smooth(d.lag, d.lag + 0.66, travel);
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    let r = a.r + (b.r - a.r) * t;
    if (last) {
      if (k) return;
      r = a.r + grow * Math.hypot(f.W, f.H);
    }
    if (r < 0.8) return;
    drawDot(c, x, y, r, d.solid, p);
  });
  if (graph > 0 && !f.small) drawNames(c, f, scene, graph, p);
}

function drawDot(c: CanvasRenderingContext2D, x: number, y: number, r: number, solid: boolean, p: Palette) {
  c.beginPath();
  if (solid) {
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
    return;
  }
  const w = Math.max(1, r * 0.24);
  c.strokeStyle = p.ink;
  c.lineWidth = w;
  c.arc(x, y, Math.max(0.5, r - w / 2), 0, 2 * Math.PI);
  c.stroke();
}

/** The poured transfers, with an arrowhead on each for its direction. */
function drawStreams(c: CanvasRenderingContext2D, f: Forms, scene: Scene, alpha: number, p: Palette) {
  c.globalAlpha = alpha;
  c.drawImage(f.streams, 0, 0, f.W, f.H);
  c.lineCap = c.lineJoin = "round";
  c.lineWidth = f.small ? 1.4 : 2;
  const z = f.small ? 3.4 : 6;
  for (const e of scene.graph.edges) {
    const a = f.nodes[e.from];
    const b = f.nodes[e.to];
    const q = bow(a, b);
    const at = along(a, q, b, 0.62);
    const next = along(a, q, b, 0.66);
    const turn = Math.atan2(next.y - at.y, next.x - at.x);
    // On a stream wide enough to hold it, the arrow is dark against the dye; otherwise it is white on the field.
    c.strokeStyle = streamWidth(e, f.small) >= 11 ? p.onDot : p.ink;
    c.beginPath();
    c.moveTo(at.x + Math.cos(turn + 2.4) * z, at.y + Math.sin(turn + 2.4) * z);
    c.lineTo(at.x + Math.cos(turn) * z * 0.5, at.y + Math.sin(turn) * z * 0.5);
    c.lineTo(at.x + Math.cos(turn - 2.4) * z, at.y + Math.sin(turn - 2.4) * z);
    c.stroke();
  }
}

/** The sampled tokens as columns, each filled to its top wallets' share; this token's column is the dots. */
function drawSample(c: CanvasRenderingContext2D, f: Forms, scene: Scene, alpha: number, p: Palette) {
  const { shares, own, x0, y1, h, col, ownWidth } = f.sample;
  c.fillStyle = p.ink;
  shares.forEach((s, k) => {
    if (k === own) return;
    const shift = f.small ? 0 : (k < own ? -1 : 1) * (ownWidth / 2 - col / 2);
    const x = x0 + k * col + shift + col * 0.2;
    c.globalAlpha = alpha * 0.16;
    c.fillRect(x, y1 - h, col * 0.6, h * (1 - s / 100));
    c.globalAlpha = alpha;
    c.fillRect(x, y1 - (h * s) / 100, col * 0.6, (h * s) / 100);
  });
  c.font = `800 15px ${p.text}`;
  c.textAlign = "center";
  c.fillText(`${scene.symbol}, ${pct(scene.share)}`, clamp(x0 + own * col + col / 2, 60, f.W - 64), y1 + 24);
}

/** Program accounts as squares, and a name for each labeled account and each of the top wallets. */
function drawNames(c: CanvasRenderingContext2D, f: Forms, scene: Scene, alpha: number, p: Palette) {
  c.globalAlpha = alpha;
  c.font = `600 13px ${p.text}`;
  c.textAlign = "center";
  scene.graph.nodes.forEach((n, i) => {
    const at = f.nodes[i];
    if (n.program) {
      c.fillStyle = p.field;
      c.strokeStyle = p.ink;
      c.lineWidth = 2;
      c.fillRect(at.x - 8, at.y - 8, 16, 16);
      c.strokeRect(at.x - 8, at.y - 8, 16, 16);
    }
    const top = n.wallet !== null && n.wallet < scene.top;
    if (!n.label && !top) return;
    const y = at.y + (n.wallet === null ? 32 : f.pitch * 0.42 * Math.sqrt(scene.counts[n.wallet]) + 24);
    const text = n.label ?? short(n.address);
    const w = c.measureText(text).width + 16;
    c.fillStyle = p.ink;
    c.beginPath();
    c.roundRect(at.x - w / 2, y - 14, w, 21, 10.5);
    c.fill();
    c.fillStyle = p.field;
    c.fillText(text, at.x, y + 1);
  });
}

/** The footer: the same trades, laid out and done. */
export function drawRest(canvas: HTMLCanvasElement, dots: Dot[], p: Palette) {
  const area = fit(canvas);
  if (!area) return;
  const n = area.w < PHONE ? 20 : 50;
  const pitch = area.w / n;
  area.c.fillStyle = p.dot;
  const solid = dots.filter((d) => d.solid).length;
  for (let i = 0; i < dots.length; i++) drawDot(area.c, ((i % n) + 0.5) * pitch, (Math.floor(i / n) + 0.5) * pitch, pitch * 0.41, i < solid, p);
}
