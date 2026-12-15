import { describe, expect, it } from "vitest";
import { concentration } from "@/lib/rules/concentration";
import { looping, together } from "@/lib/rules/patterns";
import { bands, type SellerResult } from "@/lib/rules/trail";
import { buildEdges } from "@/lib/rules/edges";
import { concentrationFinding, graphFinding, HAS_BASE_RATE, loopingFinding, namedTrades, togetherFinding, trailFinding, walletFinding } from "@/lib/findings";
import { canonical, caseMatchesFingerprint, fingerprintOf, signFinding, verifyFinding } from "@/lib/rules/proof";
import { findingText } from "@/lib/text/findings";
import type { Case, Finding } from "@/lib/types";
import { trade } from "./helpers";

const SECRET = "test-secret-not-real";
const token = { address: "Mint111111111111111111111111111111111111111", symbol: "HLDN" };
const at = "2026-12-15T10:03:11Z";
const rate = { rule: "x", sampleSize: 100, atOrAbove: 4, sampledAt: "2026-12-15" };

function sampleTrades() {
  const ts = [];
  for (let s = 0; s < 3; s++) ts.push(trade("A", "buy", s * 60), trade("B", "buy", s * 60));
  for (let i = 0; i < 3; i++) ts.push(trade("L", "buy", 300 + i * 10, 100), trade("L", "sell", 305 + i * 10, 95));
  for (let i = 0; i < 30; i++) ts.push(trade(`x${i}`, i % 2 ? "buy" : "sell", 400 + i));
  return ts;
}

function allFindings(): Finding[] {
  const ts = sampleTrades();
  const c = concentration(ts);
  const results: SellerResult[] = [
    { wallet: "x0", soldUsd: 100, lastSaleAt: at, lastSaleSignature: "sale0", machineLike: false, outcome: { kind: "next", token: "k", symbol: "KSSL", at, signature: "buy0" } },
    { wallet: "x2", soldUsd: 90, lastSaleAt: at, lastSaleSignature: "sale2", machineLike: true, outcome: { kind: "none", secondsSinceSale: 60 } },
  ];
  const g = buildEdges({ transfers: [{ from: "A", to: "B", token: token.address, symbol: "HLDN", amount: 5, at, signature: "t1", source: "coingecko" }], tradeSignatures: new Set(), prices: new Map([[token.address, 2]]) });
  const nodes = [{ address: "A", type: "wallet" as const, label: null, labelSource: null, trades: 3, seed: true }, { address: "B", type: "wallet" as const, label: null, labelSource: null, trades: 3, seed: false }];
  return [
    concentrationFinding(token, c, ts.map((t) => t.signature), rate, at),
    trailFinding(token, results, bands(results), c.window, at),
    loopingFinding(token, looping(ts), ts.length, c.window, rate, at),
    togetherFinding(token, together(ts), ts.length, c.window, rate, at),
    loopingFinding(token, [], ts.length, c.window, rate, at),
    graphFinding(token, { nodes, edges: g.edges, total: g.total, removedSwapLegs: g.removedSwapLegs }, c.window, at),
    walletFinding("A", { type: "wallet", label: "Jupiter 7", labelSource: "CoinGecko", days: 7, trades: 42, more: false, counterparties: 3, holdingsUsd: 1234.5, realizedUsd: -641768, unrealizedUsd: 25.25, solIn: 6.1431, solOut: 0.5 }, ["w1", "w2"], c.window!, at),
    walletFinding("B", { type: "wallet", label: null, labelSource: null, days: 30, trades: 300, more: true, counterparties: null, holdingsUsd: null, realizedUsd: null, unrealizedUsd: null, solIn: null, solOut: null }, ["w3"], c.window!, at),
  ].map((f) => signFinding(f, SECRET));
}

describe("F4 the saved graph's sentence", () => {
  it("counts only the wallets that sent or received something, not every wallet that was read", () => {
    const f = allFindings().find((x) => x.kind === "graph_view")!;
    const moved = new Set(f.graph!.edges.flatMap((e) => [e.from, e.to]));
    const idle = { address: "Idle", type: "wallet" as const, label: null, labelSource: null, trades: 9, seed: true };
    const withIdle = graphFinding(token, { ...f.graph!, nodes: [...f.graph!.nodes, idle] }, f.window, at);
    expect(withIdle.values.nodes).toBe(moved.size);
    expect(withIdle.wallets).not.toContain("Idle");
  });
});

describe("F7.1 every finding carries its evidence", () => {
  it("has signatures, rule, window, capture time and, where the rule compares, a base rate", () => {
    for (const f of allFindings()) {
      const found = f.values.found !== false;
      if (found) expect(f.signatures.length, f.kind).toBeGreaterThan(0);
      expect(f.rule.id, f.kind).toBeTruthy();
      expect(f.rule.version, f.kind).toBeGreaterThanOrEqual(1);
      expect(f.window, f.kind).not.toBeNull();
      expect(f.capturedAt, f.kind).toBe(at);
      if (HAS_BASE_RATE[f.kind]) expect(f.baseRate, f.kind).toMatchObject({ sampleSize: 100, atOrAbove: 4 });
      expect(f.proof, f.kind).toBeTruthy();
    }
  });
});

describe("F8.1 plain and technical wording show the same numbers", () => {
  const numbers = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  it("every number in the plain text also appears in the technical text", () => {
    for (const f of allFindings()) {
      const plain = findingText(f, "plain");
      const tech = findingText(f, "technical");
      const techNums = new Set(numbers(`${tech.head} ${tech.more}`));
      for (const x of numbers(`${plain.head} ${plain.more}`)) expect(techNums.has(x), `${f.kind}: ${x} missing from technical`).toBe(true);
    }
  });
  it("a round trip keeps no side among a finding's trades", () => {
    const back = { ...trade("ann", "sell", 5), roundTrip: true };
    const refs = namedTrades([back, trade("ann", "buy", 1)], ["ann"]);
    expect(refs.map((t) => t.roundTrip)).toEqual([true, undefined]);
  });
  it("the concentration finding states the share, the counts and the base rate in both modes", () => {
    const f = allFindings()[0];
    for (const mode of ["plain", "technical"] as const) {
      const t = findingText(f, mode);
      const all = `${t.head} ${t.more}`;
      for (const v of [f.values.topTrades, f.values.trades, f.values.wallets, 4, 100]) expect(all).toContain(String(v));
    }
  });
  it("says in both modes when trades could only be listed by fee payer", () => {
    for (const f of allFindings().filter((x) => ["trade_concentration", "seller_trail", "looping", "together"].includes(x.kind)))
      for (const mode of ["plain", "technical"] as const) {
        expect(findingText(f, mode).more).not.toMatch(/paid its network fee|fee payers/);
        expect(findingText({ ...f, values: { ...f.values, byPayer: true } }, mode).more).toMatch(/paid its network fee|fee payers/);
      }
  });
  it("never uses verdict words", () => {
    for (const f of allFindings())
      for (const mode of ["plain", "technical"] as const) {
        const t = findingText(f, mode);
        expect(`${t.head} ${t.more}`).not.toMatch(/coordinated|insider|dumped|exited|scam|manipulat/i);
      }
  });
});

describe("F9.1 a draft with a changed number is refused", () => {
  it("verifies untouched findings and refuses any edit", () => {
    const [f] = allFindings();
    expect(verifyFinding(f, SECRET)).toBe(true);
    expect(verifyFinding({ ...f, values: { ...f.values, sharePct: 99 } }, SECRET)).toBe(false);
    expect(verifyFinding({ ...f, signatures: [...f.signatures, "invented"] }, SECRET)).toBe(false);
    expect(verifyFinding({ ...f, baseRate: { ...f.baseRate!, atOrAbove: 1 } }, SECRET)).toBe(false);
    expect(verifyFinding({ ...f, proof: "" }, SECRET)).toBe(false);
    expect(verifyFinding(f, "another-secret")).toBe(false);
  });
});

describe("F9.2 fingerprint", () => {
  it("matches the content, gives the same link for the same content, and changes with any edit", () => {
    const items = allFindings().map((finding) => ({ finding, note: "Five wallets stand out." }));
    const draft = { version: 1, previousId: null, title: "Who is trading HLDN?", items, capturedAt: at };
    const fp = fingerprintOf(draft);
    const c: Case = { ...draft, id: fp.slice(0, 16), fingerprint: fp, publishedAt: "2026-12-15T10:20:40Z" };
    expect(fp).toMatch(/^[0-9a-f]{64}$/);
    expect(caseMatchesFingerprint(c)).toBe(true);
    // Published again later: same content, same link.
    expect(fingerprintOf({ ...draft })).toBe(fp);
    // A stored file read back and re-serialised still matches.
    expect(caseMatchesFingerprint(JSON.parse(canonical(c)))).toBe(true);
    expect(caseMatchesFingerprint({ ...c, title: "Changed" })).toBe(false);
    expect(caseMatchesFingerprint({ ...c, items: [{ ...items[0], note: "edited" }, ...items.slice(1)] })).toBe(false);
  });
});
