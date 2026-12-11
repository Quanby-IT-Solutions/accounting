import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"

import { HealthService } from "./health.service"

jest.mock("@/common/database/database.client", () => ({ db: { execute: jest.fn() } }))
jest.mock("@/config/env.config", () => ({
	env: { NODE_ENV: "test", QCAS_MODULE_SCHEMA_STATUS: "unknown" },
}))

describe("health Redis check (RED-2)", () => {
	beforeEach(() => {
		jest
			.mocked(db.execute)
			.mockReset()
			.mockResolvedValue({ rows: [] } as never)
		delete (env as { HEALTH_DETAILS?: string }).HEALTH_DETAILS
	})

	it("has no redis entry without a Redis client (REDIS_URL unset)", async () => {
		const health = await new HealthService().check()
		expect(Object.keys(health.checks)).toEqual(["database"])
	})

	it("reports redis up next to the database", async () => {
		const health = await new HealthService({ ping: jest.fn(async () => "PONG") } as never).check()
		expect(health.checks).toEqual({ database: { status: "up" }, redis: { status: "up" } })
	})

	it("answers within 1 s with status ok when Redis is blackholed", async () => {
		const started = Date.now()
		const health = await new HealthService({
			ping: jest.fn(() => new Promise(() => undefined)),
		} as never).check()
		expect(Date.now() - started).toBeLessThan(1_000)
		expect(health.status).toBe("ok")
		expect(health.checks.redis).toMatchObject({ status: "down" })
	})

	it("leaves redis out of the minimal body", async () => {
		;(env as { HEALTH_DETAILS?: string }).HEALTH_DETAILS = "minimal"
		const health = await new HealthService({
			ping: jest.fn(() => new Promise(() => undefined)),
		} as never).check()
		expect(health.checks).toEqual({ database: { status: "up" } })
	})
})
