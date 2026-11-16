import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common"
import { createHash } from "node:crypto"

import {
	effectiveInvoiceAmount,
	formatMoneyCents,
	recordedMoneyCents,
} from "../payments/effective-invoice-amount"
import { paymentCode } from "../payments/payment-code"

export const overrideDeleteKinds = [
	"sales-invoice",
	"purchase-invoice",
	"purchase-order",
	"receipt",
	"payment",
	"book-entry",
	"journal-entry",
] as const
export type OverrideDeleteKind = (typeof overrideDeleteKinds)[number]
export type OverrideDeleteInput = { kind: OverrideDeleteKind; id: number }
export type OverrideRow = Record<string, unknown> & { id: number }
export type OverrideData = Record<string, OverrideRow[]>
export type OverrideSummary = { label: string; count: number }[]

export const DELETE_TABLES = [
	"sales_invoice_line",
	"sales_discounts",
	"sales_payments",
	"purchase_invoice_line",
	"ap_purchase_order_lines",
	"ap_vouchers",
	"void_transactions",
	"sales_returns",
	"refund_transactions",
	"looseleaf_source_documents",
	"journal_batch_audit_events",
	"journal_batch_lines",
	"journal_batches",
	"gl_journal_entry_lines",
	"gl_journal_entries",
	"sales_invoice",
	"purchase_invoice",
	"ap_purchase_orders",
] as const
const rootTables: Record<OverrideDeleteKind, string> = {
	"sales-invoice": "sales_invoice",
	"purchase-invoice": "purchase_invoice",
	"purchase-order": "ap_purchase_orders",
	"receipt": "sales_payments",
	"payment": "ap_vouchers",
	"book-entry": "looseleaf_source_documents",
	"journal-entry": "gl_journal_entries",
}
const labels: Record<string, string> = {
	sales_invoice: "Sales invoices",
	sales_invoice_line: "Sales invoice lines",
	sales_discounts: "Discount records",
	sales_payments: "Receipts",
	purchase_invoice: "Purchase invoices",
	purchase_invoice_line: "Purchase invoice lines",
	ap_purchase_orders: "Purchase orders",
	ap_purchase_order_lines: "Purchase order lines",
	ap_vouchers: "Payment vouchers",
	void_transactions: "Void records",
	sales_returns: "Return records",
	refund_transactions: "Refund records",
	looseleaf_source_documents: "Book entries",
	journal_batches: "Journal batches",
	journal_batch_lines: "Batch lines",
	journal_batch_audit_events: "Batch audit before-images",
	gl_journal_entries: "General journal entries",
	gl_journal_entry_lines: "Journal lines",
}
export type BalanceUpdate = {
	table: "sales_invoice" | "purchase_invoice" | "ap_purchase_orders" | "sales_payments"
	id: number
	before: OverrideRow
	values: Record<string, unknown>
}
export type OverrideDeletePlan = {
	input: OverrideDeleteInput
	origin: OverrideDeleteInput
	reference: string
	companyId: string
	companyName: string
	rows: OverrideData
	updates: BalanceUpdate[]
	retainedDocuments: OverrideRow[]
	warnings: string[]
	summary: OverrideSummary
	token: string
}
const list = (data: OverrideData, table: string) => data[table] ?? []
export const numericId = (value: unknown) => {
	const number =
		typeof value === "number"
			? value
			: typeof value === "string" && /^[1-9]\d*$/.test(value)
				? Number(value)
				: 0
	return Number.isSafeInteger(number) && number > 0 ? number : 0
}
const key = (kind: OverrideDeleteKind, id: number) => `${kind}:${id}`
const money = (value: unknown) =>
	recordedMoneyCents(value === null || value === undefined ? "0" : String(value))
function stop(message: string): never {
	throw new ConflictException(message)
}
export function canonicalJson(value: unknown): string {
	const normalize = (item: unknown): unknown => {
		if (item instanceof Date) return item.toISOString()
		if (Array.isArray(item)) return item.map(normalize)
		if (item && typeof item === "object")
			return Object.fromEntries(
				Object.entries(item)
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([k, v]) => [k, normalize(v)])
			)
		return item
	}
	return JSON.stringify(normalize(value))
}
export function assertOverrideInput(input: OverrideDeleteInput) {
	if (!overrideDeleteKinds.includes(input.kind) || !numericId(input.id))
		throw new BadRequestException("Select a valid accounting record.")
}

/** Build only downstream ownership. A receipt/voucher never owns its invoice or PO. */
export function planOverrideDeletion(
	input: OverrideDeleteInput,
	data: OverrideData,
	companyId: string,
	companyName: string
): OverrideDeletePlan {
	assertOverrideInput(input)
	// Execution adds transport fields; only identity belongs in the revision.
	input = { kind: input.kind, id: input.id }
	const get = (table: string, id: number) => list(data, table).find(row => row.id === id)
	const requireRow = (kind: OverrideDeleteKind, id: number): OverrideRow => {
		const row = get(rootTables[kind], id)
		if (!row) throw new NotFoundException("Accounting record not found in this company workspace.")
		return row
	}
	const journalOwner = (journal: OverrideRow): OverrideDeleteInput => {
		const id = numericId(journal.source_document_id)
		const module = journal.source_module,
			type = journal.source_document_type
		if (id && module === "sales-invoice" && type === "sales_invoice")
			return { kind: "sales-invoice", id }
		if (
			id &&
			module === "payments" &&
			["sales_payment", "sales_payment_refund"].includes(String(type))
		)
			return { kind: "receipt", id }
		if (
			id &&
			module === "accounts-payable" &&
			["ap_supplier_invoice", "ap_supplier_invoice_reversal"].includes(String(type))
		)
			return { kind: "purchase-invoice", id }
		if (
			id &&
			module === "accounts-payable" &&
			["ap_voucher_payment", "ap_voucher_reversal"].includes(String(type))
		)
			return { kind: "payment", id }
		for (const [source, table] of [
			["discounts", "sales_discounts"],
			["sales-returns", "sales_returns"],
			["refund-transactions", "refund_transactions"],
			["void-transactions", "void_transactions"],
		]) {
			if (id && module === source) {
				const adjustment = get(table!, id)
				if (!adjustment)
					stop(
						"A generated adjustment journal has lost its source. Reconcile its provenance before deleting."
					)
				return { kind: "sales-invoice", id: numericId(adjustment.sales_invoice_id) }
			}
		}
		if (
			(!module && !type && !journal.source_document_id) ||
			(journal.is_manual === true &&
				((["manual", "general-journal"].includes(String(module)) && type === "manual-journal") ||
					(module === "general-ledger" && type === "manual-journal-reversal")))
		) {
			if (journal.reversed_entry_id || type === "manual-journal-reversal") {
				if (
					module !== "general-ledger" ||
					type !== "manual-journal-reversal" ||
					!id ||
					id === journal.id ||
					numericId(journal.reversed_entry_id) !== id
				)
					stop(
						"This manual reversal has ambiguous original-source provenance. Reconcile it before deleting."
					)
				return { kind: "journal-entry", id }
			}
			return { kind: "journal-entry", id: journal.id }
		}
		return stop(
			"This generated journal has an unsupported source. Delete through its original supported document after reviewing its links."
		)
	}
	const bookOwner = (book: OverrideRow): OverrideDeleteInput => {
		const journal = numericId(book.canonical_journal_entry_id)
			? get("gl_journal_entries", numericId(book.canonical_journal_entry_id))
			: undefined
		if (journal) {
			const owner = journalOwner(journal)
			const sourceId = numericId(book.source_record_id)
			let recorded: OverrideDeleteInput | undefined
			if (book.source_module === "sales-invoice") recorded = { kind: "sales-invoice", id: sourceId }
			else if (book.source_module === "payments") recorded = { kind: "receipt", id: sourceId }
			else if (
				["accounts-payable", "accounts-payable-reversal"].includes(String(book.source_module))
			)
				recorded = {
					kind:
						book.journal_kind === "purchases_book"
							? "purchase-invoice"
							: book.journal_kind === "cash_disbursements"
								? "payment"
								: "book-entry",
					id: sourceId,
				}
			else if (book.source_module) {
				const table = (
					{
						"discounts": "sales_discounts",
						"sales-returns": "sales_returns",
						"refund-transactions": "refund_transactions",
						"void-transactions": "void_transactions",
					} as Record<string, string>
				)[String(book.source_module)]
				const adjustment = table && get(table, sourceId)
				if (adjustment)
					recorded = { kind: "sales-invoice", id: numericId(adjustment.sales_invoice_id) }
				else
					stop("This book entry has unsupported source provenance. Reconcile it before deleting.")
			}
			if (recorded && key(recorded.kind, recorded.id) !== key(owner.kind, owner.id))
				stop(
					"The book source and its canonical journal disagree. Reconcile the links before deleting."
				)
			return owner
		}
		if (book.canonical_journal_entry_id)
			stop("This book entry has a missing journal. Reconcile its source before deleting.")
		if (!book.source_module && !book.source_record_id && !book.reversal_of_id)
			return { kind: "book-entry", id: book.id }
		return stop(
			"This generated book entry has no verifiable canonical journal. Reconcile its source before deleting."
		)
	}
	let origin = { ...input }
	for (let attempt = 0; attempt < 8; attempt++) {
		const row = requireRow(origin.kind, origin.id)
		const next =
			origin.kind === "book-entry"
				? bookOwner(row)
				: origin.kind === "journal-entry"
					? journalOwner(row)
					: origin
		if (key(next.kind, next.id) === key(origin.kind, origin.id)) break
		origin = next
		if (attempt === 7)
			stop("The accounting source graph contains a cycle. Reconcile it before deleting.")
	}
	const root = requireRow(origin.kind, origin.id)
	const recordedAt = root.received_at ? new Date(String(root.received_at)) : null
	const receiptReference =
		origin.kind === "receipt" && recordedAt && Number.isFinite(recordedAt.getTime())
			? paymentCode(root.id, recordedAt)
			: null
	const reference = String(
		receiptReference ||
			root.invoice_no ||
			root.receipt_no ||
			root.po_no ||
			root.voucher_no ||
			root.reference_no ||
			root.transaction_no ||
			`${origin.kind} #${origin.id}`
	).trim()
	const selected = new Map<string, Set<number>>()
	const add = (table: string, rows: OverrideRow[]) => {
		const ids = selected.get(table) ?? new Set<number>()
		for (const row of rows) ids.add(row.id)
		selected.set(table, ids)
	}
	const has = (table: string, id: unknown) => selected.get(table)?.has(numericId(id)) ?? false
	add(rootTables[origin.kind], [root])
	if (origin.kind === "sales-invoice") {
		if (root.qlegal_request_hash)
			stop(
				"This integration invoice has an external idempotency identity. Reconcile the originating integration before deleting it."
			)
		if (root.z_reading_id || root.locked_at)
			stop(
				"This invoice belongs to a closed POS reading. Correct the reading through its controlled workflow first."
			)
		if (
			list(data, "adjustment_documents").some(
				row => numericId(row.original_sales_invoice_id) === root.id
			)
		)
			stop(
				"This invoice has issued immutable adjustment documents. Their retained evidence must be reconciled before source deletion."
			)
		for (const table of [
			"sales_invoice_line",
			"sales_payments",
			"sales_discounts",
			"void_transactions",
			"sales_returns",
			"refund_transactions",
		])
			add(
				table,
				list(data, table).filter(row => numericId(row.sales_invoice_id) === root.id)
			)
	}
	if (origin.kind === "purchase-invoice") {
		add(
			"purchase_invoice_line",
			list(data, "purchase_invoice_line").filter(
				row => numericId(row.supplier_invoice_id) === root.id
			)
		)
		add(
			"ap_vouchers",
			list(data, "ap_vouchers").filter(row => numericId(row.supplier_invoice_id) === root.id)
		)
	}
	if (origin.kind === "purchase-order") {
		if (list(data, "purchase_invoice").some(row => numericId(row.purchase_order_id) === root.id))
			stop(
				"This purchase order has a linked supplier invoice. Delete that invoice separately before deleting the order; its unrelated payments will not be removed implicitly."
			)
		add(
			"ap_purchase_order_lines",
			list(data, "ap_purchase_order_lines").filter(
				row => numericId(row.purchase_order_id) === root.id
			)
		)
		add(
			"ap_vouchers",
			list(data, "ap_vouchers").filter(row => numericId(row.purchase_order_id) === root.id)
		)
	}
	if (origin.kind === "receipt" && root.status !== "refund")
		add(
			"sales_payments",
			list(data, "sales_payments").filter(
				row =>
					numericId(row.sales_invoice_id) === numericId(root.sales_invoice_id) &&
					row.status === "refund" &&
					row.reference_no === `RF-${root.id}`
			)
		)
	const sourceSelected = (owner: OverrideDeleteInput) => has(rootTables[owner.kind], owner.id)
	const pointer = (table: string, column: string) => {
		for (const row of list(data, table).filter(row => has(table, row.id))) {
			if (
				table === "sales_payments" &&
				column === "reversal_journal_entry_id" &&
				row.status === "refund"
			)
				continue
			const id = numericId(row[column])
			if (!id) continue
			const journal = get("gl_journal_entries", id)
			if (!journal || !sourceSelected(journalOwner(journal)))
				stop(
					"A source journal link is missing or belongs to another record. Reconcile it before deleting."
				)
			add("gl_journal_entries", [journal])
		}
	}
	for (const [table, columns] of [
		["sales_invoice", ["canonical_journal_entry_id"]],
		["sales_payments", ["canonical_journal_entry_id", "reversal_journal_entry_id"]],
		["sales_discounts", ["canonical_journal_entry_id"]],
		["purchase_invoice", ["journal_entry_id", "reversal_journal_entry_id"]],
		["ap_vouchers", ["payment_journal_entry_id", "reversal_journal_entry_id"]],
		["void_transactions", ["original_journal_entry_id", "reversal_journal_entry_id"]],
		["sales_returns", ["original_journal_entry_id", "reversal_journal_entry_id"]],
		["refund_transactions", ["reversal_journal_entry_id"]],
	] as [string, string[]][])
		for (const column of columns) pointer(table, column)
	for (const journal of list(data, "gl_journal_entries")) {
		if (!journal.source_module || !journal.source_document_id) continue
		try {
			if (sourceSelected(journalOwner(journal))) add("gl_journal_entries", [journal])
		} catch (error) {
			if (has("gl_journal_entries", journal.id)) throw error
		}
	}
	for (let iteration = 0; iteration < 8; iteration++) {
		let changed = false
		for (const journal of list(data, "gl_journal_entries"))
			if (
				!has("gl_journal_entries", journal.id) &&
				has("gl_journal_entries", journal.reversed_entry_id)
			) {
				const owner = journalOwner(journal)
				if (
					!sourceSelected(owner) &&
					!(
						origin.kind === "journal-entry" &&
						owner.kind === "journal-entry" &&
						owner.id === origin.id
					)
				)
					stop(
						"An independent reversal depends on this journal. Reconcile that linked record before deleting."
					)
				add("gl_journal_entries", [journal])
				changed = true
			}
		if (!changed) break
		if (iteration === 7) stop("The reversal chain is too deep to delete safely.")
	}
	for (const journal of list(data, "gl_journal_entries").filter(row =>
		has("gl_journal_entries", row.id)
	)) {
		const original = numericId(journal.reversed_entry_id)
		if (!original || has("gl_journal_entries", original)) continue
		const payment =
			origin.kind === "receipt" &&
			root.status === "refund" &&
			journalOwner(journal).kind === "receipt" &&
			numericId(journal.source_document_id) === root.id
				? list(data, "sales_payments").find(
						row =>
							root.reference_no === `RF-${row.id}` &&
							numericId(row.sales_invoice_id) === numericId(root.sales_invoice_id) &&
							numericId(row.canonical_journal_entry_id) === original &&
							row.status !== "refund"
					)
				: undefined
		if (!payment)
			stop(
				"A reversal points to an independent original journal. Reconcile its source ownership before deleting."
			)
	}

	for (const book of list(data, "looseleaf_source_documents"))
		if (has("gl_journal_entries", book.canonical_journal_entry_id)) {
			const owner = bookOwner(book)
			if (!sourceSelected(owner))
				stop(
					"A journal is shared with another book source. Reconcile the shared link before deleting."
				)
			add("looseleaf_source_documents", [book])
		}
	for (const book of list(data, "looseleaf_source_documents"))
		if (
			!has("looseleaf_source_documents", book.id) &&
			has("looseleaf_source_documents", book.reversal_of_id)
		)
			stop("A separate book reversal depends on this record. Reconcile its generated source first.")
	for (const batch of list(data, "journal_batches"))
		if (has("gl_journal_entries", batch.journal_entry_id)) {
			const journal = get("gl_journal_entries", numericId(batch.journal_entry_id))!
			if (
				batch.source_module !== journal.source_module ||
				batch.source_document_type !== journal.source_document_type ||
				String(batch.source_record_id) !== String(journal.source_document_id)
			)
				stop(
					"The journal batch and canonical source disagree. Reconcile the links before deleting."
				)
			add("journal_batches", [batch])
		}
	// Failed/queued canonical postings have source ownership but no GL pointer.
	// They must disappear with their source so retry cannot recreate it later.
	for (const batch of list(data, "journal_batches")) {
		if (has("journal_batches", batch.id)) continue
		try {
			const owner = journalOwner({ ...batch, source_document_id: batch.source_record_id })
			if (sourceSelected(owner)) {
				if (batch.journal_entry_id && !has("gl_journal_entries", batch.journal_entry_id))
					stop("A source batch links to an independent journal. Reconcile it before deleting.")
				add("journal_batches", [batch])
			}
		} catch (error) {
			// Unknown unrelated batches are outside this source closure.
			if (batch.journal_entry_id && has("gl_journal_entries", batch.journal_entry_id)) throw error
			if (error instanceof ConflictException && error.message.includes("independent journal"))
				throw error
		}
	}

	for (const table of ["journal_batch_lines", "journal_batch_audit_events"])
		add(
			table,
			list(data, table).filter(row => has("journal_batches", row.batch_id))
		)
	add(
		"gl_journal_entry_lines",
		list(data, "gl_journal_entry_lines").filter(row => has("gl_journal_entries", row.entry_id))
	)
	// A generated journal must never be removed while another live source still owns it.
	for (const [table, columns] of [
		["sales_invoice", ["canonical_journal_entry_id"]],
		["sales_discounts", ["canonical_journal_entry_id"]],
		["void_transactions", ["original_journal_entry_id", "reversal_journal_entry_id"]],
		["sales_returns", ["original_journal_entry_id", "reversal_journal_entry_id"]],
		["refund_transactions", ["reversal_journal_entry_id"]],
		["purchase_invoice", ["journal_entry_id", "reversal_journal_entry_id"]],
		[
			"ap_vouchers",
			["payment_journal_entry_id", "reversal_journal_entry_id", "voucher_journal_entry_id"],
		],
	] as [string, string[]][]) {
		for (const row of list(data, table))
			if (!has(table, row.id) && columns.some(column => has("gl_journal_entries", row[column])))
				stop(
					"A journal is referenced by another source document. No unrelated document will be deleted implicitly."
				)
	}
	for (const row of list(data, "sales_payments"))
		if (!has("sales_payments", row.id) && has("gl_journal_entries", row.canonical_journal_entry_id))
			stop("A journal is shared with another receipt. Reconcile it before deleting.")
	for (const table of ["final_withholding_events", "final_withholding_remittances"])
		if (
			list(data, table).some(
				row =>
					has("gl_journal_entry_lines", row.journal_line_id) ||
					(table === "final_withholding_events" && has("purchase_invoice", row.purchase_invoice_id))
			)
		)
			stop(
				"A final-withholding register or remittance depends on this record. Reconcile the tax evidence before deleting."
			)
	for (const table of ["tax_computation_records", "treasury_bank_transactions"])
		if (list(data, table).some(row => has("gl_journal_entries", row.journal_entry_id)))
			stop(
				"A tax or treasury transaction references this journal. Reconcile that independent record before deleting."
			)
	if (list(data, "ewt_return_details").some(row => has("purchase_invoice", row.invoice_id)))
		stop(
			"An expanded-withholding return includes this purchase invoice. Reconcile the return before deleting."
		)
	if (
		list(data, "bir_report_lines").some(row =>
			has("looseleaf_source_documents", row.source_book_record_id)
		)
	)
		stop(
			"A saved BIR report includes this book record. Reconcile the report before deleting its source."
		)
	for (const form of list(data, "bir_form_records")) {
		if (form.status === "voided") continue
		const fields = form.form_data as Record<string, unknown> | undefined
		if (!fields || form.form_type !== "2307") continue
		const sourceTable =
			fields.direction === "sales"
				? "sales_invoice"
				: fields.direction === "purchases"
					? "purchase_invoice"
					: ""
		const sources = Array.isArray(fields.sourceIds) ? fields.sourceIds : []
		const allocations = Array.isArray(fields.bookAllocations)
			? (fields.bookAllocations as Record<string, unknown>[])
			: []
		if (
			sources.some(id => has(sourceTable, id)) ||
			allocations.some(
				row => has("gl_journal_entry_lines", row.journalLineId) || has(sourceTable, row.sourceId)
			)
		)
			stop(
				"An active Form 2307 certificate claims this source or withholding line. Review or void its allocation before deleting."
			)
	}
	const updates: BalanceUpdate[] = []
	const paidParents = new Set(
		list(data, "sales_payments")
			.filter(row => has("sales_payments", row.id))
			.map(row => numericId(row.sales_invoice_id))
	)
	for (const id of paidParents)
		if (!has("sales_invoice", id)) {
			const parent = get("sales_invoice", id)
			if (!parent) stop("The receipt's company-owned invoice is unavailable.")
			if (parent.z_reading_id || parent.locked_at)
				stop("This receipt belongs to a closed POS reading. Reconcile the reading before deleting.")
			const receipts = list(data, "sales_payments").filter(
				row => numericId(row.sales_invoice_id) === id
			)
			const before = receipts.reduce((sum, row) => sum + money(row.amount), 0n)
			if (before !== money(parent.amount_paid))
				stop(
					"Invoice collections do not reconcile to its receipt records. Reconcile them before deleting a receipt."
				)
			const remaining = receipts
				.filter(row => !has("sales_payments", row.id))
				.reduce((sum, row) => sum + money(row.amount), 0n)
			const adjusted = effectiveInvoiceAmount(
				String(parent.net_amount ?? "0"),
				list(data, "sales_returns")
					.filter(row => numericId(row.sales_invoice_id) === id)
					.map(row => ({
						returnAmount: String(row.return_amount),
						linkedRefundId: numericId(row.linked_refund_id) || null,
						reversalJournalEntryId: numericId(row.reversal_journal_entry_id) || null,
						reason: row.reason as string | null,
						returnedAt: row.returned_at ? new Date(String(row.returned_at)) : null,
					})),
				list(data, "refund_transactions")
					.filter(row => numericId(row.sales_invoice_id) === id)
					.map(row => ({
						id: row.id,
						refundAmount: String(row.refund_amount),
						reversalJournalEntryId: numericId(row.reversal_journal_entry_id) || null,
						reason: row.reason as string | null,
						refundedAt: row.refunded_at ? new Date(String(row.refunded_at)) : null,
					}))
			)
			if (remaining < 0n || remaining > adjusted.effectiveCents)
				stop(
					"Remaining collections would be invalid. Reconcile the invoice before deleting this receipt."
				)
			const balance = adjusted.effectiveCents - remaining
			const terminal = ["voided", "refunded", "cancelled"].includes(String(parent.status))
			updates.push({
				table: "sales_invoice",
				id,
				before: parent,
				values: {
					amount_paid: formatMoneyCents(remaining),
					balance_due: formatMoneyCents(balance),
					status: terminal
						? parent.status
						: balance === 0n
							? "paid"
							: remaining > 0n
								? "partially_paid"
								: "posted",
				},
			})
			for (const receipt of receipts.filter(
				row =>
					!has("sales_payments", row.id) && has("gl_journal_entries", row.reversal_journal_entry_id)
			))
				updates.push({
					table: "sales_payments",
					id: receipt.id,
					before: receipt,
					values: { reversal_journal_entry_id: null },
				})
		}
	const payableParents = new Map<
		string,
		{ table: "purchase_invoice" | "ap_purchase_orders"; id: number }
	>()
	for (const voucher of list(data, "ap_vouchers").filter(row => has("ap_vouchers", row.id))) {
		const invoice = numericId(voucher.supplier_invoice_id),
			order = numericId(voucher.purchase_order_id)
		if (Boolean(invoice) === Boolean(order))
			stop(
				"This voucher has ambiguous payment allocations. Reconcile its exact source before deleting."
			)
		if (voucher.voucher_journal_entry_id)
			stop(
				"This legacy voucher has a separate voucher journal. Reconcile that provenance before deleting."
			)
		const table = invoice ? "purchase_invoice" : "ap_purchase_orders",
			id = invoice || order
		payableParents.set(`${table}:${id}`, { table, id })
	}
	for (const { table, id } of payableParents.values())
		if (!has(table, id)) {
			const parent = get(table, id)
			if (!parent) stop("The payment's company-owned invoice or purchase order is unavailable.")
			const vouchers = list(data, "ap_vouchers").filter(
				row =>
					numericId(
						row[table === "purchase_invoice" ? "supplier_invoice_id" : "purchase_order_id"]
					) === id
			)
			const paid = (rows: OverrideRow[]) =>
				rows.filter(row => row.status === "paid").reduce((sum, row) => sum + money(row.amount), 0n)
			if (paid(vouchers) !== money(parent.amount_paid))
				stop(
					"The source paid balance does not reconcile to its vouchers. Reconcile it before deleting a payment."
				)
			const remaining = paid(vouchers.filter(row => !has("ap_vouchers", row.id))),
				total = money(parent.total_amount)
			if (remaining < 0n || remaining > total)
				stop("Remaining payment vouchers would create an invalid payable balance.")
			const cancelled =
				parent.posting_status === "reversed" ||
				parent.approval_status === "cancelled" ||
				parent.status === "cancelled"
			if (cancelled && remaining !== 0n)
				stop("A cancelled source still has paid vouchers. Reconcile it before deleting.")
			updates.push({
				table,
				id,
				before: parent,
				values: {
					amount_paid: formatMoneyCents(remaining),
					balance_due: formatMoneyCents(cancelled ? 0n : total - remaining),
					payment_status: !cancelled && remaining === total ? "paid" : "for_payment",
				},
			})
		}
	const rows: OverrideData = Object.fromEntries(
		DELETE_TABLES.map(table => [
			table,
			list(data, table)
				.filter(row => has(table, row.id))
				.sort((a, b) => a.id - b.id),
		])
	)
	const retainedDocuments = list(data, "transaction_documents").filter(
		row => has("sales_invoice", row.invoice_id) || has("sales_payments", row.payment_id)
	)
	const warnings = [
		"This permanently removes the listed accounting records and generated postings. Document numbering counters are not rewound.",
		"Existing PDF snapshots, attachments, exported files and prior audit logs are retained. Saved reporting snapshots are not rewritten.",
	]
	if (origin.kind !== input.kind || origin.id !== input.id)
		warnings.unshift(
			`This generated entry belongs to ${origin.kind} ${reference}. Its source and the listed downstream records will be removed together.`
		)
	if (updates.length)
		warnings.push(
			"The surviving source invoice or purchase order and unrelated payments are retained; its paid amount and balance will be recalculated."
		)
	if (root.offline_id)
		warnings.push(
			"Offline synchronization evidence is retained; retrying the original operation does not restore its removed document."
		)
	const summary = DELETE_TABLES.filter(table => rows[table]!.length).map(table => ({
		label: labels[table]!,
		count: rows[table]!.length,
	}))
	if (updates.length)
		summary.push({ label: "Surviving balance/link updates", count: updates.length })
	if (retainedDocuments.length)
		summary.push({ label: "PDF snapshots retained", count: retainedDocuments.length })
	const state = {
		input,
		origin,
		companyId,
		companyName,
		reference,
		rows,
		updates,
		retainedDocuments: retainedDocuments.map(row => ({
			id: row.id,
			invoice_id: row.invoice_id,
			payment_id: row.payment_id,
			kind: row.kind,
			storage_key: row.storage_key,
			snapshot: row.snapshot,
		})),
	}
	const serialized = canonicalJson(state)
	if (
		Object.values(rows).reduce((sum, records) => sum + records.length, 0) > 5000 ||
		Buffer.byteLength(serialized, "utf8") > 4 * 1024 * 1024
	)
		stop(
			"This linked deletion exceeds the safe preview size. Split or reconcile the records before deleting."
		)
	return {
		input,
		origin,
		reference,
		companyId,
		companyName,
		rows,
		updates,
		retainedDocuments,
		warnings,
		summary,
		token: createHash("sha256").update(serialized).digest("hex"),
	}
}
