import { cloudDestinationFingerprint } from "./cloud-destination"

describe("shared cloud destination identity", () => {
	const configuration = { bucket: "synthetic-qcas-bucket", region: "ap-southeast-1" }
	it("hashes only canonical destination values, with stable normalization for endpoint URLs", () => {
		const fingerprint = cloudDestinationFingerprint(configuration)
		expect(fingerprint).toMatch(/^[a-f0-9]{64}$/)
		expect(cloudDestinationFingerprint({ ...configuration, endpoint: "" })).toBe(fingerprint)
		expect(
			cloudDestinationFingerprint({
				...configuration,
				endpoint: "https://FILES.example.invalid:443/",
			})
		).toBe(
			cloudDestinationFingerprint({ ...configuration, endpoint: "https://files.example.invalid" })
		)
	})
	it("distinguishes different buckets, regions, custom endpoints, and endpoint prefixes", () => {
		const fingerprint = cloudDestinationFingerprint(configuration)
		for (const replacement of [
			{ bucket: "other-bucket" },
			{ region: "ap-southeast-2" },
			{ endpoint: "https://objects.example.invalid" },
		])
			expect(cloudDestinationFingerprint({ ...configuration, ...replacement })).not.toBe(
				fingerprint
			)
		expect(
			cloudDestinationFingerprint({
				...configuration,
				endpoint: "https://objects.example.invalid/prefix",
			})
		).not.toBe(
			cloudDestinationFingerprint({
				...configuration,
				endpoint: "https://objects.example.invalid/other",
			})
		)
	})
	it("refuses missing destinations and embedded URL credentials or query strings", () => {
		for (const replacement of [
			{ bucket: "" },
			{ region: "" },
			{ endpoint: "https://user:secret@objects.invalid" },
			{ endpoint: "https://objects.invalid?token=secret" },
		])
			expect(() => cloudDestinationFingerprint({ ...configuration, ...replacement })).toThrow()
	})
})
