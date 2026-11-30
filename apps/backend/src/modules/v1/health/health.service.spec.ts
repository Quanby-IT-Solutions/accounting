import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"

import { HealthService } from "./health.service"

jest.mock("@/common/database/database.client", () => ({
	db: { execute: jest.fn() },
}))
jest.mock("@/config/env.config", () => ({
	env: { NODE_ENV: "test", QCAS_MODULE_SCHEMA_STATUS: "unknown" },
}))

describe("health module schema diagnostics", () => {
	beforeEach(() => {
		jest.restoreAllMocks()
		jest
			.mocked(db.execute)
			.mockReset()
			.mockResolvedValue({
				command: "SELECT",
				rowCount: 1,
				oid: 0,
				fields: [],
				rows: [{ "?column?": 1 }],
			})
	})

	it.each(["ready", "upgrade_required", "unknown"] as const)(
		"reports %s independently of database connectivity",
		async moduleSchema => {
			jest.replaceProperty(env, "QCAS_MODULE_SCHEMA_STATUS", moduleSchema)
			const health = await new HealthService().check()
			expect(health).toMatchObject({
				status: "ok",
				environment: "test",
				moduleSchema,
				checks: { database: { status: "up" } },
			})
			expect(db.execute).toHaveBeenCalledTimes(1)
		}
	)

	it("does not claim an upgrade when started without the production wrapper", async () => {
		const health = await new HealthService().check()
		expect(health.moduleSchema).toBe("unknown")
	})

	it("keeps database failure status separate from the startup schema result", async () => {
		jest.replaceProperty(env, "QCAS_MODULE_SCHEMA_STATUS", "ready")
		jest.mocked(db.execute).mockRejectedValueOnce(new Error("Database unavailable"))
		const health = await new HealthService().check()
		expect(health).toMatchObject({
			status: "error",
			moduleSchema: "ready",
			checks: { database: { status: "down", message: "Database unavailable" } },
		})
	})
})
