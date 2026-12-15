import "server-only";
import { get, put } from "@vercel/blob";
import { getCache } from "@vercel/functions";
import { config } from "@/lib/config";
import { canonical, caseMatchesFingerprint, fingerprintOf, verifyFinding } from "@/lib/rules/proof";
import type { Case, CaseItem, Finding } from "@/lib/types";
import { bundledCase } from "./bundled";

export const MAX_CASE_BYTES = 300 * 1024;
const MAX_NOTE = 1000;
const MAX_TITLE = 140;
const MAX_LABEL = 32;

export class PublishError extends Error {
  constructor(public code: "bad_proof" | "too_large" | "invalid" | "not_configured" | "source_failed", message: string, public findingId: string | null = null) {
    super(message);
  }
}

/** Notes and titles are the author's plain text: control characters removed, length capped. */
function plain(s: unknown, max: number): string {
  return String(s ?? "").replace(/[\u0000-\u0008\u000B-\u001F\u007F‪-‮⁦-⁩]/g, "").trim().slice(0, max);
}

/** F9: checks every finding's signature, freezes the case under its fingerprint, and stores it once. */
export async function publishCase(input: { title?: unknown; items?: unknown; previousId?: unknown }): Promise<{ case: Case; created: boolean }> {
  const { signingSecret, blobToken } = config();
  if (!signingSecret || !blobToken) throw new PublishError("not_configured", "Publishing is off on this server.");
  const title = plain(input.title, MAX_TITLE);
  if (!title) throw new PublishError("invalid", "A case needs a title.");
  if (!Array.isArray(input.items) || input.items.length === 0) throw new PublishError("invalid", "A case needs at least one finding.");
  const items: CaseItem[] = [];
  for (const raw of input.items as { finding?: Finding; note?: unknown; ownLabel?: unknown }[]) {
    const f = raw?.finding;
    if (!f || !verifyFinding(f, signingSecret)) throw new PublishError("bad_proof", "This finding no longer matches what Luminol computed. Refresh it and pin it again.", f?.id ?? null);
    const ownLabel = f.kind === "wallet_profile" ? plain(raw.ownLabel, MAX_LABEL) : "";
    items.push({ finding: f, note: plain(raw.note, MAX_NOTE), ...(ownLabel ? { ownLabel } : {}) });
  }
  const previousId = typeof input.previousId === "string" && /^[0-9a-f]{16}$/.test(input.previousId) ? input.previousId : null;
  const capturedAt = items.map((i) => i.finding.capturedAt).sort().at(-1)!;
  const draft = { version: 1, previousId, title, items, capturedAt };
  const fingerprint = fingerprintOf(draft);
  const c: Case = { id: fingerprint.slice(0, 16), ...draft, fingerprint, publishedAt: new Date().toISOString() };
  const body = canonical(c);
  if (Buffer.byteLength(body) > MAX_CASE_BYTES) throw new PublishError("too_large", "This case is over 300 KB. Remove a graph view or two and publish again.");

  // Write without reading first: a read before the case exists can leave a "not found" in the storage CDN.
  try {
    await put(`cases/${c.id}.json`, body, { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "application/json", token: blobToken });
  } catch (e) {
    // Already stored (a double press, or the same findings published again): the stored case wins.
    const existing = await readStored(c.id, false).catch(() => null);
    if (existing && existing.fingerprint === fingerprint) {
      await remember(existing);
      return { case: existing, created: false };
    }
    console.error(e);
    throw new PublishError("source_failed", "Storage is unavailable. Your draft is kept; try again.");
  }
  await remember(c);
  return { case: c, created: true };
}

/** Cases never change, so a copy in the runtime cache is always right, and opens at once after publishing. */
const cases = () => getCache({ namespace: "luminol-cases" });
async function remember(c: Case) {
  try {
    await cases().set(c.id, c, { ttl: 7 * 86400, name: `case ${c.id}` });
  } catch (e) {
    console.error(e);
  }
}

async function readStored(id: string, useCache = true): Promise<Case | null> {
  const token = config().blobToken;
  if (!token) return null;
  const r = await get(`cases/${id}.json`, { access: "private", token, useCache });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  const text = await new Response(r.stream).text();
  return JSON.parse(text) as Case;
}

/** Storage reads that fail to connect are tried again: a case is the first thing a reader opens. "Not found" is an answer, not a failure. */
async function storedWithRetry(id: string, useCache: boolean): Promise<Case | null> {
  for (const wait of [300, 1200]) {
    try {
      return await readStored(id, useCache);
    } catch {
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  return readStored(id, useCache);
}

/** SC1: bundled cases open with no source at all; published ones come from storage and are checked against their fingerprint. */
export async function readCase(id: string): Promise<Case | null> {
  const bundled = bundledCase(id);
  if (bundled) return bundled;
  if (!/^[0-9a-f]{16}$/.test(id)) return null;
  const hit = (await cases().get(id).catch(() => null)) as Case | null;
  if (hit && caseMatchesFingerprint(hit)) return hit;
  const c = (await storedWithRetry(id, true)) ?? (await storedWithRetry(id, false));
  if (!c || !caseMatchesFingerprint(c)) return null;
  await remember(c);
  return c;
}
