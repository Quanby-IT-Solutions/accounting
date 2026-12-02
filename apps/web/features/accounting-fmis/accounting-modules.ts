import type { AppCapability } from "@repo/contracts"

export type AccountingModuleCategory =
	"Setup" | "Optional" | "Sales" | "Books of Accounts" | "Reports" | "Audit and Compliance"

export type AccountingFieldType = "text" | "textarea" | "select" | "date" | "number"
export type AccountingColumnFormat = "text" | "currency" | "number" | "status"

export type AccountingModuleRecord = {
	id: string
	referenceNo: string
	status: string
	notes?: string
	[key: string]: string | undefined
}

export type AccountingModuleField = {
	key: string
	label: string
	type?: AccountingFieldType
	required?: boolean
	options?: readonly string[]
	placeholder?: string
	defaultValue?: string
}

export type AccountingModuleColumn = {
	key: string
	label: string
	subKey?: string
	format?: AccountingColumnFormat
}

export type AccountingModuleStatusTab = {
	value: string
	label: string
	matches: readonly string[]
}

export type AccountingModuleMetric = {
	label: string
	kind: "count" | "status" | "sum"
	field?: string
	statuses?: readonly string[]
	format?: "number" | "currency"
}

export type AccountingModulePreviewSection = {
	title: string
	fields: readonly string[]
}

export type AccountingModuleLink = {
	label: string
	href: string
	note?: string
}

export type AccountingModuleDefinition = {
	slug: string
	title: string
	shortTitle: string
	prefix: string
	formVariant?: "generic" | "salesInvoice"
	category: AccountingModuleCategory
	description: string
	coverage: "new" | "hybrid" | "linked"
	capabilities: string[]
	accessCapability: AppCapability
	linkedPages: AccountingModuleLink[]
	columns: AccountingModuleColumn[]
	formFields: AccountingModuleField[]
	statusTabs: AccountingModuleStatusTab[]
	statusOptions: readonly string[]
	metrics: AccountingModuleMetric[]
	previewSections: AccountingModulePreviewSection[]
}

/** Public display metadata only. Form schemas stay in server-only modules. */
export type AccountingModuleSummary = Pick<
	AccountingModuleDefinition,
	| "slug"
	| "title"
	| "shortTitle"
	| "prefix"
	| "category"
	| "description"
	| "capabilities"
	| "accessCapability"
	| "linkedPages"
>

export const ACCOUNTING_MODULES: AccountingModuleSummary[] = [
	{
		slug: "company-profile",
		title: "Company Profile",
		shortTitle: "Company Profile",
		prefix: "CP",
		category: "Setup",
		description:
			"Maintain taxpayer identity, COR tax and business details, invoice issuing scope, and registered contact information.",
		accessCapability: "setup.company_profile",
		capabilities: ["Taxpayer profile", "BIR registration data", "Registered contact information"],
		linkedPages: [],
	},
	{
		slug: "chart-of-accounts",
		title: "Chart of Accounts",
		shortTitle: "Chart of Accounts",
		prefix: "COA",
		category: "Setup",
		description:
			"Maintain Philippine accounting accounts used by POS posting rules, VAT output, receivables, sales, discounts, and refunds.",
		accessCapability: "setup.chart_of_accounts",
		capabilities: ["Account code control", "Normal balance", "Posting account flags"],
		linkedPages: [],
	},
	{
		slug: "tax-configuration",
		title: "Tax Configuration",
		shortTitle: "Tax Configuration",
		prefix: "TAX",
		category: "Setup",
		description:
			"Configure VATable, VAT-exempt, zero-rated, and non-VAT rules including Output VAT account mapping and effective dates.",
		accessCapability: "setup.tax_configuration",
		capabilities: ["VAT setup", "Tax effective dates", "Output VAT mapping"],
		linkedPages: [],
	},
	{
		slug: "branch-setup",
		title: "Branch Setup",
		shortTitle: "Branch Setup",
		prefix: "BR",
		category: "Optional",
		description:
			"Maintain branch code, address, RDO code, Permit to Use details, and head-office/branch status.",
		accessCapability: "setup.branch_setup",
		capabilities: ["Branch code", "RDO details", "Permit to Use reference"],
		linkedPages: [],
	},
	{
		slug: "pos-terminals",
		title: "POS Terminals",
		shortTitle: "POS Terminals",
		prefix: "POS",
		category: "Optional",
		description:
			"Register POS machines, machine identification numbers, serial numbers, software version, PTU details, and online/offline status.",
		accessCapability: "setup.pos_terminals",
		capabilities: ["MIN registry", "Online/offline indicator", "Receipt sequence assignment"],
		linkedPages: [],
	},
	{
		slug: "opening-trial-balance",
		title: "Opening Trial Balance",
		shortTitle: "Opening Trial Balance",
		prefix: "OTB",
		category: "Setup",
		description:
			"Enter beginning debit and credit balances for chart-of-account accounts before sales activity starts.",
		accessCapability: "accounting.trial_balance",
		capabilities: ["Opening debit setup", "Opening credit setup", "Balance validation"],
		linkedPages: [
			{
				label: "Chart of Accounts",
				href: "/accounting/chart-of-accounts",
				note: "Opening balances are entered against active accounts.",
			},
			{
				label: "Trial Balance",
				href: "/accounting/trial-balance",
				note: "Period trial balance is generated after journal and ledger postings.",
			},
		],
	},
	{
		slug: "products-services",
		title: "Products and Services",
		shortTitle: "Products and Services",
		prefix: "PS",
		category: "Optional",
		description:
			"Maintain SKU, barcode, product/service type, pricing, tax rule, and sales account mappings.",
		accessCapability: "setup.products_services",
		capabilities: ["SKU and barcode", "Tax rule", "Sales account mapping"],
		linkedPages: [{ label: "Inventory Listing", href: "/accounting/inventory-listing" }],
	},
	{
		slug: "customers",
		title: "Customers",
		shortTitle: "Customers",
		prefix: "CUS",
		category: "Optional",
		description:
			"Maintain customer records for named invoices, credit sales, receivables, and BIR-facing details.",
		accessCapability: "setup.customers",
		capabilities: ["Customer number", "TIN and address", "Credit sale support"],
		linkedPages: [],
	},
	{
		slug: "user-management",
		title: "User Management",
		shortTitle: "User Management",
		prefix: "USR",
		category: "Setup",
		description:
			"Create user accounts, manage account status, and assign per-user page access with restricted-route redirects.",
		accessCapability: "setup.users_roles",
		capabilities: ["Account management", "Per-user page access", "Restricted-route redirect"],
		linkedPages: [],
	},
	{
		slug: "users-roles",
		title: "Users and Roles",
		shortTitle: "Users and Roles",
		prefix: "UAM",
		category: "Optional",
		description:
			"Manage Quanby E-Invoicing users under one Super Administrator role with full POS, accounting, reporting, and compliance access.",
		accessCapability: "setup.users_roles",
		capabilities: ["Role-based access", "Branch assignment", "Security controls"],
		linkedPages: [],
	},
	{
		slug: "receipt-template",
		title: "Invoice Template",
		shortTitle: "Invoice Template",
		prefix: "RT",
		category: "Setup",
		description:
			"Customize the sales invoice document used by previews, downloads, and PDF exports.",
		accessCapability: "sales.invoice_receipt",
		capabilities: ["Invoice layout", "Export template", "Sales invoice preview"],
		linkedPages: [
			{
				label: "Sales Invoice",
				href: "/accounting/sales-invoice",
				note: "Invoice template changes reflect in sale previews and exports.",
			},
		],
	},
	{
		slug: "sales-invoice",
		title: "Sales Invoice",
		shortTitle: "Sales Invoice",
		prefix: "SI",
		category: "Sales",
		description:
			"Create primary sales invoice drafts, post one compliant invoice number, and review invoice-first transaction details.",
		accessCapability: "sales.invoice_receipt",
		capabilities: ["Primary invoice numbering", "Draft posting", "Invoice preview"],
		linkedPages: [],
	},
	{
		slug: "accounts-payable",
		title: "Purchase Invoice",
		shortTitle: "Purchase Invoice",
		prefix: "PI",
		category: "Sales",
		description: "Record supplier purchases and their cash disbursement as paid transactions.",
		accessCapability: "module.accounting.accounts-payable",
		capabilities: ["Supplier invoices", "Cash disbursement", "Paid purchase capture"],
		linkedPages: [],
	},
	{
		slug: "purchase-orders",
		title: "Purchase Orders",
		shortTitle: "Purchase Orders",
		prefix: "PO",
		category: "Sales",
		description: "Record unpaid supplier purchases, then settle them manually from Payments.",
		accessCapability: "module.accounting.accounts-payable",
		capabilities: ["Unpaid purchases", "Supplier balances", "Manual settlement"],
		linkedPages: [{ label: "Payments", href: "/accounting/payments" }],
	},
	{
		slug: "discounts",
		title: "Discounts",
		shortTitle: "Discounts",
		prefix: "DISC",
		category: "Optional",
		description:
			"Apply statutory Senior Citizen and PWD discounts with 20% discount, VAT exemption, and ID capture.",
		accessCapability: "sales.discounts",
		capabilities: ["Discount ID capture", "VAT impact", "Discount reports"],
		linkedPages: [],
	},
	{
		slug: "payments",
		title: "Payments",
		shortTitle: "Payments",
		prefix: "PAY",
		category: "Sales",
		description:
			"Review supplier disbursements and manually settle unpaid purchase orders in full or in part.",
		accessCapability: "sales.payments",
		capabilities: ["Supplier disbursements", "Purchase order settlement", "Partial payments"],
		linkedPages: [],
	},
	{
		slug: "void-transactions",
		title: "Void Transactions",
		shortTitle: "Void Transactions",
		prefix: "VOID",
		category: "Sales",
		description:
			"Void posted sales with approval, reason capture, immutable audit trail, and reversal journal entry.",
		accessCapability: "sales.voids",
		capabilities: ["Approval", "Reason capture", "Journal reversal"],
		linkedPages: [],
	},
	{
		slug: "refund-transactions",
		title: "Refund Transactions",
		shortTitle: "Refund Transactions",
		prefix: "REF",
		category: "Sales",
		description:
			"Process refund documents, refund tender, VAT impact, approval, and accounting entry for sales returns.",
		accessCapability: "sales.refunds",
		capabilities: ["Refund document", "VAT reversal", "Cash/bank credit"],
		linkedPages: [],
	},
	{
		slug: "sales-return",
		title: "Sales Return",
		shortTitle: "Sales Return",
		prefix: "RET",
		category: "Sales",
		description:
			"Document returned goods/services, adjustment reason, approval, and downstream refund or receivable adjustment.",
		accessCapability: "sales.returns",
		capabilities: ["Return document", "Adjustment reason", "Refund handoff"],
		linkedPages: [],
	},
	{
		slug: "x-reading",
		title: "End-of-Shift / X Reading",
		shortTitle: "X Reading",
		prefix: "X",
		category: "Sales",
		description:
			"Generate cashier accountability and end-of-shift report without resetting terminal daily totals.",
		accessCapability: "reading.x_reading",
		capabilities: ["Cashier accountability", "Shift totals", "No reset"],
		linkedPages: [],
	},
	{
		slug: "z-reading",
		title: "End-of-Day / Z Reading",
		shortTitle: "Z Reading",
		prefix: "Z",
		category: "Sales",
		description:
			"Generate end-of-day terminal reset report with receipt range, sales totals, discounts, VAT, voids, refunds, and reset counter.",
		accessCapability: "reading.z_reading",
		capabilities: ["Daily reset", "Receipt range", "Sales summary"],
		linkedPages: [],
	},
	{
		slug: "general-journal",
		title: "General Journal",
		shortTitle: "General Journal",
		prefix: "GJ",
		category: "Books of Accounts",
		description: "Create balanced manual General Journal entries and review their posting status.",
		accessCapability: "accounting.general_journal",
		capabilities: ["Journal register", "Source trace", "Balanced entries"],
		linkedPages: [],
	},
	{
		slug: "general-ledger",
		title: "General Ledger",
		shortTitle: "General Ledger",
		prefix: "GL",
		category: "Books of Accounts",
		description:
			"Post journal lines into account ledgers and subsidiary ledgers for financial statement preparation.",
		accessCapability: "accounting.general_ledger",
		capabilities: ["Ledger postings", "Subsidiary detail", "Running balances"],
		linkedPages: [],
	},
	{
		slug: "trial-balance",
		title: "Trial Balance",
		shortTitle: "Trial Balance",
		prefix: "TB",
		category: "Books of Accounts",
		description:
			"Generate period trial balance from ledger postings and validate total debits equal total credits.",
		accessCapability: "accounting.trial_balance",
		capabilities: ["Debit/credit proof", "Period filters", "Export"],
		linkedPages: [],
	},
	{
		slug: "adjustment-series",
		title: "Adjustment Series",
		shortTitle: "Adjustment Series",
		prefix: "SN",
		category: "Setup",
		description:
			"Set the BIR serial ranges for void adjustments, credit memos, debit memos, refunds, and offline sync adjustments. These series are separate from invoice numbers.",
		accessCapability: "sales.invoice_receipt",
		capabilities: ["Start and end range", "Separate from invoices", "Per adjustment type"],
		linkedPages: [{ label: "Summary of Adjustments", href: "/accounting/adjustment-summary" }],
	},
	{
		slug: "financial-statements",
		title: "Financial Statements",
		shortTitle: "Financial Statements",
		prefix: "FS",
		category: "Reports",
		description:
			"Generate Income Statement, Balance Sheet, Cash Flow Statement, and Statement of Changes in Equity from ledger data.",
		accessCapability: "accounting.financial_statements",
		capabilities: ["Income Statement", "Balance Sheet", "Cash Flow", "Equity statement"],
		linkedPages: [],
	},
	{
		slug: "adjustment-summary",
		title: "Summary of Adjustments",
		shortTitle: "Summary of Adjustments",
		prefix: "ADJ",
		category: "Reports",
		description:
			"Summarize issued void, credit memo, debit memo, refund, and offline sync adjustments with the invoice each one adjusts.",
		accessCapability: "reports.bir",
		capabilities: ["Date and type filters", "Invoice reference", "PDF and CSV"],
		linkedPages: [{ label: "Adjustment Series", href: "/accounting/adjustment-series" }],
	},
	{
		slug: "task-manager",
		title: "Task Manager",
		shortTitle: "Task Manager",
		prefix: "TSK",
		category: "Audit and Compliance",
		description:
			"Create, assign, template, and track workflow tasks linked to accounting modules, source records, and audit activity.",
		accessCapability: "module.accounting.workflow-task-management",
		capabilities: ["Task assignment", "Workflow templates", "Source record links"],
		linkedPages: [
			{ label: "Audit Trail", href: "/accounting/audit-trail" },
			{ label: "BI Analytics", href: "/accounting/bi-analytics" },
		],
	},
	{
		slug: "audit-trail",
		title: "Audit Trail",
		shortTitle: "Audit Trail",
		prefix: "AUD",
		category: "Audit and Compliance",
		description:
			"Capture date/time stamp, user ID/name, activity performed, affected module/entity, old values, new values, IP address, and terminal.",
		accessCapability: "audit.trail",
		capabilities: ["Immutable event log", "Value before/after", "User and terminal trace"],
		linkedPages: [],
	},
	{
		slug: "backup-disaster-recovery",
		title: "Backup and Disaster Recovery",
		shortTitle: "Backup and DR",
		prefix: "BDR",
		category: "Audit and Compliance",
		description:
			"Manage backup jobs, restore tests, recovery objectives, disaster recovery procedures, and compliance evidence.",
		accessCapability: "compliance.backup_dr",
		capabilities: ["Backup procedure", "Restore test", "DR evidence"],
		linkedPages: [],
	},
]

export function getAccountingCategorySlug(category: AccountingModuleCategory) {
	return category
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
}

export function getAccountingCategoryBySlug(slug: string | null | undefined) {
	if (!slug) return null
	return (
		(
			[
				"Setup",
				"Optional",
				"Sales",
				"Books of Accounts",
				"Reports",
				"Audit and Compliance",
			] as const
		).find(category => getAccountingCategorySlug(category) === slug) ?? null
	)
}

export function getAccountingModulesByCategory() {
	const hiddenModuleSlugs = new Set(["branch-setup", "users-roles"])
	const categories: Record<AccountingModuleCategory, AccountingModuleSummary[]> = {
		"Setup": [],
		"Optional": [],
		"Sales": [],
		"Books of Accounts": [],
		"Reports": [],
		"Audit and Compliance": [],
	}

	for (const accountingModule of ACCOUNTING_MODULES) {
		if (hiddenModuleSlugs.has(accountingModule.slug)) continue
		categories[accountingModule.category].push(accountingModule)
	}

	return Object.entries(categories) as Array<[AccountingModuleCategory, AccountingModuleSummary[]]>
}
