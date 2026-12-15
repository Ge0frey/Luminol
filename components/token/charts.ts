import type { EChartsCoreOption } from "echarts/core";
import type { Tokens } from "../Chart";
import type { Candle } from "@/lib/sources/coingecko";
import { price } from "@/lib/format";

export { traderBars } from "./bars";

/** Every sampled token as a drop on one line, stacked where they meet; this token marked. Drops at or above it are filled. */
export function baseStrip(distribution: number[], value: number | null, label = "") {
  const bin = 2;
  const stacks = new Map<number, number>();
  const pts = distribution.map((v) => {
    const k = Math.round(v / bin) * bin;
    const n = (stacks.get(k) ?? 0) + 1;
    stacks.set(k, n);
    return { value: [k, n], filled: value === null || v >= value };
  });
  const top = Math.max(4, ...stacks.values());
  return (t: Tokens): EChartsCoreOption => ({
    grid: { left: 6, right: 6, top: 22, bottom: 22 },
    xAxis: { type: "value", min: 0, max: 100, axisLine: { lineStyle: { color: t.border } }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { color: t.muted, formatter: (v: number) => (v === 0 ? "0%" : v === 100 ? "100% of trades by five wallets" : ""), interval: 0, showMinLabel: true, showMaxLabel: true, align: "right" } },
    yAxis: { type: "value", min: 0, max: top + 1, show: false },
    series: [
      {
        type: "scatter",
        symbolSize: 7,
        data: pts.map((p) => ({ value: p.value, symbol: p.filled ? "circle" : "emptyCircle", itemStyle: { color: t.text, borderColor: t.text } })),
        silent: true,
        ...(value === null
          ? {}
          : {
              markLine: {
                symbol: "none",
                silent: true,
                lineStyle: { color: t.accent, width: 3, type: "solid" },
                label: { formatter: label, color: t.accent, fontWeight: 600, position: "insideEndTop" },
                data: [{ xAxis: value }],
              },
            }),
      },
    ],
  });
}

/** One-minute-scale candles: rising ones hollow, falling ones solid, in the text color. */
export function priceCandles(candles: Candle[]) {
  return (t: Tokens): EChartsCoreOption => ({
    grid: { left: 0, right: 64, top: 10, bottom: 22 },
    xAxis: { type: "category", data: candles.map((c) => new Date(c.t * 1000).toISOString().slice(11, 16)), axisLine: { lineStyle: { color: t.border } }, axisTick: { show: false }, axisLabel: { color: t.muted, interval: Math.max(1, Math.floor(candles.length / 4)) } },
    yAxis: { type: "value", scale: true, position: "right", splitLine: { show: false }, axisLabel: { color: t.muted, formatter: (v: number) => price(v) } },
    tooltip: { trigger: "axis", backgroundColor: t.raised, borderColor: t.border, textStyle: { color: t.text } },
    series: [
      {
        type: "candlestick",
        barMaxWidth: 14,
        data: candles.map((c) => [c.o, c.c, c.l, c.h]),
        itemStyle: { color: "transparent", color0: t.text, borderColor: t.text, borderColor0: t.text, borderWidth: 1.2 },
      },
    ],
  });
}
