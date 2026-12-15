/**
 * The dye field: streams and pools are drawn in white on a small offscreen canvas, blurred so that
 * nearby streams merge, then every pixel is colored through a ramp from thin dye to strong dye.
 * Token money and SOL are separate channels with their own ramps. A slight, fixed drift gives the
 * edges their soft, wandering line.
 */

type Rgba = [number, number, number, number];
type Ramp = Uint8ClampedArray;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A 256-step color table from (position, color) stops. */
function ramp(stops: [number, Rgba][]): Ramp {
  const out = new Uint8ClampedArray(1024);
  let k = 0;
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
    const [p0, c0] = stops[k];
    const [p1, c1] = stops[k + 1];
    const t = clamp((v - p0) / (p1 - p0), 0, 1);
    for (let j = 0; j < 4; j++) out[i * 4 + j] = c0[j] + (c1[j] - c0[j]) * t;
  }
  return out;
}

/** The stream ramps on pale screens: the token runs orange → magenta → plum, SOL green-blue → deep blue. */
const TOKEN_RAMP = ramp([[0, [244, 190, 30, 0]], [0.1, [246, 176, 28, 0]], [0.2, [244, 128, 38, 205]], [0.36, [232, 46, 70, 248]], [0.62, [206, 0, 98, 255]], [1, [112, 0, 66, 255]]]);
const SOL_RAMP = ramp([[0, [120, 190, 70, 0]], [0.1, [104, 186, 84, 0]], [0.2, [44, 140, 120, 210]], [0.4, [11, 92, 168, 250]], [1, [8, 44, 112, 255]]]);

/** On the magenta field the token runs amber → yellow-green, and SOL is white. */
const TOKEN_ON_FIELD = ramp([[0, [240, 150, 60, 0]], [0.1, [240, 150, 60, 0]], [0.2, [246, 186, 40, 210]], [0.36, [236, 226, 48, 250]], [1, [226, 246, 84, 255]]]);
const SOL_ON_FIELD = ramp([[0, [255, 255, 255, 0]], [0.1, [255, 255, 255, 0]], [0.22, [255, 236, 244, 220]], [1, [255, 255, 255, 255]]]);

/** A seeded random source, so the drift is the same on every visit. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const drifts = new Map<string, Float32Array>();
/** Smooth two-channel noise, one value pair per pixel, cached by size. */
function drift(w: number, h: number): Float32Array {
  const key = `${w}x${h}`;
  const hit = drifts.get(key);
  if (hit) return hit;
  const r = seeded(7);
  const g = 26;
  const gw = Math.ceil(w / g) + 2;
  const gh = Math.max(2, Math.round(h / g));
  const grid: number[] = [];
  for (let i = 0; i < gw * gh * 2; i++) grid.push(r() * 2 - 1);
  const out = new Float32Array(w * h * 2);
  const at = (p: number, t: number, i: number) => grid[((t % gh) * gw + p) * 2 + i];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const gx = x / g;
      const gy = (y / h) * gh;
      const x0 = gx | 0;
      const y0 = gy | 0;
      let fx = gx - x0;
      let fy = gy - y0;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      for (let i = 0; i < 2; i++)
        out[(y * w + x) * 2 + i] = (at(x0, y0, i) * (1 - fx) + at(x0 + 1, y0, i) * fx) * (1 - fy) + (at(x0, y0 + 1, i) * (1 - fx) + at(x0 + 1, y0 + 1, i) * fx) * fy;
    }
  drifts.set(key, out);
  return out;
}

export type Channel = "token" | "sol";
/** Paints white shapes, in page pixels, for one channel. Return false to skip the channel. */
export type Painter = (ctx: CanvasRenderingContext2D, channel: Channel) => boolean | void;

/** A dye field bound to one visible canvas. `scale` is the working resolution (0.5 = half size); `onField` picks the ramps for a magenta ground. */
export function dyeField(canvas: HTMLCanvasElement, scale = 0.5, onField = false) {
  const ramps = onField ? ([["sol", SOL_ON_FIELD], ["token", TOKEN_ON_FIELD]] as const) : ([["sol", SOL_RAMP], ["token", TOKEN_RAMP]] as const);
  const work = document.createElement("canvas");
  const blur = document.createElement("canvas");
  const tint = document.createElement("canvas");
  return function paint(width: number, height: number, draw: Painter, soft = 7) {
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (!w || !h) return;
    if (work.width !== w || work.height !== h) {
      work.width = blur.width = tint.width = w;
      work.height = blur.height = tint.height = h;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const out = canvas.getContext("2d")!;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.clearRect(0, 0, canvas.width, canvas.height);
    out.imageSmoothingQuality = "high";
    const noise = drift(w, h);
    for (const [channel, table] of ramps) {
      const a = work.getContext("2d")!;
      const b = blur.getContext("2d", { willReadFrequently: true })!;
      a.setTransform(1, 0, 0, 1, 0, 0);
      a.clearRect(0, 0, w, h);
      a.setTransform(scale, 0, 0, scale, 0, 0);
      // The mask is drawn in full white; the ramp gives it color.
      a.strokeStyle = a.fillStyle = "white";
      a.lineCap = "round";
      a.globalAlpha = 1;
      if (draw(a, channel) === false) continue;
      // Two blurs: a tight one shapes the stream, a wide faint one lets close streams pool together.
      b.clearRect(0, 0, w, h);
      b.filter = `blur(${soft * scale}px)`;
      b.globalAlpha = 1;
      b.drawImage(work, 0, 0);
      b.globalCompositeOperation = "lighter";
      b.filter = `blur(${30 * scale}px)`;
      b.globalAlpha = 0.3;
      b.drawImage(work, 0, 0);
      b.filter = "none";
      b.globalAlpha = 1;
      b.globalCompositeOperation = "source-over";
      const src = b.getImageData(0, 0, w, h).data;
      const img = b.createImageData(w, h);
      const o = img.data;
      const amp = 5 * scale * 2;
      let k = 0;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++, k += 4) {
          const ni = (row + x) * 2;
          const fx = clamp(x + noise[ni] * amp, 0, w - 2);
          const fy = clamp(y + noise[ni + 1] * amp, 0, h - 2);
          const sx = fx | 0;
          const sy = fy | 0;
          const ux = fx - sx;
          const uy = fy - sy;
          const q = (sy * w + sx) * 4 + 3;
          const v = (((src[q] * (1 - ux) + src[q + 4] * ux) * (1 - uy) + (src[q + w * 4] * (1 - ux) + src[q + w * 4 + 4] * ux) * uy + 0.5) | 0) * 4;
          o[k] = table[v];
          o[k + 1] = table[v + 1];
          o[k + 2] = table[v + 2];
          o[k + 3] = table[v + 3];
        }
      }
      tint.getContext("2d")!.putImageData(img, 0, 0);
      out.drawImage(tint, 0, 0, canvas.width, canvas.height);
    }
  };
}

export interface Point {
  x: number;
  y: number;
}
/** The control point of a stream's curve; two streams in opposite directions bow apart. */
export function bow(a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const k = Math.min(60, d * 0.18);
  return { x: (a.x + b.x) / 2 - (dy / d) * k, y: (a.y + b.y) / 2 + (dx / d) * k };
}
/** A point along the quadratic curve from a to b. */
export function along(a: Point, q: Point, b: Point, t: number): Point {
  const m = 1 - t;
  return { x: m * m * a.x + 2 * m * t * q.x + t * t * b.x, y: m * m * a.y + 2 * m * t * q.y + t * t * b.y };
}
