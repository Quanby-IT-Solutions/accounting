import {
	isBuyerLinkPath,
	isThrottleExemptPath,
	resolveThrottleSettings,
} from "@/common/throttle/throttle.config"

describe("global API throttler settings (API-4)", () => {
	it("is off by default", () => {
		expect(resolveThrottleSettings({})).toEqual({ enabled: false })
		expect(
			resolveThrottleSettings({ THROTTLE_ENABLED: "1", AUTH_CLIENT_ADDRESS_MODE: "trusted" })
		).toEqual({ enabled: false })
	})

	it("stays off with one warning unless client addresses are trusted", () => {
		const settings = resolveThrottleSettings({ THROTTLE_ENABLED: "true" })
		expect(settings.enabled).toBe(false)
		expect(settings).toHaveProperty("warning", expect.stringContaining("AUTH_CLIENT_ADDRESS_MODE"))
	})

	it("uses 600 per 60 s and 10 per 60 s unless configured", () => {
		expect(
			resolveThrottleSettings({ THROTTLE_ENABLED: "true", AUTH_CLIENT_ADDRESS_MODE: "trusted" })
		).toEqual({
			enabled: true,
			ttl: 60_000,
			limit: 600,
			strictTtl: 60_000,
			strictLimit: 10,
		})
		expect(
			resolveThrottleSettings({
				THROTTLE_ENABLED: "true",
				AUTH_CLIENT_ADDRESS_MODE: "trusted",
				THROTTLE_LIMIT: "5",
				THROTTLE_STRICT_LIMIT: "abc",
			})
		).toMatchObject({ limit: 5, strictLimit: 10 })
	})

	it.each([
		"/api/v1/einvoice/offline-serial-sync",
		"/api/v1/einvoice/offline-blocks?x=1",
		"/api/v1/ocr/source-document",
		"/api/v1/upload/file",
		"/api/v1/health",
	])("exempts %s from the default throttler", path => expect(isThrottleExemptPath(path)).toBe(true))

	it("keeps other routes throttled", () => {
		expect(isThrottleExemptPath("/api/v1/sales-invoice-official-receipt/invoices")).toBe(false)
		expect(isThrottleExemptPath("/api/v1/healthz")).toBe(false)
	})

	it("applies the strict throttler only to the buyer link and its PDF", () => {
		expect(isBuyerLinkPath("/api/v1/einvoice/buyer/abc123")).toBe(true)
		expect(isBuyerLinkPath("/api/v1/einvoice/buyer/abc123/pdf")).toBe(true)
		expect(isBuyerLinkPath("/api/v1/einvoice/buyer-link")).toBe(false)
		expect(isBuyerLinkPath("/api/v1/einvoice/buyer-delivery-history/4")).toBe(false)
	})
})
