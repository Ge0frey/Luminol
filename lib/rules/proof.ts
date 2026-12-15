import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Case, CaseItem, Finding } from "@/lib/types";

/** JSON with sorted keys, so the same content always gives the same bytes. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
}

function body(finding: Finding): string {
  // The proof covers every field except itself.
  const rest: Partial<Finding> = { ...finding };
  delete rest.proof;
  return canonical(rest);
}

/** F9: the server signs each finding it computes; publishing accepts only findings whose signature still matches. */
export function signFinding(finding: Omit<Finding, "proof"> & { proof?: string }, secret: string): Finding {
  const unsigned = { ...finding, proof: "" } as Finding;
  return { ...unsigned, proof: createHmac("sha256", secret).update(body(unsigned)).digest("base64url") };
}

export function verifyFinding(finding: Finding, secret: string): boolean {
  if (typeof finding?.proof !== "string" || !finding.proof) return false;
  const expected = createHmac("sha256", secret).update(body(finding)).digest();
  let given: Buffer;
  try {
    given = Buffer.from(finding.proof, "base64url");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The fingerprint covers what a reader reads: version, previous case, title, findings, notes and capture time. */
export function fingerprintOf(c: { version: number; previousId: string | null; title: string; items: CaseItem[]; capturedAt: string }): string {
  return createHash("sha256")
    .update(canonical({ version: c.version, previousId: c.previousId, title: c.title, items: c.items, capturedAt: c.capturedAt }))
    .digest("hex");
}

export function caseMatchesFingerprint(c: Case): boolean {
  return fingerprintOf(c) === c.fingerprint && c.id === c.fingerprint.slice(0, 16);
}
