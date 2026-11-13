import { Injectable } from "@nestjs/common"
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	apPurchaseOrderLines,
	apPurchaseOrders,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	auditLogs,
	billingCollections,
	billingRecordLines,
	billingRecords,
	birFormRecords,
	birReportLines,
	birReportRuns,
	customers,
	ewtReturnDetails,
	ewtReturns,
	finalWithholdingEvents,
	finalWithholdingQuarterReviews,
	finalWithholdingRemittances,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	journalBatchAuditEvents,
	journalBatches,
	journalBatchLines,
	journalEntries,
	journalEntryLines,
	looseleafSourceDocuments,
	refundTransactions,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	salesReturns,
	transactionDocuments,
	voidTransactions,
	zReadings,
} from "@repo/db/schema"

import { loadCascadeTables, type CascadeRead } from "./cascade-delete.load"
import type {
	CascadeOperation,
	CascadeRequest,
	CascadeTables,
	SourcePair,
} from "./cascade-delete.types"

export interface CascadeActor {
	id: string
	companyId: string
	name: string | null
}

export interface CascadeScope {
	lock(companyId: string, request: CascadeRequest): Promise<void>
	load(companyId: string, request: CascadeRequest): Promise<CascadeTables>
	enableBypass(): Promise<void>
	apply(operation: CascadeOperation, actor: CascadeActor): Promise<void>
}

export interface CascadeDatabase {
	locate(request: CascadeRequest): Promise<{ companyId: string | null } | null>
	load(companyId: string, request: CascadeRequest): Promise<CascadeTables>
	transaction<T>(work: (scope: CascadeScope) => Promise<T>): Promise<T>
}

type Executor = DBClient

@Injectable()
export class DrizzleCascadeDatabase implements CascadeDatabase {
	private client: Executor | null = null

	private db() {
		this.client ??= createDBClient()
		return this.client
	}

	async locate(request: CascadeRequest) {
		return locateRecord(this.db(), request)
	}

	async load(companyId: string, request: CascadeRequest) {
		return loadCascadeTables(drizzleRead(this.db()), companyId, request)
	}

	async transaction<T>(work: (scope: CascadeScope) => Promise<T>) {
		return this.db().transaction(async tx => {
			const scope: CascadeScope = {
				lock: (companyId, request) => lockRoot(tx, companyId, request),
				load: (companyId, request) => loadCascadeTables(drizzleRead(tx), companyId, request),
				enableBypass: async () => {
					await tx.execute(sql`select set_config('app.cascade_hard_delete', 'on', true)`)
				},
				apply: (operation, actor) => applyOperation(tx, operation, actor),
			}
			return work(scope)
		})
	}
}

async function locateRecord(db: Executor, request: CascadeRequest) {
	const id = Number(request.id)
	if (!Number.isSafeInteger(id) || id <= 0) return null
	switch (request.entityType) {
		case "sales_invoice":
			return oneCompany(db, salesInvoices, id)
		case "sales_payment":
			return companyViaInvoice(db, salesPayments, salesPayments.salesInvoiceId, id)
		case "void_transaction":
			return companyViaInvoice(db, voidTransactions, voidTransactions.salesInvoiceId, id)
		case "sales_return":
			return companyViaInvoice(db, salesReturns, salesReturns.salesInvoiceId, id)
		case "refund_transaction":
			return companyViaInvoice(db, refundTransactions, refundTransactions.salesInvoiceId, id)
		case "sales_discount":
			return companyViaInvoice(db, salesDiscounts, salesDiscounts.salesInvoiceId, id)
		case "ap_supplier_invoice":
			return oneCompany(db, apSupplierInvoices, id)
		case "ap_voucher":
			return oneCompany(db, apVouchers, id)
		case "ap_purchase_order":
			return oneCompany(db, apPurchaseOrders, id)
		case "billing_record": {
			const [row] = await db
				.select({ id: billingRecords.id })
				.from(billingRecords)
				.where(eq(billingRecords.id, id))
				.limit(1)
			return row ? { companyId: null } : null
		}
		case "customer":
			return oneCompany(db, customers, id)
		case "looseleaf_source_document":
			return oneCompany(db, looseleafSourceDocuments, id)
		case "gl_journal_entry":
			return oneCompany(db, glJournalEntries, id)
		default:
			return null
	}
}

async function oneCompany(
	db: Executor,
	table:
		| typeof salesInvoices
		| typeof apSupplierInvoices
		| typeof apVouchers
		| typeof apPurchaseOrders
		| typeof customers
		| typeof looseleafSourceDocuments
		| typeof glJournalEntries,
	id: number
) {
	const companyColumn =
		"companyId" in table ? (table as typeof salesInvoices).companyId : salesInvoices.companyId
	const [row] = await db
		.select({ companyId: companyColumn })
		.from(table)
		.where(eq((table as typeof salesInvoices).id, id))
		.limit(1)
	if (!row) return null
	return { companyId: row.companyId ?? null }
}

async function companyViaInvoice(
	db: Executor,
	table:
		| typeof salesPayments
		| typeof voidTransactions
		| typeof salesReturns
		| typeof refundTransactions
		| typeof salesDiscounts,
	invoiceColumn:
		| typeof salesPayments.salesInvoiceId
		| typeof voidTransactions.salesInvoiceId
		| typeof salesReturns.salesInvoiceId
		| typeof refundTransactions.salesInvoiceId
		| typeof salesDiscounts.salesInvoiceId,
	id: number
) {
	const [row] = await db
		.select({ companyId: salesInvoices.companyId })
		.from(table)
		.innerJoin(salesInvoices, eq(invoiceColumn, salesInvoices.id))
		.where(eq((table as typeof salesPayments).id, id))
		.limit(1)
	return row ? { companyId: row.companyId } : null
}

async function lockRoot(db: Executor, companyId: string, request: CascadeRequest) {
	const id = Number(request.id)
	switch (request.entityType) {
		case "sales_invoice":
			await db
				.select({ id: salesInvoices.id })
				.from(salesInvoices)
				.where(and(eq(salesInvoices.id, id), eq(salesInvoices.companyId, companyId)))
				.for("update")
			return
		case "sales_payment":
			await db
				.select({ id: salesPayments.id })
				.from(salesPayments)
				.where(eq(salesPayments.id, id))
				.for("update")
			return
		case "ap_supplier_invoice":
			await db
				.select({ id: apSupplierInvoices.id })
				.from(apSupplierInvoices)
				.where(and(eq(apSupplierInvoices.id, id), eq(apSupplierInvoices.companyId, companyId)))
				.for("update")
			return
		case "ap_voucher":
			await db
				.select({ id: apVouchers.id })
				.from(apVouchers)
				.where(eq(apVouchers.id, id))
				.for("update")
			return
		case "ap_purchase_order":
			await db
				.select({ id: apPurchaseOrders.id })
				.from(apPurchaseOrders)
				.where(eq(apPurchaseOrders.id, id))
				.for("update")
			return
		default:
			return
	}
}

async function applyOperation(db: Executor, operation: CascadeOperation, actor: CascadeActor) {
	if (!operation.ids.length) return
	await db.insert(auditLogs).values(
		operation.rows.map((row, index) => ({
			companyId: actor.companyId,
			userId: actor.id,
			userName: actor.name,
			action: operation.type === "delete" ? ("delete" as const) : ("update" as const),
			module: "cascade-delete",
			entityName: operation.table,
			entityId: row.id,
			activity: `${operation.activity}${row.documentNumber ? ` ${row.documentNumber}` : ""}`.slice(
				0,
				500
			),
			oldValues: operation.oldValues[index] ?? null,
			newValues: operation.type === "update" ? (operation.changes ?? null) : null,
		}))
	)
	if (operation.type === "update") {
		await applyUpdate(db, operation, actor.companyId)
		return
	}
	await applyDelete(db, operation.table, operation.ids, actor.companyId)
}

async function applyUpdate(db: Executor, operation: CascadeOperation, companyId: string) {
	const ids = nums(operation.ids)
	const changes = operation.changes ?? {}
	switch (operation.table) {
		case "ewtReturnDetails":
			await db
				.update(ewtReturnDetails)
				.set({ invoiceId: null })
				.where(inArray(ewtReturnDetails.id, ids))
			return
		case "salesInvoices":
			await db
				.update(salesInvoices)
				.set({
					amountPaid: String(changes.amountPaid ?? "0.00"),
					balanceDue: String(changes.balanceDue ?? "0.00"),
					status: String(changes.status ?? "posted") as
						"draft" | "posted" | "paid" | "partially_paid" | "voided" | "refunded" | "cancelled",
					updatedAt: new Date(),
				})
				.where(and(inArray(salesInvoices.id, ids), eq(salesInvoices.companyId, companyId)))
			return
		case "apSupplierInvoices":
			await db
				.update(apSupplierInvoices)
				.set({
					amountPaid: String(changes.amountPaid ?? "0.00"),
					balanceDue: String(changes.balanceDue ?? "0.00"),
					paymentStatus: String(changes.paymentStatus ?? "for_payment") as "for_payment" | "paid",
					updatedAt: new Date(),
				})
				.where(
					and(inArray(apSupplierInvoices.id, ids), eq(apSupplierInvoices.companyId, companyId))
				)
			return
		case "apPurchaseOrders":
			await db
				.update(apPurchaseOrders)
				.set({
					amountPaid: String(changes.amountPaid ?? "0.00"),
					balanceDue: String(changes.balanceDue ?? "0.00"),
					paymentStatus: String(changes.paymentStatus ?? "for_payment") as "for_payment" | "paid",
					updatedAt: new Date(),
				})
				.where(and(inArray(apPurchaseOrders.id, ids), eq(apPurchaseOrders.companyId, companyId)))
			return
		case "salesPayments":
			await db
				.update(salesPayments)
				.set({ reversalJournalEntryId: null })
				.where(inArray(salesPayments.id, ids))
			return
		default:
			return
	}
}

async function applyDelete(db: Executor, table: string, rawIds: string[], companyId: string) {
	const ids = nums(rawIds)
	switch (table) {
		case "finalWithholdingQuarterReviews":
			await db
				.delete(finalWithholdingQuarterReviews)
				.where(inArray(finalWithholdingQuarterReviews.id, ids))
			return
		case "finalWithholdingRemittances":
			await db
				.delete(finalWithholdingRemittances)
				.where(inArray(finalWithholdingRemittances.id, ids))
			return
		case "finalWithholdingEvents":
			await db.delete(finalWithholdingEvents).where(inArray(finalWithholdingEvents.id, ids))
			return
		case "transactionDocuments":
			await db
				.delete(transactionDocuments)
				.where(
					and(
						eq(transactionDocuments.companyId, companyId),
						inArray(transactionDocuments.id, rawIds)
					)
				)
			return
		case "adjustmentDocuments":
			await db
				.delete(adjustmentDocuments)
				.where(
					and(eq(adjustmentDocuments.companyId, companyId), inArray(adjustmentDocuments.id, ids))
				)
			return
		case "looseleafSourceDocuments":
			await db
				.delete(looseleafSourceDocuments)
				.where(
					and(
						eq(looseleafSourceDocuments.companyId, companyId),
						inArray(looseleafSourceDocuments.id, ids)
					)
				)
			return
		case "legacyJournalLines":
			await db.delete(journalEntryLines).where(inArray(journalEntryLines.id, ids))
			return
		case "legacyJournalEntries":
			await db
				.delete(journalEntries)
				.where(and(eq(journalEntries.companyId, companyId), inArray(journalEntries.id, ids)))
			return
		case "journalBatchAuditEvents":
			await db.delete(journalBatchAuditEvents).where(inArray(journalBatchAuditEvents.id, ids))
			return
		case "journalBatchLines":
			await db.delete(journalBatchLines).where(inArray(journalBatchLines.id, ids))
			return
		case "journalBatches":
			await db
				.delete(journalBatches)
				.where(and(eq(journalBatches.companyId, companyId), inArray(journalBatches.id, ids)))
			return
		case "glJournalEntryLines":
			await db.delete(glJournalEntryLines).where(inArray(glJournalEntryLines.id, ids))
			return
		case "glJournalEntries":
			await db
				.delete(glJournalEntries)
				.where(and(eq(glJournalEntries.companyId, companyId), inArray(glJournalEntries.id, ids)))
			return
		case "salesReturns":
			await db.delete(salesReturns).where(inArray(salesReturns.id, ids))
			return
		case "refundTransactions":
			await db.delete(refundTransactions).where(inArray(refundTransactions.id, ids))
			return
		case "voidTransactions":
			await db.delete(voidTransactions).where(inArray(voidTransactions.id, ids))
			return
		case "salesDiscounts":
			await db.delete(salesDiscounts).where(inArray(salesDiscounts.id, ids))
			return
		case "salesPayments":
			await db.delete(salesPayments).where(inArray(salesPayments.id, ids))
			return
		case "salesInvoiceLines":
			await db.delete(salesInvoiceLines).where(inArray(salesInvoiceLines.id, ids))
			return
		case "apVouchers":
			await db
				.delete(apVouchers)
				.where(and(eq(apVouchers.companyId, companyId), inArray(apVouchers.id, ids)))
			return
		case "apSupplierInvoiceLines":
			await db.delete(apSupplierInvoiceLines).where(inArray(apSupplierInvoiceLines.id, ids))
			return
		case "apSupplierInvoices":
			await db
				.delete(apSupplierInvoices)
				.where(
					and(eq(apSupplierInvoices.companyId, companyId), inArray(apSupplierInvoices.id, ids))
				)
			return
		case "apPurchaseOrderLines":
			await db.delete(apPurchaseOrderLines).where(inArray(apPurchaseOrderLines.id, ids))
			return
		case "apPurchaseOrders":
			await db
				.delete(apPurchaseOrders)
				.where(and(eq(apPurchaseOrders.companyId, companyId), inArray(apPurchaseOrders.id, ids)))
			return
		case "salesInvoices":
			await db
				.delete(salesInvoices)
				.where(and(eq(salesInvoices.companyId, companyId), inArray(salesInvoices.id, ids)))
			return
		case "billingCollections":
			await db.delete(billingCollections).where(inArray(billingCollections.id, ids))
			return
		case "billingRecordLines":
			await db.delete(billingRecordLines).where(inArray(billingRecordLines.id, ids))
			return
		case "billingRecords":
			await db.delete(billingRecords).where(inArray(billingRecords.id, ids))
			return
		case "customers":
			await db
				.delete(customers)
				.where(and(eq(customers.companyId, companyId), inArray(customers.id, ids)))
			return
		default:
			return
	}
}

function nums(ids: string[]) {
	return ids.map(id => Number(id)).filter(id => Number.isSafeInteger(id))
}

function drizzleRead(db: Executor): CascadeRead {
	return {
		salesInvoicesByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(salesInvoices)
						.where(and(eq(salesInvoices.companyId, companyId), inArray(salesInvoices.id, ids)))
				: Promise.resolve([]),
		salesInvoiceLinesByInvoiceIds: ids =>
			ids.length
				? db.select().from(salesInvoiceLines).where(inArray(salesInvoiceLines.salesInvoiceId, ids))
				: Promise.resolve([]),
		paymentsByIds: ids =>
			ids.length
				? db.select().from(salesPayments).where(inArray(salesPayments.id, ids))
				: Promise.resolve([]),
		paymentsByInvoiceIds: ids =>
			ids.length
				? db.select().from(salesPayments).where(inArray(salesPayments.salesInvoiceId, ids))
				: Promise.resolve([]),
		paymentsByReference: (invoiceIds, referenceNos) =>
			invoiceIds.length && referenceNos.length
				? db
						.select()
						.from(salesPayments)
						.where(
							and(
								inArray(salesPayments.salesInvoiceId, invoiceIds),
								inArray(salesPayments.referenceNo, referenceNos)
							)
						)
				: Promise.resolve([]),
		discountsByIds: ids =>
			ids.length
				? db.select().from(salesDiscounts).where(inArray(salesDiscounts.id, ids))
				: Promise.resolve([]),
		discountsByInvoiceIds: ids =>
			ids.length
				? db.select().from(salesDiscounts).where(inArray(salesDiscounts.salesInvoiceId, ids))
				: Promise.resolve([]),
		discountsByReversalIds: ids =>
			ids.length
				? db.select().from(salesDiscounts).where(inArray(salesDiscounts.reversalOfId, ids))
				: Promise.resolve([]),
		voidsByIds: ids =>
			ids.length
				? db.select().from(voidTransactions).where(inArray(voidTransactions.id, ids))
				: Promise.resolve([]),
		voidsByInvoiceIds: ids =>
			ids.length
				? db.select().from(voidTransactions).where(inArray(voidTransactions.salesInvoiceId, ids))
				: Promise.resolve([]),
		refundsByIds: ids =>
			ids.length
				? db.select().from(refundTransactions).where(inArray(refundTransactions.id, ids))
				: Promise.resolve([]),
		refundsByInvoiceIds: ids =>
			ids.length
				? db
						.select()
						.from(refundTransactions)
						.where(inArray(refundTransactions.salesInvoiceId, ids))
				: Promise.resolve([]),
		returnsByIds: ids =>
			ids.length
				? db.select().from(salesReturns).where(inArray(salesReturns.id, ids))
				: Promise.resolve([]),
		returnsByInvoiceIds: ids =>
			ids.length
				? db.select().from(salesReturns).where(inArray(salesReturns.salesInvoiceId, ids))
				: Promise.resolve([]),
		adjustmentsByInvoiceIds: ids =>
			ids.length
				? db
						.select()
						.from(adjustmentDocuments)
						.where(inArray(adjustmentDocuments.originalSalesInvoiceId, ids))
				: Promise.resolve([]),
		adjustmentsBySource: pairs =>
			byPairs(pairs, chunk =>
				db
					.select()
					.from(adjustmentDocuments)
					.where(or(...chunk.map(pair => sourceMatch(adjustmentDocuments, pair)))!)
			),
		documentsByInvoiceIds: ids =>
			ids.length
				? db.select().from(transactionDocuments).where(inArray(transactionDocuments.invoiceId, ids))
				: Promise.resolve([]),
		documentsByPaymentIds: ids =>
			ids.length
				? db.select().from(transactionDocuments).where(inArray(transactionDocuments.paymentId, ids))
				: Promise.resolve([]),
		journalsByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(glJournalEntries)
						.where(
							and(eq(glJournalEntries.companyId, companyId), inArray(glJournalEntries.id, ids))
						)
				: Promise.resolve([]),
		journalsBySource: (companyId, pairs) =>
			byPairs(pairs, chunk =>
				db
					.select()
					.from(glJournalEntries)
					.where(
						and(
							eq(glJournalEntries.companyId, companyId),
							or(...chunk.map(pair => journalMatch(pair)))
						)
					)
			),
		journalsReversing: (companyId, entryIds) =>
			entryIds.length
				? db
						.select()
						.from(glJournalEntries)
						.where(
							and(
								eq(glJournalEntries.companyId, companyId),
								inArray(glJournalEntries.reversedEntryId, entryIds)
							)
						)
				: Promise.resolve([]),
		journalsByCustomer: (companyId, customerId) =>
			db
				.select()
				.from(glJournalEntries)
				.where(
					and(
						eq(glJournalEntries.companyId, companyId),
						eq(glJournalEntries.customerId, customerId)
					)
				)
				.limit(100),
		journalLinesByEntryIds: ids =>
			ids.length
				? db.select().from(glJournalEntryLines).where(inArray(glJournalEntryLines.entryId, ids))
				: Promise.resolve([]),
		batchesBySource: (companyId, pairs) =>
			byPairs(pairs, chunk =>
				db
					.select()
					.from(journalBatches)
					.where(
						and(
							eq(journalBatches.companyId, companyId),
							or(
								...chunk.map(pair =>
									and(
										eq(journalBatches.sourceModule, pair.module),
										eq(journalBatches.sourceRecordId, pair.recordId)
									)
								)
							)
						)
					)
			),
		batchesByJournalIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(journalBatches)
						.where(
							and(
								eq(journalBatches.companyId, companyId),
								inArray(journalBatches.journalEntryId, ids)
							)
						)
				: Promise.resolve([]),
		batchLinesByBatchIds: ids =>
			ids.length
				? db.select().from(journalBatchLines).where(inArray(journalBatchLines.batchId, ids))
				: Promise.resolve([]),
		batchAuditsByBatchIds: ids =>
			ids.length
				? db
						.select()
						.from(journalBatchAuditEvents)
						.where(inArray(journalBatchAuditEvents.batchId, ids))
				: Promise.resolve([]),
		looseleafByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(looseleafSourceDocuments)
						.where(
							and(
								eq(looseleafSourceDocuments.companyId, companyId),
								inArray(looseleafSourceDocuments.id, ids)
							)
						)
				: Promise.resolve([]),
		looseleafBySource: (companyId, pairs) =>
			byPairs(pairs, chunk =>
				db
					.select()
					.from(looseleafSourceDocuments)
					.where(
						and(
							eq(looseleafSourceDocuments.companyId, companyId),
							or(
								...chunk.map(pair =>
									and(
										eq(looseleafSourceDocuments.sourceModule, pair.module),
										eq(looseleafSourceDocuments.sourceRecordId, pair.recordId)
									)
								)
							)
						)
					)
			),
		looseleafReversing: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(looseleafSourceDocuments)
						.where(
							and(
								eq(looseleafSourceDocuments.companyId, companyId),
								inArray(looseleafSourceDocuments.reversalOfId, ids)
							)
						)
				: Promise.resolve([]),
		looseleafByJournalIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(looseleafSourceDocuments)
						.where(
							and(
								eq(looseleafSourceDocuments.companyId, companyId),
								inArray(looseleafSourceDocuments.canonicalJournalEntryId, ids)
							)
						)
				: Promise.resolve([]),
		legacyJournalsBySource: (companyId, pairs) =>
			byPairs(pairs, chunk =>
				db
					.select()
					.from(journalEntries)
					.where(
						and(
							eq(journalEntries.companyId, companyId),
							or(
								...chunk.map(pair =>
									and(
										eq(journalEntries.sourceModule, pair.module),
										eq(journalEntries.sourceDocumentId, pair.recordId)
									)
								)
							)
						)
					)
			),
		legacyLinesByEntryIds: ids =>
			ids.length
				? db.select().from(journalEntryLines).where(inArray(journalEntryLines.journalEntryId, ids))
				: Promise.resolve([]),
		apInvoicesByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(apSupplierInvoices)
						.where(
							and(eq(apSupplierInvoices.companyId, companyId), inArray(apSupplierInvoices.id, ids))
						)
				: Promise.resolve([]),
		apInvoicesByPoIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(apSupplierInvoices)
						.where(
							and(
								eq(apSupplierInvoices.companyId, companyId),
								inArray(apSupplierInvoices.purchaseOrderId, ids)
							)
						)
				: Promise.resolve([]),
		apLinesByInvoiceIds: ids =>
			ids.length
				? db
						.select()
						.from(apSupplierInvoiceLines)
						.where(inArray(apSupplierInvoiceLines.supplierInvoiceId, ids))
				: Promise.resolve([]),
		vouchersByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(apVouchers)
						.where(and(eq(apVouchers.companyId, companyId), inArray(apVouchers.id, ids)))
				: Promise.resolve([]),
		vouchersByInvoiceIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(apVouchers)
						.where(
							and(eq(apVouchers.companyId, companyId), inArray(apVouchers.supplierInvoiceId, ids))
						)
				: Promise.resolve([]),
		vouchersByPoIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(apVouchers)
						.where(
							and(eq(apVouchers.companyId, companyId), inArray(apVouchers.purchaseOrderId, ids))
						)
				: Promise.resolve([]),
		posByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(apPurchaseOrders)
						.where(
							and(eq(apPurchaseOrders.companyId, companyId), inArray(apPurchaseOrders.id, ids))
						)
				: Promise.resolve([]),
		poLinesByPoIds: ids =>
			ids.length
				? db
						.select()
						.from(apPurchaseOrderLines)
						.where(inArray(apPurchaseOrderLines.purchaseOrderId, ids))
				: Promise.resolve([]),
		fwtEventsByInvoiceIds: ids =>
			ids.length
				? db
						.select()
						.from(finalWithholdingEvents)
						.where(inArray(finalWithholdingEvents.purchaseInvoiceId, ids))
				: Promise.resolve([]),
		fwtEventsByLineIds: ids =>
			ids.length
				? db
						.select()
						.from(finalWithholdingEvents)
						.where(inArray(finalWithholdingEvents.journalLineId, ids))
				: Promise.resolve([]),
		fwtRemittancesByLineIds: ids =>
			ids.length
				? db
						.select()
						.from(finalWithholdingRemittances)
						.where(inArray(finalWithholdingRemittances.journalLineId, ids))
				: Promise.resolve([]),
		fwtReviewsByEventIds: ids =>
			ids.length
				? db
						.select()
						.from(finalWithholdingQuarterReviews)
						.where(inArray(finalWithholdingQuarterReviews.eventId, ids))
				: Promise.resolve([]),
		ewtDetailsByInvoiceIds: ids =>
			ids.length
				? db.select().from(ewtReturnDetails).where(inArray(ewtReturnDetails.invoiceId, ids))
				: Promise.resolve([]),
		ewtReturnsByIds: ids =>
			ids.length
				? db.select().from(ewtReturns).where(inArray(ewtReturns.id, ids))
				: Promise.resolve([]),
		birLinesByLooseleafIds: ids =>
			ids.length
				? db.select().from(birReportLines).where(inArray(birReportLines.sourceBookRecordId, ids))
				: Promise.resolve([]),
		birRunsByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(birReportRuns)
						.where(and(eq(birReportRuns.companyId, companyId), inArray(birReportRuns.id, ids)))
				: Promise.resolve([]),
		birFormsFiled: companyId =>
			db.select().from(birFormRecords).where(eq(birFormRecords.companyId, companyId)),
		glPeriods: companyId => db.select().from(glPeriods).where(eq(glPeriods.companyId, companyId)),
		zReadingsByIds: ids =>
			ids.length
				? db.select().from(zReadings).where(inArray(zReadings.id, ids))
				: Promise.resolve([]),
		billingByIds: ids =>
			ids.length
				? db.select().from(billingRecords).where(inArray(billingRecords.id, ids))
				: Promise.resolve([]),
		billingLinesByRecordIds: ids =>
			ids.length
				? db
						.select()
						.from(billingRecordLines)
						.where(inArray(billingRecordLines.billingRecordId, ids))
				: Promise.resolve([]),
		billingCollectionsByRecordIds: ids =>
			ids.length
				? db
						.select()
						.from(billingCollections)
						.where(inArray(billingCollections.billingRecordId, ids))
				: Promise.resolve([]),
		customersByIds: (companyId, ids) =>
			ids.length
				? db
						.select()
						.from(customers)
						.where(and(eq(customers.companyId, companyId), inArray(customers.id, ids)))
				: Promise.resolve([]),
		invoicesByCustomer: (companyId, customerId) =>
			db
				.select()
				.from(salesInvoices)
				.where(
					and(eq(salesInvoices.companyId, companyId), eq(salesInvoices.customerId, customerId))
				)
				.limit(100),
	}
}

function sourceMatch(table: typeof adjustmentDocuments, pair: SourcePair): SQL {
	return and(eq(table.sourceModule, pair.module), eq(table.sourceRecordId, pair.recordId))!
}

function journalMatch(pair: SourcePair): SQL {
	return and(
		eq(glJournalEntries.sourceModule, pair.module),
		eq(glJournalEntries.sourceDocumentId, pair.recordId)
	)!
}

async function byPairs<T>(pairs: SourcePair[], load: (pairs: SourcePair[]) => Promise<T[]>) {
	if (!pairs.length) return []
	const out: T[] = []
	for (let index = 0; index < pairs.length; index += 25) {
		out.push(...(await load(pairs.slice(index, index + 25))))
	}
	return out
}
