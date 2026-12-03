import type { DumpTable } from "./pg-dump-copy.js"

export type CasInvoiceForeignKey = {
	table: string
	columns: string[]
	referencedTable: string
	referencedColumns: string[]
}
export type CasInvoiceTransformOptions = {
	foreignKeys: CasInvoiceForeignKey[]
	financeAccounts: {
		id: number | string
		account_code: string
		title: string
		classification: string | null
		normal_balance: string | null
	}[]
	platformCompanyId: string
	serialOffset?: number
}
export class CasInvoiceTransformError extends Error {
	constructor(
		public readonly code: string,
		public readonly table?: string,
		public readonly column?: string
	) {
		super(`${code}${table ? `: ${table}${column ? `.${column}` : ""}` : ""}`)
		this.name = "CasInvoiceTransformError"
	}
}

const SETUP_IDS = new Set([
	"branches",
	"chart_of_accounts",
	"tax_configurations",
	"discount_configurations",
	"products_services",
	"customers",
	"pos_terminals",
	"document_series",
	"receipt_templates",
	"setup_checklist",
	"gl_periods",
	"branch_document_series",
])
const FORBIDDEN = new Set([
	"accounts",
	"sessions",
	"password_history",
	"verifications",
	"two_factors",
	"eis_submissions",
	"eis_submission_attempts",
])
type Row = (string | null)[]
type View = {
	table: DumpTable
	get: (row: Row, column: string) => string | null
	set: (row: Row, column: string, value: string | null) => void
}
type Issue = {
	journalId: string
	code: string
	table?: string
	recordId?: string
	invoiceId?: string
}

/** Change only import identities and evidenced branch metadata; never recompute or repost a sale. */
export function transformCasInvoiceTables(
	source: Map<string, DumpTable>,
	options: CasInvoiceTransformOptions
) {
	for (const name of source.keys())
		if (FORBIDDEN.has(name)) throw new CasInvoiceTransformError("FORBIDDEN_IMPORT_TABLE", name)
	const offset = options.serialOffset ?? 1_000_000_000
	if (!Number.isSafeInteger(offset) || offset < 1 || offset > 2_147_483_647)
		throw new CasInvoiceTransformError("UNSAFE_MAPPED_ID")
	const tables = new Map<string, DumpTable>(
		[...source].map(([name, table]) => {
			if (
				new Set(table.columns).size !== table.columns.length ||
				table.rows.some(row => row.length !== table.columns.length)
			)
				throw new CasInvoiceTransformError("INVALID_SOURCE_TABLE", name)
			const copy: DumpTable = { columns: [...table.columns], rows: table.rows.map(row => [...row]) }
			return [name, copy] as const
		})
	)
	const views = new Map<string, View>()
	function view(name: string): View | undefined {
		const table = tables.get(name)
		if (!table) return undefined
		let result = views.get(name)
		if (!result) {
			const indexes = new Map(table.columns.map((column, i) => [column, i]))
			result = {
				table,
				get: (row, column) => {
					const index = indexes.get(column)
					return index === undefined ? null : (row[index] ?? null)
				},
				set: (row, column, value) => {
					let index = indexes.get(column)
					if (index === undefined) {
						index = table.columns.length
						table.columns.push(column)
						indexes.set(column, index)
						for (const existing of table.rows) existing.push(null)
					}
					row[index] = value
				},
			}
			views.set(name, result)
		}
		return result
	}
	function mappedId(id: string | null, name: string) {
		if (!id || !/^[1-9]\d*$/.test(id))
			throw new CasInvoiceTransformError("UNSAFE_MAPPED_ID", name, "id")
		const result = BigInt(id) + BigInt(offset)
		if (result > 2_147_483_647n) throw new CasInvoiceTransformError("UNSAFE_MAPPED_ID", name, "id")
		return String(result)
	}
	const idMaps: Record<string, Record<string, string>> = {}
	for (const name of SETUP_IDS) {
		const v = view(name)
		if (!v) continue
		const map: Record<string, string> = {}
		for (const row of v.table.rows) {
			const id = v.get(row, "id")
			const next = mappedId(id, name)
			if (Object.hasOwn(map, id!)) throw new CasInvoiceTransformError("DUPLICATE_SOURCE_ID", name)
			map[id!] = next
			v.set(row, "id", next)
		}
		idMaps[name] = map
	}
	const changes = {
		financeReused: [] as {
			sourceId: string
			targetId: string
			code: string
			sourceTitle: string | null
			targetTitle: string
		}[],
		financeAliases: [] as {
			sourceId: string
			targetId: string
			sourceCode: string
			targetCode: string
			sourceClassification: string | null
			sourceNormalBalance: string | null
		}[],
		financeCompanyAliases: [] as {
			companyId: string
			accountId: string
			accountCode: string
			financeSourceId: string
			financeTargetId: string
			generated: boolean
		}[],
		companyOwnership: [] as {
			companyId: string
			originalManagerId: string | null
			originalWorkspaceType: string | null
			originalSoftwareName: string | null
			originalSoftwareVersion: string | null
		}[],
		archivalUsers: [] as {
			userId: string
			clearedCompanyId: string | null
			clearedBranchId: string | null
		}[],
		paymentCompanies: [] as { paymentId: string; companyId: string }[],
		documentNumberKeys: [] as {
			invoiceId: string
			originalKey: string | null
			targetKey: string | null
		}[],
		journalBranchBackfills: [] as {
			journalId: string
			companyId: string
			branchId: string
			invoiceIds: string[]
		}[],
		journalBranchIssues: [] as Issue[],
		relatedBranchBackfills: [] as {
			table: string
			id: string
			journalId: string
			branchId: string
		}[],
	}
	const finance = view("finance_chart_accounts")
	if (finance) {
		const normalize = (value: string | null) => {
			const normalized =
				value
					?.trim()
					.toLowerCase()
					.replace(/[\s_-]+/g, "") ?? null
			return normalized === "revenue" ? "income" : normalized
		}
		const existing = new Map(
			options.financeAccounts.map(account => [account.account_code, account])
		)
		if (existing.size !== options.financeAccounts.length)
			throw new CasInvoiceTransformError("DUPLICATE_FINANCE_CODE")
		const map: Record<string, string> = {},
			imported: Row[] = [],
			codes = new Set<string>()
		for (const row of finance.table.rows) {
			const id = finance.get(row, "id"),
				code = finance.get(row, "account_code")
			if (!id || !code || Object.hasOwn(map, id))
				throw new CasInvoiceTransformError("INVALID_FINANCE_ACCOUNT", "finance_chart_accounts")
			const current = existing.get(code)
			if (
				current &&
				normalize(current.classification) === normalize(finance.get(row, "classification")) &&
				normalize(current.normal_balance) === normalize(finance.get(row, "normal_balance"))
			) {
				const targetId = String(current.id)
				if (!/^[1-9]\d*$/.test(targetId))
					throw new CasInvoiceTransformError("INVALID_TARGET_FINANCE_ID")
				map[id] = targetId
				changes.financeReused.push({
					sourceId: id,
					targetId,
					code,
					sourceTitle: finance.get(row, "title"),
					targetTitle: current.title,
				})
				continue
			}
			const next = mappedId(id, "finance_chart_accounts"),
				targetCode = current ? `CAS-${code}` : code
			if (codes.has(targetCode)) throw new CasInvoiceTransformError("DUPLICATE_FINANCE_ALIAS")
			codes.add(targetCode)
			map[id] = next
			if (current)
				changes.financeAliases.push({
					sourceId: id,
					targetId: next,
					sourceCode: code,
					targetCode,
					sourceClassification: finance.get(row, "classification"),
					sourceNormalBalance: finance.get(row, "normal_balance"),
				})
			finance.set(row, "id", next)
			finance.set(row, "account_code", targetCode)
			imported.push(row)
		}
		finance.table.rows = imported
		idMaps.finance_chart_accounts = map
	}
	const companies = view("companies"),
		companyIds = new Set((companies?.table.rows ?? []).map(row => companies!.get(row, "id")))
	if (companyIds.has(options.platformCompanyId))
		throw new CasInvoiceTransformError("IMPORTED_COMPANY_IS_PLATFORM")
	if (companies)
		for (const row of companies.table.rows) {
			const id = companies.get(row, "id")!
			changes.companyOwnership.push({
				companyId: id,
				originalManagerId: companies.get(row, "managing_firm_company_id"),
				originalWorkspaceType: companies.get(row, "workspace_type"),
				originalSoftwareName: companies.get(row, "software_name"),
				originalSoftwareVersion: companies.get(row, "software_version"),
			})
			for (const [key, value] of Object.entries({
				managing_firm_company_id: options.platformCompanyId,
				workspace_type: "business",
				software_name: "Quanby E-Invoicing",
				software_version: "1.0.0",
			}))
				companies.set(row, key, value)
		}
	const users = view("users")
	if (users)
		for (const row of users.table.rows) {
			const companyId = users.get(row, "company_id"),
				branchId = users.get(row, "branch_id")
			const clearCompany = companyId !== null && !companyIds.has(companyId)
			const clearBranch =
				branchId !== null && (clearCompany || !Object.hasOwn(idMaps.branches ?? {}, branchId))
			changes.archivalUsers.push({
				userId: users.get(row, "id")!,
				clearedCompanyId: clearCompany ? companyId : null,
				clearedBranchId: clearBranch ? branchId : null,
			})
			users.set(row, "password", "")
			users.set(row, "is_suspended", "t")
			if (clearCompany) users.set(row, "company_id", null)
			if (clearBranch) users.set(row, "branch_id", null)
		}
	const remapped = new Set<string>()
	function remap(name: string, column: string, referenced: string) {
		const v = view(name),
			map = idMaps[referenced]
		if (!v || !map || !v.table.columns.includes(column)) return
		const key = `${name}.${column}`
		if (remapped.has(key)) return
		for (const row of v.table.rows) {
			const value = v.get(row, column)
			if (value === null) continue
			if (!Object.hasOwn(map, value))
				throw new CasInvoiceTransformError("UNMAPPED_FOREIGN_KEY", name, column)
			v.set(row, column, map[value]!)
		}
		remapped.add(key)
	}
	for (const key of options.foreignKeys) {
		if (key.columns.length !== key.referencedColumns.length)
			throw new CasInvoiceTransformError("INVALID_FOREIGN_KEY_METADATA", key.table)
		key.referencedColumns.forEach((column, i) => {
			if (column === "id") remap(key.table, key.columns[i]!, key.referencedTable)
		})
	}
	remap("users", "branch_id", "branches")
	remap("chart_of_accounts", "parent_account_id", "chart_of_accounts")
	remap("companies", "statutory_discount_account_id", "chart_of_accounts")
	const invoices = view("sales_invoice"),
		invoiceById = new Map((invoices?.table.rows ?? []).map(row => [invoices!.get(row, "id"), row]))
	// Mirror protect_sales_document_number() without changing either printed number.
	// PostgreSQL btrim(text) removes ASCII spaces, not all JavaScript whitespace.
	if (invoices)
		for (const row of invoices.table.rows) {
			const trim = (value: string | null) => value?.replace(/^ +| +$/g, "") ?? null
			const number = trim(invoices.get(row, "invoice_no")) || null
			let key: string | null
			if (invoices.get(row, "record_origin") === "historical" && number === null) key = null
			else {
				const original = trim(number ?? invoices.get(row, "receipt_no"))
				if (original === null)
					throw new CasInvoiceTransformError("INVOICE_NUMBER_MISSING", "sales_invoice")
				const normalized = /^[0-9]+$/.test(original)
					? original.replace(/^0+/, "") || "0"
					: original.toLowerCase()
				const branch = trim(invoices.get(row, "series_branch_code")) || "000"
				const sourceType = invoices.get(row, "document_type") ?? "sales_invoice"
				const type = sourceType === "invoice" ? "sales_invoice" : sourceType
				key = branch === "000" ? normalized : `${branch}:${type}:${normalized}`
			}
			const originalKey = invoices.get(row, "document_number_key")
			if (key !== originalKey) {
				changes.documentNumberKeys.push({
					invoiceId: invoices.get(row, "id")!,
					originalKey,
					targetKey: key,
				})
				invoices.set(row, "document_number_key", key)
			}
		}
	const payments = view("sales_payments")
	if (payments)
		for (const row of payments.table.rows) {
			const invoice = invoiceById.get(payments.get(row, "sales_invoice_id"))
			if (!invoice || !invoices)
				throw new CasInvoiceTransformError("PAYMENT_INVOICE_MISSING", "sales_payments")
			const companyId = invoices.get(invoice, "company_id")!
			if (payments.get(row, "company_id") === null) {
				payments.set(row, "company_id", companyId)
				changes.paymentCompanies.push({ paymentId: payments.get(row, "id")!, companyId })
			} else if (payments.get(row, "company_id") !== companyId)
				throw new CasInvoiceTransformError("PAYMENT_COMPANY_MISMATCH", "sales_payments")
		}
	const journals = view("gl_journal_entries"),
		journalById = new Map((journals?.table.rows ?? []).map(row => [journals!.get(row, "id"), row]))
	const candidates = new Map<string, { branches: Set<string>; invoices: Set<string> }>(),
		blocked = new Set<string>(),
		issueKeys = new Set<string>()
	function issue(value: Issue) {
		const key = JSON.stringify(value)
		if (!issueKeys.has(key)) {
			issueKeys.add(key)
			changes.journalBranchIssues.push(value)
		}
	}
	function candidate(
		journalId: string | null,
		invoiceId: string | null,
		module: string | null,
		recordId: string | null,
		table: string
	) {
		if (!journalId) return
		const journal = journalById.get(journalId),
			invoice = invoiceById.get(invoiceId)
		if (!journal || !journalById || !journals || !invoice || !invoices) {
			issue({
				journalId,
				code: "JOURNAL_OR_INVOICE_MISSING",
				table,
				recordId: recordId ?? undefined,
			})
			blocked.add(journalId)
			return
		}
		if (
			journals.get(journal, "company_id") !== invoices.get(invoice, "company_id") ||
			journals.get(journal, "source_module") !== module ||
			journals.get(journal, "source_document_id") !== recordId
		) {
			issue({
				journalId,
				code: "JOURNAL_SOURCE_IDENTITY_MISMATCH",
				table,
				recordId: recordId ?? undefined,
				invoiceId: invoiceId ?? undefined,
			})
			blocked.add(journalId)
			return
		}
		const branchId = invoices.get(invoice, "branch_id"),
			current = journals.get(journal, "branch_id")
		if (branchId === null) return
		if (current !== null) {
			if (current !== branchId)
				issue({ journalId, code: "EXISTING_JOURNAL_BRANCH_MISMATCH", table, invoiceId: invoiceId! })
			return
		}
		const value = candidates.get(journalId) ?? {
			branches: new Set<string>(),
			invoices: new Set<string>(),
		}
		value.branches.add(branchId)
		value.invoices.add(invoiceId!)
		candidates.set(journalId, value)
	}
	if (invoices)
		for (const row of invoices.table.rows)
			candidate(
				invoices.get(row, "canonical_journal_entry_id"),
				invoices.get(row, "id"),
				"sales-invoice",
				invoices.get(row, "id"),
				"sales_invoice"
			)
	for (const [name, references] of [
		[
			"sales_payments",
			[
				["canonical_journal_entry_id", "payments", false],
				["reversal_journal_entry_id", "payments", false],
			],
		],
		[
			"sales_returns",
			[
				["original_journal_entry_id", "sales-invoice", true],
				["reversal_journal_entry_id", "sales-returns", false],
			],
		],
		["refund_transactions", [["reversal_journal_entry_id", "refund-transactions", false]]],
		[
			"void_transactions",
			[
				["original_journal_entry_id", "sales-invoice", true],
				["reversal_journal_entry_id", "void-transactions", false],
			],
		],
		["sales_discounts", [["canonical_journal_entry_id", "sales-discounts", false]]],
	] as const) {
		const v = view(name)
		if (v)
			for (const row of v.table.rows)
				for (const [column, module, original] of references)
					candidate(
						v.get(row, column),
						v.get(row, "sales_invoice_id"),
						module,
						v.get(row, original ? "sales_invoice_id" : "id"),
						name
					)
	}
	const adjustments = view("adjustment_documents")
	if (adjustments)
		for (const row of adjustments.table.rows)
			candidate(
				adjustments.get(row, "canonical_journal_entry_id"),
				adjustments.get(row, "original_sales_invoice_id"),
				adjustments.get(row, "source_module"),
				adjustments.get(row, "source_record_id"),
				"adjustment_documents"
			)
	if (journals)
		for (const [id, values] of candidates) {
			if (blocked.has(id) || values.branches.size !== 1) {
				if (values.branches.size > 1) issue({ journalId: id, code: "AMBIGUOUS_JOURNAL_BRANCH" })
				continue
			}
			const row = journalById.get(id)!,
				branchId = [...values.branches][0]!
			journals.set(row, "branch_id", branchId)
			changes.journalBranchBackfills.push({
				journalId: id,
				companyId: journals.get(row, "company_id")!,
				branchId,
				invoiceIds: [...values.invoices].sort(),
			})
		}
	for (const name of ["journal_batches", "looseleaf_source_documents"]) {
		const v = view(name)
		if (!v || !journals) continue
		const column = name === "journal_batches" ? "journal_entry_id" : "canonical_journal_entry_id"
		for (const row of v.table.rows) {
			const journalId = v.get(row, column),
				journal = journalById.get(journalId)
			if (
				v.get(row, "branch_id") !== null ||
				!journal ||
				journals.get(journal, "branch_id") === null
			)
				continue
			if (journals.get(journal, "company_id") !== v.get(row, "company_id")) {
				issue({
					journalId: journalId!,
					code: "RELATED_JOURNAL_COMPANY_MISMATCH",
					table: name,
					recordId: v.get(row, "id") ?? undefined,
				})
				continue
			}
			const branchId = journals.get(journal, "branch_id")!
			v.set(row, "branch_id", branchId)
			changes.relatedBranchBackfills.push({
				table: name,
				id: v.get(row, "id")!,
				journalId: journalId!,
				branchId,
			})
		}
	}
	// Existing canonical journal lines drive future voids. Their global account
	// aliases must also be valid posting codes owned by the original client.
	const chart = view("chart_of_accounts"),
		glLines = view("gl_journal_entry_lines")
	const aliasById = new Map(changes.financeAliases.map(alias => [alias.targetId, alias]))
	const needed = new Map<
		string,
		{ companyId: string; alias: (typeof changes.financeAliases)[number] }
	>()
	if (glLines)
		for (const row of glLines.table.rows) {
			const alias = aliasById.get(glLines.get(row, "account_id") ?? "")
			if (!alias) continue
			const journal = journalById.get(glLines.get(row, "entry_id"))
			const companyId = journal && journals ? journals.get(journal, "company_id") : null
			if (!companyId || !companyIds.has(companyId))
				throw new CasInvoiceTransformError("FINANCE_ALIAS_COMPANY_MISSING")
			needed.set(`${companyId}:${alias.targetCode}`, { companyId, alias })
		}
	const orderedCompanies = [...companyIds].filter((id): id is string => id !== null).sort()
	const usedIds = new Set((chart?.table.rows ?? []).map(row => chart!.get(row, "id")))
	const financeById = new Map(
		(finance?.table.rows ?? []).map(row => [finance!.get(row, "id"), row])
	)
	for (const [, { companyId, alias }] of [...needed].sort(([a], [b]) => a.localeCompare(b, "en"))) {
		if (!chart || !finance)
			throw new CasInvoiceTransformError("FINANCE_ALIAS_COA_TEMPLATE_MISSING", "chart_of_accounts")
		const financeRow = financeById.get(alias.targetId)
		const title = financeRow ? finance.get(financeRow, "title") : null
		const classification = alias.sourceClassification
			?.trim()
			.toLowerCase()
			.replace(/[\s_-]+/g, "")
		const types: Record<string, string> = {
			asset: "asset",
			liability: "liability",
			equity: "equity",
			income: "income",
			revenue: "income",
			expense: "expense",
			contraincome: "contra_income",
			contrarevenue: "contra_income",
			contraasset: "contra_asset",
			contraequity: "contra_equity",
		}
		const accountType = types[classification ?? ""],
			normal = alias.sourceNormalBalance?.trim().toLowerCase()
		if (!title || !accountType || !["debit", "credit"].includes(normal ?? ""))
			throw new CasInvoiceTransformError("FINANCE_ALIAS_POSTING_FACTS_REQUIRED")
		const owned = chart.table.rows.filter(row => chart.get(row, "company_id") === companyId)
		const existing = owned.filter(row => chart.get(row, "account_code") === alias.targetCode)
		const active = (row: Row) =>
			["t", "true"].includes(chart.get(row, "is_active") ?? "") &&
			["t", "true"].includes(chart.get(row, "is_posting_account") ?? "") &&
			[null, "active"].includes(chart.get(row, "status"))
		if (existing.length) {
			const row = existing[0]!
			if (
				existing.length !== 1 ||
				!active(row) ||
				chart.get(row, "account_type") !== accountType ||
				chart.get(row, "normal_balance") !== normal
			)
				throw new CasInvoiceTransformError(
					"INCOMPATIBLE_COMPANY_FINANCE_ALIAS",
					"chart_of_accounts"
				)
			changes.financeCompanyAliases.push({
				companyId,
				accountId: chart.get(row, "id")!,
				accountCode: alias.targetCode,
				financeSourceId: alias.sourceId,
				financeTargetId: alias.targetId,
				generated: false,
			})
			continue
		}
		const template = owned
			.filter(
				row =>
					chart.get(row, "account_type") === "income" &&
					chart.get(row, "normal_balance") === "credit" &&
					active(row)
			)
			.sort((a, b) => {
				const left = BigInt(chart.get(a, "id")!),
					right = BigInt(chart.get(b, "id")!)
				return left < right ? -1 : left > right ? 1 : 0
			})[0]
		if (!template)
			throw new CasInvoiceTransformError("FINANCE_ALIAS_COA_TEMPLATE_MISSING", "chart_of_accounts")
		const index = orderedCompanies.indexOf(companyId)
		const next = 1_500_000_000n + BigInt(index) * 1000n + BigInt(alias.sourceId)
		if (index < 0 || next > 2_147_483_647n)
			throw new CasInvoiceTransformError("UNSAFE_ALIAS_COA_ID")
		const id = String(next)
		if (usedIds.has(id))
			throw new CasInvoiceTransformError("ALIAS_COA_ID_COLLISION", "chart_of_accounts")
		const createdAt = financeRow
			? (finance.get(financeRow, "created_at") ?? chart.get(template, "created_at"))
			: chart.get(template, "created_at")
		const updatedAt =
			(financeRow ? finance.get(financeRow, "updated_at") : null) ??
			chart.get(template, "updated_at") ??
			createdAt
		if (!createdAt || !updatedAt)
			throw new CasInvoiceTransformError("FINANCE_ALIAS_TIMESTAMP_MISSING")
		const row = [...template]
		chart.table.rows.push(row)
		for (const [column, value] of Object.entries({
			id,
			company_id: companyId,
			account_code: alias.targetCode,
			account_name: title,
			account_type: accountType,
			normal_balance: normal!,
			parent_account_id: null,
			is_posting_account: "t",
			is_system_required: "f",
			is_active: "t",
			status: "active",
			account_notes: `CAS invoice import: original finance account ${alias.sourceId} (${alias.sourceCode}) retained as ${alias.targetCode} for existing invoice reversals.`,
			created_at: createdAt,
			updated_at: updatedAt,
		}))
			chart.set(row, column, value)
		usedIds.add(id)
		changes.financeCompanyAliases.push({
			companyId,
			accountId: id,
			accountCode: alias.targetCode,
			financeSourceId: alias.sourceId,
			financeTargetId: alias.targetId,
			generated: true,
		})
	}
	return { tables, idMaps, changes }
}
