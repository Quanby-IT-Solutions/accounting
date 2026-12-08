import { createHash } from "node:crypto"

/**
 * OBS-5: the only identity analytics ever sees. A user or company ID becomes
 * a one-way hash, computed the same way in the browser (posthog.client.ts),
 * so one person is one distinct ID on both sides without the real ID leaving.
 */
export function hashAnalyticsId(kind: "user" | "company", id: string | number): string {
	return createHash("sha256").update(`qeinvoicing:${kind}:${id}`).digest("hex").slice(0, 32)
}
