import type { EChartsCoreOption } from "echarts/core";
import type { Tokens } from "../Chart";
import { sharedSeconds, spaced, type LaneTrade } from "@/lib/rules/lanes";
import { usd } from "@/lib/format";
import type { Window } from "@/lib/types";

interface Api {
  getWidth: () => number;
  getHeight: () => number;
}
type Draw = (p: { dataIndex: number }, api: Api) => unknown;

const PAD = 0;
const INSET = 14;
const clock = (iso: string) => iso.slice(11, 19);
const time = (iso: string) => Date.parse(iso.length === 19 ? `${iso}Z` : iso);

/** The parts both lane charts share: the time axis, a drop's size, and text in the chart's own type. */
function lanes(t: Tokens, window: Window, trades: LaneTrade[]) {
  const from = time(window.from);
  const span = Math.max(1000, time(window.to) - from);
  const most = Math.max(1, ...trades.map((x) => x.usd ?? 0));
  const few = (api: Api) => api.getWidth() < 620;
  const x = (iso: string, api: Api) => PAD + INSET + ((time(iso) - from) / span) * (api.getWidth() - 2 * (PAD + INSET));
  const r = (u: number | null, api: Api) => (few(api) ? 2.5 : 3) + (few(api) ? 5.5 : 10) * Math.sqrt((u ?? 0) / most);
  const text = (s: string, px: number, py: number, align: "left" | "center" | "right", color = t.text, size = 14, weight = 600) => ({ type: "text", style: { text: s, x: px, y: py, fill: color, font: `${weight} ${size}px ${t.font}`, align, verticalAlign: "middle" }, silent: true });
  const line = (y: number, api: Api) => ({ type: "line", shape: { x1: PAD, x2: api.getWidth() - PAD, y1: y, y2: y }, style: { stroke: t.border, lineWidth: 1.5 }, silent: true });
  const ends = (api: Api) => [text(clock(window.from), PAD, api.getHeight() - 9, "left", t.muted, 12, 400), text(`${clock(window.to)} UTC`, api.getWidth() - PAD, api.getHeight() - 9, "right", t.muted, 12, 400)];
  return { few, x, r, text, line, ends };
}

const layer = (data: number[], renderItem: Draw, extra: object = {}) => ({ type: "custom", coordinateSystem: "none", silent: true, data, renderItem, ...extra });

function tip(t: Tokens, trades: LaneTrade[]) {
  return {
    tooltip: {
      trigger: "item",
      backgroundColor: t.raised,
      borderColor: t.border,
      textStyle: { color: t.tip, fontFamily: t.font },
      formatter: (p: { dataIndex: number }) => {
        const x = trades[p.dataIndex];
        return `${x.side === "buy" ? "Bought" : "Sold"} ${usd(x.usd)}<br>${clock(x.at)} UTC`;
      },
    },
  };
}

/** Two lanes. Buys sit above a lane and sells below; trades made in the same second are joined by a neck with the second on it. */
export function togetherLanes(all: LaneTrade[], pair: readonly [string, string], names: readonly [string, string], window: Window) {
  const shared = sharedSeconds(all, pair);
  const matched = new Set(shared.flatMap((s) => s.trades));
  // Matched drops last, so nothing covers them.
  const trades = all.filter((x) => pair.includes(x.wallet)).sort((a, b) => Number(matched.has(a)) - Number(matched.has(b)));
  return (t: Tokens): EChartsCoreOption => {
    const l = lanes(t, window, trades);
    const ya = 70;
    const yb = (api: Api) => api.getHeight() - 74;
    const mid = (api: Api) => (ya + yb(api)) / 2;
    return {
      ...tip(t, trades),
      series: [
        layer([0], (_, api) => ({ type: "group", children: [l.line(ya, api), l.line(yb(api), api), l.text(names[0], PAD, 12, "left"), l.text(names[1], PAD, api.getHeight() - 30, "left"), ...l.ends(api)] })),
        layer(shared.map((_, i) => i), (p, api) => {
          const x = l.x(shared[p.dataIndex].second, api);
          const [n, f, b, m] = [l.few(api) ? 3 : 5, l.few(api) ? 9 : 15, yb(api), mid(api)];
          return {
            type: "path",
            shape: { pathData: `M${x - f} ${ya}C${x - n} ${ya + 14} ${x - n} ${ya + 26} ${x - n} ${m}C${x - n} ${b - 26} ${x - n} ${b - 14} ${x - f} ${b}L${x + f} ${b}C${x + n} ${b - 14} ${x + n} ${b - 26} ${x + n} ${m}C${x + n} ${ya + 26} ${x + n} ${ya + 14} ${x + f} ${ya}Z` },
            style: { fill: t.accent },
          };
        }),
        layer(trades.map((_, i) => i), (p, api) => {
          const x = trades[p.dataIndex];
          const r = l.r(x.usd, api);
          const lane = x.wallet === pair[0] ? ya : yb(api);
          return { type: "circle", shape: { cx: l.x(x.at, api), cy: lane + (x.side === "buy" ? -1 : 1) * (r + 4), r }, style: matched.has(x) ? { fill: t.accent } : { fill: t.text, opacity: 0.34 } };
        }, { silent: false }),
        layer([0], (_, api) => {
          const [w, size] = l.few(api) ? [62, 11] : [78, 14];
          const at = [...new Set(shared.map((s) => s.second))];
          const xs = at.map((s) => Math.min(api.getWidth() - w / 2, Math.max(w / 2, l.x(s, api))));
          return {
            type: "group",
            children: spaced(xs, w + 6).flatMap((i) => [
              { type: "rect", shape: { x: xs[i] - w / 2, y: mid(api) - 12, width: w, height: 24, r: 12 }, style: { fill: t.field } },
              l.text(clock(at[i]), xs[i], mid(api), "center", t.text, size),
            ]),
          };
        }),
      ],
    };
  };
}

/** One lane. A line runs through the wallet's trades in order, over the lane for a buy and under it for a sale. */
export function loopingLane(all: LaneTrade[], name: string, window: Window) {
  const trades = [...all].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return (t: Tokens): EChartsCoreOption => {
    const l = lanes(t, window, trades);
    const mid = (api: Api) => (api.getHeight() - 4) / 2;
    const at = (x: LaneTrade, api: Api): [number, number] => [l.x(x.at, api), mid(api) + (x.side === "buy" ? -1 : 1) * (16 + l.r(x.usd, api) * 1.9)];
    return {
      ...tip(t, trades),
      series: [
        layer([0], (_, api) => {
          const pts = trades.map((x) => at(x, api));
          const d = pts.slice(1).reduce((s, [x, y], i) => {
            const [px, py] = pts[i];
            const m = (px + x) / 2;
            return `${s}C${m} ${py} ${m} ${y} ${x} ${y}`;
          }, `M${pts[0][0]} ${pts[0][1]}`);
          return {
            type: "group",
            children: [l.line(mid(api), api), { type: "path", shape: { pathData: d }, style: { fill: "none", stroke: t.accent, lineWidth: trades.length > 30 ? 2.5 : 5, lineCap: "round", lineJoin: "round" } }, l.text(name, PAD, 12, "left"), ...l.ends(api)],
          };
        }),
        layer(trades.map((_, i) => i), (p, api) => {
          const x = trades[p.dataIndex];
          const [cx, cy] = at(x, api);
          return { type: "circle", shape: { cx, cy, r: l.r(x.usd, api) }, style: { fill: t.accent } };
        }, { silent: false }),
      ],
    };
  };
}
