import type { EChartsCoreOption } from "echarts/core";
import type { Tokens } from "../Chart";

interface Api {
  value: (i: number) => number;
  coord: (v: [number, number]) => [number, number];
}

/**
 * Ranked bars, the busiest five set apart: each three times as wide, full strength and numbered;
 * the others narrow and faint, after a gap. Drawn as rounded tubes, like the drops elsewhere.
 */
export function traderBars(ranked: { wallet: string; trades: number }[], narrow: boolean) {
  const top = ranked.slice(0, 5);
  // The prototype's proportions: five wide tubes against at most 30 narrow ones.
  const rest = ranked.slice(5, 35);
  const wide = 3.6;
  const gap = narrow ? 0.8 : 1.6;
  let x = 0;
  const rows = ranked.slice(0, 5 + rest.length).map((r, i) => {
    const w = i < 5 ? wide : 1;
    const row = [x, x + w, r.trades, i < 5 ? 1 : 0, i];
    x += w + (i === 4 ? gap : 0);
    return row;
  });
  const max = Math.max(1, ...ranked.map((r) => r.trades));
  return (t: Tokens): EChartsCoreOption => ({
    grid: { left: 0, right: 0, top: 26, bottom: narrow ? 4 : 22 },
    xAxis: { type: "value", min: 0, max: Math.max(x, 5 * wide + gap + 10), show: false },
    yAxis: { type: "value", min: 0, max, show: false },
    series: [
      {
        type: "custom",
        silent: true,
        data: rows,
        renderItem: (_: unknown, api: Api) => {
          const [x0, x1, v, isTop, i] = [api.value(0), api.value(1), api.value(2), api.value(3), api.value(4)];
          const [ax, ay] = api.coord([x0, v]);
          const [bx, by] = api.coord([x1, 0]);
          const w = bx - ax;
          const pad = isTop ? 5 : Math.max(1, w * 0.16);
          const bw = Math.max(1, w - 2 * pad);
          const h = Math.max(2, by - ay);
          const children: object[] = [
            { type: "rect", shape: { x: ax + pad, y: by - h, width: bw, height: h, r: Math.min(9, bw / 2) }, style: { fill: t.accent, opacity: isTop ? 1 : 0.5 } },
          ];
          if (isTop) {
            children.push({ type: "text", style: { text: String(v), x: ax + w / 2, y: by - h - 7, align: "center", verticalAlign: "bottom", fill: t.text, font: `900 ${narrow ? 13 : 16}px ${t.display}` } });
            if (!narrow) children.push({ type: "text", style: { text: top[i]?.wallet.slice(0, 4) ?? "", x: ax + w / 2, y: by + 16, align: "center", verticalAlign: "bottom", fill: t.muted, font: `400 13px ${t.font}` } });
          }
          return { type: "group", children };
        },
      },
    ],
  });
}
