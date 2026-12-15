/**
 * `db.execute` returns timestamp columns as PostgreSQL's text, not as Date objects.
 * Each service below reads such rows, so it must accept the text form.
 */
import { assertPlatformAdministrator, requireCompanyActor } from "@/common/security/actor-policy"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { IncidentReportsService } from "./incident-reports/incident-reports.service"
import { OperationsReportService } from "./operations-report/operations-report.service"
import { ReleaseLogService } from "./release-log/release-log.service"
import { InvoiceAuditExportService } from "./sales-invoice-official-receipt/invoice-audit-export.service"
import { ServiceNoticesService } from "./service-notices/service-notices.service"
import { SupportService } from "./support/support.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("@/common/security/actor-policy", () => ({
	assertPlatformAdministrator: jest.fn(),
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => true),
	isCompanyAdministrator: jest.fn(() => true),
	canWriteCompanyAccounting: jest.fn(() => true),
}))

const actor = { id: "admin", companyId: "company-a", isAdmin: true, name: "Admin" }
const stored = "2026-12-07 02:30:00.123456+00"
const expected = "2026-12-07T02:30:00.123Z"

function service<T>(type: { prototype: T }, ...responses: Record<string, unknown>[][]): T {
	const execute = jest.fn(async () => ({ rows: responses.shift() ?? [] }))
	const instance = Object.create(type.prototype as object) as T
	Object.defineProperty(instance, "db", {
		value: {
			execute,
			transaction: (run: (db: { execute: typeof execute }) => unknown) => run({ execute }),
		},
	})
	return instance
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
	jest.mocked(assertPlatformAdministrator).mockResolvedValue(actor as never)
})

it("lists support tickets", async () => {
	const support = service(
		SupportService,
		[{ id: "1", createdAt: stored, firstResponseAt: stored }],
		[]
	)
	const { tickets } = await support.list(actor.id)
	expect(tickets[0]).toMatchObject({ createdAt: expected, firstResponseAt: expected })
})

it("lists and acknowledges service notices", async () => {
	const listed = service(ServiceNoticesService, [
		{ id: "1", createdAt: stored, acknowledgedAt: stored },
		{ id: "2", createdAt: stored, acknowledgedAt: null },
	])
	const { entries } = await listed.list(actor.id)
	expect(entries[0]).toMatchObject({ createdAt: expected, acknowledgedAt: expected })
	expect(entries[1]).toMatchObject({ acknowledgedAt: null })

	const first = service(ServiceNoticesService, [{ acknowledgedAt: stored }])
	await expect(first.acknowledge(actor.id, "1")).resolves.toEqual({ acknowledgedAt: expected })
	const repeat = service(ServiceNoticesService, [], [{ acknowledgedAt: stored }])
	await expect(repeat.acknowledge(actor.id, "1")).resolves.toEqual({ acknowledgedAt: expected })
})

it("lists the release log", async () => {
	const releases = service(ReleaseLogService, [{ id: "1", createdAt: stored, deployedAt: stored }])
	const { entries } = await releases.list(actor.id, {})
	expect(entries[0]).toMatchObject({ createdAt: expected, deployedAt: expected })
})

it("lists incident reports and signals", async () => {
	const listed = service(IncidentReportsService, [
		{
			id: "1",
			startedAt: stored,
			createdAt: stored,
			discoveredAt: stored,
			containedAt: null,
			resolvedAt: null,
			resolutionRecordedAt: null,
		},
	])
	const { entries } = await listed.list(actor.id, { companyId: actor.companyId })
	expect(entries[0]).toMatchObject({
		startedAt: expected,
		discoveredAt: expected,
		containedAt: null,
		reportingDeadline: "2026-12-08T02:30:00.123Z",
	})

	const signals = service(IncidentReportsService, [{ reference: "PDF-1", sourceAt: stored }])
	await expect(signals.signals(actor.id, { companyId: actor.companyId })).resolves.toEqual([
		{ reference: "PDF-1", sourceAt: expected },
	])
})

it("records and re-reads an operations probe", async () => {
	const input = { companyId: actor.companyId, requestId: "00000000-0000-4000-8000-000000000001" }
	const reading = { connections: 1, connectionLimit: 100 }
	const first = service(OperationsReportService, [reading], [{ observedAt: stored }])
	await expect(first.capture(actor.id, input)).resolves.toEqual({ observedAt: expected })
	const retry = service(OperationsReportService, [reading], [], [{ observedAt: stored }])
	await expect(retry.capture(actor.id, input)).resolves.toEqual({ observedAt: expected })
})

it("exports an invoice audit trail", async () => {
	jest.mocked(requireCompanyBranchScope).mockResolvedValue({
		actor,
		companyId: actor.companyId,
		branchId: 3,
	} as never)
	const audit = service(
		InvoiceAuditExportService,
		[{ id: 7, branchId: 3, terminalId: null, number: "INV-000007" }],
		[{ id: 1, entityId: "7", occurredAt: stored, previous: null, result: null }]
	)
	const { bytes } = await audit.export(actor.id, 7)
	expect(JSON.parse(bytes.toString("utf8")).events[0].occurredAt).toBe(expected)
})
