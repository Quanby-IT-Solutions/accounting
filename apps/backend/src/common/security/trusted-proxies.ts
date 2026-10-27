import { isIP } from "node:net"

/** Trust forwarded client addresses only when the connecting proxy is explicitly allowed. */
export function trustedProxyCidrs(configured: string | undefined): string[] | false {
	const entries = [
		...new Set(
			(configured ?? "")
				.split(",")
				.map(value => value.trim())
				.filter(Boolean)
		),
	]
	for (const entry of entries) {
		const [address, prefix, extra] = entry.split("/")
		const version = isIP(address ?? "")
		const validPrefix =
			prefix === undefined ||
			(/^\d+$/.test(prefix) && Number(prefix) > 0 && Number(prefix) <= (version === 4 ? 32 : 128))
		if (!version || extra !== undefined || !validPrefix) {
			throw new Error(
				"TRUSTED_PROXY_CIDRS must contain explicit IP addresses or CIDRs; trusting every address is not permitted"
			)
		}
	}
	return entries.length ? entries : false
}
