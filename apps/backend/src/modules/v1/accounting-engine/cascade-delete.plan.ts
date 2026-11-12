import { effectiveInvoiceAmount, formatMoneyCents } from "../payments/effective-invoice-amount"
import {
	exists,
	pairKey,
	sanitizeAuditValues,
	type AdjustmentRow,
	type CascadeEntityType,
	type CascadePlan,
	type CascadeRequest,
	type CascadeTables,
	type JournalRow,
	type LooseleafRow,
	type PlannedRow,
	type SourcePair,
} from "./cascade-delete.types"

const LABELS: Record<CascadeEntityType, string> = {
	sales_invoice: "Sales invoice",
	sales_payment: "Receipt",
	ap_supplier_invoice: "Supplier invoice",
	ap_voucher: "Voucher",
	ap_purchase_order: "Purchase order",
	sales_return: "Sales return",
	refund_transaction: "Refund",
	sales_discount: "Discount",
	void_transaction: "Void",
	billing_record: "Billing record",
	looseleaf_source_document: "Book row",
	gl_journal_entry: "Journal entry",
	customer: "Customer",
}

interface Scope {
	missing: boolean
	blocked: boolean
	blockReason: string | null
	request: CascadeRequest
	resolvedFrom: CascadePlan["resolvedFrom"]
	notes: string[]
	references: CascadePlan["references"]
	invoices: Set<number>
	lines: Set<number>
	payments: Set<number>
	discounts: Set<number>
	voids: Set<number>
	refunds: Set<number>
	returns: Set<number>
	adjustments: Set<number>
	documents: Set<string>
	apInvoices: Set<number>
	apLines: Set<number>
	vouchers: Set<number>
	pos: Set<number>
	poLines: Set<number>
	billing: Set<number>
	billingLines: Set<number>
	billingCollections: Set<number>
	customers: Set<number>
	contextInvoices: Set<number>
	manualLooseleaf: Set<number>
	manualJournals: Set<number>
}

export function planCascade(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables
): CascadePlan {
	const scope = buildScope(companyId, request, tables, new Set())
	if (scope.missing) return missingPlan(request)
	if (scope.blocked) return blockedPlan(scope)

	const pairs = sourcePairs(scope)
	const journals = selectJournals(tables, pairs, scope.manualJournals)
	const journalIds = new Set(journals.map(row => row.id))
	const journalLines = tables.glJournalEntryLines.filter(row => journalIds.has(row.entryId))
	const lineIds = new Set(journalLines.map(row => row.id))
	const batches = tables.journalBatches.filter(
		row =>
			journalIds.has(row.journalEntryId ?? -1) ||
			pairs.has(pairKey({ module: row.sourceModule, recordId: row.sourceRecordId }))
	)
	const batchIds = new Set(batches.map(row => row.id))
	const looseleaf = selectLooseleaf(tables, pairs, journalIds, scope.manualLooseleaf)
	const legacy = tables.legacyJournalEntries.filter(row =>
		pairs.has(pairKey({ module: row.sourceModule, recordId: row.sourceDocumentId }))
	)
	const legacyIds = new Set(legacy.map(row => row.id))
	const legacyLines = tables.legacyJournalLines.filter(row => legacyIds.has(row.journalEntryId))
	const fwtEvents = tables.finalWithholdingEvents.filter(
		row => lineIds.has(row.journalLineId) || scope.apInvoices.has(row.purchaseInvoiceId ?? -1)
	)
	const eventIds = new Set(fwtEvents.map(row => row.id))
	const fwtRemittances = tables.finalWithholdingRemittances.filter(row =>
		lineIds.has(row.journalLineId)
	)
	const fwtReviews = tables.finalWithholdingQuarterReviews.filter(row => eventIds.has(row.eventId))
	const ewtDetails = tables.ewtReturnDetails.filter(row =>
		scope.apInvoices.has(row.invoiceId ?? -1)
	)

	const warnings = collectWarnings(companyId, tables, scope, journals, looseleaf, ewtDetails)
	const operations = buildOperations({
		tables,
		scope,
		journals,
		journalLines,
		batches,
		batchLines: tables.journalBatchLines.filter(row => batchIds.has(row.batchId)),
		batchAudits: tables.journalBatchAuditEvents.filter(row => batchIds.has(row.batchId)),
		looseleaf,
		legacy,
		legacyLines,
		fwtEvents,
		fwtRemittances,
		fwtReviews,
		ewtDetails,
	})
	const rows = operations.flatMap(operation => operation.rows)
	const documentNumber = documentNumberFor(scope, tables)
	return {
		missing: false,
		blocked: false,
		blockReason: null,
		entityType: scope.request.entityType,
		entityId: scope.request.id,
		documentNumber,
		label: `${LABELS[scope.request.entityType]} ${documentNumber}`,
		resolvedFrom: scope.resolvedFrom,
		warnings,
		notes: scope.notes,
		references: scope.references,
		rows,
		operations,
	}
}

/** Source keys of rows this delete will remove. The loader uses the same set. */
export function sourcePairsFor(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables
): SourcePair[] {
	const scope = buildScope(companyId, request, tables, new Set())
	if (scope.missing || scope.blocked) return []
	return [...sourcePairs(scope)].map(key => {
		const [module, recordId] = key.split("\u0000")
		return { module: module ?? "", recordId: recordId ?? "" }
	})
}

export function looseleafSourceRequest(row: LooseleafRow): CascadeRequest | null {
	const id = row.sourceRecordId?.trim()
	if (!row.sourceModule || !id) return null
	switch (row.sourceModule) {
		case "sales-invoice":
			return { entityType: "sales_invoice", id }
		case "payments":
			return { entityType: "sales_payment", id }
		case "void-transactions":
			return { entityType: "void_transaction", id }
		case "sales-returns":
			return { entityType: "sales_return", id }
		case "refund-transactions":
			return { entityType: "refund_transaction", id }
		case "discounts":
			return { entityType: "sales_discount", id }
		case "accounts-payable":
		case "accounts-payable-reversal":
			if (row.journalKind === "cash_disbursements") return { entityType: "ap_voucher", id }
			if (row.journalKind === "purchases_book") return { entityType: "ap_supplier_invoice", id }
			return null
		default:
			return null
	}
}

export function journalSourceRequest(row: JournalRow): CascadeRequest | null {
	if (row.isManual) return null
	const id = row.sourceDocumentId?.trim()
	const moduleName = row.sourceModule?.trim()
	if (!moduleName || !id || moduleName === "manual" || moduleName === "general-ledger") return null
	const type = row.sourceDocumentType ?? ""
	switch (moduleName) {
		case "sales-invoice":
			return { entityType: "sales_invoice", id }
		case "payments":
			return { entityType: "sales_payment", id }
		case "void-transactions":
			return { entityType: "void_transaction", id }
		case "sales-returns":
			return { entityType: "sales_return", id }
		case "refund-transactions":
			return { entityType: "refund_transaction", id }
		case "discounts":
			return { entityType: "sales_discount", id }
		case "accounts-payable":
			if (type.startsWith("ap_voucher")) return { entityType: "ap_voucher", id }
			if (type.startsWith("ap_supplier_invoice")) return { entityType: "ap_supplier_invoice", id }
			return null
		default:
			return null
	}
}

function buildScope(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	seen: Set<string>
): Scope {
	const scope = blankScope(request)
	const seenKey = `${request.entityType}:${request.id}`
	if (seen.has(seenKey)) {
		scope.missing = true
		return scope
	}
	seen.add(seenKey)
	switch (request.entityType) {
		case "looseleaf_source_document":
			return scopeFromLooseleaf(companyId, request, tables, scope, seen)
		case "gl_journal_entry":
			return scopeFromJournal(companyId, request, tables, scope, seen)
		case "sales_invoice":
			return scopeFromInvoice(request, tables, scope)
		case "sales_payment":
			return scopeFromPayment(request, tables, scope)
		case "void_transaction":
			return scopeFromVoid(request, tables, scope)
		case "sales_return":
			return scopeFromReturn(request, tables, scope)
		case "refund_transaction":
			return scopeFromRefund(request, tables, scope)
		case "sales_discount":
			return scopeFromDiscount(request, tables, scope)
		case "ap_supplier_invoice":
			return scopeFromApInvoice(companyId, request, tables, scope)
		case "ap_voucher":
			return scopeFromVoucher(companyId, request, tables, scope)
		case "ap_purchase_order":
			return scopeFromPo(companyId, request, tables, scope)
		case "billing_record":
			return scopeFromBilling(request, tables, scope)
		case "customer":
			return scopeFromCustomer(companyId, request, tables, scope)
		default:
			scope.missing = true
			return scope
	}
}

function scopeFromLooseleaf(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	scope: Scope,
	seen: Set<string>
) {
	const row = tables.looseleafSourceDocuments.find(
		item => String(item.id) === request.id && item.companyId === companyId
	)
	if (!row) {
		scope.missing = true
		return scope
	}
	const target = looseleafSourceRequest(row)
	if (!target) {
		scope.manualLooseleaf.add(row.id)
		walkLooseleafReversals(tables, scope.manualLooseleaf, companyId)
		return scope
	}
	const nested = buildScope(companyId, target, tables, seen)
	if (nested.missing) {
		scope.manualLooseleaf.add(row.id)
		scope.notes.push("Source document was not found. Only this book row will be removed.")
		walkLooseleafReversals(tables, scope.manualLooseleaf, companyId)
		return scope
	}
	nested.resolvedFrom = {
		entityType: "looseleaf_source_document",
		entityId: String(row.id),
		documentNumber: row.referenceNo,
	}
	return nested
}

function scopeFromJournal(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	scope: Scope,
	seen: Set<string>
) {
	const row = tables.glJournalEntries.find(
		item => String(item.id) === request.id && (!item.companyId || item.companyId === companyId)
	)
	if (!row) {
		scope.missing = true
		return scope
	}
	const target = journalSourceRequest(row)
	if (!target) {
		scope.manualJournals.add(row.id)
		return scope
	}
	const nested = buildScope(companyId, target, tables, seen)
	if (nested.missing) {
		scope.manualJournals.add(row.id)
		scope.notes.push(
			"Source document was not found. Only this journal entry and its generated rows will be removed."
		)
		return scope
	}
	nested.resolvedFrom = {
		entityType: "gl_journal_entry",
		entityId: String(row.id),
		documentNumber: row.referenceNo,
	}
	return nested
}

function scopeFromInvoice(request: CascadeRequest, tables: CascadeTables, scope: Scope) {
	const invoice = tables.salesInvoices.find(row => String(row.id) === request.id)
	if (!invoice) {
		scope.missing = true
		return scope
	}
	addInvoiceTree(tables, scope, invoice.id)
	return scope
}

function addInvoiceTree(tables: CascadeTables, scope: Scope, invoiceId: number) {
	scope.invoices.add(invoiceId)
	for (const row of tables.salesInvoiceLines)
		if (row.salesInvoiceId === invoiceId) scope.lines.add(row.id)
	for (const row of tables.salesPayments)
		if (row.salesInvoiceId === invoiceId) scope.payments.add(row.id)
	for (const row of tables.salesDiscounts) {
		if (row.salesInvoiceId === invoiceId) scope.discounts.add(row.id)
	}
	walkDiscountReversals(tables, scope.discounts)
	for (const row of tables.voidTransactions)
		if (row.salesInvoiceId === invoiceId) scope.voids.add(row.id)
	for (const row of tables.refundTransactions)
		if (row.salesInvoiceId === invoiceId) scope.refunds.add(row.id)
	for (const row of tables.salesReturns)
		if (row.salesInvoiceId === invoiceId) scope.returns.add(row.id)
	for (const row of tables.adjustmentDocuments)
		if (row.originalSalesInvoiceId === invoiceId) scope.adjustments.add(row.id)
	for (const row of tables.transactionDocuments)
		if (row.invoiceId === invoiceId) scope.documents.add(row.id)
}

function scopeFromPayment(request: CascadeRequest, tables: CascadeTables, scope: Scope) {
	const payment = tables.salesPayments.find(row => String(row.id) === request.id)
	if (!payment) {
		scope.missing = true
		return scope
	}
	const invoice = tables.salesInvoices.find(row => row.id === payment.salesInvoiceId)
	if (!invoice) {
		scope.missing = true
		return scope
	}
	scope.contextInvoices.add(invoice.id)
	scope.payments.add(payment.id)
	walkRefundPayments(tables, scope.payments, invoice.id)
	for (const row of tables.transactionDocuments) {
		if (exists(row.paymentId) && scope.payments.has(row.paymentId)) scope.documents.add(row.id)
	}
	return scope
}

function scopeFromVoid(request: CascadeRequest, tables: CascadeTables, scope: Scope) {
	const row = tables.voidTransactions.find(item => String(item.id) === request.id)
	if (!row) {
		scope.missing = true
		return scope
	}
	scope.voids.add(row.id)
	scope.contextInvoices.add(row.salesInvoiceId)
	addAdjustmentsForSources(tables, scope, [
		{ module: "void-transactions", recordId: String(row.id) },
	])
	return scope
}

function scopeFromReturn(request: CascadeRequest, tables: CascadeTables, scope: Scope) {
	const row = tables.salesReturns.find(item => String(item.id) === request.id)
	if (!row) {
		scope.missing = true
		return scope
	}
	scope.returns.add(row.id)
	scope.contextInvoices.add(row.salesInvoiceId)
	addAdjustmentsForSources(tables, scope, [{ module: "sales-returns", recordId: String(row.id) }])
	return scope
}

function scopeFromRefund(request: CascadeRequest, tables: CascadeTables, scope: Scope) {
	const row = tables.refundTransactions.find(item => String(item.id) === request.id)
	if (!row) {
		scope.missing = true
		return scope
	}
	scope.refunds.add(row.id)
	scope.contextInvoices.add(row.salesInvoiceId)
	addAdjustmentsForSources(tables, scope, [
		{ module: "refund-transactions", recordId: String(row.id) },
	])
	return scope
}

function scopeFromDiscount(request: CascadeRequest, tables: CascadeTables, scope: Scope) {
	const row = tables.salesDiscounts.find(item => String(item.id) === request.id)
	if (!row) {
		scope.missing = true
		return scope
	}
	scope.discounts.add(row.id)
	walkDiscountReversals(tables, scope.discounts)
	scope.contextInvoices.add(row.salesInvoiceId)
	const pairs = [...scope.discounts].map(id => ({ module: "discounts", recordId: String(id) }))
	addAdjustmentsForSources(tables, scope, pairs)
	return scope
}

function scopeFromApInvoice(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	scope: Scope
) {
	const invoice = tables.apSupplierInvoices.find(
		row => String(row.id) === request.id && matchesCompany(row.companyId, companyId)
	)
	if (!invoice) {
		scope.missing = true
		return scope
	}
	scope.apInvoices.add(invoice.id)
	for (const row of tables.apSupplierInvoiceLines)
		if (row.supplierInvoiceId === invoice.id) scope.apLines.add(row.id)
	for (const row of tables.apVouchers)
		if (row.supplierInvoiceId === invoice.id) scope.vouchers.add(row.id)
	return scope
}

function scopeFromVoucher(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	scope: Scope
) {
	const voucher = tables.apVouchers.find(
		row => String(row.id) === request.id && matchesCompany(row.companyId, companyId)
	)
	if (!voucher) {
		scope.missing = true
		return scope
	}
	if (voucher.supplierInvoiceId) {
		const parent = tables.apSupplierInvoices.find(row => row.id === voucher.supplierInvoiceId)
		if (!parent || !matchesCompany(parent.companyId, companyId)) {
			scope.missing = true
			return scope
		}
	}
	if (voucher.purchaseOrderId) {
		const parent = tables.apPurchaseOrders.find(row => row.id === voucher.purchaseOrderId)
		if (!parent || !matchesCompany(parent.companyId, companyId)) {
			scope.missing = true
			return scope
		}
	}
	scope.vouchers.add(voucher.id)
	return scope
}

function scopeFromPo(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	scope: Scope
) {
	const order = tables.apPurchaseOrders.find(
		row => String(row.id) === request.id && matchesCompany(row.companyId, companyId)
	)
	if (!order) {
		scope.missing = true
		return scope
	}
	scope.pos.add(order.id)
	for (const row of tables.apPurchaseOrderLines)
		if (row.purchaseOrderId === order.id) scope.poLines.add(row.id)
	for (const row of tables.apVouchers)
		if (row.purchaseOrderId === order.id) scope.vouchers.add(row.id)
	const linked = tables.apSupplierInvoices.filter(row => row.purchaseOrderId === order.id)
	if (linked.length) {
		scope.notes.push(
			`${linked.length} purchase invoice${linked.length === 1 ? "" : "s"} linked to this purchase order will be kept and unlinked.`
		)
	}
	return scope
}

function scopeFromBilling(request: CascadeRequest, tables: CascadeTables, scope: Scope) {
	const record = tables.billingRecords.find(row => String(row.id) === request.id)
	if (!record) {
		scope.missing = true
		return scope
	}
	scope.billing.add(record.id)
	for (const row of tables.billingRecordLines)
		if (row.billingRecordId === record.id) scope.billingLines.add(row.id)
	for (const row of tables.billingCollections)
		if (row.billingRecordId === record.id) scope.billingCollections.add(row.id)
	return scope
}

function scopeFromCustomer(
	companyId: string,
	request: CascadeRequest,
	tables: CascadeTables,
	scope: Scope
) {
	const customer = tables.customers.find(
		row => String(row.id) === request.id && row.companyId === companyId
	)
	if (!customer) {
		scope.missing = true
		return scope
	}
	if (customer.isProtected) {
		scope.blocked = true
		scope.blockReason = "This customer is protected and cannot be deleted."
		return scope
	}
	const invoices = tables.salesInvoices.filter(row => row.customerId === customer.id)
	const journals = tables.glJournalEntries.filter(row => row.customerId === customer.id)
	if (invoices.length || journals.length) {
		scope.blocked = true
		scope.references = [
			...invoices.slice(0, 50).map(row => ({
				entityType: "sales_invoice",
				entityId: String(row.id),
				documentNumber: invoiceNumber(row),
				description: `Sales invoice ${invoiceNumber(row)}`,
			})),
			...journals.slice(0, 50).map(row => ({
				entityType: "gl_journal_entry",
				entityId: String(row.id),
				documentNumber: row.referenceNo,
				description: `Journal entry ${row.referenceNo}`,
			})),
		]
		const count = invoices.length + journals.length
		scope.blockReason = `This customer is used by ${count} record${count === 1 ? "" : "s"}. Remove those references first.`
		return scope
	}
	scope.customers.add(customer.id)
	return scope
}

function sourcePairs(scope: Scope) {
	const pairs = new Set<string>()
	const add = (module: string, id: number) => pairs.add(pairKey({ module, recordId: String(id) }))
	for (const id of scope.invoices) add("sales-invoice", id)
	for (const id of scope.payments) add("payments", id)
	for (const id of scope.voids) add("void-transactions", id)
	for (const id of scope.returns) add("sales-returns", id)
	for (const id of scope.refunds) add("refund-transactions", id)
	for (const id of scope.discounts) add("discounts", id)
	for (const id of scope.apInvoices) {
		add("accounts-payable", id)
		add("accounts-payable-reversal", id)
	}
	for (const id of scope.vouchers) {
		add("accounts-payable", id)
		add("accounts-payable-reversal", id)
	}
	return pairs
}

function selectJournals(tables: CascadeTables, pairs: Set<string>, manualIds: Set<number>) {
	const selected = new Map<number, JournalRow>()
	for (const row of tables.glJournalEntries) {
		const key =
			row.sourceModule && row.sourceDocumentId
				? pairKey({ module: row.sourceModule, recordId: row.sourceDocumentId })
				: ""
		if (manualIds.has(row.id) || (key && pairs.has(key))) selected.set(row.id, row)
	}
	let grew = true
	while (grew) {
		grew = false
		for (const row of tables.glJournalEntries) {
			if (row.reversedEntryId && selected.has(row.reversedEntryId) && !selected.has(row.id)) {
				selected.set(row.id, row)
				grew = true
			}
		}
	}
	return [...selected.values()]
}

function selectLooseleaf(
	tables: CascadeTables,
	pairs: Set<string>,
	journalIds: Set<number>,
	manualIds: Set<number>
) {
	const selected = new Map<number, LooseleafRow>()
	for (const row of tables.looseleafSourceDocuments) {
		const key =
			row.sourceModule && row.sourceRecordId
				? pairKey({ module: row.sourceModule, recordId: row.sourceRecordId })
				: ""
		if (
			manualIds.has(row.id) ||
			(key && pairs.has(key)) ||
			(exists(row.canonicalJournalEntryId) && journalIds.has(row.canonicalJournalEntryId))
		) {
			selected.set(row.id, row)
		}
	}
	let grew = true
	while (grew) {
		grew = false
		for (const row of tables.looseleafSourceDocuments) {
			if (row.reversalOfId && selected.has(row.reversalOfId) && !selected.has(row.id)) {
				selected.set(row.id, row)
				grew = true
			}
		}
	}
	return [...selected.values()]
}

function collectWarnings(
	companyId: string,
	tables: CascadeTables,
	scope: Scope,
	journals: JournalRow[],
	looseleaf: LooseleafRow[],
	ewtDetails: CascadeTables["ewtReturnDetails"]
): CascadePlan["warnings"] {
	const warnings: CascadePlan["warnings"] = []
	const seen = new Set<string>()
	const add = (code: CascadePlan["warnings"][number]["code"], message: string) => {
		const key = `${code}:${message}`
		if (seen.has(key)) return
		seen.add(key)
		warnings.push({ code, message })
	}
	for (const entry of journals) {
		const period = tables.glPeriods.find(
			row =>
				row.companyId === companyId &&
				row.fiscalYear === entry.fiscalYear &&
				(row.label === entry.period ||
					(exists(row.periodNo) && row.periodNo === monthNumber(entry.entryDate)))
		)
		if (period && period.status.trim().toLowerCase() !== "open") {
			add(
				"closed_period",
				`Accounting period ${period.label} is closed. This delete removes posted history from that period.`
			)
		}
	}
	const invoiceIds = new Set<number>([...scope.invoices, ...scope.contextInvoices])
	for (const invoice of tables.salesInvoices) {
		if (!invoiceIds.has(invoice.id)) continue
		if (!invoice.lockedAt && !invoice.zReadingId) continue
		const reading = tables.zReadings.find(row => row.id === invoice.zReadingId)
		const reportNo =
			reading?.reportNo ?? (invoice.zReadingId ? `#${invoice.zReadingId}` : "the business day")
		add("z_locked", `Sales invoice ${invoiceNumber(invoice)} is locked by Z reading ${reportNo}.`)
		if (reading && (reading.closeStatus === "filed" || reading.filedAt)) {
			add(
				"z_filed",
				`Z reading ${reportNo} is filed. Deleting this record changes the source of a filed reading.`
			)
		}
	}
	const looseleafIds = new Set(looseleaf.map(row => row.id))
	for (const line of tables.birReportLines) {
		if (!line.sourceBookRecordId || !looseleafIds.has(line.sourceBookRecordId)) continue
		const run = tables.birReportRuns.find(row => row.id === line.reportRunId)
		if (!run || !filedReportStatus(run.status)) continue
		add(
			"filed_bir",
			`Filed BIR report ${run.reportType ?? run.id} includes book row ${line.sourceBookRecordId}.`
		)
	}
	const returnIds = new Set(
		ewtDetails.map(row => row.returnId).filter((id): id is number => exists(id))
	)
	for (const ewt of tables.ewtReturns) {
		if (!returnIds.has(ewt.id)) continue
		if (!ewt.filingDate && !filedReportStatus(ewt.status)) continue
		add(
			"filed_bir",
			`Filed withholding return ${ewt.formType ?? ewt.id} includes this supplier invoice.`
		)
	}
	const numbers = new Set<string>()
	for (const invoice of tables.salesInvoices) {
		if (!scope.invoices.has(invoice.id)) continue
		if (invoice.invoiceNo) numbers.add(invoice.invoiceNo)
		if (invoice.receiptNo) numbers.add(invoice.receiptNo)
	}
	for (const row of tables.apSupplierInvoices)
		if (scope.apInvoices.has(row.id)) numbers.add(row.invoiceNo)
	for (const row of tables.apVouchers) if (scope.vouchers.has(row.id)) numbers.add(row.voucherNo)
	for (const form of tables.birFormRecords) {
		if (!form.filedAt && !filedReportStatus(form.status)) continue
		const haystack = JSON.stringify(form.formData ?? "")
		const hit = [...numbers].find(value => value.length >= 3 && haystack.includes(value))
		if (!hit) continue
		add(
			"filed_bir",
			`Filed BIR form ${form.formNumber ?? form.formType ?? form.id} includes document ${hit}.`
		)
	}
	return warnings
}

function buildOperations(input: {
	tables: CascadeTables
	scope: Scope
	journals: JournalRow[]
	journalLines: CascadeTables["glJournalEntryLines"]
	batches: CascadeTables["journalBatches"]
	batchLines: CascadeTables["journalBatchLines"]
	batchAudits: CascadeTables["journalBatchAuditEvents"]
	looseleaf: LooseleafRow[]
	legacy: CascadeTables["legacyJournalEntries"]
	legacyLines: CascadeTables["legacyJournalLines"]
	fwtEvents: CascadeTables["finalWithholdingEvents"]
	fwtRemittances: CascadeTables["finalWithholdingRemittances"]
	fwtReviews: CascadeTables["finalWithholdingQuarterReviews"]
	ewtDetails: CascadeTables["ewtReturnDetails"]
}): CascadePlan["operations"] {
	const { tables, scope } = input
	const operations: CascadePlan["operations"] = []
	const pushDelete = (table: string, rows: PlannedRow[], records: object[], activity: string) => {
		if (!rows.length) return
		operations.push({
			type: "delete",
			table,
			ids: rows.map(row => row.id),
			rows,
			oldValues: records.map(row => sanitizeAuditValues(row)),
			activity,
		})
	}
	pushDelete(
		"finalWithholdingQuarterReviews",
		input.fwtReviews.map(row =>
			describe("finalWithholdingQuarterReviews", row.id, null, "Final withholding review")
		),
		input.fwtReviews,
		"Hard-deleted final withholding review"
	)
	pushDelete(
		"finalWithholdingRemittances",
		input.fwtRemittances.map(row =>
			describe("finalWithholdingRemittances", row.id, null, "Final withholding remittance")
		),
		input.fwtRemittances,
		"Hard-deleted final withholding remittance"
	)
	pushDelete(
		"finalWithholdingEvents",
		input.fwtEvents.map(row =>
			describe("finalWithholdingEvents", row.id, null, "Final withholding event")
		),
		input.fwtEvents,
		"Hard-deleted final withholding event"
	)
	if (input.ewtDetails.length) {
		operations.push({
			type: "update",
			table: "ewtReturnDetails",
			ids: input.ewtDetails.map(row => String(row.id)),
			changes: { invoiceId: null },
			rows: input.ewtDetails.map(row =>
				describe(
					"ewtReturnDetails",
					row.id,
					row.atc ?? null,
					"EWT detail kept; supplier invoice link cleared"
				)
			),
			oldValues: input.ewtDetails.map(row => sanitizeAuditValues(row)),
			activity: "Cleared supplier invoice link on EWT detail",
		})
	}
	pushDelete(
		"transactionDocuments",
		tables.transactionDocuments
			.filter(row => scope.documents.has(row.id))
			.map(row =>
				describe(
					"transactionDocuments",
					row.id,
					row.documentNumber,
					`Archived ${row.kind ?? "document"}`
				)
			),
		tables.transactionDocuments.filter(row => scope.documents.has(row.id)),
		"Hard-deleted archived transaction document"
	)
	const adjustments = orderAdjustments(
		tables.adjustmentDocuments.filter(row => scope.adjustments.has(row.id))
	)
	for (const row of adjustments) {
		pushDelete(
			"adjustmentDocuments",
			[describe("adjustmentDocuments", row.id, row.documentNo, "Adjustment document")],
			[row],
			"Hard-deleted adjustment document"
		)
	}
	const reversalBooks = input.looseleaf.filter(row => row.reversalOfId)
	const originalBooks = input.looseleaf.filter(row => !row.reversalOfId)
	pushDelete(
		"looseleafSourceDocuments",
		reversalBooks.map(row =>
			describe("looseleafSourceDocuments", row.id, row.referenceNo, "Reversal book row")
		),
		reversalBooks,
		"Hard-deleted reversal book row"
	)
	pushDelete(
		"looseleafSourceDocuments",
		originalBooks.map(row =>
			describe("looseleafSourceDocuments", row.id, row.referenceNo, `${row.journalKind} row`)
		),
		originalBooks,
		"Hard-deleted book row"
	)
	pushDelete(
		"legacyJournalLines",
		input.legacyLines.map(row =>
			describe("legacyJournalLines", row.id, null, "Legacy journal line")
		),
		input.legacyLines,
		"Hard-deleted legacy journal line"
	)
	pushDelete(
		"legacyJournalEntries",
		input.legacy.map(row =>
			describe("legacyJournalEntries", row.id, row.entryNo, "Legacy journal entry")
		),
		input.legacy,
		"Hard-deleted legacy journal entry"
	)
	pushDelete(
		"journalBatchAuditEvents",
		input.batchAudits.map(row =>
			describe("journalBatchAuditEvents", row.id, null, "Journal batch audit event")
		),
		input.batchAudits,
		"Hard-deleted journal batch audit event"
	)
	pushDelete(
		"journalBatchLines",
		input.batchLines.map(row => describe("journalBatchLines", row.id, null, "Journal batch line")),
		input.batchLines,
		"Hard-deleted journal batch line"
	)
	pushDelete(
		"journalBatches",
		input.batches.map(row => describe("journalBatches", row.id, row.batchNo, "Journal batch")),
		input.batches,
		"Hard-deleted journal batch"
	)
	pushDelete(
		"glJournalEntryLines",
		input.journalLines.map(row => describe("glJournalEntryLines", row.id, null, "Journal line")),
		input.journalLines,
		"Hard-deleted journal line"
	)
	pushDelete(
		"glJournalEntries",
		input.journals.map(row =>
			describe("glJournalEntries", row.id, row.referenceNo, "Journal entry")
		),
		input.journals,
		"Hard-deleted journal entry"
	)
	pushDelete(
		"salesReturns",
		tables.salesReturns
			.filter(row => scope.returns.has(row.id))
			.map(row => describe("salesReturns", row.id, row.returnNo, "Sales return")),
		tables.salesReturns.filter(row => scope.returns.has(row.id)),
		"Hard-deleted sales return"
	)
	pushDelete(
		"refundTransactions",
		tables.refundTransactions
			.filter(row => scope.refunds.has(row.id))
			.map(row => describe("refundTransactions", row.id, row.refundNo, "Refund")),
		tables.refundTransactions.filter(row => scope.refunds.has(row.id)),
		"Hard-deleted refund"
	)
	pushDelete(
		"voidTransactions",
		tables.voidTransactions
			.filter(row => scope.voids.has(row.id))
			.map(row => describe("voidTransactions", row.id, row.voidNo, "Void")),
		tables.voidTransactions.filter(row => scope.voids.has(row.id)),
		"Hard-deleted void"
	)
	const discounts = tables.salesDiscounts.filter(row => scope.discounts.has(row.id))
	const reversalDiscounts = discounts.filter(row => row.reversalOfId)
	const originalDiscounts = discounts.filter(row => !row.reversalOfId)
	pushDelete(
		"salesDiscounts",
		reversalDiscounts.map(row =>
			describe("salesDiscounts", row.id, row.referenceNo ?? null, "Discount reversal")
		),
		reversalDiscounts,
		"Hard-deleted discount reversal"
	)
	pushDelete(
		"salesDiscounts",
		originalDiscounts.map(row =>
			describe("salesDiscounts", row.id, row.referenceNo ?? null, "Discount")
		),
		originalDiscounts,
		"Hard-deleted discount"
	)
	pushDelete(
		"salesPayments",
		tables.salesPayments
			.filter(row => scope.payments.has(row.id))
			.map(row =>
				describe(
					"salesPayments",
					row.id,
					row.referenceNo,
					row.status === "refund" ? "Receipt refund" : "Receipt"
				)
			),
		tables.salesPayments.filter(row => scope.payments.has(row.id)),
		"Hard-deleted receipt"
	)
	pushDelete(
		"salesInvoiceLines",
		tables.salesInvoiceLines
			.filter(row => scope.lines.has(row.id))
			.map(row => describe("salesInvoiceLines", row.id, null, row.description ?? "Invoice line")),
		tables.salesInvoiceLines.filter(row => scope.lines.has(row.id)),
		"Hard-deleted invoice line"
	)
	pushDelete(
		"apVouchers",
		tables.apVouchers
			.filter(row => scope.vouchers.has(row.id))
			.map(row => describe("apVouchers", row.id, row.voucherNo, "Voucher")),
		tables.apVouchers.filter(row => scope.vouchers.has(row.id)),
		"Hard-deleted voucher"
	)
	pushDelete(
		"apSupplierInvoiceLines",
		tables.apSupplierInvoiceLines
			.filter(row => scope.apLines.has(row.id))
			.map(row =>
				describe("apSupplierInvoiceLines", row.id, null, row.description ?? "Supplier invoice line")
			),
		tables.apSupplierInvoiceLines.filter(row => scope.apLines.has(row.id)),
		"Hard-deleted supplier invoice line"
	)
	pushDelete(
		"apSupplierInvoices",
		tables.apSupplierInvoices
			.filter(row => scope.apInvoices.has(row.id))
			.map(row => describe("apSupplierInvoices", row.id, row.invoiceNo, "Supplier invoice")),
		tables.apSupplierInvoices.filter(row => scope.apInvoices.has(row.id)),
		"Hard-deleted supplier invoice"
	)
	pushDelete(
		"apPurchaseOrderLines",
		tables.apPurchaseOrderLines
			.filter(row => scope.poLines.has(row.id))
			.map(row =>
				describe("apPurchaseOrderLines", row.id, null, row.description ?? "Purchase order line")
			),
		tables.apPurchaseOrderLines.filter(row => scope.poLines.has(row.id)),
		"Hard-deleted purchase order line"
	)
	pushDelete(
		"apPurchaseOrders",
		tables.apPurchaseOrders
			.filter(row => scope.pos.has(row.id))
			.map(row => describe("apPurchaseOrders", row.id, row.poNo, "Purchase order")),
		tables.apPurchaseOrders.filter(row => scope.pos.has(row.id)),
		"Hard-deleted purchase order"
	)
	pushDelete(
		"salesInvoices",
		tables.salesInvoices
			.filter(row => scope.invoices.has(row.id))
			.map(row => describe("salesInvoices", row.id, invoiceNumber(row), "Sales invoice")),
		tables.salesInvoices.filter(row => scope.invoices.has(row.id)),
		"Hard-deleted sales invoice"
	)
	pushDelete(
		"billingCollections",
		tables.billingCollections
			.filter(row => scope.billingCollections.has(row.id))
			.map(row =>
				describe("billingCollections", row.id, row.receiptNo ?? null, "Billing collection")
			),
		tables.billingCollections.filter(row => scope.billingCollections.has(row.id)),
		"Hard-deleted billing collection"
	)
	pushDelete(
		"billingRecordLines",
		tables.billingRecordLines
			.filter(row => scope.billingLines.has(row.id))
			.map(row => describe("billingRecordLines", row.id, null, row.description ?? "Billing line")),
		tables.billingRecordLines.filter(row => scope.billingLines.has(row.id)),
		"Hard-deleted billing line"
	)
	pushDelete(
		"billingRecords",
		tables.billingRecords
			.filter(row => scope.billing.has(row.id))
			.map(row => describe("billingRecords", row.id, row.billNo, "Billing record")),
		tables.billingRecords.filter(row => scope.billing.has(row.id)),
		"Hard-deleted billing record"
	)
	pushDelete(
		"customers",
		tables.customers
			.filter(row => scope.customers.has(row.id))
			.map(row => describe("customers", row.id, row.customerNo, row.name ?? "Customer")),
		tables.customers.filter(row => scope.customers.has(row.id)),
		"Hard-deleted customer"
	)
	for (const update of recomputeInvoices(tables, scope)) operations.push(update)
	for (const update of recomputePayables(tables, scope)) operations.push(update)
	for (const update of clearPaymentReversalPointers(tables, scope)) operations.push(update)
	return operations
}

function recomputeInvoices(tables: CascadeTables, scope: Scope): CascadePlan["operations"] {
	if (!scope.payments.size || scope.invoices.size) return []
	const operations: CascadePlan["operations"] = []
	const invoices = tables.salesInvoices.filter(row => scope.contextInvoices.has(row.id))
	for (const invoice of invoices) {
		const removed = tables.salesPayments.filter(
			row => row.salesInvoiceId === invoice.id && scope.payments.has(row.id)
		)
		if (!removed.length) continue
		const amountPaid = money(
			amount(invoice.amountPaid) - removed.reduce((sum, row) => sum + amount(row.amount), 0)
		)
		const returns = tables.salesReturns
			.filter(row => row.salesInvoiceId === invoice.id && !scope.returns.has(row.id))
			.map(row => ({
				returnAmount: row.returnAmount,
				linkedRefundId: row.linkedRefundId ?? null,
				reason: row.reason ?? null,
				returnedAt: asDate(row.returnedAt),
				reversalJournalEntryId: row.reversalJournalEntryId ?? null,
			}))
		const refunds = tables.refundTransactions
			.filter(row => row.salesInvoiceId === invoice.id && !scope.refunds.has(row.id))
			.map(row => ({
				id: row.id,
				refundAmount: row.refundAmount,
				reason: row.reason ?? null,
				refundedAt: asDate(row.refundedAt),
				reversalJournalEntryId: row.reversalJournalEntryId ?? null,
			}))
		const effective = Number(
			formatMoneyCents(effectiveInvoiceAmount(invoice.netAmount, returns, refunds).effectiveCents)
		)
		const balanceDue = money(Math.max(effective - amount(amountPaid), 0))
		let status = invoice.status
		if (!["voided", "refunded", "cancelled", "draft"].includes(status)) {
			if (amount(balanceDue) <= 0.009 && amount(amountPaid) > 0.009) status = "paid"
			else if (amount(amountPaid) > 0.009) status = "partially_paid"
			else status = "posted"
		}
		operations.push({
			type: "update",
			table: "salesInvoices",
			ids: [String(invoice.id)],
			changes: { amountPaid, balanceDue, status },
			rows: [
				describe(
					"salesInvoices",
					invoice.id,
					invoiceNumber(invoice),
					`Recomputed balance ${balanceDue} (${status})`
				),
			],
			oldValues: [sanitizeAuditValues(invoice)],
			activity: `Recomputed sales invoice ${invoiceNumber(invoice)} after receipt delete`,
		})
	}
	return operations
}

function recomputePayables(tables: CascadeTables, scope: Scope): CascadePlan["operations"] {
	if (!scope.vouchers.size) return []
	const operations: CascadePlan["operations"] = []
	const removed = tables.apVouchers.filter(
		row => scope.vouchers.has(row.id) && row.status === "paid"
	)
	for (const invoice of tables.apSupplierInvoices) {
		if (scope.apInvoices.has(invoice.id)) continue
		const vouchers = removed.filter(row => row.supplierInvoiceId === invoice.id)
		if (!vouchers.length) continue
		operations.push(payableUpdate("apSupplierInvoices", invoice, vouchers, invoice.invoiceNo))
	}
	for (const order of tables.apPurchaseOrders) {
		if (scope.pos.has(order.id)) continue
		const vouchers = removed.filter(row => row.purchaseOrderId === order.id)
		if (!vouchers.length) continue
		operations.push(payableUpdate("apPurchaseOrders", order, vouchers, order.poNo))
	}
	return operations
}

function payableUpdate(
	table: "apSupplierInvoices" | "apPurchaseOrders",
	row: { id: number; totalAmount: string; amountPaid: string; balanceDue: string },
	vouchers: Array<{ amount: string }>,
	documentNumber: string
): CascadePlan["operations"][number] {
	const amountPaid = money(
		amount(row.amountPaid) - vouchers.reduce((sum, voucher) => sum + amount(voucher.amount), 0)
	)
	const balanceDue = money(Math.max(amount(row.totalAmount) - amount(amountPaid), 0))
	const paymentStatus =
		amount(balanceDue) <= 0.009 && amount(amountPaid) > 0.009 ? "paid" : "for_payment"
	return {
		type: "update",
		table,
		ids: [String(row.id)],
		changes: { amountPaid, balanceDue, paymentStatus },
		rows: [
			describe(
				table,
				row.id,
				documentNumber,
				`Recomputed balance ${balanceDue} (${paymentStatus})`
			),
		],
		oldValues: [sanitizeAuditValues(row)],
		activity: `Recomputed ${documentNumber} after voucher delete`,
	}
}

function clearPaymentReversalPointers(
	tables: CascadeTables,
	scope: Scope
): CascadePlan["operations"] {
	if (scope.invoices.size) return []
	const removedPaymentIds = scope.payments
	const survivors = tables.salesPayments.filter(
		row => !removedPaymentIds.has(row.id) && exists(row.reversalJournalEntryId)
	)
	const removed = tables.salesPayments.filter(row => removedPaymentIds.has(row.id))
	const operations: CascadePlan["operations"] = []
	for (const payment of survivors) {
		const pointsAtRemoved = removed.some(
			row =>
				row.salesInvoiceId === payment.salesInvoiceId &&
				(row.referenceNo === `RF-${payment.id}` || payment.referenceNo === `RF-${row.id}`)
		)
		if (!pointsAtRemoved) continue
		operations.push({
			type: "update",
			table: "salesPayments",
			ids: [String(payment.id)],
			changes: { reversalJournalEntryId: null },
			rows: [
				describe(
					"salesPayments",
					payment.id,
					payment.referenceNo,
					"Cleared reversal link on the surviving receipt"
				),
			],
			oldValues: [sanitizeAuditValues(payment)],
			activity: "Cleared receipt reversal link",
		})
	}
	return operations
}

function documentNumberFor(scope: Scope, tables: CascadeTables) {
	const id = scope.request.id
	switch (scope.request.entityType) {
		case "sales_invoice":
			return invoiceNumber(tables.salesInvoices.find(row => String(row.id) === id)!)
		case "sales_payment": {
			const row = tables.salesPayments.find(item => String(item.id) === id)
			return row?.referenceNo?.trim() || `Receipt ${id}`
		}
		case "ap_supplier_invoice":
			return tables.apSupplierInvoices.find(row => String(row.id) === id)?.invoiceNo ?? id
		case "ap_voucher":
			return tables.apVouchers.find(row => String(row.id) === id)?.voucherNo ?? id
		case "ap_purchase_order":
			return tables.apPurchaseOrders.find(row => String(row.id) === id)?.poNo ?? id
		case "sales_return":
			return tables.salesReturns.find(row => String(row.id) === id)?.returnNo ?? id
		case "refund_transaction":
			return tables.refundTransactions.find(row => String(row.id) === id)?.refundNo ?? id
		case "sales_discount":
			return (
				tables.salesDiscounts.find(row => String(row.id) === id)?.referenceNo?.trim() ||
				`Discount ${id}`
			)
		case "void_transaction":
			return tables.voidTransactions.find(row => String(row.id) === id)?.voidNo ?? id
		case "billing_record":
			return tables.billingRecords.find(row => String(row.id) === id)?.billNo ?? id
		case "customer":
			return tables.customers.find(row => String(row.id) === id)?.customerNo ?? id
		case "looseleaf_source_document":
			return tables.looseleafSourceDocuments.find(row => String(row.id) === id)?.referenceNo ?? id
		case "gl_journal_entry":
			return tables.glJournalEntries.find(row => String(row.id) === id)?.referenceNo ?? id
		default:
			return id
	}
}

function missingPlan(request: CascadeRequest): CascadePlan {
	return {
		missing: true,
		blocked: false,
		blockReason: null,
		entityType: request.entityType,
		entityId: request.id,
		documentNumber: request.id,
		label: LABELS[request.entityType],
		resolvedFrom: null,
		warnings: [],
		notes: [],
		references: [],
		rows: [],
		operations: [],
	}
}

function blockedPlan(scope: Scope): CascadePlan {
	return {
		missing: false,
		blocked: true,
		blockReason: scope.blockReason,
		entityType: scope.request.entityType,
		entityId: scope.request.id,
		documentNumber: scope.request.id,
		label: LABELS[scope.request.entityType],
		resolvedFrom: scope.resolvedFrom,
		warnings: [],
		notes: scope.notes,
		references: scope.references,
		rows: [],
		operations: [],
	}
}

function blankScope(request: CascadeRequest): Scope {
	return {
		missing: false,
		blocked: false,
		blockReason: null,
		request,
		resolvedFrom: null,
		notes: [],
		references: [],
		invoices: new Set(),
		lines: new Set(),
		payments: new Set(),
		discounts: new Set(),
		voids: new Set(),
		refunds: new Set(),
		returns: new Set(),
		adjustments: new Set(),
		documents: new Set(),
		apInvoices: new Set(),
		apLines: new Set(),
		vouchers: new Set(),
		pos: new Set(),
		poLines: new Set(),
		billing: new Set(),
		billingLines: new Set(),
		billingCollections: new Set(),
		customers: new Set(),
		contextInvoices: new Set(),
		manualLooseleaf: new Set(),
		manualJournals: new Set(),
	}
}

function walkRefundPayments(tables: CascadeTables, ids: Set<number>, invoiceId: number) {
	let grew = true
	while (grew) {
		grew = false
		for (const row of tables.salesPayments) {
			if (row.salesInvoiceId !== invoiceId || ids.has(row.id)) continue
			const original = [...ids].some(id => row.referenceNo === `RF-${id}`)
			if (!original) continue
			ids.add(row.id)
			grew = true
		}
	}
}

function walkDiscountReversals(tables: CascadeTables, ids: Set<number>) {
	let grew = true
	while (grew) {
		grew = false
		for (const row of tables.salesDiscounts) {
			if (row.reversalOfId && ids.has(row.reversalOfId) && !ids.has(row.id)) {
				ids.add(row.id)
				grew = true
			}
		}
	}
}

function walkLooseleafReversals(tables: CascadeTables, ids: Set<number>, companyId: string) {
	let grew = true
	while (grew) {
		grew = false
		for (const row of tables.looseleafSourceDocuments) {
			if (row.companyId !== companyId) continue
			if (row.reversalOfId && ids.has(row.reversalOfId) && !ids.has(row.id)) {
				ids.add(row.id)
				grew = true
			}
		}
	}
}

function addAdjustmentsForSources(tables: CascadeTables, scope: Scope, pairs: SourcePair[]) {
	const keys = new Set(pairs.map(pairKey))
	for (const row of tables.adjustmentDocuments) {
		if (keys.has(pairKey({ module: row.sourceModule, recordId: row.sourceRecordId }))) {
			scope.adjustments.add(row.id)
		}
	}
	let grew = true
	while (grew) {
		grew = false
		for (const row of tables.adjustmentDocuments) {
			if (
				row.correctsAdjustmentDocumentId &&
				scope.adjustments.has(row.correctsAdjustmentDocumentId) &&
				!scope.adjustments.has(row.id)
			) {
				// Corrections point at the original. Delete the correction first, but both are in scope.
				scope.adjustments.add(row.id)
				grew = true
			}
		}
	}
}

function orderAdjustments(rows: AdjustmentRow[]) {
	const remaining = [...rows]
	const ordered: AdjustmentRow[] = []
	while (remaining.length) {
		const referenced = new Set(
			remaining
				.map(row => row.correctsAdjustmentDocumentId)
				.filter((id): id is number => exists(id))
				.map(String)
		)
		const next = remaining.filter(row => !referenced.has(String(row.id)))
		if (!next.length) {
			ordered.push(...remaining)
			break
		}
		for (const row of next) {
			ordered.push(row)
			remaining.splice(remaining.indexOf(row), 1)
		}
	}
	return ordered
}

function describe(
	table: string,
	id: number | string,
	documentNumber: string | null | undefined,
	description: string
): PlannedRow {
	return {
		table,
		id: String(id),
		documentNumber: documentNumber?.trim() || null,
		description,
	}
}

function invoiceNumber(row: { invoiceNo?: string | null; receiptNo?: string | null; id: number }) {
	return row.invoiceNo?.trim() || row.receiptNo?.trim() || `Invoice ${row.id}`
}

function matchesCompany(rowCompany: string | null | undefined, companyId: string) {
	return rowCompany === companyId
}

function amount(value: string | number | null | undefined) {
	const parsed = typeof value === "number" ? value : Number(value ?? 0)
	if (!Number.isFinite(parsed)) return 0
	return Math.round(parsed * 100) / 100
}

function money(value: number) {
	return amount(value).toFixed(2)
}

function asDate(value: Date | string | null | undefined) {
	if (!value) return null
	const date = value instanceof Date ? value : new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

function monthNumber(value: Date | string | null | undefined) {
	const date = asDate(value)
	if (!date) return -1
	return date.getUTCMonth() + 1
}

function filedReportStatus(status: string | null | undefined) {
	return /filed|submitted|finalized|paid/i.test(status ?? "")
}

export function restrictViolation(
	tables: CascadeTables,
	table: string,
	ids: string[]
): string | null {
	const idSet = new Set(ids)
	const rules: Array<[string, keyof CascadeTables, string, string]> = [
		["salesInvoices", "transactionDocuments", "invoiceId", "transaction document"],
		["salesPayments", "transactionDocuments", "paymentId", "transaction document"],
		["salesInvoices", "voidTransactions", "salesInvoiceId", "void"],
		["salesInvoices", "refundTransactions", "salesInvoiceId", "refund"],
		["salesInvoices", "salesReturns", "salesInvoiceId", "sales return"],
		["salesInvoices", "adjustmentDocuments", "originalSalesInvoiceId", "adjustment document"],
		[
			"adjustmentDocuments",
			"adjustmentDocuments",
			"correctsAdjustmentDocumentId",
			"corrective adjustment",
		],
		["apSupplierInvoices", "apVouchers", "supplierInvoiceId", "voucher"],
		["apPurchaseOrders", "apVouchers", "purchaseOrderId", "voucher"],
		["glJournalEntryLines", "finalWithholdingEvents", "journalLineId", "final withholding event"],
		[
			"apSupplierInvoices",
			"finalWithholdingEvents",
			"purchaseInvoiceId",
			"final withholding event",
		],
		[
			"glJournalEntryLines",
			"finalWithholdingRemittances",
			"journalLineId",
			"final withholding remittance",
		],
		[
			"finalWithholdingEvents",
			"finalWithholdingQuarterReviews",
			"eventId",
			"final withholding review",
		],
	]
	for (const [parent, childTable, field, label] of rules) {
		if (parent !== table) continue
		const children = tables[childTable] as unknown as Array<Record<string, unknown>>
		const hit = children.find(row => {
			const value = row[field]
			return exists(value) && idSet.has(String(value)) && !idSet.has(String(row.id))
		})
		if (hit) return `Cannot delete ${table} while ${label} ${String(hit.id)} still references it.`
	}
	return null
}

export function applyOperationToTables(
	tables: CascadeTables,
	operation: CascadePlan["operations"][number]
) {
	if (operation.type === "delete") {
		const violation = restrictViolation(tables, operation.table, operation.ids)
		if (violation) throw new Error(violation)
		const key = operation.table as keyof CascadeTables
		const ids = new Set(operation.ids)
		const rows = tables[key] as Array<{ id: number | string }>
		tables[key] = rows.filter(row => !ids.has(String(row.id))) as never
		return
	}
	if (operation.table === "ewtReturnDetails") {
		for (const row of tables.ewtReturnDetails) {
			if (operation.ids.includes(String(row.id))) row.invoiceId = null
		}
		return
	}
	if (operation.table === "salesInvoices") {
		for (const row of tables.salesInvoices) {
			if (!operation.ids.includes(String(row.id)) || !operation.changes) continue
			row.amountPaid = String(operation.changes.amountPaid)
			row.balanceDue = String(operation.changes.balanceDue)
			row.status = String(operation.changes.status)
		}
		return
	}
	if (operation.table === "apSupplierInvoices" || operation.table === "apPurchaseOrders") {
		const rows =
			operation.table === "apSupplierInvoices" ? tables.apSupplierInvoices : tables.apPurchaseOrders
		for (const row of rows) {
			if (!operation.ids.includes(String(row.id)) || !operation.changes) continue
			row.amountPaid = String(operation.changes.amountPaid)
			row.balanceDue = String(operation.changes.balanceDue)
			row.paymentStatus = String(operation.changes.paymentStatus)
		}
		return
	}
	if (operation.table === "salesPayments") {
		for (const row of tables.salesPayments) {
			if (!operation.ids.includes(String(row.id))) continue
			row.reversalJournalEntryId = null
		}
	}
}
