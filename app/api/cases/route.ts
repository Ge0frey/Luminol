import { MAX_CASE_BYTES, publishCase, PublishError } from "@/lib/server/cases";
import { fail } from "@/lib/server/http";

/** F9: POST /api/cases → checks every finding, freezes the case and returns its permanent link. */
export async function POST(req: Request) {
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_CASE_BYTES + 64 * 1024) return fail("too_large", "This case is over 300 KB. Remove a graph view or two and publish again.", "luminol");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("invalid", "The request body isn’t JSON.");
  }
  try {
    const { case: c, created } = await publishCase(body as Record<string, unknown>);
    return Response.json({ data: { id: c.id, link: `/case/${c.id}`, fingerprint: c.fingerprint, capturedAt: c.capturedAt, publishedAt: c.publishedAt, created } }, { status: created ? 201 : 200 });
  } catch (e) {
    if (e instanceof PublishError) {
      const r = fail(e.code === "not_configured" ? "not_configured" : e.code, e.message, "luminol");
      if (e.findingId) {
        const b = await r.json();
        return Response.json({ ...b, findingId: e.findingId }, { status: r.status });
      }
      return r;
    }
    console.error(e);
    return fail("source_failed", "Publishing failed on the server. Your draft is kept.", "luminol");
  }
}
