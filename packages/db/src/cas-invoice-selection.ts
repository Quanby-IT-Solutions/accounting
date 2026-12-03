import type { DumpTable } from "./pg-dump-copy.js"

/** Only invoice dependencies are eligible; authentication, dispatch and unrelated CAS modules are excluded. */
export const CAS_INVOICE_SOURCE_TABLES = [
	"sales_invoice",
	"sales_invoice_line",
	"sales_payments",
	"sales_discounts",
	"sales_returns",
	"refund_transactions",
	"void_transactions",
	"adjustment_documents",
	"companies",
	"branches",
	"users",
	"customers",
	"products_services",
	"chart_of_accounts",
	"tax_configurations",
	"discount_configurations",
	"tax_types",
	"document_series",
	"branch_document_series",
	"receipt_templates",
	"setup_checklist",
	"company_onboarding_progress",
	"pos_terminals",
	"receipt_sequences",
	"z_readings",
	"gl_journal_entries",
	"gl_journal_entry_lines",
	"finance_chart_accounts",
	"gl_currencies",
	"gl_periods",
	"looseleaf_source_documents",
	"journal_batches",
	"journal_batch_lines",
	"journal_batch_audit_events",
	"transaction_documents",
	"transaction_document_repairs",
	"invoice_delivery_events",
] as const

export type CasInvoiceSelectionIssue = { code: string; count: number; invoiceIds?: number[] }
export class CasInvoiceSelectionError extends Error {
	constructor(
		public readonly code: string,
		public readonly table: string,
		public readonly column?: string
	) {
		super(`${code}: ${table}${column ? `.${column}` : ""}`)
		this.name = "CasInvoiceSelectionError"
	}
}

type Cell = string | null
type Row = Cell[]
type View = { table: DumpTable; value: (row: Row, column: string) => Cell }

/** Select original records without changing any identity, number, snapshot, status or monetary value. */
export function selectCasInvoiceTables(source: Map<string, DumpTable>): {
	tables: Map<string, DumpTable>
	companyIds: string[]
	issues: CasInvoiceSelectionIssue[]
} {
	const tables = new Map<string, DumpTable>()
	const issues: CasInvoiceSelectionIssue[] = []
	const views = new Map<string, View>()
	function view(name: string, columns: string[], required = false): View | undefined {
		const table = source.get(name)
		if (!table) {
			if (required) throw new CasInvoiceSelectionError("MISSING_SOURCE_TABLE", name)
			return undefined
		}
		for (const column of columns)
			if (!table.columns.includes(column))
				throw new CasInvoiceSelectionError("MISSING_SOURCE_COLUMN", name, column)
		if (table.rows.some(row => row.length !== table.columns.length))
			throw new CasInvoiceSelectionError("INVALID_SOURCE_ROW", name)
		let result = views.get(name)
		if (!result) {
			const indexes = new Map(table.columns.map((column, index) => [column, index]))
			result = {
				table,
				value: (row, column) => {
					const index = indexes.get(column)
					if (index === undefined)
						throw new CasInvoiceSelectionError("MISSING_SOURCE_COLUMN", name, column)
					return row[index] ?? null
				},
			}
			views.set(name, result)
		}
		return result
	}
	function select(name: string, columns: string[], keep: (row: Row, v: View) => boolean) {
		const v = view(name, columns)
		if (!v) return undefined
		const selected = {
			columns: [...v.table.columns],
			rows: v.table.rows.filter(row => keep(row, v)),
		}
		tables.set(name, selected)
		return { ...v, table: selected }
	}
	function values(v: View | undefined, column: string) {
		return new Set(
			(v?.table.rows ?? [])
				.map(row => v!.value(row, column))
				.filter((value): value is string => value !== null)
		)
	}
	function ids(v: View | undefined) {
		return values(v, "id")
	}
	function selected(name: string, requiredColumns: string[] = []) {
		const table = tables.get(name)
		if (!table) return undefined
		const original = view(name, requiredColumns)!
		return { ...original, table }
	}
	const invoices = view(
		"sales_invoice",
		["id", "company_id", "branch_id", "status", "canonical_journal_entry_id"],
		true
	)!
	const companyIds = [...values(invoices, "company_id")].sort()
	if (invoices.table.rows.some(row => !invoices.value(row, "company_id")))
		throw new CasInvoiceSelectionError("INVOICE_COMPANY_REQUIRED", "sales_invoice")
	const companies = new Set(companyIds)
	const invoiceIds = ids(invoices)
	if (invoiceIds.size !== invoices.table.rows.length)
		throw new CasInvoiceSelectionError("DUPLICATE_INVOICE_ID", "sales_invoice")
	const companyRows = view("companies", ["id"], true)!
	const availableCompanies = ids(companyRows)
	if (companyIds.some(id => !availableCompanies.has(id)))
		throw new CasInvoiceSelectionError("INVOICE_COMPANY_MISSING", "companies")
	const invoiceById = new Map(invoices.table.rows.map(row => [invoices.value(row, "id")!, row]))
	tables.set("sales_invoice", {
		columns: [...invoices.table.columns],
		rows: [...invoices.table.rows],
	})
	select("companies", ["id"], (row, v) => companies.has(v.value(row, "id")!))
	for (const name of [
		"branches",
		"chart_of_accounts",
		"tax_configurations",
		"discount_configurations",
		"products_services",
		"customers",
		"document_series",
		"branch_document_series",
		"receipt_templates",
		"setup_checklist",
		"company_onboarding_progress",
		"gl_periods",
	])
		select(name, ["company_id"], (row, v) => companies.has(v.value(row, "company_id")!))
	// Root transforms these into suspended archival identities; no credentials are selected.
	select("users", ["id"], () => true)
	for (const name of [
		"sales_invoice_line",
		"sales_payments",
		"sales_discounts",
		"sales_returns",
		"refund_transactions",
		"void_transactions",
		"invoice_delivery_events",
	])
		select(name, ["sales_invoice_id"], (row, v) =>
			invoiceIds.has(v.value(row, "sales_invoice_id")!)
		)
	select("adjustment_documents", ["original_sales_invoice_id"], (row, v) =>
		invoiceIds.has(v.value(row, "original_sales_invoice_id")!)
	)
	// An ID is not sufficient provenance: every linked directory row must belong to the seller.
	for (const [name, column, ownerTable] of [
		["branches", "branch_id", "sales_invoice"],
		["customers", "customer_id", "sales_invoice"],
		["products_services", "product_service_id", "sales_invoice_line"],
		["tax_configurations", "tax_config_id", "sales_invoice_line"],
	] as const) {
		const owners = selected(ownerTable)
		if (!owners?.table.columns.includes(column)) continue
		const dependencies = view(name, ["id", "company_id"])
		const byId = new Map(
			(dependencies?.table.rows ?? []).map(row => [dependencies!.value(row, "id"), row])
		)
		for (const row of owners.table.rows) {
			const id = owners.value(row, column)
			if (id === null) continue
			const linked = byId.get(id)
			if (!linked) throw new CasInvoiceSelectionError("INVOICE_DEPENDENCY_MISSING", name)
			const invoice =
				ownerTable === "sales_invoice"
					? row
					: invoiceById.get(owners.value(row, "sales_invoice_id")!)!
			if (dependencies!.value(linked, "company_id") !== invoices.value(invoice, "company_id"))
				throw new CasInvoiceSelectionError("INVOICE_DEPENDENCY_COMPANY_MISMATCH", name)
		}
	}
	const invoiceLines = selected("sales_invoice_line")
	const filingTaxTypes = invoiceLines?.table.columns.includes("filing_tax_type_id")
		? values(invoiceLines, "filing_tax_type_id")
		: new Set<string>()
	select("tax_types", ["id"], (row, v) => filingTaxTypes.has(v.value(row, "id")!))
	const documents = select("transaction_documents", ["id", "invoice_id", "company_id"], (row, v) =>
		invoiceIds.has(v.value(row, "invoice_id")!)
	)
	if (documents)
		for (const row of documents.table.rows) {
			const invoice = invoiceById.get(documents.value(row, "invoice_id")!)!
			if (documents.value(row, "company_id") !== invoices.value(invoice, "company_id"))
				throw new CasInvoiceSelectionError("DOCUMENT_COMPANY_MISMATCH", "transaction_documents")
		}
	const documentIds = ids(documents)
	select("transaction_document_repairs", ["document_id"], (row, v) =>
		documentIds.has(v.value(row, "document_id")!)
	)

	const journalIds = new Set<string>()
	const journalCompanies = new Map<string, Set<string>>()
	for (const [name, columns] of [
		["sales_invoice", ["canonical_journal_entry_id"]],
		["sales_payments", ["canonical_journal_entry_id", "reversal_journal_entry_id"]],
		["sales_discounts", ["canonical_journal_entry_id"]],
		["sales_returns", ["original_journal_entry_id", "reversal_journal_entry_id"]],
		["refund_transactions", ["reversal_journal_entry_id"]],
		["void_transactions", ["original_journal_entry_id", "reversal_journal_entry_id"]],
		["adjustment_documents", ["canonical_journal_entry_id"]],
	] as const) {
		const v = selected(name, [...columns])
		for (const row of v?.table.rows ?? []) {
			const invoice =
				name === "sales_invoice"
					? row
					: invoiceById.get(
							v!.value(
								row,
								name === "adjustment_documents" ? "original_sales_invoice_id" : "sales_invoice_id"
							)!
						)!
			const companyId = invoices.value(invoice, "company_id")!
			for (const column of columns) {
				const id = v!.value(row, column)
				if (id === null) continue
				journalIds.add(id)
				const owners = journalCompanies.get(id) ?? new Set<string>()
				owners.add(companyId)
				journalCompanies.set(id, owners)
			}
		}
	}
	const entries = view("gl_journal_entries", [
		"id",
		"company_id",
		"reversed_entry_id",
		"currency_code",
	])
	const entryById = new Map(
		(entries?.table.rows ?? []).map(row => [entries!.value(row, "id")!, row])
	)
	const queue = [...journalIds]
	for (let index = 0; index < queue.length; index++) {
		const row = entryById.get(queue[index]!)
		if (!row) continue
		const companyId = entries!.value(row, "company_id")!
		if (
			!companies.has(companyId) ||
			[...(journalCompanies.get(queue[index]!) ?? [])].some(owner => owner !== companyId)
		)
			throw new CasInvoiceSelectionError("JOURNAL_COMPANY_MISMATCH", "gl_journal_entries")
		const original = entries!.value(row, "reversed_entry_id")
		if (original !== null) {
			const originalOwners = journalCompanies.get(original) ?? new Set<string>()
			originalOwners.add(companyId)
			journalCompanies.set(original, originalOwners)
			if (!journalIds.has(original)) {
				journalIds.add(original)
				queue.push(original)
			} else {
				const originalRow = entryById.get(original)
				if (originalRow && entries!.value(originalRow, "company_id") !== companyId)
					throw new CasInvoiceSelectionError("JOURNAL_COMPANY_MISMATCH", "gl_journal_entries")
			}
		}
	}
	const missingJournals = [...journalIds].filter(id => !entryById.has(id))
	if (missingJournals.length)
		issues.push({ code: "REFERENCED_CANONICAL_JOURNAL_MISSING", count: missingJournals.length })
	const selectedEntries = select("gl_journal_entries", ["id"], (row, v) =>
		journalIds.has(v.value(row, "id")!)
	)
	const glLines = select("gl_journal_entry_lines", ["entry_id", "account_id"], (row, v) =>
		journalIds.has(v.value(row, "entry_id")!)
	)
	const batches = select("journal_batches", ["id", "journal_entry_id"], (row, v) =>
		journalIds.has(v.value(row, "journal_entry_id")!)
	)
	const batchIds = ids(batches)
	const batchLines = select("journal_batch_lines", ["batch_id", "account_id"], (row, v) =>
		batchIds.has(v.value(row, "batch_id")!)
	)
	select("journal_batch_audit_events", ["batch_id"], (row, v) =>
		batchIds.has(v.value(row, "batch_id")!)
	)
	select("looseleaf_source_documents", ["canonical_journal_entry_id"], (row, v) =>
		journalIds.has(v.value(row, "canonical_journal_entry_id")!)
	)
	const accountIds = new Set([
		...values(glLines, "account_id"),
		...values(batchLines, "account_id"),
	])
	select("finance_chart_accounts", ["id"], (row, v) => accountIds.has(v.value(row, "id")!))
	const currencies = values(selectedEntries, "currency_code")
	select("gl_currencies", ["currency_code"], (row, v) =>
		currencies.has(v.value(row, "currency_code")!)
	)

	const terminalIds = new Set<string>(),
		readingIds = new Set<string>()
	for (const name of [
		"sales_invoice",
		"document_series",
		"adjustment_documents",
		"gl_journal_entries",
	]) {
		const v = tables.get(name)
		if (v?.columns.includes("terminal_id"))
			for (const id of values(selected(name, ["terminal_id"]), "terminal_id")) terminalIds.add(id)
	}
	if (invoices.table.columns.includes("z_reading_id"))
		for (const id of values(invoices, "z_reading_id")) readingIds.add(id)
	const readings = select("z_readings", ["id", "terminal_id"], (row, v) =>
		readingIds.has(v.value(row, "id")!)
	)
	for (const id of values(readings, "terminal_id")) terminalIds.add(id)
	select("pos_terminals", ["id"], (row, v) => terminalIds.has(v.value(row, "id")!))
	select("receipt_sequences", ["terminal_id"], (row, v) =>
		terminalIds.has(v.value(row, "terminal_id")!)
	)

	const nullBranch = invoices.table.rows.filter(row => invoices.value(row, "branch_id") === null)
	if (nullBranch.length)
		issues.push({
			code: "INVOICE_BRANCH_UNASSIGNED",
			count: nullBranch.length,
			invoiceIds: nullBranch.map(row => Number(invoices.value(row, "id"))),
		})
	const legacy = invoices.table.rows.filter(
		row =>
			!["draft", "voided", "cancelled"].includes(invoices.value(row, "status") ?? "") &&
			invoices.value(row, "canonical_journal_entry_id") === null
	)
	if (legacy.length)
		issues.push({
			code: "LEGACY_INVOICE_WITHOUT_CANONICAL_JOURNAL",
			count: legacy.length,
			invoiceIds: legacy.map(row => Number(invoices.value(row, "id"))),
		})
	return { tables, companyIds, issues }
}
