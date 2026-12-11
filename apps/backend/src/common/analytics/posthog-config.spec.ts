import { DEFAULT_POSTHOG_HOST, readPosthogConfig } from "./posthog-config"

describe("readPosthogConfig (OBS-5)", () => {
	it("is off unless the flag and a token are both set", () => {
		const warn = jest.fn()
		expect(readPosthogConfig({ POSTHOG_TOKEN: "phc_x" }, warn)).toBeUndefined()
		expect(warn).not.toHaveBeenCalled()
		expect(readPosthogConfig({ POSTHOG_ENABLED: "true" }, warn)).toBeUndefined()
		expect(warn).toHaveBeenCalledTimes(1)
		expect(readPosthogConfig({ POSTHOG_ENABLED: "true", POSTHOG_TOKEN: "phc_x" })).toEqual({
			token: "phc_x",
			host: DEFAULT_POSTHOG_HOST,
		})
	})
})
