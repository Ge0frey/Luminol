"use client";
import { useMemo } from "react";
import { Chart } from "../Chart";
import { baseStrip } from "../token/charts";

/** Every sampled token as a drop, by the share of its trades that five wallets made. */
export function SampleStrip({ distribution, summary }: { distribution: number[]; summary: string }) {
  const option = useMemo(() => baseStrip(distribution, null), [distribution]);
  return <Chart option={option} summary={summary} />;
}
