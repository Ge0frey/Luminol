"use client";
import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, CandlestickChart, CustomChart, HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

echarts.use([BarChart, CandlestickChart, CustomChart, HeatmapChart, LineChart, ScatterChart, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, CanvasRenderer]);

/** Design tokens read once from the page, so every chart uses the same colors and type. */
export function tokens(el: Element) {
  const s = getComputedStyle(el);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return {
    text: v("--color-text"),
    muted: v("--color-text-muted"),
    border: v("--color-border"),
    hair: v("--color-hair"),
    accent: v("--color-accent"),
    sol: v("--color-sol"),
    trailMid: v("--trail-mid"),
    trailEnd: v("--trail-end"),
    raised: v("--color-raised"),
    field: v("--color-field"),
    /** Text on a raised tooltip, also when the chart itself sits on the filled panel. */
    tip: getComputedStyle(document.documentElement).getPropertyValue("--color-text").trim(),
    font: v("--font-text"),
    display: v("--font-display"),
  };
}
export type Tokens = ReturnType<typeof tokens>;

/** An ECharts chart. The canvas is hidden from screen readers; `summary` carries the same facts in words. */
export function Chart({ option, summary, className = "chart", onClick, onHover, height }: { option: (t: Tokens) => EChartsCoreOption; summary: string; className?: string; onClick?: (p: { name?: string; dataIndex?: number; data?: unknown }) => void; onHover?: (dataIndex: number | null) => void; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: "canvas" });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => {
    const c = chart.current;
    if (!c || !el.current) return;
    const t = tokens(el.current);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    c.setOption({ animation: !reduce, animationDuration: 220, textStyle: { fontFamily: t.font, color: t.text }, ...option(t) }, true);
    c.off("click");
    if (onClick) c.on("click", (p) => onClick(p as never));
  }, [option, onClick]);
  useEffect(() => {
    const c = chart.current;
    if (!c || !onHover) return;
    const over = (p: { dataIndex?: number }) => onHover(p.dataIndex ?? null);
    const out = () => onHover(null);
    c.on("mouseover", over as never);
    c.on("mouseout", out);
    return () => {
      c.off("mouseover", over as never);
      c.off("mouseout", out);
    };
  }, [onHover]);
  return (
    <div className={className} style={height ? { height } : undefined}>
      <div ref={el} aria-hidden="true" style={{ width: "100%", height: "100%" }} />
      <p className="vh">{summary}</p>
    </div>
  );
}
