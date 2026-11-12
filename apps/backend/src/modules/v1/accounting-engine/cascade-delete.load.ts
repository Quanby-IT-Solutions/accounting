import { journalSourceRequest, looseleafSourceRequest, sourcePairsFor } from "./cascade-delete.plan"
import {
	emptyCascadeTables,
	exists,
	type AdjustmentRow,
	type ApInvoiceRow,
	type ApLineRow,
	type BatchAuditRow,
	type BatchLineRow,
	type BatchRow,
	type BillingCollectionRow,
	type BillingLineRow,
	type BillingRow,
	type BirFormRow,
	type BirLineRow,
	type BirRunRow,
	type CascadeRequest,
	type CascadeTables,
	type CustomerRow,
	type DiscountRow,
	type DocumentRow,
	type EwtDetailRow,
	type EwtReturnRow,
	type FwtEventRow,
	type FwtRemittanceRow,
	type FwtReviewRow,
	type GlPeriodRow,
	type JournalLineRow,
	type JournalRow,
	type LegacyJournalRow,
	type LegacyLineRow,
	type LooseleafRow,
	type PaymentRow,
	type PoLineRow,
	type PoRow,
	type RefundRow,
	type ReturnRow,
	type SalesInvoiceLineRow,
	type SalesInvoiceRow,
	type SourcePair,
	type VoidRow,
	type VoucherRow,
	type ZReadingRow,
} from "./cascade-delete.types"

export interface CascadeRead {
	salesInvoicesByIds(companyId: string, ids: number[]): Promise<SalesInvoiceRow[]>
	salesInvoiceLinesByInvoiceIds(ids: number[]): Promise<SalesInvoiceLineRow[]>
	paymentsByIds(ids: number[]): Promise<PaymentRow[]>
	paymentsByInvoiceIds(ids: number[]): Promise<PaymentRow[]>
	paymentsByReference(invoiceIds: number[], referenceNos: string[]): Promise<PaymentRow[]>
	discountsByIds(ids: number[]): Promise<DiscountRow[]>
	discountsByInvoiceIds(ids: number[]): Promise<DiscountRow[]>
	discountsByReversalIds(ids: number[]): Promise<DiscountRow[]>
	voidsByIds(ids: number[]): Promise<VoidRow[]>
	voidsByInvoiceIds(ids: number[]): Promise<VoidRow[]>
	refundsByIds(ids: number[]): Promise<RefundRow[]>
	refundsByInvoiceIds(ids: number[]): Promise<RefundRow[]>
	returnsByIds(ids: number[]): Promise<ReturnRow[]>
	returnsByInvoiceIds(ids: number[]): Promise<ReturnRow[]>
	adjustmentsByInvoiceIds(ids: number[]): Promise<AdjustmentRow[]>
	adjustmentsBySource(pairs: SourcePair[]): Promise<AdjustmentRow[]>
	documentsByInvoiceIds(ids: number[]): Promise<DocumentRow[]>
	documentsByPaymentIds(ids: number[]): Promise<DocumentRow[]>
	journalsByIds(companyId: string, ids: number[]): Promise<JournalRow[]>
	journalsBySource(companyId: string, pairs: SourcePair[]): Promise<JournalRow[]>
	journalsReversing(companyId: string, entryIds: number[]): Promise<JournalRow[]>
	journalsByCustomer(companyId: string, customerId: number): Promise<JournalRow[]>
	journalLinesByEntryIds(ids: number[]): Promise<JournalLineRow[]>
	batchesBySource(companyId: string, pairs: SourcePair[]): Promise<BatchRow[]>
	batchesByJournalIds(companyId: string, ids: number[]): Promise<BatchRow[]>
	batchLinesByBatchIds(ids: number[]): Promise<BatchLineRow[]>
	batchAuditsByBatchIds(ids: number[]): Promise<BatchAuditRow[]>
	looseleafByIds(companyId: string, ids: number[]): Promise<LooseleafRow[]>
	looseleafBySource(companyId: string, pairs: SourcePair[]): Promise<LooseleafRow[]>
	looseleafReversing(companyId: string, ids: number[]): Promise<LooseleafRow[]>
	looseleafByJournalIds(companyId: string, ids: number[]): Promise<LooseleafRow[]>
	legacyJournalsBySource(companyId: string, pairs: SourcePair[]): Promise<LegacyJournalRow[]>
	legacyLinesByEntryIds(ids: number[]): Promise<LegacyLineRow[]>
	apInvoicesByIds(companyId: string, ids: number[]): Promise<ApInvoiceRow[]>
	apInvoicesByPoIds(companyId: string, ids: number[]): Promise<ApInvoiceRow[]>
	apLinesByInvoiceIds(ids: number[]): Promise<ApLineRow[]>
	vouchersByIds(companyId: string, ids: number[]): Promise<VoucherRow[]>
	vouchersByInvoiceIds(companyId: string, ids: number[]): Promise<VoucherRow[]>
	vouchersByPoIds(companyId: string, ids: number[]): Promise<VoucherRow[]>
	posByIds(companyId: string, ids: number[]): Promise<PoRow[]>
	poLinesByPoIds(ids: number[]): Promise<PoLineRow[]>
	fwtEventsByInvoiceIds(ids: number[]): Promise<FwtEventRow[]>
	fwtEventsByLineIds(ids: number[]): Promise<FwtEventRow[]>
	fwtRemittancesByLineIds(ids: number[]): Promise<FwtRemittanceRow[]>
	fwtReviewsByEventIds(ids: number[]): Promise<FwtReviewRow[]>
	ewtDetailsByInvoiceIds(ids: number[]): Promise<EwtDetailRow[]>
	ewtReturnsByIds(ids: number[]): Promise<EwtReturnRow[]>
	birLinesByLooseleafIds(ids: number[]): Promise<BirLineRow[]>
	birRunsByIds(companyId: string, ids: number[]): Promise<BirRunRow[]>
	birFormsFiled(companyId: string): Promise<BirFormRow[]>
	glPeriods(companyId: string): Promise<GlPeriodRow[]>
	zReadingsByIds(ids: number[]): Promise<ZReadingRow[]>
	billingByIds(ids: number[]): Promise<BillingRow[]>
	billingLinesByRecordIds(ids: number[]): Promise<BillingLineRow[]>
	billingCollectionsByRecordIds(ids: number[]): Promise<BillingCollectionRow[]>
	customersByIds(companyId: string, ids: number[]): Promise<CustomerRow[]>
	invoicesByCustomer(companyId: string, customerId: number): Promise<SalesInvoiceRow[]>
}

export async function loadCascadeTables(
	read: CascadeRead,
	companyId: string,
	request: CascadeRequest
): Promise<CascadeTables> {
	const tables = emptyCascadeTables()
	const roots: CascadeRequest[] = []
	await seed(read, companyId, request, tables, roots, new Set())
	for (let pass = 0; pass < 8; pass++) {
		const before = countRows(tables)
		await expandOperational(read, companyId, request, tables, roots)
		await expandAccounting(read, companyId, request, tables)
		if (countRows(tables) === before) break
	}
	return tables
}

async function seed(
	read: CascadeRead,
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	roots: CascadeRequest[],
	seen: Set<string>
) {
	const key = `${request.entityType}:${request.id}`
	if (seen.has(key)) return
	seen.add(key)
	roots.push(request)
	const id = positiveId(request.id)
	if (!id) return
	switch (request.entityType) {
		case "sales_invoice":
			merge(tables.salesInvoices, await read.salesInvoicesByIds(companyId, [id]))
			return
		case "sales_payment": {
			merge(tables.salesPayments, await read.paymentsByIds([id]))
			const invoiceIds = tables.salesPayments.map(row => row.salesInvoiceId)
			merge(tables.salesInvoices, await read.salesInvoicesByIds(companyId, invoiceIds))
			const allowed = new Set(tables.salesInvoices.map(row => row.id))
			tables.salesPayments = tables.salesPayments.filter(row => allowed.has(row.salesInvoiceId))
			return
		}
		case "void_transaction":
			merge(tables.voidTransactions, await read.voidsByIds([id]))
			await keepSalesChildren(read, companyId, tables, tables.voidTransactions)
			return
		case "sales_return":
			merge(tables.salesReturns, await read.returnsByIds([id]))
			await keepSalesChildren(read, companyId, tables, tables.salesReturns)
			return
		case "refund_transaction":
			merge(tables.refundTransactions, await read.refundsByIds([id]))
			await keepSalesChildren(read, companyId, tables, tables.refundTransactions)
			return
		case "sales_discount":
			merge(tables.salesDiscounts, await read.discountsByIds([id]))
			await keepSalesChildren(read, companyId, tables, tables.salesDiscounts)
			return
		case "ap_supplier_invoice":
			merge(tables.apSupplierInvoices, await read.apInvoicesByIds(companyId, [id]))
			return
		case "ap_voucher": {
			merge(tables.apVouchers, await read.vouchersByIds(companyId, [id]))
			const voucher = tables.apVouchers.find(row => row.id === id)
			if (voucher?.supplierInvoiceId)
				merge(
					tables.apSupplierInvoices,
					await read.apInvoicesByIds(companyId, [voucher.supplierInvoiceId])
				)
			if (voucher?.purchaseOrderId)
				merge(tables.apPurchaseOrders, await read.posByIds(companyId, [voucher.purchaseOrderId]))
			tables.apVouchers = tables.apVouchers.filter(row => {
				if (row.supplierInvoiceId)
					return tables.apSupplierInvoices.some(invoice => invoice.id === row.supplierInvoiceId)
				if (row.purchaseOrderId)
					return tables.apPurchaseOrders.some(order => order.id === row.purchaseOrderId)
				return row.companyId === companyId
			})
			return
		}
		case "ap_purchase_order":
			merge(tables.apPurchaseOrders, await read.posByIds(companyId, [id]))
			return
		case "billing_record":
			merge(tables.billingRecords, await read.billingByIds([id]))
			return
		case "customer":
			merge(tables.customers, await read.customersByIds(companyId, [id]))
			merge(tables.salesInvoices, await read.invoicesByCustomer(companyId, id))
			merge(tables.glJournalEntries, await read.journalsByCustomer(companyId, id))
			return
		case "looseleaf_source_document": {
			merge(tables.looseleafSourceDocuments, await read.looseleafByIds(companyId, [id]))
			const row = tables.looseleafSourceDocuments.find(item => item.id === id)
			const target = row ? looseleafSourceRequest(row) : null
			if (target) await seed(read, companyId, target, tables, roots, seen)
			return
		}
		case "gl_journal_entry": {
			merge(tables.glJournalEntries, await read.journalsByIds(companyId, [id]))
			const row = tables.glJournalEntries.find(item => item.id === id)
			const target = row ? journalSourceRequest(row) : null
			if (target) await seed(read, companyId, target, tables, roots, seen)
			return
		}
		default:
			return
	}
}

async function keepSalesChildren<T extends { salesInvoiceId: number }>(
	read: CascadeRead,
	companyId: string,
	tables: CascadeTables,
	rows: T[]
) {
	merge(
		tables.salesInvoices,
		await read.salesInvoicesByIds(
			companyId,
			rows.map(row => row.salesInvoiceId)
		)
	)
	const allowed = new Set(tables.salesInvoices.map(row => row.id))
	retain(rows, row => allowed.has(row.salesInvoiceId))
}

async function expandOperational(
	read: CascadeRead,
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	roots: CascadeRequest[]
) {
	for (const root of roots) {
		const id = positiveId(root.id)
		if (!id) continue
		if (root.entityType === "sales_invoice") {
			merge(tables.salesInvoiceLines, await read.salesInvoiceLinesByInvoiceIds([id]))
			merge(tables.salesPayments, await read.paymentsByInvoiceIds([id]))
			merge(tables.salesDiscounts, await read.discountsByInvoiceIds([id]))
			merge(
				tables.salesDiscounts,
				await read.discountsByReversalIds(tables.salesDiscounts.map(row => row.id))
			)
			merge(tables.voidTransactions, await read.voidsByInvoiceIds([id]))
			merge(tables.refundTransactions, await read.refundsByInvoiceIds([id]))
			merge(tables.salesReturns, await read.returnsByInvoiceIds([id]))
			merge(tables.adjustmentDocuments, await read.adjustmentsByInvoiceIds([id]))
			merge(tables.transactionDocuments, await read.documentsByInvoiceIds([id]))
		}
		if (root.entityType === "sales_payment") {
			const invoiceIds = tables.salesInvoices.map(row => row.id)
			merge(
				tables.salesPayments,
				await read.paymentsByReference(
					invoiceIds,
					tables.salesPayments.map(row => `RF-${row.id}`)
				)
			)
			merge(
				tables.transactionDocuments,
				await read.documentsByPaymentIds(tables.salesPayments.map(row => row.id))
			)
		}
		if (root.entityType === "ap_supplier_invoice") {
			merge(tables.apSupplierInvoiceLines, await read.apLinesByInvoiceIds([id]))
			merge(tables.apVouchers, await read.vouchersByInvoiceIds(companyId, [id]))
		}
		if (root.entityType === "ap_purchase_order") {
			merge(tables.apPurchaseOrderLines, await read.poLinesByPoIds([id]))
			merge(tables.apVouchers, await read.vouchersByPoIds(companyId, [id]))
			merge(tables.apSupplierInvoices, await read.apInvoicesByPoIds(companyId, [id]))
		}
		if (root.entityType === "billing_record") {
			merge(tables.billingRecordLines, await read.billingLinesByRecordIds([id]))
			merge(tables.billingCollections, await read.billingCollectionsByRecordIds([id]))
		}
	}
	const pairs = sourcePairsFor(companyId, request, tables)
	merge(tables.adjustmentDocuments, await read.adjustmentsBySource(pairs))
}

async function expandAccounting(
	read: CascadeRead,
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables
) {
	const pairs = sourcePairsFor(companyId, request, tables)
	const journalPairs = tables.glJournalEntries.flatMap(row =>
		row.sourceModule && row.sourceDocumentId
			? [{ module: row.sourceModule, recordId: row.sourceDocumentId }]
			: []
	)
	merge(tables.glJournalEntries, await read.journalsBySource(companyId, pairs))
	merge(
		tables.glJournalEntries,
		await read.journalsReversing(
			companyId,
			tables.glJournalEntries.map(row => row.id)
		)
	)
	merge(
		tables.glJournalEntryLines,
		await read.journalLinesByEntryIds(tables.glJournalEntries.map(row => row.id))
	)
	merge(tables.journalBatches, await read.batchesBySource(companyId, [...pairs, ...journalPairs]))
	merge(
		tables.journalBatches,
		await read.batchesByJournalIds(
			companyId,
			tables.glJournalEntries.map(row => row.id)
		)
	)
	merge(
		tables.journalBatchLines,
		await read.batchLinesByBatchIds(tables.journalBatches.map(row => row.id))
	)
	merge(
		tables.journalBatchAuditEvents,
		await read.batchAuditsByBatchIds(tables.journalBatches.map(row => row.id))
	)
	merge(tables.looseleafSourceDocuments, await read.looseleafBySource(companyId, pairs))
	merge(
		tables.looseleafSourceDocuments,
		await read.looseleafByJournalIds(
			companyId,
			tables.glJournalEntries.map(row => row.id)
		)
	)
	merge(
		tables.looseleafSourceDocuments,
		await read.looseleafReversing(
			companyId,
			tables.looseleafSourceDocuments.map(row => row.id)
		)
	)
	merge(tables.legacyJournalEntries, await read.legacyJournalsBySource(companyId, pairs))
	merge(
		tables.legacyJournalLines,
		await read.legacyLinesByEntryIds(tables.legacyJournalEntries.map(row => row.id))
	)
	const apIds = tables.apSupplierInvoices.map(row => row.id)
	merge(tables.finalWithholdingEvents, await read.fwtEventsByInvoiceIds(apIds))
	merge(
		tables.finalWithholdingEvents,
		await read.fwtEventsByLineIds(tables.glJournalEntryLines.map(row => row.id))
	)
	merge(
		tables.finalWithholdingRemittances,
		await read.fwtRemittancesByLineIds(tables.glJournalEntryLines.map(row => row.id))
	)
	merge(
		tables.finalWithholdingQuarterReviews,
		await read.fwtReviewsByEventIds(tables.finalWithholdingEvents.map(row => row.id))
	)
	merge(tables.ewtReturnDetails, await read.ewtDetailsByInvoiceIds(apIds))
	merge(
		tables.ewtReturns,
		await read.ewtReturnsByIds(
			tables.ewtReturnDetails
				.map(row => row.returnId)
				.filter((value): value is number => exists(value))
		)
	)
	merge(
		tables.birReportLines,
		await read.birLinesByLooseleafIds(tables.looseleafSourceDocuments.map(row => row.id))
	)
	merge(
		tables.birReportRuns,
		await read.birRunsByIds(
			companyId,
			tables.birReportLines.map(row => row.reportRunId)
		)
	)
	merge(tables.birFormRecords, await read.birFormsFiled(companyId))
	merge(tables.glPeriods, await read.glPeriods(companyId))
	merge(
		tables.zReadings,
		await read.zReadingsByIds(
			tables.salesInvoices
				.map(row => row.zReadingId)
				.filter((value): value is number => exists(value))
		)
	)
}

function positiveId(id: string) {
	if (!/^[1-9]\d*$/.test(id)) return null
	const value = Number(id)
	return Number.isSafeInteger(value) ? value : null
}

function countRows(tables: CascadeTables) {
	return Object.values(tables).reduce((sum, rows) => sum + rows.length, 0)
}

function merge<T extends { id: number | string }>(target: T[], incoming: T[]) {
	const seen = new Set(target.map(row => String(row.id)))
	for (const row of incoming) {
		const key = String(row.id)
		if (seen.has(key)) continue
		seen.add(key)
		target.push(row)
	}
}

function retain<T>(rows: T[], keep: (row: T) => boolean) {
	for (let index = rows.length - 1; index >= 0; index--) {
		const row = rows[index]
		if (row && !keep(row)) rows.splice(index, 1)
	}
}

function hasId(ids: number[], id: number) {
	return ids.includes(id)
}

function hasPair(pairs: SourcePair[], module: string, recordId: string | null | undefined) {
	return Boolean(
		recordId && pairs.some(pair => pair.module === module && pair.recordId === recordId)
	)
}

/** In-memory reader used by tests. Query shape matches the Drizzle reader. */
export function createUniverseRead(universe: CascadeTables): CascadeRead {
	const company = <T extends { companyId?: string | null }>(rows: T[], companyId: string) =>
		rows.filter(row => row.companyId === companyId)
	return {
		salesInvoicesByIds: async (companyId, ids) =>
			universe.salesInvoices.filter(row => row.companyId === companyId && hasId(ids, row.id)),
		salesInvoiceLinesByInvoiceIds: async ids =>
			universe.salesInvoiceLines.filter(row => hasId(ids, row.salesInvoiceId)),
		paymentsByIds: async ids => universe.salesPayments.filter(row => hasId(ids, row.id)),
		paymentsByInvoiceIds: async ids =>
			universe.salesPayments.filter(row => hasId(ids, row.salesInvoiceId)),
		paymentsByReference: async (invoiceIds, referenceNos) =>
			universe.salesPayments.filter(
				row => hasId(invoiceIds, row.salesInvoiceId) && referenceNos.includes(row.referenceNo ?? "")
			),
		discountsByIds: async ids => universe.salesDiscounts.filter(row => hasId(ids, row.id)),
		discountsByInvoiceIds: async ids =>
			universe.salesDiscounts.filter(row => hasId(ids, row.salesInvoiceId)),
		discountsByReversalIds: async ids =>
			universe.salesDiscounts.filter(
				row => exists(row.reversalOfId) && hasId(ids, row.reversalOfId)
			),
		voidsByIds: async ids => universe.voidTransactions.filter(row => hasId(ids, row.id)),
		voidsByInvoiceIds: async ids =>
			universe.voidTransactions.filter(row => hasId(ids, row.salesInvoiceId)),
		refundsByIds: async ids => universe.refundTransactions.filter(row => hasId(ids, row.id)),
		refundsByInvoiceIds: async ids =>
			universe.refundTransactions.filter(row => hasId(ids, row.salesInvoiceId)),
		returnsByIds: async ids => universe.salesReturns.filter(row => hasId(ids, row.id)),
		returnsByInvoiceIds: async ids =>
			universe.salesReturns.filter(row => hasId(ids, row.salesInvoiceId)),
		adjustmentsByInvoiceIds: async ids =>
			universe.adjustmentDocuments.filter(row => hasId(ids, row.originalSalesInvoiceId)),
		adjustmentsBySource: async pairs =>
			universe.adjustmentDocuments.filter(row =>
				hasPair(pairs, row.sourceModule, row.sourceRecordId)
			),
		documentsByInvoiceIds: async ids =>
			universe.transactionDocuments.filter(row => hasId(ids, row.invoiceId)),
		documentsByPaymentIds: async ids =>
			universe.transactionDocuments.filter(
				row => exists(row.paymentId) && hasId(ids, row.paymentId)
			),
		journalsByIds: async (companyId, ids) =>
			company(universe.glJournalEntries, companyId).filter(row => hasId(ids, row.id)),
		journalsBySource: async (companyId, pairs) =>
			company(universe.glJournalEntries, companyId).filter(row =>
				hasPair(pairs, row.sourceModule ?? "", row.sourceDocumentId)
			),
		journalsReversing: async (companyId, entryIds) =>
			company(universe.glJournalEntries, companyId).filter(
				row => exists(row.reversedEntryId) && hasId(entryIds, row.reversedEntryId)
			),
		journalsByCustomer: async (companyId, customerId) =>
			company(universe.glJournalEntries, companyId)
				.filter(row => row.customerId === customerId)
				.slice(0, 100),
		journalLinesByEntryIds: async ids =>
			universe.glJournalEntryLines.filter(row => hasId(ids, row.entryId)),
		batchesBySource: async (companyId, pairs) =>
			company(universe.journalBatches, companyId).filter(row =>
				hasPair(pairs, row.sourceModule, row.sourceRecordId)
			),
		batchesByJournalIds: async (companyId, ids) =>
			company(universe.journalBatches, companyId).filter(
				row => exists(row.journalEntryId) && hasId(ids, row.journalEntryId)
			),
		batchLinesByBatchIds: async ids =>
			universe.journalBatchLines.filter(row => hasId(ids, row.batchId)),
		batchAuditsByBatchIds: async ids =>
			universe.journalBatchAuditEvents.filter(row => hasId(ids, row.batchId)),
		looseleafByIds: async (companyId, ids) =>
			universe.looseleafSourceDocuments.filter(
				row => row.companyId === companyId && hasId(ids, row.id)
			),
		looseleafBySource: async (companyId, pairs) =>
			universe.looseleafSourceDocuments.filter(
				row =>
					row.companyId === companyId && hasPair(pairs, row.sourceModule ?? "", row.sourceRecordId)
			),
		looseleafReversing: async (companyId, ids) =>
			universe.looseleafSourceDocuments.filter(
				row =>
					row.companyId === companyId && exists(row.reversalOfId) && hasId(ids, row.reversalOfId)
			),
		looseleafByJournalIds: async (companyId, ids) =>
			universe.looseleafSourceDocuments.filter(
				row =>
					row.companyId === companyId &&
					exists(row.canonicalJournalEntryId) &&
					hasId(ids, row.canonicalJournalEntryId)
			),
		legacyJournalsBySource: async (companyId, pairs) =>
			company(universe.legacyJournalEntries, companyId).filter(row =>
				hasPair(pairs, row.sourceModule, row.sourceDocumentId)
			),
		legacyLinesByEntryIds: async ids =>
			universe.legacyJournalLines.filter(row => hasId(ids, row.journalEntryId)),
		apInvoicesByIds: async (companyId, ids) =>
			company(universe.apSupplierInvoices, companyId).filter(row => hasId(ids, row.id)),
		apInvoicesByPoIds: async (companyId, ids) =>
			company(universe.apSupplierInvoices, companyId).filter(
				row => exists(row.purchaseOrderId) && hasId(ids, row.purchaseOrderId)
			),
		apLinesByInvoiceIds: async ids =>
			universe.apSupplierInvoiceLines.filter(row => hasId(ids, row.supplierInvoiceId)),
		vouchersByIds: async (companyId, ids) =>
			company(universe.apVouchers, companyId).filter(row => hasId(ids, row.id)),
		vouchersByInvoiceIds: async (companyId, ids) =>
			company(universe.apVouchers, companyId).filter(
				row => exists(row.supplierInvoiceId) && hasId(ids, row.supplierInvoiceId)
			),
		vouchersByPoIds: async (companyId, ids) =>
			company(universe.apVouchers, companyId).filter(
				row => exists(row.purchaseOrderId) && hasId(ids, row.purchaseOrderId)
			),
		posByIds: async (companyId, ids) =>
			company(universe.apPurchaseOrders, companyId).filter(row => hasId(ids, row.id)),
		poLinesByPoIds: async ids =>
			universe.apPurchaseOrderLines.filter(row => hasId(ids, row.purchaseOrderId)),
		fwtEventsByInvoiceIds: async ids =>
			universe.finalWithholdingEvents.filter(
				row => exists(row.purchaseInvoiceId) && hasId(ids, row.purchaseInvoiceId)
			),
		fwtEventsByLineIds: async ids =>
			universe.finalWithholdingEvents.filter(row => hasId(ids, row.journalLineId)),
		fwtRemittancesByLineIds: async ids =>
			universe.finalWithholdingRemittances.filter(row => hasId(ids, row.journalLineId)),
		fwtReviewsByEventIds: async ids =>
			universe.finalWithholdingQuarterReviews.filter(row => hasId(ids, row.eventId)),
		ewtDetailsByInvoiceIds: async ids =>
			universe.ewtReturnDetails.filter(row => exists(row.invoiceId) && hasId(ids, row.invoiceId)),
		ewtReturnsByIds: async ids => universe.ewtReturns.filter(row => hasId(ids, row.id)),
		birLinesByLooseleafIds: async ids =>
			universe.birReportLines.filter(
				row => exists(row.sourceBookRecordId) && hasId(ids, row.sourceBookRecordId)
			),
		birRunsByIds: async (companyId, ids) =>
			company(universe.birReportRuns, companyId).filter(row => hasId(ids, row.id)),
		birFormsFiled: async companyId => company(universe.birFormRecords, companyId),
		glPeriods: async companyId => company(universe.glPeriods, companyId),
		zReadingsByIds: async ids => universe.zReadings.filter(row => hasId(ids, row.id)),
		billingByIds: async ids => universe.billingRecords.filter(row => hasId(ids, row.id)),
		billingLinesByRecordIds: async ids =>
			universe.billingRecordLines.filter(row => hasId(ids, row.billingRecordId)),
		billingCollectionsByRecordIds: async ids =>
			universe.billingCollections.filter(row => hasId(ids, row.billingRecordId)),
		customersByIds: async (companyId, ids) =>
			universe.customers.filter(row => row.companyId === companyId && hasId(ids, row.id)),
		invoicesByCustomer: async (companyId, customerId) =>
			universe.salesInvoices
				.filter(row => row.companyId === companyId && row.customerId === customerId)
				.slice(0, 100),
	}
}
