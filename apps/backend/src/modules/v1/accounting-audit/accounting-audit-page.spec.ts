import {
	ACCOUNTING_AUDIT_PAGE_WINDOW,
	AccountingAuditPageSchema,
	PageAccountingAuditEventsSchema,
} from "@repo/contracts/accounting-audit-schema"
import { refundTransactions, salesPayments, salesReturns } from "@repo/db/schema"

import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"
import { bindWorkspaceActor, runWorkspaceContext } from "@/common/security/workspace-context"

import { AccountingAuditController } from "./accounting-audit.controller"
import type { ListedAuditEvent } from "./accounting-audit.records"
import { AccountingAuditService, AUDIT_PAGE_WINDOW } from "./accounting-audit.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/config/api-versions.config", () => ({
	v1: { accountingAudit: { list: {}, page: {}, get: {}, export: {}, recordOutput: {} } },
}))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: (fn: unknown) => fn }) }))
jest.mock("@/common/security/orpc-http-error", () => ({
	withHttpErrors: (work: () => unknown) => work(),
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))

const admin = {
	id: "admin-1",
	companyId: "company-a",
	homeCompanyId: "company-a",
	name: "Admin",
	email: "admin@x.test",
	role: "super_administrator" as const,
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	branchId: 1,
	workspaceBranchId: 9 as number | null,
}

function event(id: number, overrides: Partial<ListedAuditEvent> = {}): ListedAuditEvent {
	return {
		id,
		companyId: "company-a",
		branchId: 9,
		userId: "admin-1",
		userName: "Admin",
		userRole: "super_administrator",
		action: "post",
		module: "sales-invoice",
		entityName: "sales_invoice",
		entityId: String(id),
		activity: `Event ${id}`,
		oldValues: null,
		newValues: { netAmount: "112.00" },
		ipAddress: null,
		userAgent: null,
		terminalId: null,
		reference: null,
		createdAt: "2026-12-10T02:00:00.000Z",
		sourceHref: null,
		origin: "audit_log",
		...overrides,
	}
}

function serviceWith(events: ListedAuditEvent[], found = new Map<unknown, unknown[]>()) {
	const service = new AccountingAuditService()
	const query = jest.fn(async (_input: unknown, _actorId: string) => events)
	const lookups: unknown[] = []
	Object.defineProperty(service, "query", { value: query })
	Object.defineProperty(service, "db", {
		value: {
			select: () => ({
				from: (table: unknown) => {
					lookups.push(table)
					return { innerJoin: () => ({ where: async () => found.get(table) ?? [] }) }
				},
			}),
		},
	})
	const page = (
		input: { limit: number; offset: number },
		workspaceBranchId: number | null = admin.workspaceBranchId
	) =>
		runWorkspaceContext(() => {
			const actor = { ...admin, workspaceBranchId }
			bindWorkspaceActor(actor, actor, "session-a")
			return service.page(input, admin.id)
		})
	return { page, query, lookups }
}

describe("RON-364 accounting audit pages", () => {
	it("cuts every page from the same window, the size of the CSV export", async () => {
		expect(AUDIT_PAGE_WINDOW).toBe(ACCOUNTING_AUDIT_PAGE_WINDOW)
		const { page, query } = serviceWith([5, 4, 3, 2, 1].map(id => event(id)))
		const first = await page({ limit: 2, offset: 0 })
		const last = await page({ limit: 2, offset: 4 })
		expect(first.rows.map(row => row.id)).toEqual([5, 4])
		expect(last.rows.map(row => row.id)).toEqual([1])
		expect(last).toMatchObject({ total: 5, truncated: false, limit: 2, offset: 4 })
		expect(query.mock.calls.map(([input]) => input)).toEqual([
			{ limit: 2_000, branchId: 9 },
			{ limit: 2_000, branchId: 9 },
		])
		expect(AccountingAuditPageSchema.safeParse(first).success).toBe(true)
	})

	it("takes the branch from the verified workspace; All branches has no branch filter", async () => {
		const { page, query } = serviceWith([])
		await page({ limit: 50, offset: 0 }, null)
		expect(query.mock.calls[0]![0]).toEqual({ limit: 2_000, branchId: undefined })
	})

	it("says when older events exist beyond the window", async () => {
		const { page } = serviceWith(Array.from({ length: 2_000 }, (_, index) => event(index + 1)))
		expect(await page({ limit: 1, offset: 0 })).toMatchObject({ total: 2_000, truncated: true })
	})

	it("names the invoice behind an invoice, payment, credit memo, refund or saved PDF", async () => {
		const { page, lookups } = serviceWith(
			[
				event(1, { entityId: "48" }),
				event(2, { entityName: "sales_payment", entityId: "7" }),
				event(3, { entityName: "sales_return", entityId: "8" }),
				event(4, { entityName: "refund_transaction", entityId: "9" }),
				event(5, {
					entityName: "transaction_documents",
					entityId: "0a1b",
					newValues: { invoiceId: 50 },
				}),
				event(6, { entityName: "Offline draft", entityId: "0a1b2c3d" }),
				event(7, { entityName: "sales_payment", entityId: "99" }),
			],
			new Map<unknown, unknown[]>([
				[salesPayments, [{ id: 7, invoiceId: 47 }]],
				[salesReturns, [{ id: 8, invoiceId: 46 }]],
				[refundTransactions, [{ id: 9, invoiceId: 45 }]],
			])
		)
		const { rows } = await page({ limit: 50, offset: 0 })
		// 99 is not a payment of this company, so it stays without a link.
		expect(rows.map(row => row.sourceInvoiceId)).toEqual([48, 47, 46, 45, 50, null, null])
		expect(lookups).toHaveLength(3)
	})

	it("looks nothing up when the page has only invoices", async () => {
		const { page, lookups } = serviceWith([event(1)])
		await page({ limit: 50, offset: 0 })
		expect(lookups).toEqual([])
	})

	it("refuses a page beyond the limits or a caller's own branch", () => {
		expect(PageAccountingAuditEventsSchema.parse({})).toEqual({ limit: 50, offset: 0 })
		expect(PageAccountingAuditEventsSchema.parse({ limit: "500", offset: "50" })).toEqual({
			limit: 500,
			offset: 50,
		})
		for (const input of [{ limit: 501 }, { offset: -1 }, { branchId: 2 }, { companyId: "b" }])
			expect(PageAccountingAuditEventsSchema.safeParse(input).success).toBe(false)
	})

	it("keeps the web's page grant and audits refusals of the routes the app calls", () => {
		const prototype = AccountingAuditController.prototype
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, AccountingAuditController)).toEqual({
			routes: ["/accounting/audit-trail"],
		})
		for (const name of ["page", "export", "recordOutput"] as const)
			expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, prototype[name])).toMatchObject({
				module: "accounting_audit",
			})
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, prototype.list)).toBeUndefined()
	})
})
