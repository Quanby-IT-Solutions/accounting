import {
	asMobilePlatform,
	isOlderThan,
	normaliseAppVersion,
	parseAppVersion,
	requiredUpdate,
	resolveMobileMinVersions,
} from "./mobile-version"

jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))

describe("mobile version rules (REL-8)", () => {
	it("parses x.y.z and drops a +build suffix", () => {
		expect(parseAppVersion("1.2.3")).toEqual([1, 2, 3])
		expect(parseAppVersion("1.2.3+45")).toEqual([1, 2, 3])
		expect(parseAppVersion(" 10.0.1 ")).toEqual([10, 0, 1])
	})

	it("refuses anything that is not x.y.z", () => {
		for (const value of [
			"",
			"1",
			"1.2",
			"1.2.3.4",
			"v1.2.3",
			"1.2.x",
			"1.2.3-beta",
			undefined,
			null,
			123,
		]) {
			expect(parseAppVersion(value)).toBeNull()
		}
	})

	it("normalises to x.y.z", () => {
		expect(normaliseAppVersion("01.002.3+9")).toBe("1.2.3")
		expect(normaliseAppVersion("nope")).toBeNull()
	})

	it("compares as numbers, so 1.9.0 is older than 1.10.0", () => {
		expect(isOlderThan([1, 9, 0], [1, 10, 0])).toBe(true)
		expect(isOlderThan([1, 10, 0], [1, 9, 0])).toBe(false)
		expect(isOlderThan([1, 0, 0], [1, 0, 1])).toBe(true)
		expect(isOlderThan([1, 0, 1], [1, 0, 1])).toBe(false)
		expect(isOlderThan([2, 0, 0], [1, 99, 99])).toBe(false)
	})

	it("reads minimums from env; an invalid value counts as unset", () => {
		expect(resolveMobileMinVersions({})).toEqual({ android: null, ios: null })
		expect(
			resolveMobileMinVersions({
				MOBILE_MIN_VERSION_ANDROID: "1.0.1",
				MOBILE_MIN_VERSION_IOS: "1.2",
			})
		).toEqual({ android: "1.0.1", ios: null })
		expect(resolveMobileMinVersions({ MOBILE_MIN_VERSION_ANDROID: " 1.0.1+3 " })).toEqual({
			android: "1.0.1",
			ios: null,
		})
	})

	it("recognises android and ios, case-insensitively", () => {
		expect(asMobilePlatform("android")).toBe("android")
		expect(asMobilePlatform("iOS")).toBe("ios")
		expect(asMobilePlatform("ANDROID")).toBe("android")
		expect(asMobilePlatform("web")).toBeNull()
		expect(asMobilePlatform(undefined)).toBeNull()
	})

	describe("requiredUpdate", () => {
		const minimums = { android: "1.0.1", ios: null }

		it("never checks a request without a mobile platform", () => {
			expect(requiredUpdate(minimums, undefined, "0.0.1")).toBeNull()
			expect(requiredUpdate(minimums, "web", "0.0.1")).toBeNull()
		})

		it("passes a platform with no minimum", () => {
			expect(requiredUpdate(minimums, "ios", "0.0.1")).toBeNull()
		})

		it("passes a build at or above the minimum", () => {
			expect(requiredUpdate(minimums, "android", "1.0.1")).toBeNull()
			expect(requiredUpdate(minimums, "android", "1.0.1+7")).toBeNull()
			expect(requiredUpdate(minimums, "android", "1.10.0")).toBeNull()
		})

		it("requires an update for an older build", () => {
			expect(requiredUpdate(minimums, "android", "1.0.0")).toEqual({
				platform: "android",
				minimumVersion: "1.0.1",
			})
		})

		it("counts a missing or unreadable version as older", () => {
			expect(requiredUpdate(minimums, "android", undefined)).not.toBeNull()
			expect(requiredUpdate(minimums, "android", "garbage")).not.toBeNull()
			expect(requiredUpdate(minimums, ["Android"], [""])).not.toBeNull()
		})
	})
})
