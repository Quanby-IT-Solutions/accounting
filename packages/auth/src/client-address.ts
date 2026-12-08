import {
	AUTH_CLIENT_ADDRESS_HEADER,
	getAuthClientAddressMode,
	type AuthClientAddressMode,
} from "./deployment.js"

/**
 * Trusted client address (AUTH-2, flow F1 in docs/DOMAIN-MODEL.md).
 * Adapted from the template (commits `1b45ba9b`, `466df922`, PR #40).
 *
 * In `trusted` mode the backend registers {@link createClientAddressStamp}
 * at slot ② (right after `trust proxy`). It drops any inbound
 * `x-auth-client-address` and sets it to `req.ip`, which Express resolves
 * under `TRUSTED_PROXY_CIDRS`. Better Auth reads only that header for rate
 * limits, and `security_events.ip_address` records it. `legacy` (default)
 * registers nothing.
 */
export { AUTH_CLIENT_ADDRESS_HEADER, getAuthClientAddressMode, type AuthClientAddressMode }

/** `::ffff:192.0.2.1` → `192.0.2.1`; anything empty → undefined. */
export function normalizeClientAddress(ip: string | undefined): string | undefined {
	const value = ip?.trim()
	if (!value) return undefined
	return value.startsWith("::ffff:") && value.includes(".") ? value.slice(7) : value
}

type StampRequest = { ip?: string; headers: Record<string, string | string[] | undefined> }

/** Slot ② middleware: never trusts a caller-supplied value. */
export function createClientAddressStamp() {
	return (req: StampRequest, _res: unknown, next: () => void): void => {
		delete req.headers[AUTH_CLIENT_ADDRESS_HEADER]
		const address = normalizeClientAddress(req.ip)
		if (address) req.headers[AUTH_CLIENT_ADDRESS_HEADER] = address
		next()
	}
}

/** One startup warning when trusted mode can't see real clients. */
export function clientAddressStartupWarning(
	environment: Readonly<Record<string, string | undefined>>
): string | null {
	if (getAuthClientAddressMode(environment) !== "trusted") return null
	if (environment.NODE_ENV !== "production") return null
	if (environment.TRUSTED_PROXY_CIDRS?.trim()) return null
	return (
		"[auth] AUTH_CLIENT_ADDRESS_MODE=trusted with an empty TRUSTED_PROXY_CIDRS: every request appears to come " +
		"from the nearest proxy or web container, so all users share one sign-in limit. Set TRUSTED_PROXY_CIDRS to the " +
		'gateway and web container addresses (docs/onpremise.md, "Enabling trusted client address").'
	)
}
