import { rateLimitedWarn, settleWithin } from "./setup"

describe("telemetry setup helpers (OBS-4)", () => {
	it("logs export failures at most once per minute", () => {
		let now = 0
		const warn = jest.fn()
		const report = rateLimitedWarn(warn, 60_000, () => now)
		for (now = 0; now < 60_000; now += 5_000) report(new Error("connect ECONNREFUSED"))
		expect(warn).toHaveBeenCalledTimes(1)
		now = 60_000
		report(new Error("connect ECONNREFUSED"))
		expect(warn).toHaveBeenCalledTimes(2)
		expect(warn.mock.calls[1][0]).toContain("11 more since the last warning")
	})

	it("stops waiting for a flush after the limit", async () => {
		const onTimeout = jest.fn()
		await settleWithin(new Promise(() => undefined), 10, onTimeout)
		expect(onTimeout).toHaveBeenCalledTimes(1)
	})
})
