import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common"

import { assertPlatformAdministrator } from "@/common/security/actor-policy"

import { IncidentReportsService } from "./incident-reports.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Use an isolated test database")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({ assertPlatformAdministrator: jest.fn() }))

const companyId = "fixture-company"
const discoveredAt = "2026-11-28T02:00:00.000Z"
const input = {
	companyId,
	requestId: "2e0000bd-82d0-4b49-9acc-0a0a4076efaa",
	category: "availability" as const,
	nature: "Synthetic interruption",
	affectedSystems: "Invoice PDF archive example",
	discoveredAt,
}
const closure = {
	companyId,
	id: "15",
	containedAt: "2026-11-28T03:00:00.000Z",
	resolvedAt: "2026-11-28T04:00:00.000Z",
	correctiveAction: "Restored test service and verified receipt retrieval.",
	prevention: "Added a health alarm in the test environment.",
}

function fixture() {
	const execute = jest.fn()
	const service = Object.create(IncidentReportsService.prototype) as IncidentReportsService
	Object.defineProperty(service, "db", { value: { execute } })
	return { execute, service }
}

beforeEach(() => {
	jest.resetAllMocks()
	jest.mocked(assertPlatformAdministrator).mockResolvedValue({
		id: "platform-operator",
		companyId,
	} as never)
})

it("requires platform administration and the selected company before any incident query", async () => {
	const { execute, service } = fixture()
	await expect(service.list("platform-operator", { companyId: "other" })).rejects.toBeInstanceOf(
		ForbiddenException
	)
	jest.mocked(assertPlatformAdministrator).mockRejectedValueOnce(new ForbiddenException())
	await expect(service.create("workspace-admin", input)).rejects.toBeInstanceOf(ForbiddenException)
	expect(execute).not.toHaveBeenCalled()
})

it("reports the discovery deadline and preserves unknown discovery on legacy records", async () => {
	const { execute, service } = fixture()
	const entry = {
		id: "15",
		category: input.category,
		nature: input.nature,
		affectedSystems: input.affectedSystems,
		discoveredAt: new Date(discoveredAt),
		startedAt: new Date(discoveredAt),
		containedAt: null,
		resolvedAt: null,
		correctiveAction: null,
		prevention: null,
		createdAt: new Date(discoveredAt),
	}
	execute.mockResolvedValue({
		rows: [entry, { ...entry, id: "14", category: null, discoveredAt: null }],
	})
	const { entries } = await service.list("platform-operator", { companyId })
	expect(entries[0]).toMatchObject({ reportingDeadline: "2026-11-29T02:00:00.000Z" })
	expect(entries[1]).toMatchObject({ discoveredAt: null, reportingDeadline: null })
})

it("rejects a resolution before containment without querying incident records", async () => {
	const { execute, service } = fixture()
	await expect(
		service.resolve("platform-operator", { ...closure, resolvedAt: discoveredAt })
	).rejects.toBeInstanceOf(BadRequestException)
	expect(execute).not.toHaveBeenCalled()
})

it("does not reveal whether an incident exists outside the active company", async () => {
	const { execute, service } = fixture()
	execute.mockResolvedValue({ rows: [] })
	await expect(service.resolve("platform-operator", closure)).rejects.toBeInstanceOf(
		NotFoundException
	)
})
