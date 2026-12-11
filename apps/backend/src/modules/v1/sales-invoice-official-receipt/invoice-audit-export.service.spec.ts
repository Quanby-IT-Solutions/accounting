import { createHash } from "node:crypto"
import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { InvoiceAuditExportService } from "./invoice-audit-export.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))

function fixture() {
	const invoice = { id: 7, branchId: 3, terminalId: null, number: "INV-000007" }
	const scope = {
		actor: { id: "admin", isAdmin: true },
		companyId: "seller-a",
		branchId: 3,
	}
	const event = {
		id: 50,
		action: "post",
		module: "sales-invoice",
		entityName: "sales_invoice",
		entityId: "7",
		actorId: "accountant",
		occurredAt: new Date("2026-12-07T02:30:00Z"),
		previous: { status: "draft", accountNumber: "private-bank-account" },
		result: { status: "posted", apiToken: "private-token" },
	}
	const execute = jest
		.fn()
		.mockResolvedValueOnce({ rows: [invoice] })
		.mockResolvedValueOnce({ rows: [event] })
		.mockResolvedValue({ rows: [] })
	const transaction = jest.fn(async callback => callback({ execute }))
	const service = Object.create(InvoiceAuditExportService.prototype) as InvoiceAuditExportService
	Object.defineProperty(service, "db", { value: { transaction } })
	jest.mocked(requireCompanyBranchScope).mockResolvedValue(scope as never)
	return { service, execute, transaction, scope }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(recordWorkspaceAudit).mockResolvedValue(87)
})

it("exports scoped event metadata with status changes and records a digest of the downloaded bytes", async () => {
	const f = fixture()
	const result = await f.service.export("admin", 7)
	const contents = result.bytes.toString("utf8")
	const [invoiceQuery, eventQuery] = f.execute.mock.calls.map(([query]) =>
		new PgDialect().sqlToQuery(query)
	)
	expect(invoiceQuery?.sql).toMatch(/i\.company_id=\$\d/)
	expect(invoiceQuery?.sql).toMatch(/i\.branch_id=\$\d/)
	expect(invoiceQuery?.params).toEqual(expect.arrayContaining([7, "seller-a", 3]))
	expect(eventQuery?.sql).toMatch(/a\.company_id=\$\d/)
	expect(eventQuery?.sql).toContain("ORDER BY a.created_at,a.id")
	expect(JSON.parse(contents)).toMatchObject({
		format: "quanby-invoice-audit",
		version: 1,
		invoice: { id: 7, branchId: 3, number: "INV-000007" },
		eventCount: 1,
		events: [
			{
				action: "post",
				entityId: "7",
				actorId: "accountant",
				occurredAt: "2026-12-07T02:30:00.000Z",
				previous: { status: "draft" },
				result: { status: "posted" },
			},
		],
	})
	expect(contents).not.toContain("private-")
	expect(recordWorkspaceAudit).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId: "seller-a",
			branchId: 3,
			action: "export",
			entityId: "7",
			userId: "admin",
			newValues: expect.objectContaining({
				format: "quanby-invoice-audit",
				eventCount: 1,
				sha256: createHash("sha256").update(result.bytes).digest("hex"),
			}),
		})
	)
})

it("denies non-administrators before reading invoice or audit records", async () => {
	const f = fixture()
	f.scope.actor.isAdmin = false
	await expect(f.service.export("admin", 7)).rejects.toMatchObject({ status: 403 })
	expect(f.transaction).not.toHaveBeenCalled()
})

it("links downstream activity by source identity and includes safe adjustment references", async () => {
	const f = fixture()
	f.execute.mockReset().mockResolvedValueOnce({
		rows: [{ id: 7, branchId: 3, terminalId: null, number: "INV-000007" }],
	})
	f.execute.mockResolvedValueOnce({
		rows: [
			{
				id: 51,
				action: "export",
				module: "credit-memo",
				entityName: "Credit memo",
				entityId: "21",
				actorId: "accountant",
				occurredAt: new Date("2026-12-07T02:31:00Z"),
				previous: null,
				result: {
					documentNo: "CM-000021",
					originalInvoiceNo: "INV-000007",
					format: "quanby-credit-memo",
					note: "private adjustment reason",
				},
			},
		],
	})
	f.execute.mockResolvedValue({ rows: [] })
	const result = await f.service.export("admin", 7)
	const eventQuery = new PgDialect().sqlToQuery(f.execute.mock.calls[1]![0])
	expect(eventQuery.sql).toMatch(/a\.company_id=\$\d+/)
	expect(eventQuery.sql).toMatch(/d\.company_id=a\.company_id/)
	expect(eventQuery.sql).toMatch(/d\.branch_id IS NOT DISTINCT FROM \$\d+/)
	expect(eventQuery.sql).toMatch(/d\.original_sales_invoice_id=\$\d+/)
	expect(eventQuery.sql).toContain("d.id::text=a.entity_id")
	for (const [table, alias] of [
		["sales_payments", "p"],
		["sales_returns", "r"],
		["refund_transactions", "f"],
	]) {
		expect(eventQuery.sql).toContain(`FROM ${table} ${alias}`)
		expect(eventQuery.sql).toContain(`${alias}.sales_invoice_id=`)
		expect(eventQuery.sql).toContain(`${alias}.id::text=a.entity_id`)
	}
	const contents = result.bytes.toString("utf8")
	expect(JSON.parse(contents).events[0].result).toEqual({
		documentNo: "CM-000021",
		originalInvoiceNo: "INV-000007",
		format: "quanby-credit-memo",
	})
	expect(contents).not.toContain("private adjustment reason")
})

it("joins scoped operator events and includes immutable EIS queue, dispatch, and validation evidence", async () => {
	const f = fixture()
	const submissionId = "4ac34f71-9e0a-4cae-b8be-e58118843b8f"
	const submitId = "20987654-20261207-012345abcdef"
	const event = {
		id: 61,
		action: "update",
		module: "bir_eis",
		entityName: "eis_submission",
		entityId: submissionId,
		actorId: "admin",
		occurredAt: new Date("2026-12-07T02:29:00Z"),
		previous: null,
		result: {
			status: "queued",
			submitId,
			phase: "retry-requested",
			requestBody: "private-request",
		},
	}
	f.execute
		.mockReset()
		.mockResolvedValueOnce({
			rows: [{ id: 7, branchId: 3, terminalId: null, number: "INV-000007" }],
		})
		.mockResolvedValueOnce({ rows: [event] })
		.mockResolvedValueOnce({
			rows: [
				{
					submission: {
						id: submissionId,
						profile: "cas-v2.2",
						status: "rejected",
						createdAt: "2026-12-07T02:28:00+00:00",
						submittedAt: "2026-12-07T02:28:05+00:00",
						payloadSha256: "a".repeat(64),
						submitId,
					},
					attempt: {
						id: "attempt-start-id",
						attemptNo: 2,
						action: "submit",
						status: "rejected",
						startedAt: "2026-12-07T02:29:01+00:00",
						preparedAt: "2026-12-07T02:29:02+00:00",
						isRetransmission: true,
						completedAt: "2026-12-07T02:29:04+00:00",
						acknowledgmentId: "BIR-20261207102903-ACK",
						providerRespondedAt: "2026-12-07T02:29:03+00:00",
						resultCode: "EIS_REJECTED_SYN004",
						documentResults: [
							{
								invoiceUid: "202612072098765400000015",
								status: "rejected",
								code: "SYN004",
								description: "private-provider-content",
							},
						],
					},
				},
			],
		})
	const { bytes } = await f.service.export("admin", 7)
	const [, , evidenceQuery] = f.execute.mock.calls.map(([query]) =>
		new PgDialect().sqlToQuery(query)
	)
	const eventQuery = new PgDialect().sqlToQuery(f.execute.mock.calls[1]![0])
	expect(eventQuery.sql).toContain("a.module='bir_eis' AND a.entity_name='eis_submission'")
	expect(eventQuery.sql).toContain("e.company_id=a.company_id")
	expect(evidenceQuery?.sql).toContain("s.company_id=e.company_id")
	expect(evidenceQuery?.sql).toContain("c.company_id=e.company_id")
	expect(evidenceQuery?.sql).toContain("ON d.attempt_id=s.id")
	expect(evidenceQuery?.params).toEqual(["seller-a", 7, 5000])
	const contents = bytes.toString("utf8")
	expect(JSON.parse(contents)).toMatchObject({
		eventCount: 1,
		events: [{ entityId: submissionId, result: { submitId, phase: "retry-requested" } }],
		transmissions: [
			{
				id: submissionId,
				payloadSha256: "a".repeat(64),
				submitId,
				attempts: [
					{
						attemptNo: 2,
						isRetransmission: true,
						preparedAt: "2026-12-07T02:29:02+00:00",
						resultCode: "EIS_REJECTED_SYN004",
						rejectionMessage: "The document failed BIR schema validation.",
						documentResults: [
							{ code: "SYN004", message: "The document failed BIR schema validation." },
						],
					},
				],
			},
		],
	})
	expect(contents).not.toContain("private-")
})

it("denies an invoice absent from the authorized workspace", async () => {
	const f = fixture()
	f.execute.mockReset().mockResolvedValueOnce({ rows: [] })
	await expect(f.service.export("admin", 7)).rejects.toMatchObject({ status: 404 })
	expect(f.execute).toHaveBeenCalledTimes(1)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("does not return a file when the export event cannot be saved", async () => {
	const f = fixture()
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(new Error("audit insert failed"))
	await expect(f.service.export("admin", 7)).rejects.toMatchObject({
		status: 503,
		message: "The invoice audit export could not be recorded.",
	})
	const retry = fixture()
	jest.mocked(recordWorkspaceAudit).mockResolvedValueOnce(null)
	await expect(retry.service.export("admin", 7)).rejects.toMatchObject({ status: 503 })
})
