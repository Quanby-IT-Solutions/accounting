import assert from "node:assert/strict"
import test from "node:test"

import { HealthCheckSchema } from "../dist/modules/v1/health/health.schema.js"

const health = {
	status: "ok",
	timestamp: "2026-11-29T00:00:00.000Z",
	uptime: 1,
	version: "0.0.0",
	environment: "production",
	checks: { database: { status: "up" } },
}

test("health remains compatible with older servers without module schema diagnostics", () => {
	assert.equal(HealthCheckSchema.safeParse(health).success, true)
})

test("health exposes only the bounded module schema readiness values", () => {
	for (const moduleSchema of ["ready", "upgrade_required", "unknown"]) {
		assert.equal(HealthCheckSchema.parse({ ...health, moduleSchema }).moduleSchema, moduleSchema)
	}
	assert.equal(
		HealthCheckSchema.safeParse({ ...health, moduleSchema: "table_missing" }).success,
		false
	)
})
