import { DEFAULT_OTEL_SERVICE_NAME, isOtelEnabled, readOtelConfig } from "./otel-config"

describe("readOtelConfig (OBS-4)", () => {
	it("is off unless OTEL_ENABLED is true", () => {
		const warn = jest.fn()
		expect(readOtelConfig({}, warn)).toBeUndefined()
		expect(
			readOtelConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318" }, warn)
		).toBeUndefined()
		expect(
			readOtelConfig(
				{ OTEL_ENABLED: "1", OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318" },
				warn
			)
		).toBeUndefined()
		expect(warn).not.toHaveBeenCalled()
		expect(isOtelEnabled({ OTEL_ENABLED: " TRUE " })).toBe(true)
	})

	it("warns and stays off without a usable endpoint", () => {
		for (const endpoint of [undefined, "", "collector:4318", "ftp://collector"]) {
			const warn = jest.fn()
			expect(
				readOtelConfig({ OTEL_ENABLED: "true", OTEL_EXPORTER_OTLP_ENDPOINT: endpoint }, warn)
			).toBeUndefined()
			expect(warn).toHaveBeenCalledTimes(1)
		}
	})

	it("trims the trailing slash and defaults the service name", () => {
		expect(
			readOtelConfig({
				OTEL_ENABLED: "true",
				OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318/",
			})
		).toEqual({
			endpoint: "http://collector:4318",
			serviceName: DEFAULT_OTEL_SERVICE_NAME,
		})
		expect(
			readOtelConfig({
				OTEL_ENABLED: "true",
				OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.example",
				OTEL_SERVICE_NAME: "qe-api",
			})
		).toEqual({ endpoint: "https://otel.example", serviceName: "qe-api" })
	})
})
