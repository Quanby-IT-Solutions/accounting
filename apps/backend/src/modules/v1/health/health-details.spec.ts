import { HealthCheckSchema } from "@repo/contracts/src/modules/v1/health/health.schema"

import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"

import { HealthService } from "./health.service"

jest.mock("@/common/database/database.client", () => ({
	db: { execute: jest.fn() },
}))
jest.mock("@/config/env.config", () => ({
	env: { NODE_ENV: "production", QCAS_MODULE_SCHEMA_STATUS: "ready", HEALTH_DETAILS: undefined },
}))

describe("HEALTH_DETAILS (API-2)", () => {
	beforeEach(() => {
		jest
			.mocked(db.execute)
			.mockReset()
			.mockResolvedValue({ rows: [] } as never)
	})

	it("unset keeps today's full body", async () => {
		const health = await new HealthService().check()
		expect(Object.keys(health).sort()).toEqual([
			"checks",
			"environment",
			"moduleSchema",
			"status",
			"timestamp",
			"uptime",
			"version",
		])
		expect(HealthCheckSchema.safeParse(health).success).toBe(true)
	})

	it.each([
		["up", "ok"],
		["down", "error"],
	] as const)(
		"minimal keeps only status, timestamp and checks.database.status (database %s)",
		async (database, status) => {
			jest.replaceProperty(env, "HEALTH_DETAILS", "minimal")
			if (database === "down")
				jest.mocked(db.execute).mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:5432"))
			const health = await new HealthService().check()
			expect(health).toEqual({
				status,
				timestamp: expect.any(String),
				checks: { database: { status: database } },
			})
			expect(JSON.stringify(health)).not.toContain("10.0.0.5")
			expect(HealthCheckSchema.safeParse(health).success).toBe(true)
		}
	)
})
