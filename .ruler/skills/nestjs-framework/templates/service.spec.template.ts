// TEMPLATE: Jest spec for accounting (next to the file: {{entity-name}}.service.spec.ts).
// Builds the service directly and mocks the boundaries. Unit tests NEVER connect
// to a database: @repo/db/client is mocked so createDBClient throws if called.
// Placeholders: {{EntityName}} Pascal, {{entity-name}} kebab.
// Model: apps/backend/src/modules/v1/invoice-reports/invoice-reports.service.spec.ts
//
// Run: pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/modules/v1/{{entity-name}}/{{entity-name}}.service.spec.ts
// Never edit an existing spec to make a change pass.
import { ForbiddenException, NotFoundException } from "@nestjs/common"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { {{EntityName}}Service } from "./{{entity-name}}.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("{{EntityName}} tests must not connect to a database")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))

const actor = { id: "actor", companyId: "company-a", isAdmin: false }

// Replace the private client with a chainable fake that records the where clause.
function serviceWithRows(rows: unknown[]) {
	const where = jest.fn(() => ({ limit: jest.fn(async () => rows) }))
	const db = { select: jest.fn(() => ({ from: jest.fn(() => ({ where })) })) }
	const service = Object.create({{EntityName}}Service.prototype) as {{EntityName}}Service
	Object.assign(service, { db })
	return { service, where }
}

describe("{{EntityName}}Service", () => {
	beforeEach(() => jest.mocked(requireCompanyActor).mockResolvedValue(actor as never))

	it("refuses an actor without a company", async () => {
		jest.mocked(requireCompanyActor).mockRejectedValueOnce(new ForbiddenException())
		const { service } = serviceWithRows([])
		await expect(service.get({ id: 1 } as never, "actor")).rejects.toBeInstanceOf(ForbiddenException)
	})

	it("returns 404 for a record outside the actor's company", async () => {
		const { service, where } = serviceWithRows([])
		await expect(service.get({ id: 1 } as never, "actor")).rejects.toBeInstanceOf(NotFoundException)
		expect(where).toHaveBeenCalledTimes(1) // scoped in the query, not fetch-then-check
	})

	it("keeps money as a decimal string (P05)", async () => {
		const { service } = serviceWithRows([{ id: 1, name: "Buyer", amount: "100.10" }])
		const item = await service.get({ id: 1 } as never, "actor")
		expect(item).toMatchObject({ amount: "100.10" })
	})
})
