import { hashAnalyticsId } from "./analytics-id"
import { FeatureFlagsService } from "./feature-flags.service"
import { getPosthogClient } from "./posthog-client"

jest.mock("./posthog-client", () => ({ POSTHOG_FLAG_TIMEOUT_MS: 400, getPosthogClient: jest.fn() }))

const flagsReturning = (value: unknown) => ({
	evaluateFlags: jest.fn(async () => ({ getFlag: () => value })),
})

describe("FeatureFlagsService (OBS-5)", () => {
	it("returns the code default when PostHog is off", async () => {
		jest.mocked(getPosthogClient).mockResolvedValue(null)
		const flags = new FeatureFlagsService()
		await expect(flags.isEnabled("new-invoice-list", "user-1")).resolves.toBe(false)
		await expect(flags.isEnabled("new-invoice-list", "user-1", true)).resolves.toBe(true)
	})

	it("uses PostHog's answer with a hashed distinct ID", async () => {
		const client = flagsReturning(true)
		jest.mocked(getPosthogClient).mockResolvedValue(client as never)
		await expect(new FeatureFlagsService().isEnabled("f", "user-1")).resolves.toBe(true)
		expect(client.evaluateFlags).toHaveBeenCalledWith(hashAnalyticsId("user", "user-1"), {
			flagKeys: ["f"],
		})
		expect(hashAnalyticsId("user", "user-1")).not.toContain("user-1")
	})

	it("falls back to the code default when PostHog has no answer, errors or is slow (within 500 ms)", async () => {
		jest.mocked(getPosthogClient).mockResolvedValue(flagsReturning(undefined) as never)
		await expect(new FeatureFlagsService().isEnabled("f", "u", true)).resolves.toBe(true)

		jest
			.mocked(getPosthogClient)
			.mockResolvedValue({
				evaluateFlags: jest.fn(() => Promise.reject(new Error("down"))),
			} as never)
		await expect(new FeatureFlagsService().isEnabled("f", "u", true)).resolves.toBe(true)

		jest
			.mocked(getPosthogClient)
			.mockResolvedValue({ evaluateFlags: jest.fn(() => new Promise(() => undefined)) } as never)
		const started = Date.now()
		await expect(new FeatureFlagsService().isEnabled("f", "u", false)).resolves.toBe(false)
		expect(Date.now() - started).toBeLessThan(500)
	})
})
