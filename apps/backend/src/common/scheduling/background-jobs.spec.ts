import { backgroundJobsEnabled } from "./background-jobs"

describe("business scheduler ownership", () => {
	it("preserves existing schedules by default and supports an explicit secondary instance", () => {
		expect(backgroundJobsEnabled({})).toBe(true)
		expect(backgroundJobsEnabled({ BACKGROUND_JOBS_ENABLED: "true" })).toBe(true)
		expect(backgroundJobsEnabled({ BACKGROUND_JOBS_ENABLED: "false" })).toBe(false)
	})

	it("rejects ambiguous settings instead of treating false-like text as enabled", () => {
		for (const value of ["", "0", "no", "FALSE", "yes"])
			expect(() => backgroundJobsEnabled({ BACKGROUND_JOBS_ENABLED: value })).toThrow(
				"BACKGROUND_JOBS_ENABLED must be true or false"
			)
	})
})
