import { isParseableDsn, parseSampleRate, readSentryConfig } from "./sentry-config"

const DSN = "https://publickey@o0.ingest.sentry.io/123"

describe("readSentryConfig (OBS-3)", () => {
	it("is off unless SENTRY_ENABLED is true", () => {
		const warn = jest.fn()
		expect(readSentryConfig({ SENTRY_DSN: DSN }, warn)).toBeUndefined()
		expect(readSentryConfig({ SENTRY_ENABLED: "1", SENTRY_DSN: DSN }, warn)).toBeUndefined()
		expect(warn).not.toHaveBeenCalled()
	})

	it("warns and stays off without a parseable DSN", () => {
		for (const dsn of [undefined, "", "not a dsn", "https://o0.ingest.sentry.io/123"]) {
			const warn = jest.fn()
			expect(readSentryConfig({ SENTRY_ENABLED: "true", SENTRY_DSN: dsn }, warn)).toBeUndefined()
			expect(warn).toHaveBeenCalledTimes(1)
		}
	})

	it("defaults to errors only in the NODE_ENV environment", () => {
		expect(
			readSentryConfig({ SENTRY_ENABLED: "true", SENTRY_DSN: DSN, NODE_ENV: "production" })
		).toEqual({
			dsn: DSN,
			environment: "production",
			tracesSampleRate: 0,
		})
		expect(
			readSentryConfig({
				SENTRY_ENABLED: "true",
				SENTRY_DSN: DSN,
				SENTRY_ENVIRONMENT: "staging",
				SENTRY_TRACES_SAMPLE_RATE: "0.2",
			})
		).toMatchObject({ environment: "staging", tracesSampleRate: 0.2 })
	})

	it("parses DSNs and rates strictly", () => {
		expect(isParseableDsn(DSN)).toBe(true)
		expect(parseSampleRate("2")).toBe(0)
		expect(parseSampleRate("abc")).toBe(0)
		expect(parseSampleRate("1")).toBe(1)
	})
})
