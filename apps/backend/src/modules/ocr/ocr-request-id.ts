import { randomUUID } from "node:crypto"

/** Keep untrusted request headers and document details out of diagnostic logs. */
export function ocrRequestId(value?: unknown, fallback?: string) {
	for (const candidate of [value, fallback]) {
		if (
			typeof candidate === "string" &&
			/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(candidate)
		) {
			return candidate.toLowerCase()
		}
	}
	return randomUUID()
}
