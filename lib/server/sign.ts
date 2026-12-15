import "server-only";
import { config } from "@/lib/config";
import { signFinding } from "@/lib/rules/proof";
import type { Unsigned } from "@/lib/findings";
import type { Finding } from "@/lib/types";

/**
 * Signs when a secret is configured; otherwise the finding can be read but not pinned for publishing.
 * `byPayer`: its trades could only be listed by fee payer. The finding keeps that, so a published case still says it.
 */
export function sign(f: Unsigned, byPayer = false): Finding {
  const secret = config().signingSecret;
  const full = byPayer ? { ...f, values: { ...f.values, byPayer } } : f;
  return secret ? signFinding(full, secret) : { ...full, proof: "" };
}
