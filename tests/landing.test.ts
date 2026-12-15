import { describe, expect, it } from "vitest";
import home from "@/data/cases/home.json";
import backup from "@/data/cases/backup.json";
import sample from "@/data/baseline/top5-share.json";
import { landingScene, layout } from "@/lib/landing";
import { caseMatchesFingerprint } from "@/lib/rules/proof";
import type { Case } from "@/lib/types";

const cases = { home, backup } as unknown as Record<string, Case>;

describe("the cases inside the app", () => {
  for (const [name, c] of Object.entries(cases))
    it(`${name}: matches its fingerprint and has a graph, evidence and a base rate`, () => {
      expect(caseMatchesFingerprint(c)).toBe(true);
      expect(c.items.some((i) => i.finding.graph?.edges.length)).toBe(true);
      for (const { finding } of c.items) if (finding.values.found !== false) expect(finding.signatures.length).toBeGreaterThan(0);
      expect(c.items[0].finding.baseRate).not.toBeNull();
    });
  it("are two different cases", () => {
    expect(cases.home.id).not.toBe(cases.backup.id);
  });
});

describe("the landing page's scene", () => {
  const s = landingScene(cases.home, sample.distribution)!;
  it("is drawn from exactly 300 trades, with the counts the finding states", () => {
    expect(s.trades).toBe(300);
    expect(s.counts.reduce((a, b) => a + b, 0)).toBe(300);
    expect(s.counts.slice(0, s.top).reduce((a, b) => a + b, 0)).toBe(s.topTrades);
  });
  it("draws the sample its base rate was counted from", () => {
    expect(s.sample.length).toBe(s.sampleSize);
    expect(s.sample.filter((v) => v >= s.share).length).toBe(s.atOrAbove);
  });
  it("shows the named wallets in the graph, each with its own dots", () => {
    const wallets = s.graph.nodes.flatMap((n) => (n.wallet === null ? [] : [n.wallet]));
    expect(new Set(wallets).size).toBe(wallets.length);
    expect(wallets.length).toBeGreaterThan(0);
    for (const e of s.graph.edges) expect(s.graph.nodes[e.from] && s.graph.nodes[e.to]).toBeTruthy();
  });
  it("counts the top wallets that sent the token to its developer, and no others", () => {
    const graph = cases.home.items.find((i) => i.finding.graph)!.finding.graph!;
    const named = cases.home.items.find((i) => i.finding.kind === "trade_concentration")!.finding.wallets;
    const dev = graph.nodes.filter((n) => n.type === "developer").map((n) => n.address);
    expect(s.toDeveloper).toBe(named.filter((w) => graph.edges.some((e) => e.kind === "token" && e.from === w && dev.includes(e.to))).length);
  });
  it("is missing, rather than wrong, for a case without a graph", () => {
    expect(landingScene({ ...cases.home, items: cases.home.items.filter((i) => !i.finding.graph) }, sample.distribution)).toBeNull();
    expect(landingScene(null, [])).toBeNull();
  });
});

describe("layout", () => {
  it("is the same every time and stays inside the box", () => {
    const links: [number, number][] = [[0, 1], [1, 2], [2, 3], [0, 4]];
    const a = layout(5, links);
    expect(a).toEqual(layout(5, links));
    for (const p of a) for (const v of [p.x, p.y]) expect(v >= 0 && v <= 1).toBe(true);
  });
});
