import { redact } from "./redaction.js"

/**
 * Analytics event properties with every redaction-class key replaced and URL
 * properties sanitized (OBS-5 uses it). Same policy as the logs, so "what the
 * logs strip" and "what analytics strips" can't drift. Returns a copy.
 */
export function scrubEventProperties(properties: Record<string, unknown>): Record<string, unknown> {
	return redact(properties)
}
