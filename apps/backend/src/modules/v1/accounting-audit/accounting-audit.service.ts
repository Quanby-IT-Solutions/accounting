import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	glJournalEntries,
	refundTransactions,
	salesInvoices,
	salesPayments,
	salesReturns,
	users,
	voidTransactions,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs } from "@/config/contract-types"

import {
	auditTrailExportHeader,
	auditTrailExportRow,
	escapeCsvCell,
	findAuditReference,
	maskAuditValues,
} from "./accounting-audit-format"
import {
	journalRecordEvents,
	mergeRecordedAndDerived,
	paymentRecordEvents,
	publishAuditEvents,
	refundRecordEvents,
	returnRecordEvents,
	salesInvoiceRecordEvents,
	voidRecordEvents,
	type ListedAuditEvent,
} from "./accounting-audit.records"
import { accountingSourceHref } from "./accounting-audit.rules"
import { resolveAuditBranchScope, seesEntireWorkspaceAudit } from "./accounting-audit.scope"

type ListInput = NonNullable<V1Inputs["accountingAudit"]["list"]>
/** The parsed query: the contract coerces and defaults both values. */
type PageInput = { limit: number; offset: number }
type ExportInput = V1Inputs["accountingAudit"]["export"]
type EventOutput = ListedAuditEvent

/**
 * RON-364: every page is cut from this one window, the CSV export's size, so
 * pages never overlap and match the export. Equals the contract's
 * ACCOUNTING_AUDIT_PAGE_WINDOW (a spec pins it).
 */
export const AUDIT_PAGE_WINDOW = 2_000

const ACTIONS = new Set([
	"create",
	"read",
	"update",
	"delete",
	"post",
	"void",
	"refund",
	"return",
	"login",
	"logout",
	"backup",
	"restore_test",
	"export",
])

function startOfManilaDate(value: string) {
	return new Date(`${value}T00:00:00.000+08:00`)
}

function endOfManilaDate(value: string) {
	return new Date(`${value}T23:59:59.999+08:00`)
}

/** A positive database ID, or null for anything else (a UUID, a blank, zero). */
function wholeId(value: unknown) {
	const text = typeof value === "number" || typeof value === "string" ? String(value) : ""
	const id = /^[1-9]\d{0,9}$/.test(text) ? Number(text) : 0
	return id > 0 && id <= 2_147_483_647 ? id : null
}

@Injectable()
export class AccountingAuditService {
	private readonly db = createDBClient()

	async list(input: ListInput, actorId: string): Promise<EventOutput[]> {
		return this.query(input, actorId)
	}

	async page(input: PageInput, actorId: string) {
		const branchId = getWorkspaceActor(actorId)?.workspaceBranchId ?? undefined
		const events = await this.query({ limit: AUDIT_PAGE_WINDOW, branchId }, actorId)
		const offset = input.offset
		const limit = input.limit
		const rows = events.slice(offset, offset + limit)
		const { companyId } = await this.workspace(actorId)
		const invoiceIds = await this.sourceInvoiceIds(rows, companyId)
		return {
			rows: rows.map((row, index) => ({ ...row, sourceInvoiceId: invoiceIds[index] ?? null })),
			total: events.length,
			truncated: events.length >= AUDIT_PAGE_WINDOW,
			limit,
			offset,
		}
	}

	async get(id: number, actorId: string): Promise<EventOutput> {
		const events = await this.query({ limit: 1 }, actorId, eq(auditLogs.id, id))
		const event = events[0]
		if (!event) throw new NotFoundException("Audit event not found in the authenticated workspace.")
		return event
	}

	async export(input: ExportInput, actorId: string) {
		const events = await this.query(input, actorId)
		const generatedAt = new Date().toISOString()
		const filters = Object.fromEntries(
			Object.entries(input).filter(([, value]) => value !== undefined && value !== "")
		)
		const rows = [
			["AUDIT TRAIL EXPORT"],
			["Generated at (UTC)", generatedAt],
			["Timezone", "Asia/Manila"],
			["Filters", JSON.stringify(filters)],
			["Record count", String(events.length)],
			[],
			[...auditTrailExportHeader],
			...events.map(event => auditTrailExportRow(event)),
		].map(row => row.map(escapeCsvCell).join(","))
		const workspace = await this.workspace(actorId)
		const [record] = await this.db
			.insert(auditLogs)
			.values({
				companyId: workspace.companyId,
				branchId: workspace.branchId,
				userId: actorId,
				userName: workspace.userName,
				action: "export",
				module: "accounting_audit",
				entityName: "audit_trail_export",
				activity: `Exported ${events.length} immutable audit-trail event(s) as CSV`,
				newValues: { filters, recordCount: events.length, generatedAt, format: "csv" },
			})
			.returning({ id: auditLogs.id })
		if (!record) throw new BadRequestException("Unable to record audit export evidence.")
		return {
			fileName: `audit-trail-${generatedAt.slice(0, 10)}.csv`,
			content: `\uFEFF${rows.join("\r\n")}\r\n`,
			mimeType: "text/csv;charset=utf-8" as const,
			generatedAt,
			recordCount: events.length,
		}
	}

	async recordOutput(
		input: V1Inputs["accountingAudit"]["recordOutput"],
		actorId: string
	): Promise<{ id: number }> {
		const workspace = await this.workspace(actorId)
		const [record] = await this.db
			.insert(auditLogs)
			.values({
				companyId: workspace.companyId,
				branchId: workspace.branchId,
				userId: actorId,
				userName: workspace.userName,
				action: "export",
				module: "accounting_audit",
				entityName: "audit_trail_output",
				activity: `${input.format === "pdf" ? "Saved PDF" : "Printed"} evidence for ${input.recordCount} immutable audit-trail event(s)`,
				newValues: { filters: input.filters, recordCount: input.recordCount, format: input.format },
			})
			.returning({ id: auditLogs.id })
		if (!record) throw new BadRequestException("Unable to record audit output evidence.")
		return record
	}

	/** The invoice behind each event's record, so a client can open the record itself. */
	private async sourceInvoiceIds(rows: EventOutput[], companyId: string) {
		const lookup = async (
			entityName: string,
			table: typeof salesPayments | typeof salesReturns | typeof refundTransactions
		) => {
			const ids = new Set<number>()
			for (const row of rows) {
				const id = row.entityName === entityName ? wholeId(row.entityId) : null
				if (id) ids.add(id)
			}
			if (ids.size === 0) return new Map<number, number>()
			const found = await this.db
				.select({ id: table.id, invoiceId: salesInvoices.id })
				.from(table)
				.innerJoin(salesInvoices, eq(table.salesInvoiceId, salesInvoices.id))
				.where(and(inArray(table.id, [...ids]), eq(salesInvoices.companyId, companyId)))
			return new Map(found.map(row => [row.id, row.invoiceId]))
		}
		const [payments, returns, refunds] = await Promise.all([
			lookup("sales_payment", salesPayments),
			lookup("sales_return", salesReturns),
			lookup("refund_transaction", refundTransactions),
		])
		return rows.map(row => {
			const id = wholeId(row.entityId)
			switch (row.entityName) {
				case "sales_invoice":
					return id
				case "transaction_documents":
					return wholeId(row.newValues?.invoiceId)
				case "sales_payment":
					return id ? (payments.get(id) ?? null) : null
				case "sales_return":
					return id ? (returns.get(id) ?? null) : null
				case "refund_transaction":
					return id ? (refunds.get(id) ?? null) : null
				default:
					return null
			}
		})
	}

	private async query(
		input: ListInput | ExportInput,
		actorId: string,
		extraCondition?: ReturnType<typeof eq>
	): Promise<EventOutput[]> {
		const workspace = await this.workspace(actorId)
		const branchScope = resolveAuditBranchScope(workspace, input.branchId)
		if (
			!seesEntireWorkspaceAudit(workspace) &&
			workspace.branchId &&
			input.branchId &&
			input.branchId !== workspace.branchId
		) {
			throw new BadRequestException("The selected branch is outside the authenticated workspace.")
		}
		const search = input.search?.trim()
		const reference = input.reference?.trim()
		const action =
			input.action && ACTIONS.has(input.action)
				? (input.action as (typeof auditLogs.action.enumValues)[number])
				: null
		const conditions = [
			eq(auditLogs.companyId, workspace.companyId),
			branchScope.branchId
				? branchScope.includeUnassignedBranch
					? or(eq(auditLogs.branchId, branchScope.branchId), isNull(auditLogs.branchId))
					: eq(auditLogs.branchId, branchScope.branchId)
				: undefined,
			input.module ? eq(auditLogs.module, input.module) : undefined,
			action ? eq(auditLogs.action, action) : undefined,
			input.entityName ? eq(auditLogs.entityName, input.entityName) : undefined,
			input.userId ? eq(auditLogs.userId, input.userId) : undefined,
			input.role ? eq(users.role, input.role as "super_administrator") : undefined,
			input.terminalId ? eq(auditLogs.terminalId, input.terminalId) : undefined,
			input.dateFrom ? gte(auditLogs.createdAt, startOfManilaDate(input.dateFrom)) : undefined,
			input.dateTo ? lte(auditLogs.createdAt, endOfManilaDate(input.dateTo)) : undefined,
			search
				? or(
						ilike(auditLogs.activity, `%${search}%`),
						ilike(auditLogs.userName, `%${search}%`),
						ilike(auditLogs.entityId, `%${search}%`),
						sql`${auditLogs.newValues}::text ILIKE ${`%${search}%`}`,
						sql`${auditLogs.oldValues}::text ILIKE ${`%${search}%`}`
					)
				: undefined,
			reference
				? or(
						ilike(auditLogs.activity, `%${reference}%`),
						sql`${auditLogs.newValues}::text ILIKE ${`%${reference}%`}`,
						sql`${auditLogs.oldValues}::text ILIKE ${`%${reference}%`}`
					)
				: undefined,
			extraCondition,
		].filter(Boolean)
		const rows = await this.db
			.select({ event: auditLogs, userRole: users.role })
			.from(auditLogs)
			.leftJoin(users, eq(auditLogs.userId, users.id))
			.where(and(...conditions))
			.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
			.limit(input.limit ?? 100)
		const recorded = rows.map(({ event, userRole }) => {
			const oldValues = maskAuditValues(event.oldValues)
			const newValues = maskAuditValues(event.newValues)
			const reference = findAuditReference(event.newValues, event.oldValues)
			return {
				id: event.id,
				companyId: event.companyId,
				branchId: event.branchId,
				userId: event.userId,
				userName: event.userName,
				userRole: userRole ?? null,
				action: event.action,
				module: event.module,
				entityName: event.entityName,
				entityId: event.entityId,
				activity: event.activity,
				oldValues,
				newValues,
				ipAddress: event.ipAddress,
				userAgent: event.userAgent,
				terminalId: event.terminalId,
				reference,
				createdAt: (() => {
					const date = event.createdAt instanceof Date ? event.createdAt : new Date(event.createdAt)
					return Number.isNaN(date.getTime()) ? "" : date.toISOString()
				})(),
				sourceHref: accountingSourceHref(event.module, event.entityId),
				origin: "audit_log" as const,
			}
		})
		if (extraCondition) return publishAuditEvents(recorded)
		const derived = await this.derivedEvents(workspace, input)
		return publishAuditEvents(mergeRecordedAndDerived(recorded, derived, input.limit ?? 100))
	}

	private async sourceRows<T>(label: string, query: Promise<T[]>): Promise<T[]> {
		try {
			return await query
		} catch (error) {
			const code =
				error && typeof error === "object" && "code" in error && typeof error.code === "string"
					? error.code
					: "query"
			console.warn(`[audit] skipped ${label} records (${code})`)
			return []
		}
	}

	private async derivedEvents(
		workspace: { companyId: string; branchId: number | null; role: string; isAdmin: boolean },
		input: ListInput | ExportInput
	): Promise<EventOutput[]> {
		const limit = input.limit ?? 100
		const branch = resolveAuditBranchScope(workspace, input.branchId)
		const invoiceBranch = branch.branchId
			? branch.includeUnassignedBranch
				? or(eq(salesInvoices.branchId, branch.branchId), isNull(salesInvoices.branchId))
				: eq(salesInvoices.branchId, branch.branchId)
			: undefined
		const journalBranch = branch.branchId
			? branch.includeUnassignedBranch
				? or(eq(glJournalEntries.branchId, branch.branchId), isNull(glJournalEntries.branchId))
				: eq(glJournalEntries.branchId, branch.branchId)
			: undefined
		const requester = alias(users, "record_actor")
		const [invoices, payments, voids, refunds, returns, journals] = await Promise.all([
			this.sourceRows(
				"sales-invoices",
				this.db
					.select({
						id: salesInvoices.id,
						companyId: salesInvoices.companyId,
						branchId: salesInvoices.branchId,
						terminalId: salesInvoices.terminalId,
						cashierId: salesInvoices.cashierId,
						userName: users.name,
						userRole: users.role,
						invoiceNo: salesInvoices.invoiceNo,
						receiptNo: salesInvoices.receiptNo,
						status: salesInvoices.status,
						netAmount: salesInvoices.netAmount,
						balanceDue: salesInvoices.balanceDue,
						outputVatAmount: salesInvoices.outputVatAmount,
						createdAt: salesInvoices.createdAt,
						postedAt: salesInvoices.postedAt,
					})
					.from(salesInvoices)
					.leftJoin(users, eq(salesInvoices.cashierId, users.id))
					.where(and(eq(salesInvoices.companyId, workspace.companyId), invoiceBranch))
					.orderBy(desc(salesInvoices.createdAt))
					.limit(limit)
			),
			this.sourceRows(
				"payments",
				this.db
					.select({
						id: salesPayments.id,
						companyId: salesInvoices.companyId,
						branchId: salesInvoices.branchId,
						terminalId: salesInvoices.terminalId,
						receivedById: salesPayments.receivedById,
						userName: users.name,
						userRole: users.role,
						amount: salesPayments.amount,
						paymentMethod: salesPayments.paymentMethod,
						referenceNo: salesPayments.referenceNo,
						invoiceNo: salesInvoices.invoiceNo,
						receiptNo: salesInvoices.receiptNo,
						receivedAt: salesPayments.receivedAt,
					})
					.from(salesPayments)
					.innerJoin(salesInvoices, eq(salesPayments.salesInvoiceId, salesInvoices.id))
					.leftJoin(users, eq(salesPayments.receivedById, users.id))
					.where(and(eq(salesInvoices.companyId, workspace.companyId), invoiceBranch))
					.orderBy(desc(salesPayments.receivedAt))
					.limit(limit)
			),
			this.sourceRows(
				"voids",
				this.db
					.select({
						id: voidTransactions.id,
						companyId: salesInvoices.companyId,
						branchId: salesInvoices.branchId,
						terminalId: salesInvoices.terminalId,
						userId: voidTransactions.requestedById,
						userName: requester.name,
						userRole: requester.role,
						invoiceNo: salesInvoices.invoiceNo,
						receiptNo: salesInvoices.receiptNo,
						documentNo: voidTransactions.voidNo,
						amount: salesInvoices.netAmount,
						createdAt: voidTransactions.createdAt,
						postedAt: voidTransactions.voidedAt,
					})
					.from(voidTransactions)
					.innerJoin(salesInvoices, eq(voidTransactions.salesInvoiceId, salesInvoices.id))
					.leftJoin(requester, eq(voidTransactions.requestedById, requester.id))
					.where(and(eq(salesInvoices.companyId, workspace.companyId), invoiceBranch))
					.orderBy(desc(voidTransactions.createdAt))
					.limit(limit)
			),
			this.sourceRows(
				"refunds",
				this.db
					.select({
						id: refundTransactions.id,
						companyId: salesInvoices.companyId,
						branchId: salesInvoices.branchId,
						terminalId: salesInvoices.terminalId,
						userId: refundTransactions.processedById,
						userName: users.name,
						userRole: users.role,
						invoiceNo: salesInvoices.invoiceNo,
						receiptNo: salesInvoices.receiptNo,
						documentNo: refundTransactions.refundNo,
						amount: refundTransactions.refundAmount,
						createdAt: refundTransactions.createdAt,
						postedAt: refundTransactions.refundedAt,
					})
					.from(refundTransactions)
					.innerJoin(salesInvoices, eq(refundTransactions.salesInvoiceId, salesInvoices.id))
					.leftJoin(users, eq(refundTransactions.processedById, users.id))
					.where(and(eq(salesInvoices.companyId, workspace.companyId), invoiceBranch))
					.orderBy(desc(refundTransactions.createdAt))
					.limit(limit)
			),
			this.sourceRows(
				"returns",
				this.db
					.select({
						id: salesReturns.id,
						companyId: salesInvoices.companyId,
						branchId: salesInvoices.branchId,
						terminalId: salesInvoices.terminalId,
						userId: salesReturns.processedById,
						userName: users.name,
						userRole: users.role,
						invoiceNo: salesInvoices.invoiceNo,
						receiptNo: salesInvoices.receiptNo,
						documentNo: salesReturns.returnNo,
						amount: salesReturns.returnAmount,
						createdAt: salesReturns.createdAt,
						postedAt: salesReturns.returnedAt,
					})
					.from(salesReturns)
					.innerJoin(salesInvoices, eq(salesReturns.salesInvoiceId, salesInvoices.id))
					.leftJoin(users, eq(salesReturns.processedById, users.id))
					.where(and(eq(salesInvoices.companyId, workspace.companyId), invoiceBranch))
					.orderBy(desc(salesReturns.createdAt))
					.limit(limit)
			),
			this.sourceRows(
				"journals",
				this.db
					.select({
						id: glJournalEntries.id,
						companyId: glJournalEntries.companyId,
						branchId: glJournalEntries.branchId,
						terminalId: glJournalEntries.terminalId,
						referenceNo: glJournalEntries.referenceNo,
						description: glJournalEntries.description,
						status: glJournalEntries.status,
						createdAt: glJournalEntries.createdAt,
						postedAt: glJournalEntries.postedAt,
						createdById: glJournalEntries.createdById,
						postedById: glJournalEntries.postedById,
						createdByName: users.name,
						postedByName: users.name,
						createdByRole: users.role,
						postedByRole: users.role,
					})
					.from(glJournalEntries)
					.leftJoin(users, eq(glJournalEntries.postedById, users.id))
					.where(and(eq(glJournalEntries.companyId, workspace.companyId), journalBranch))
					.orderBy(desc(glJournalEntries.postedAt))
					.limit(limit)
			),
		])
		return [
			...invoices.flatMap(salesInvoiceRecordEvents),
			...payments.flatMap(paymentRecordEvents),
			...voids.flatMap(voidRecordEvents),
			...refunds.flatMap(refundRecordEvents),
			...returns.flatMap(returnRecordEvents),
			...journals.flatMap(journalRecordEvents),
		].filter(event => this.matchesDerivedFilter(event, input))
	}

	private matchesDerivedFilter(event: EventOutput, input: ListInput | ExportInput) {
		if (input.module && event.module !== input.module) return false
		if (input.action && event.action !== input.action) return false
		if (input.entityName && event.entityName !== input.entityName) return false
		if (input.userId && event.userId !== input.userId) return false
		if (input.role && event.userRole !== input.role) return false
		if (input.branchId && event.branchId !== input.branchId) return false
		if (input.terminalId && event.terminalId !== input.terminalId) return false
		const search = input.search?.trim().toLowerCase()
		if (
			search &&
			![
				event.activity,
				event.userName,
				event.entityId,
				event.reference,
				JSON.stringify(event.newValues),
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
			return false
		const reference = input.reference?.trim().toLowerCase()
		if (
			reference &&
			![event.activity, event.reference, JSON.stringify(event.newValues)]
				.join(" ")
				.toLowerCase()
				.includes(reference)
		)
			return false
		if (input.dateFrom && new Date(event.createdAt) < startOfManilaDate(input.dateFrom))
			return false
		if (input.dateTo && new Date(event.createdAt) > endOfManilaDate(input.dateTo)) return false
		return true
	}

	private async workspace(actorId: string): Promise<{
		companyId: string
		branchId: number | null
		userName: string | null
		role: string
		isAdmin: boolean
	}> {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId)
			return {
				companyId: scoped.companyId,
				branchId: scoped.branchId ?? null,
				userName: scoped.name,
				role: scoped.role,
				isAdmin: scoped.isAdmin,
			}
		const [actor] = await this.db
			.select({
				companyId: users.companyId,
				branchId: users.branchId,
				userName: users.name,
				role: users.role,
				isAdmin: users.isAdmin,
			})
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId) {
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		}
		return {
			companyId: actor.companyId,
			branchId: actor.branchId,
			userName: actor.userName,
			role: actor.role,
			isAdmin: actor.isAdmin,
		}
	}
}
