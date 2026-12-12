import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { assertPlatformAdministrator } from "@/common/security/actor-policy"

import { OperationsReportService } from "./operations-report.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Operations report tests use an isolated fixture")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({ assertPlatformAdministrator: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

const requestId = "11111111-1111-4111-8111-111111111111"
const period = { from: "2026-11-01", to: "2026-11-30" }
const exercise = {
	exerciseType: "recovery",
	performedOn: "2026-11-30",
	result: "partial",
	planVersion: "DR-v3.1",
	evidenceReference: "EX-2026-008",
} as const

function fixture() {
	const execute = jest.fn()
	const tx = { execute }
	const transaction = jest.fn((callback: (tx: { execute: typeof execute }) => unknown) =>
		callback(tx)
	)
	const service = Object.create(OperationsReportService.prototype) as OperationsReportService
	Object.defineProperty(service, "db", { value: { execute, transaction } })
	return { execute, transaction, tx, service }
}

beforeEach(() => {
	jest.resetAllMocks()
	jest.mocked(assertPlatformAdministrator).mockResolvedValue({ companyId: "active" } as never)
})

it("denies non-platform actors and mismatched workspaces before querying metrics", async () => {
	const { execute, service } = fixture()
	jest.mocked(assertPlatformAdministrator).mockRejectedValueOnce(new ForbiddenException())
	await expect(service.report("member", { companyId: "active", ...period })).rejects.toThrow(
		ForbiddenException
	)
	await expect(
		service.capture("platform-admin", { companyId: "other", requestId })
	).rejects.toThrow(ForbiddenException)
	expect(execute).not.toHaveBeenCalled()
})

it("rejects reversed reporting periods before querying metrics", async () => {
	const { execute, service } = fixture()
	await expect(
		service.report("platform-admin", { companyId: "active", from: period.to, to: period.from })
	).rejects.toThrow(BadRequestException)
	expect(execute).not.toHaveBeenCalled()
})

it("reads managed-client totals only for the active home-company administrator", async () => {
	const { execute, service } = fixture()
	execute.mockResolvedValue({
		rows: [{ lastProbeAt: null, managedClientsOnboarded: 3, managedClientInvoiceSnapshots: 12 }],
	})
	const reportInput = { companyId: "active", ...period }
	jest.mocked(assertPlatformAdministrator).mockResolvedValueOnce({
		companyId: "active",
		homeCompanyId: "home",
		isAdmin: true,
		isClientWorkspace: true,
	} as never)
	const client = await service.report("platform-admin", reportInput)
	expect(client.metrics.find(metric => metric.key === "managedClientsOnboarded")).toBeUndefined()
	expect(new PgDialect().sqlToQuery(execute.mock.calls[0]![0]).sql).not.toContain(
		"manager.id = c.managing_firm_company_id"
	)

	jest.mocked(assertPlatformAdministrator).mockResolvedValueOnce({
		companyId: "active",
		homeCompanyId: "active",
		isAdmin: true,
	} as never)
	const home = await service.report("platform-admin", reportInput)
	expect(home.metrics).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ key: "managedClientsOnboarded", value: 3 }),
			expect.objectContaining({ key: "managedClientInvoiceSnapshots", value: 12 }),
		])
	)
	expect(new PgDialect().sqlToQuery(execute.mock.calls[1]![0]).sql).toContain(
		"manager.id = c.managing_firm_company_id"
	)
})

it("returns the saved sample on a retry and binds the write to the active company", async () => {
	const { execute, service } = fixture()
	execute
		.mockResolvedValueOnce({ rows: [{ connections: 6, connectionLimit: 100 }] })
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [{ observedAt: new Date("2026-12-07T03:00:00Z") }] })
	await expect(
		service.capture("platform-admin", { companyId: "active", requestId })
	).resolves.toEqual({
		observedAt: "2026-12-07T03:00:00.000Z",
	})
	const dialect = new PgDialect()
	const insert = dialect.sqlToQuery(execute.mock.calls[1]![0])
	const lookup = dialect.sqlToQuery(execute.mock.calls[2]![0])
	expect(insert.sql).toContain("ON CONFLICT (company_id, request_id) DO NOTHING")
	expect(insert.params).toEqual([
		"active",
		requestId,
		expect.any(Number),
		6,
		100,
		expect.any(Number),
		expect.any(Number),
	])
	expect(lookup.params).toEqual(["active", requestId])
})

it("verifies platform authority, company and completed date before recording an exercise", async () => {
	const { transaction, service } = fixture()
	jest.mocked(assertPlatformAdministrator).mockRejectedValueOnce(new ForbiddenException())
	await expect(
		service.recordExercise("member", { companyId: "active", requestId, ...exercise })
	).rejects.toThrow(ForbiddenException)
	await expect(
		service.recordExercise("platform-admin", { companyId: "other", requestId, ...exercise })
	).rejects.toThrow(ForbiddenException)
	await expect(
		service.recordExercise("platform-admin", {
			companyId: "active",
			requestId,
			...exercise,
			performedOn: "2999-01-01",
		})
	).rejects.toThrow(BadRequestException)
	await expect(
		service.recordExercise("platform-admin", {
			companyId: "active",
			requestId,
			...exercise,
			performedOn: "2024-02-31",
		})
	).rejects.toThrow(BadRequestException)
	expect(transaction).not.toHaveBeenCalled()
})

it("appends supplied exercise facts within a transaction and returns the audit ID", async () => {
	const { execute, tx, service } = fixture()
	execute.mockResolvedValue({ rows: [] })
	jest.mocked(recordWorkspaceAudit).mockResolvedValueOnce(45)
	await expect(
		service.recordExercise("platform-admin", { companyId: "active", requestId, ...exercise })
	).resolves.toEqual({ id: 45 })
	const lock = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
	expect(lock.sql).toContain("pg_advisory_xact_lock")
	expect(lock.params).toEqual(["continuity-exercise:active"])
	expect(recordWorkspaceAudit).toHaveBeenCalledWith(tx, {
		companyId: "active",
		userId: "platform-admin",
		action: "create",
		module: "continuity-exercise",
		entityName: "continuity-exercise",
		entityId: requestId,
		activity: "Recorded a completed continuity exercise",
		newValues: exercise,
	})
})

it("returns the existing audit ID for matching facts and rejects a mismatched retry", async () => {
	const { execute, service } = fixture()
	execute
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [{ id: 45, sameFacts: true }] })
	const input = { companyId: "active", requestId, ...exercise }
	await expect(service.recordExercise("platform-admin", input)).resolves.toEqual({ id: 45 })

	execute
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [{ id: 45, sameFacts: false }] })
	await expect(
		service.recordExercise("platform-admin", { ...input, result: "fail" })
	).rejects.toThrow(ConflictException)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})
