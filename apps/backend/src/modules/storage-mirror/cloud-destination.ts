import { createHash } from "node:crypto"

/** Only destination identity is hashed; credentials never enter the manifest. */
export function cloudDestinationFingerprint(configuration: {
	region?: string
	bucket?: string
	endpoint?: string
}): string {
	const region = configuration.region
	const bucket = configuration.bucket
	if (!region || !bucket || region !== region.trim() || bucket !== bucket.trim())
		throw new Error("The cloud file destination is not configured")
	let endpoint = "aws-s3-default"
	if (configuration.endpoint?.trim()) {
		const url = new URL(configuration.endpoint.trim())
		if (
			!["http:", "https:"].includes(url.protocol) ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		)
			throw new Error("Invalid cloud file destination endpoint")
		endpoint = `${url.origin}${url.pathname.replace(/\/+$/, "")}`
	}
	return createHash("sha256").update(JSON.stringify({ endpoint, region, bucket })).digest("hex")
}
