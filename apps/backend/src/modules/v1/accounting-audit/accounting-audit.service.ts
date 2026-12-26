import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import {
	and,
	desc,
	eq,
	ilike,
	inArray,
	isNull,
	or,
	sql,
	type SQL,
	type SQLWrapper,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	customers,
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
	auditBuyerName,
	auditCustomerJoin,
	auditDateCondition,
	auditFilterEvidence,
	auditInvoiceNumber,
	auditReferenceValue,
	invoiceAuditLink,
	invoiceAuditQuery,
	invoiceFilterCondition,
	invoiceJournalFilter,
	manilaAuditRange,
	maskedAuditBuyerTin,
	matchesAuditText,
	recordedInvoiceFilter,
	searchedAuditColumns,
	type AuditSearchColumns,
} from "./accounting-audit-filters"
import {
	auditTrailExportHeader,
	auditTrailExportRow,
	escapeCsvCell,
	findAuditReference,
	maskAuditValues,
} from "./accounting-audit-format"
import {
	auditCoverageKey,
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
type PageInput = V1Inputs["accountingAudit"]["searchPage"] & { limit: number; offset: number }
type ExportInput = V1Inputs["accountingAudit"]["export"]
type AuditInvoiceIdentity = {
	sourceInvoiceId: number | null
	invoiceNo: string | null
	buyerName: string | null
	buyerTin: string | null
}
type EventOutput = ListedAuditEvent & Partial<AuditInvoiceIdentity>
const invoiceEntities = new Set([
	"sales_invoice",
	"sales_payment",
	"sales_return",
	"void_transaction",
	"refund_transaction",
	"gl_journal_entries",
	"transaction_documents",
	"invoice_delivery_events",
])
const noInvoice: AuditInvoiceIdentity = {
	sourceInvoiceId: null,
	invoiceNo: null,
	buyerName: null,
	buyerTin: null,
}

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
		const { limit, offset, ...filters } = input
		const events = await this.query(
			{ ...filters, limit: AUDIT_PAGE_WINDOW, branchId },
			actorId,
			undefined,
			{ offset, limit }
		)
		const rows = events.slice(offset, offset + limit)
		// A plain record source can still produce its existing invoice drill-down without identity fields.
		const invoiceIds = rows.some(row => row.sourceInvoiceId === undefined)
			? await this.sourceInvoiceIds(rows, (await this.workspace(actorId)).companyId)
			: []
		return {
			rows: rows.map((row, index) => ({
				...row,
				sourceInvoiceId: row.sourceInvoiceId ?? invoiceIds[index] ?? null,
			})),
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
		const filters = auditFilterEvidence(input)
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
				newValues: {
					filters: auditFilterEvidence(input.filters),
					recordCount: input.recordCount,
					format: input.format,
				},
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
		input: ExportInput,
		actorId: string,
		extraCondition?: ReturnType<typeof eq>,
		page?: Pick<PageInput, "offset" | "limit">
	): Promise<EventOutput[]> {
		const workspace = await this.workspace(actorId)
		const verifiedBranch = getWorkspaceActor(actorId)?.workspaceBranchId
		if (
			input.branchId &&
			((verifiedBranch && input.branchId !== verifiedBranch) ||
				(!seesEntireWorkspaceAudit(workspace) &&
					workspace.branchId &&
					input.branchId !== workspace.branchId))
		) {
			throw new BadRequestException("The selected branch is outside the authenticated workspace.")
		}
		const branchScope = resolveAuditBranchScope(workspace, verifiedBranch ?? input.branchId)
		const invoiceBranch = branchScope.branchId
			? branchScope.includeUnassignedBranch
				? or(eq(salesInvoices.branchId, branchScope.branchId), isNull(salesInvoices.branchId))
				: eq(salesInvoices.branchId, branchScope.branchId)
			: undefined
		const invoiceScope = and(eq(salesInvoices.companyId, workspace.companyId), invoiceBranch)
		const invoiceFilter = invoiceFilterCondition(input)
		const query = input.query?.trim()
		const { queryField } = input
		const invoiceQuery = query ? invoiceAuditQuery(query, queryField) : undefined
		const dates = manilaAuditRange(input)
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
			auditDateCondition(dates, auditLogs.createdAt),
			invoiceFilter ? recordedInvoiceFilter(and(invoiceScope, invoiceFilter)!) : undefined,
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
		const recordedScope = and(...conditions)!
		const queryCondition = query
			? or(
					invoiceQuery ? recordedInvoiceFilter(and(invoiceScope, invoiceQuery)!) : undefined,
					matchesAuditText(
						query,
						...searchedAuditColumns<SQLWrapper>(
							{
								user: [
									sql`coalesce(${auditLogs.userName}, 'System')`,
									sql`coalesce(${users.role}::text, ${auditLogs.userId})`,
								],
								module: [auditLogs.module],
								activity: [auditLogs.activity, auditLogs.action, auditLogs.entityName],
								reference: [auditReferenceValue],
							},
							queryField
						)
					)
				)
			: undefined
		const rows = await this.db
			.select({ event: auditLogs, userRole: users.role })
			.from(auditLogs)
			.leftJoin(users, eq(auditLogs.userId, users.id))
			.where(and(recordedScope, queryCondition))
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
		const derived = await this.derivedEvents(workspace, input, {
			branch: branchScope,
			invoiceScope,
			invoiceFilter,
			dates,
			query,
			invoiceQuery,
		})
		const candidates =
			query && (queryField === "activity" || queryField === "reference" || queryField === "user")
				? await this.withoutRecordedCounterparts(derived, recordedScope)
				: derived
		const events: EventOutput[] = publishAuditEvents(
			mergeRecordedAndDerived(recorded, candidates, input.limit ?? 100)
		)
		if (page)
			await this.attachInvoiceIdentity(
				events.slice(page.offset, page.offset + page.limit),
				invoiceScope!
			)
		return events
	}

	/** A field match must not replace an existing audit row with a synthesized alternative. */
	private async withoutRecordedCounterparts(events: EventOutput[], scope: SQL) {
		if (events.length === 0) return events
		const candidates = events.map(({ module, entityName, entityId, action }) => ({
			module,
			entityName,
			entityId,
			action,
		}))
		const covered = await this.db
			.selectDistinct({
				module: auditLogs.module,
				entityName: auditLogs.entityName,
				entityId: auditLogs.entityId,
				action: auditLogs.action,
			})
			.from(auditLogs)
			.leftJoin(users, eq(auditLogs.userId, users.id))
			.where(
				and(
					scope,
					inArray(auditLogs.module, [...new Set(candidates.map(event => event.module))]),
					sql`nullif(btrim(${auditLogs.activity}), '') is not null`,
					sql`(${auditLogs.module}, ${auditLogs.entityName}, ${auditLogs.entityId}, ${auditLogs.action})
						in (select module, "entityName", "entityId", action
							from jsonb_to_recordset(${JSON.stringify(candidates)}::jsonb)
								as counterpart(module text, "entityName" text, "entityId" text, action audit_action))`
				)
			)
		const keys = new Set(covered.map(auditCoverageKey))
		return events.filter(event => !keys.has(auditCoverageKey(event)))
	}

	/** Resolve only the displayed page and share the link predicate used by the search. */
	private async attachInvoiceIdentity(events: EventOutput[], invoiceScope: SQL) {
		const sources = events.flatMap((event, position) =>
			invoiceEntities.has(event.entityName) && event.entityId
				? [
						{
							position,
							name: event.entityName,
							id: event.entityId,
							company: event.companyId,
							invoice: wholeId(event.newValues?.invoiceId)?.toString() ?? null,
						},
					]
				: []
		)
		const result = sources.length
			? await this.db.execute<AuditInvoiceIdentity & { position: number }>(sql`
			select source.position, linked.id as "sourceInvoiceId", linked."invoiceNo", linked."buyerName", linked."buyerTin"
			from jsonb_to_recordset(${JSON.stringify(sources)}::jsonb)
				as source(position integer, name text, id text, company text, invoice text)
			cross join lateral (
				select ${salesInvoices.id} as id, ${auditInvoiceNumber} as "invoiceNo",
					${auditBuyerName} as "buyerName", ${maskedAuditBuyerTin} as "buyerTin"
				from ${salesInvoices} left join ${customers} on ${auditCustomerJoin}
				where ${invoiceScope} and ${invoiceAuditLink(sql`source.name`, sql`source.id`, sql`source.company`, sql`source.invoice`)}
				order by ${salesInvoices.id} limit 1
			) linked`)
			: null
		const identities = new Map(
			result?.rows.map(({ position, ...identity }) => [position, identity])
		)
		for (const [position, event] of events.entries())
			Object.assign(event, identities.get(position) ?? noInvoice)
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
		input: ExportInput,
		{
			branch,
			invoiceScope,
			invoiceFilter,
			dates,
			query,
			invoiceQuery,
		}: {
			branch: ReturnType<typeof resolveAuditBranchScope>
			invoiceScope: ReturnType<typeof and>
			invoiceFilter: ReturnType<typeof invoiceFilterCondition>
			dates: ReturnType<typeof manilaAuditRange>
			query?: string
			invoiceQuery?: SQL
		}
	): Promise<EventOutput[]> {
		const limit = input.limit ?? 100
		const { queryField } = input
		const invoiceWhere = and(invoiceScope, invoiceFilter)
		const invoiceMatch = sql<boolean>`coalesce(${invoiceQuery ?? sql`false`}, false)`
		const journalMatch = invoiceQuery
			? invoiceJournalFilter(and(invoiceScope, invoiceQuery)!)
			: sql<boolean>`false`
		const parentMatch = (columns: AuditSearchColumns<string | SQLWrapper>) =>
			query
				? or(invoiceQuery, matchesAuditText(query, ...searchedAuditColumns(columns, queryField)))
				: undefined
		const actorName = sql`coalesce(${users.name}, 'System')`
		const userColumns = (name: SQL, role: SQLWrapper, id: SQLWrapper) => [
			name,
			sql`coalesce(${role}::text, ${id})`,
		]
		// Matches recordedInvoiceNo, which the source record uses for its Reference column.
		const recordInvoiceReference = sql`coalesce(nullif(btrim(${salesInvoices.invoiceNo}), ''),
			case when btrim(${salesInvoices.receiptNo}) not like 'DRAFT-%'
				then nullif(btrim(${salesInvoices.receiptNo}), '') end)`
		const invoiceActivityNumber = sql`coalesce(${recordInvoiceReference}, ${salesInvoices.id}::text)`
		const adjustmentText = (verb: string, documentNo: SQLWrapper) => [
			sql`concat(${`Created ${verb} `}::text, ${documentNo}, ' for ', coalesce(${recordInvoiceReference}, ${documentNo}))`,
			sql`concat(${`Posted ${verb} `}::text, ${documentNo}, ' for ', coalesce(${recordInvoiceReference}, ${documentNo}))`,
			documentNo,
		]
		const eventOrder = (created: SQLWrapper, posted: SQLWrapper) =>
			desc(query ? sql`greatest(${created}, ${posted})` : created)
		const journalBranch = branch.branchId
			? branch.includeUnassignedBranch
				? or(eq(glJournalEntries.branchId, branch.branchId), isNull(glJournalEntries.branchId))
				: eq(glJournalEntries.branchId, branch.branchId)
			: undefined
		const requester = alias(users, "record_actor")
		const requesterName = sql`coalesce(${requester.name}, 'System')`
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
						invoiceMatch,
					})
					.from(salesInvoices)
					.leftJoin(users, eq(salesInvoices.cashierId, users.id))
					.leftJoin(customers, auditCustomerJoin)
					.where(
						and(
							invoiceWhere,
							auditDateCondition(dates, salesInvoices.createdAt, salesInvoices.postedAt),
							parentMatch({
								module: ["sales-invoice"],
								user: userColumns(actorName, users.role, salesInvoices.cashierId),
								activity: [
									"sales_invoice",
									"create",
									sql`concat('Created sales invoice ', ${invoiceActivityNumber})`,
									sql`case when ${salesInvoices.postedAt} is not null then concat('Posted sales invoice ', ${invoiceActivityNumber}) end`,
									sql`case when ${salesInvoices.postedAt} is not null then 'post' end`,
								],
								reference: [recordInvoiceReference],
							})
						)
					)
					.orderBy(
						eventOrder(salesInvoices.createdAt, salesInvoices.postedAt),
						desc(salesInvoices.id)
					)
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
						invoiceMatch,
					})
					.from(salesPayments)
					.innerJoin(salesInvoices, eq(salesPayments.salesInvoiceId, salesInvoices.id))
					.leftJoin(users, eq(salesPayments.receivedById, users.id))
					.leftJoin(customers, auditCustomerJoin)
					.where(
						and(
							invoiceWhere,
							auditDateCondition(dates, salesPayments.receivedAt),
							parentMatch({
								module: ["payments"],
								user: userColumns(actorName, users.role, salesPayments.receivedById),
								activity: [
									"sales_payment",
									"create",
									sql`concat('Recorded payment ', ${salesPayments.amount}, ' for ', coalesce(${recordInvoiceReference}, ${salesPayments.referenceNo}, concat('invoice ', ${salesPayments.id})))`,
								],
								reference: [sql`coalesce(${recordInvoiceReference}, ${salesPayments.referenceNo})`],
							})
						)
					)
					.orderBy(desc(salesPayments.receivedAt), desc(salesPayments.id))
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
						invoiceMatch,
					})
					.from(voidTransactions)
					.innerJoin(salesInvoices, eq(voidTransactions.salesInvoiceId, salesInvoices.id))
					.leftJoin(requester, eq(voidTransactions.requestedById, requester.id))
					.leftJoin(customers, auditCustomerJoin)
					.where(
						and(
							invoiceWhere,
							auditDateCondition(dates, voidTransactions.createdAt, voidTransactions.voidedAt),
							parentMatch({
								module: ["void-transactions"],
								user: userColumns(requesterName, requester.role, voidTransactions.requestedById),
								activity: [
									"void_transaction",
									"create",
									"void",
									...adjustmentText("void", voidTransactions.voidNo),
								],
								reference: [sql`coalesce(${recordInvoiceReference}, ${voidTransactions.voidNo})`],
							})
						)
					)
					.orderBy(
						eventOrder(voidTransactions.createdAt, voidTransactions.voidedAt),
						desc(voidTransactions.id)
					)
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
						invoiceMatch,
					})
					.from(refundTransactions)
					.innerJoin(salesInvoices, eq(refundTransactions.salesInvoiceId, salesInvoices.id))
					.leftJoin(users, eq(refundTransactions.processedById, users.id))
					.leftJoin(customers, auditCustomerJoin)
					.where(
						and(
							invoiceWhere,
							auditDateCondition(
								dates,
								refundTransactions.createdAt,
								refundTransactions.refundedAt
							),
							parentMatch({
								module: ["refund-transactions"],
								user: userColumns(actorName, users.role, refundTransactions.processedById),
								activity: [
									"refund_transaction",
									"create",
									"refund",
									...adjustmentText("refund", refundTransactions.refundNo),
								],
								reference: [
									sql`coalesce(${recordInvoiceReference}, ${refundTransactions.refundNo})`,
								],
							})
						)
					)
					.orderBy(
						eventOrder(refundTransactions.createdAt, refundTransactions.refundedAt),
						desc(refundTransactions.id)
					)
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
						invoiceMatch,
					})
					.from(salesReturns)
					.innerJoin(salesInvoices, eq(salesReturns.salesInvoiceId, salesInvoices.id))
					.leftJoin(users, eq(salesReturns.processedById, users.id))
					.leftJoin(customers, auditCustomerJoin)
					.where(
						and(
							invoiceWhere,
							auditDateCondition(dates, salesReturns.createdAt, salesReturns.returnedAt),
							parentMatch({
								module: ["sales-returns"],
								user: userColumns(actorName, users.role, salesReturns.processedById),
								activity: [
									"sales_return",
									"create",
									"return",
									...adjustmentText("return", salesReturns.returnNo),
								],
								reference: [sql`coalesce(${recordInvoiceReference}, ${salesReturns.returnNo})`],
							})
						)
					)
					.orderBy(
						eventOrder(salesReturns.createdAt, salesReturns.returnedAt),
						desc(salesReturns.id)
					)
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
						invoiceMatch: sql<boolean>`${journalMatch}`,
					})
					.from(glJournalEntries)
					.leftJoin(users, eq(glJournalEntries.postedById, users.id))
					.where(
						and(
							eq(glJournalEntries.companyId, workspace.companyId),
							journalBranch,
							auditDateCondition(dates, glJournalEntries.createdAt, glJournalEntries.postedAt),
							invoiceFilter ? invoiceJournalFilter(invoiceWhere!) : undefined,
							query
								? or(
										journalMatch,
										matchesAuditText(
											query,
											...searchedAuditColumns<string | SQLWrapper>(
												{
													module: ["general-ledger"],
													user: userColumns(
														actorName,
														users.role,
														sql`coalesce(${glJournalEntries.postedById}, ${glJournalEntries.createdById})`
													),
													activity: [
														"gl_journal_entries",
														"post",
														sql`concat('Posted journal entry ', ${glJournalEntries.referenceNo})`,
													],
													reference: [glJournalEntries.referenceNo],
												},
												queryField
											)
										)
									)
								: undefined
						)
					)
					.orderBy(desc(glJournalEntries.postedAt), desc(glJournalEntries.id))
					.limit(limit)
			),
		])
		const lowerQuery = query?.toLowerCase()
		const matched = <T extends { invoiceMatch: boolean }>(
			rows: T[],
			toEvents: (row: T) => EventOutput[]
		) =>
			rows.flatMap(row =>
				toEvents(row).filter(
					event =>
						!lowerQuery ||
						row.invoiceMatch ||
						searchedAuditColumns(
							{
								user: [event.userName ?? "System", event.userRole ?? event.userId],
								module: [event.module],
								activity: [event.activity, event.action, event.entityName],
								reference: [event.reference],
							},
							queryField
						).some(value => value?.toLowerCase().includes(lowerQuery))
				)
			)
		return [
			...matched(invoices, salesInvoiceRecordEvents),
			...matched(payments, paymentRecordEvents),
			...matched(voids, voidRecordEvents),
			...matched(refunds, refundRecordEvents),
			...matched(returns, returnRecordEvents),
			...matched(journals, journalRecordEvents),
		].filter(event => this.matchesDerivedFilter(event, input, dates))
	}

	private matchesDerivedFilter(
		event: EventOutput,
		input: ListInput | ExportInput,
		{ from, toExclusive }: ReturnType<typeof manilaAuditRange>
	) {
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
		const createdAt = new Date(event.createdAt)
		if (from && createdAt < from) return false
		if (toExclusive && createdAt >= toExclusive) return false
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
