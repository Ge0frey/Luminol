import type { EChartsCoreOption } from "echarts/core";
import type { Tokens } from "../Chart";

export interface BandShape {
  /** Where the band leaves the sellers, and where it arrives: top and bottom as shares of the chart's height. */
  from: [number, number];
  to: [number, number];
}

const EDGE = 0.032;
const GAP = 0.05;

/**
 * The trail's geometry: one column of sellers on the left, one band per outcome on the right. A band's height is
 * its number of sellers, so the bands always add up to the sellers checked. The chart draws these shapes and
 * the labels are placed on the same numbers.
 */
export function trailLayout(counts: number[]): BandShape[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return [];
  const gaps = GAP * (counts.length - 1);
  const unit = (1 - 2 * EDGE - gaps) / total;
  let left = EDGE + gaps / 2;
  let right = EDGE;
  return counts.map((c) => {
    const h = c * unit;
    const shape: BandShape = { from: [left, left + h], to: [right, right + h] };
    left += h;
    right += h + GAP;
    return shape;
  });
}

export interface SankeyBand {
  count: number;
  /** "No later buy seen" and "Not enough history": drawn diluted, they say what we don't know. */
  quiet: boolean;
}

/** The seller trail's Sankey, from magenta at the sellers to orange at what they did next. */
export function trailSankey(bands: SankeyBand[], active: number | null, labelWidth: number) {
  const shapes = trailLayout(bands.map((b) => b.count));
  return (t: Tokens): EChartsCoreOption => ({
    series: [
      {
        type: "custom",
        coordinateSystem: "none",
        data: bands.map((_, i) => i),
        renderItem: (p: { dataIndex: number }, api: { getWidth: () => number; getHeight: () => number }) => {
          const { from, to } = shapes[p.dataIndex];
          const h = api.getHeight();
          const x0 = 8;
          const x1 = Math.max(x0 + 40, api.getWidth() - labelWidth);
          const xm = (x0 + x1) / 2;
          const [a0, a1, b0, b1] = [from[0] * h, from[1] * h, to[0] * h, to[1] * h];
          return {
            type: "path",
            shape: { pathData: `M${x0} ${a0}C${xm} ${a0} ${xm} ${b0} ${x1} ${b0}L${x1} ${b1}C${xm} ${b1} ${xm} ${a1} ${x0} ${a1}Z` },
            style: {
              fill: { type: "linear", x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: t.accent }, { offset: 0.55, color: t.trailMid }, { offset: 1, color: t.trailEnd }] },
              opacity: (bands[p.dataIndex].quiet ? 0.45 : 1) * (active === null || active === p.dataIndex ? 1 : 0.4),
            },
          };
        },
      },
    ],
  });
}
