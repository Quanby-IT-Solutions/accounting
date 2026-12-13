import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { recordAuditEvent } from "@repo/db/audit-log"
import { auditLogs, salesInvoices } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { salesInvoiceAuditEvent, salesInvoiceAuditValues } from "@/common/audit/sales-invoice-audit"
import { bindWorkspaceActor, runWorkspaceContext } from "@/common/security/workspace-context"

import { AccountingAuditService } from "./accounting-audit.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

type StoredAudit = Record<string, any> & {
	id: number
	companyId: string | null
	branchId: number | null
}

function auditDatabase(
	rows: StoredAudit[],
	sources = new Map<unknown, Array<Record<string, unknown>>>(),
	users = new Map<string, string>()
) {
	let nextId = 1
	let lastSql = ""
	let lastAuditSql = ""
	let selectedActorName = ""
	const sourceChain = (table: unknown) => {
		let compiled = { sql: "", params: [] as unknown[] }
		const chain = {
			leftJoin: () => chain,
			innerJoin: () => chain,
			where: (clause: Parameters<PgDialect["sqlToQuery"]>[0]) => {
				compiled = new PgDialect().sqlToQuery(clause)
				lastSql = compiled.sql
				return chain
			},
			orderBy: () => chain,
			limit: async () => {
				const companyId = compiled.params.find(value => typeof value === "string")
				return (sources.get(table) ?? []).filter(row => !companyId || row.companyId === companyId)
			},
		}
		return chain
	}
	const db = {
		insert: (table: unknown) => ({
			values: (value: Record<string, unknown>) => {
				if (table !== auditLogs) throw new Error("Audit writer inserted an unexpected table.")
				const row = {
					id: nextId++,
					createdAt: new Date(),
					companyId: null,
					branchId: null,
					...value,
				} as StoredAudit
				rows.push(row)
				const pending = Promise.resolve()
				return Object.assign(pending, { returning: async () => [{ id: row.id }] })
			},
		}),
		select: (fields?: { userName?: SQL }) => ({
			from: (table: unknown) => {
				if (table !== auditLogs) return sourceChain(table)
				if (fields?.userName) selectedActorName = new PgDialect().sqlToQuery(fields.userName).sql
				return {
					leftJoin: () => ({
						where: (clause: Parameters<PgDialect["sqlToQuery"]>[0]) => ({
							orderBy: () => ({
								limit: async () => {
									const compiled = new PgDialect().sqlToQuery(clause)
									lastSql = compiled.sql
									lastAuditSql = compiled.sql
									const companyId = compiled.params.find(value => typeof value === "string")
									const restrictsBranch = compiled.sql.includes("branch_id")
									const includeUnassigned = compiled.sql.includes("is null")
									const branchId = restrictsBranch
										? compiled.params.find(value => typeof value === "number")
										: undefined
									return rows
										.filter(row => {
											if (row.companyId !== companyId) return false
											if (!restrictsBranch || typeof branchId !== "number") return true
											return (
												row.branchId === branchId || (includeUnassigned && row.branchId === null)
											)
										})
										.map(event => ({
											event,
											userName: event.userName || users.get(event.userId) || null,
											userRole: "super_administrator",
										}))
								},
							}),
						}),
					}),
				}
			},
		}),
	}
	return {
		db,
		sql: () => lastSql,
		auditSql: () => lastAuditSql,
		actorNameProjection: () => selectedActorName,
	}
}

const admin = {
	id: "admin-1",
	companyId: "company-a",
	homeCompanyId: "company-a",
	name: "Quanby Admin",
	email: "admin@quanby.com",
	role: "super_administrator" as const,
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	branchId: 1,
}

const invoice = {
	id: 47,
	companyId: "company-a",
	branchId: 9,
	terminalId: 3,
	invoiceNo: "000000000047",
	receiptNo: "000000000047",
	status: "posted",
	salesType: "cash",
	documentType: "sales_invoice",
	netAmount: "112.00",
	balanceDue: "0.00",
	outputVatAmount: "12.00",
	discountAmount: "0.00",
}

describe("automatic audit trail", () => {
	it("uses the saved actor name or the joined account name for display and search", async () => {
		const rows: StoredAudit[] = []
		const store = auditDatabase(rows, undefined, new Map([[admin.id, "Current Operator"]]))
		const service = new AccountingAuditService()
		Object.defineProperty(service, "db", { value: store.db })
		const evidence = {
			companyId: admin.companyId,
			action: "export",
			module: "tax-management",
			entityName: "tax_reconciliation_schedule",
			activity: "Exported a reconciliation schedule",
		} as const
		await recordAuditEvent(store.db, { ...evidence, userId: admin.id, userName: "Saved Operator" })
		await recordAuditEvent(store.db, { ...evidence, userId: admin.id })
		await recordAuditEvent(store.db, evidence)
		const events = await runWorkspaceContext(async () => {
			bindWorkspaceActor(admin, admin, "session-name")
			const result = await service.list({}, admin.id)
			await service.list({ search: "Current Operator" }, admin.id)
			return result
		})

		const name = `coalesce(nullif("audit_logs"."user_name", ''), "users"."name")`
		expect(store.actorNameProjection()).toBe(name)
		expect(store.auditSql()).toContain(`${name} ilike `)
		expect(events.map(event => [event.id, event.userName])).toEqual(
			expect.arrayContaining([
				[1, "Saved Operator"],
				[2, "Current Operator"],
				[3, null],
			])
		)
	})

	it("returns a posted invoice, an edit, and a void under default filters", async () => {
		const rows: StoredAudit[] = []
		const store = auditDatabase(rows)
		const service = new AccountingAuditService()
		Object.defineProperty(service, "db", { value: store.db })
		const events = await runWorkspaceContext(async () => {
			bindWorkspaceActor(admin, admin, "session-a")
			await recordWorkspaceAudit(
				store.db,
				salesInvoiceAuditEvent({ action: "post", invoice, userId: admin.id })
			)
			await recordWorkspaceAudit(
				store.db,
				salesInvoiceAuditEvent({
					action: "update",
					invoice: { ...invoice, status: "draft", netAmount: "100.00" },
					userId: admin.id,
					before: {
						status: "draft",
						netAmount: "90.00",
						password: "secret",
						email: "person@example.com",
					},
				})
			)
			await recordWorkspaceAudit(
				store.db,
				salesInvoiceAuditEvent({
					action: "void",
					invoice: { ...invoice, status: "voided" },
					userId: admin.id,
					before: salesInvoiceAuditValues(invoice),
				})
			)
			await recordAuditEvent(
				store.db,
				salesInvoiceAuditEvent({
					action: "post",
					invoice: { ...invoice, id: 99, companyId: "company-b", invoiceNo: "000000000099" },
					userId: "other",
				})
			)
			return service.list({}, admin.id)
		})

		expect(store.sql()).not.toContain("branch_id")
		expect(events.map(event => event.action).sort()).toEqual(["post", "update", "void"])
		expect(events.every(event => event.companyId === "company-a")).toBe(true)
		expect(events.every(event => event.reference === "000000000047")).toBe(true)
		expect(events.every(event => event.userName === "Quanby Admin")).toBe(true)
		expect(events.every(event => event.branchId === 9 && event.terminalId === 3)).toBe(true)
		const edited = events.find(event => event.action === "update")
		expect(edited?.oldValues).toMatchObject({
			password: "••••••",
			email: "••••••",
			netAmount: "90.00",
		})
		expect(edited?.newValues).toMatchObject({ status: "draft", invoiceNo: "000000000047" })
		expect(events.find(event => event.action === "void")?.newValues).toMatchObject({
			status: "voided",
		})
	})

	it("keeps a branch-assigned accountant inside that branch when no branch filter is entered", async () => {
		const rows: StoredAudit[] = []
		const store = auditDatabase(rows)
		const service = new AccountingAuditService()
		Object.defineProperty(service, "db", { value: store.db })
		const accountant = { ...admin, id: "accountant-1", role: "accountant" as const, isAdmin: false }
		const events = await runWorkspaceContext(async () => {
			bindWorkspaceActor(accountant, accountant, "session-b")
			await recordAuditEvent(
				store.db,
				salesInvoiceAuditEvent({ action: "post", invoice, userId: accountant.id })
			)
			return service.list({}, accountant.id)
		})
		expect(store.sql()).toContain("branch_id")
		expect(events).toEqual([])
	})

	it("reads a posted invoice that has no audit log and skips a duplicate post", async () => {
		const rows: StoredAudit[] = []
		const posted = {
			id: 48,
			companyId: "company-a",
			branchId: 2,
			terminalId: 4,
			cashierId: "cashier-1",
			userName: "Cashier",
			userRole: "accountant",
			invoiceNo: "000000000048",
			receiptNo: "000000000048",
			status: "posted",
			netAmount: "100.00",
			balanceDue: "0.00",
			outputVatAmount: "10.71",
			createdAt: new Date("2026-11-20T02:00:00.000Z"),
			postedAt: new Date("2026-11-20T02:05:00.000Z"),
		}
		const sources = new Map<unknown, Array<Record<string, unknown>>>([
			[
				salesInvoices,
				[
					posted,
					{
						...posted,
						id: 99,
						companyId: "company-b",
						invoiceNo: "000000000099",
						receiptNo: "000000000099",
					},
				],
			],
		])
		const store = auditDatabase(rows, sources)
		const service = new AccountingAuditService()
		Object.defineProperty(service, "db", { value: store.db })
		await recordWorkspaceAudit(
			store.db,
			salesInvoiceAuditEvent({
				action: "post",
				invoice: { ...invoice, id: 48, invoiceNo: "000000000048", branchId: 2, terminalId: 4 },
				userId: admin.id,
			})
		)
		const events = await runWorkspaceContext(() => {
			bindWorkspaceActor(admin, admin, "session-c")
			return service.list({}, admin.id)
		})
		const invoiceEvents = events.filter(event => event.reference === "000000000048")
		expect(invoiceEvents.map(event => event.action).sort()).toEqual(["create", "post"])
		expect(invoiceEvents.filter(event => event.action === "post")).toHaveLength(1)
		expect(invoiceEvents.find(event => event.action === "post")?.origin).toBe("audit_log")
		expect(invoiceEvents.find(event => event.action === "create")).toMatchObject({
			origin: "record",
			userName: "Cashier",
			branchId: 2,
			terminalId: 4,
			newValues: expect.objectContaining({ netAmount: "100.00", invoiceNo: "000000000048" }),
		})
		expect(events.some(event => event.reference === "000000000099")).toBe(false)
	})
})
