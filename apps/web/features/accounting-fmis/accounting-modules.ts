import type { AppCapability } from "@repo/contracts"

export type AccountingModuleCategory =
	| "Setup"
	| "Sales"
	| "Books of Accounts"
	| "Reports"
	| "Audit and Compliance"

export type AccountingModuleRecord = {
	id: string
	referenceNo: string
	workItem: string
	owner: string
	period: string
	status: string
	impact: string
	notes: string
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
	category: AccountingModuleCategory
	description: string
	coverage: "new" | "hybrid" | "linked"
	capabilities: string[]
	accessCapability: AppCapability
	linkedPages: AccountingModuleLink[]
	defaultRows: AccountingModuleRecord[]
}

function makeRows(rows: Array<Omit<AccountingModuleRecord, "id">>): AccountingModuleRecord[] {
	return rows.map((row, index) => ({
		id: `${row.referenceNo}-${index + 1}`,
		...row,
	}))
}

function moduleRow(
	prefix: string,
	workItem: string,
	owner: string,
	status: string,
	notes: string
): AccountingModuleRecord[] {
	return makeRows([
		{
			referenceNo: `${prefix}-2026-0001`,
			workItem,
			owner,
			period: "Current Period",
			status,
			impact: "BIR POS + Accounting",
			notes,
		},
	])
}

export const ACCOUNTING_MODULES: AccountingModuleDefinition[] = [
	{
		slug: "company-profile",
		title: "Company Profile",
		shortTitle: "Company Profile",
		prefix: "CP",
		category: "Setup",
		description:
			"Maintain taxpayer identity, TIN, registered address, BIR registration details, software name, and visible version number.",
		coverage: "new",
		accessCapability: "setup.company_profile",
		capabilities: ["Taxpayer profile", "BIR registration data", "Software name/version"],
		linkedPages: [],
		defaultRows: moduleRow("CP", "Complete Quanby taxpayer profile", "Business Owner", "Open", "Required before receipt sequencing and reports can be activated."),
	},
	{
		slug: "chart-of-accounts",
		title: "Chart of Accounts",
		shortTitle: "Chart of Accounts",
		prefix: "COA",
		category: "Setup",
		description:
			"Maintain Philippine accounting accounts used by POS posting rules, VAT output, receivables, cash, sales, discounts, and refunds.",
		coverage: "new",
		accessCapability: "setup.chart_of_accounts",
		capabilities: ["Account code control", "Normal balance", "Posting account flags"],
		linkedPages: [],
		defaultRows: moduleRow("COA", "Map POS posting accounts", "Accountant", "Pending Review", "Cash, AR, Sales, Output VAT, Sales Returns, and Discounts must be active posting accounts."),
	},
	{
		slug: "tax-configuration",
		title: "Tax Configuration",
		shortTitle: "Tax Configuration",
		prefix: "TAX",
		category: "Setup",
		description:
			"Configure VATable, VAT-exempt, zero-rated, and non-VAT rules including Output VAT account mapping and effective dates.",
		coverage: "new",
		accessCapability: "setup.tax_configuration",
		capabilities: ["VAT setup", "Tax effective dates", "Output VAT mapping"],
		linkedPages: [],
		defaultRows: moduleRow("TAX", "Validate VAT rules", "Accountant", "Open", "VAT reports and discount calculations depend on this setup."),
	},
	{
		slug: "branch-setup",
		title: "Branch Setup",
		shortTitle: "Branch Setup",
		prefix: "BR",
		category: "Setup",
		description:
			"Maintain branch code, address, RDO code, Permit to Use details, and head-office/branch status.",
		coverage: "new",
		accessCapability: "setup.branch_setup",
		capabilities: ["Branch code", "RDO details", "Permit to Use reference"],
		linkedPages: [],
		defaultRows: moduleRow("BR", "Register operating branches", "Branch Manager", "Open", "Each branch must own terminal setup and reporting periods."),
	},
	{
		slug: "pos-terminals",
		title: "POS Terminals",
		shortTitle: "POS Terminals",
		prefix: "POS",
		category: "Setup",
		description:
			"Register POS machines, machine identification numbers, serial numbers, software version, PTU/accreditation details, and online/offline status.",
		coverage: "new",
		accessCapability: "setup.pos_terminals",
		capabilities: ["MIN registry", "Online/offline indicator", "Receipt sequence assignment"],
		linkedPages: [],
		defaultRows: moduleRow("POS", "Configure terminal receipt sequence", "IT Administrator", "In Progress", "Training/no-sale mode must be disabled for production terminals."),
	},
	{
		slug: "products-services",
		title: "Products and Services",
		shortTitle: "Products and Services",
		prefix: "PS",
		category: "Setup",
		description:
			"Maintain SKU, barcode, product/service type, pricing, tax rule, and sales account mappings.",
		coverage: "new",
		accessCapability: "setup.products_services",
		capabilities: ["SKU and barcode", "Tax rule", "Sales account mapping"],
		linkedPages: [],
		defaultRows: moduleRow("PS", "Prepare sellable catalog", "Branch Manager", "Open", "Only active products and services can be sold at POS."),
	},
	{
		slug: "customers",
		title: "Customers",
		shortTitle: "Customers",
		prefix: "CUS",
		category: "Setup",
		description:
			"Maintain customer master records for named invoices, credit sales, receivables, and BIR-facing customer details.",
		coverage: "new",
		accessCapability: "setup.customers",
		capabilities: ["Customer number", "TIN and address", "Credit sale support"],
		linkedPages: [],
		defaultRows: moduleRow("CUS", "Review customer master data", "Branch Manager", "Open", "Credit sales require an active customer record."),
	},
	{
		slug: "users-roles",
		title: "Users and Roles",
		shortTitle: "Users and Roles",
		prefix: "UAM",
		category: "Setup",
		description:
			"Assign Super Administrator, Business Owner, Branch Manager, Cashier, Accountant, Auditor, and IT Administrator access.",
		coverage: "new",
		accessCapability: "setup.users_roles",
		capabilities: ["Role-based access", "Branch assignment", "Security controls"],
		linkedPages: [],
		defaultRows: moduleRow("UAM", "Recertify production users", "IT Administrator", "Pending Review", "Privilege changes must be written to audit trail."),
	},
	{
		slug: "sales-invoice-official-receipt",
		title: "Sales Invoice / Official Receipt",
		shortTitle: "Sales Invoice / OR",
		prefix: "SI",
		category: "Sales",
		description:
			"Create BIR-sequenced Sales Invoice or Official Receipt, apply line taxes, post sale, and print compliant receipt output.",
		coverage: "new",
		accessCapability: "sales.invoice_receipt",
		capabilities: ["Sequential OR/SI", "Receipt printout", "POS posting trigger"],
		linkedPages: [],
		defaultRows: moduleRow("SI", "Issue daily POS receipts", "Cashier", "Open", "Receipt number must be assigned once and never reused."),
	},
	{
		slug: "discounts",
		title: "Discounts",
		shortTitle: "Discounts",
		prefix: "DISC",
		category: "Sales",
		description:
			"Apply Senior Citizen, PWD, Solo Parent, National Athletes and Coaches, promo, and manual discounts with ID capture.",
		coverage: "new",
		accessCapability: "sales.discounts",
		capabilities: ["Discount ID capture", "VAT impact", "Discount reports"],
		linkedPages: [],
		defaultRows: moduleRow("DISC", "Validate statutory discounts", "Cashier", "Open", "Required ID number and beneficiary details must be captured."),
	},
	{
		slug: "payments",
		title: "Payments",
		shortTitle: "Payments",
		prefix: "PAY",
		category: "Sales",
		description:
			"Record cash, card, e-wallet, bank transfer, check, and credit sale payments; update receivables when applicable.",
		coverage: "new",
		accessCapability: "sales.payments",
		capabilities: ["Cash/card/e-wallet/bank", "Credit sale", "Receivable collection"],
		linkedPages: [],
		defaultRows: moduleRow("PAY", "Reconcile payment tenders", "Cashier", "Open", "Payment totals must tie to X/Z readings."),
	},
	{
		slug: "void-transactions",
		title: "Void Transactions",
		shortTitle: "Void Transactions",
		prefix: "VOID",
		category: "Sales",
		description:
			"Void posted sales with approval, reason capture, immutable audit trail, and reversal journal entry.",
		coverage: "new",
		accessCapability: "sales.voids",
		capabilities: ["Approval", "Reason capture", "Journal reversal"],
		linkedPages: [],
		defaultRows: moduleRow("VOID", "Review void requests", "Branch Manager", "Pending Review", "Voids reverse accounting but preserve the original transaction record."),
	},
	{
		slug: "refund-transactions",
		title: "Refund Transactions",
		shortTitle: "Refund Transactions",
		prefix: "REF",
		category: "Sales",
		description:
			"Process refund documents, refund tender, VAT impact, approval, and accounting entry for sales returns.",
		coverage: "new",
		accessCapability: "sales.refunds",
		capabilities: ["Refund document", "VAT reversal", "Cash/bank credit"],
		linkedPages: [],
		defaultRows: moduleRow("REF", "Process approved refunds", "Branch Manager", "Open", "Refund entries debit Sales Returns and Output VAT, then credit cash or bank."),
	},
	{
		slug: "sales-return",
		title: "Sales Return",
		shortTitle: "Sales Return",
		prefix: "RET",
		category: "Sales",
		description:
			"Document returned goods/services, adjustment reason, approval, and downstream refund or receivable adjustment.",
		coverage: "new",
		accessCapability: "sales.returns",
		capabilities: ["Return document", "Adjustment reason", "Refund handoff"],
		linkedPages: [],
		defaultRows: moduleRow("RET", "Record return adjustment", "Branch Manager", "Open", "Return documents must reference the original OR/SI."),
	},
	{
		slug: "x-reading",
		title: "End-of-Shift / X Reading",
		shortTitle: "X Reading",
		prefix: "X",
		category: "Sales",
		description:
			"Generate cashier accountability and end-of-shift report without resetting the terminal daily totals.",
		coverage: "new",
		accessCapability: "reading.x_reading",
		capabilities: ["Cashier accountability", "Shift totals", "No reset"],
		linkedPages: [],
		defaultRows: moduleRow("X", "Generate cashier shift report", "Cashier", "Open", "X Reading must show receipt range, tenders, voids, refunds, discounts, VAT, and accountability."),
	},
	{
		slug: "z-reading",
		title: "End-of-Day / Z Reading",
		shortTitle: "Z Reading",
		prefix: "Z",
		category: "Sales",
		description:
			"Generate end-of-day terminal reset report with receipt range, sales totals, discounts, VAT, voids, refunds, and reset counter.",
		coverage: "new",
		accessCapability: "reading.z_reading",
		capabilities: ["Daily reset", "Receipt range", "Sales summary"],
		linkedPages: [],
		defaultRows: moduleRow("Z", "Close POS business day", "Branch Manager", "Open", "Z Reading finalizes daily totals for BIR reporting."),
	},
	{
		slug: "accounting-engine",
		title: "Accounting Engine",
		shortTitle: "Accounting Engine",
		prefix: "AE",
		category: "Books of Accounts",
		description:
			"Automatically generate balanced journal entries for cash sales, credit sales, receivable collections, refunds, void reversals, and discounts.",
		coverage: "new",
		accessCapability: "accounting.engine",
		capabilities: ["Auto journal entry", "Posting rules", "Reversal controls"],
		linkedPages: [],
		defaultRows: moduleRow("AE", "Post POS sales to books", "Accountant", "In Progress", "Posting rules must debit cash/AR and credit Sales/Output VAT as configured."),
	},
	{
		slug: "general-journal",
		title: "General Journal",
		shortTitle: "General Journal",
		prefix: "GJ",
		category: "Books of Accounts",
		description:
			"Book of original entry for POS-generated and manual accounting entries with source document traceability.",
		coverage: "new",
		accessCapability: "accounting.general_journal",
		capabilities: ["Journal register", "Source trace", "Balanced entries"],
		linkedPages: [],
		defaultRows: moduleRow("GJ", "Review auto-created journals", "Accountant", "Pending Review", "Every posted sale must have a source-linked journal entry."),
	},
	{
		slug: "general-ledger",
		title: "General Ledger",
		shortTitle: "General Ledger",
		prefix: "GL",
		category: "Books of Accounts",
		description:
			"Post journal lines into account ledgers and subsidiary ledgers for financial statement preparation.",
		coverage: "new",
		accessCapability: "accounting.general_ledger",
		capabilities: ["Ledger postings", "Subsidiary detail", "Running balances"],
		linkedPages: [],
		defaultRows: moduleRow("GL", "Update ledger balances", "Accountant", "Open", "Ledger must reconcile to trial balance by period."),
	},
	{
		slug: "trial-balance",
		title: "Trial Balance",
		shortTitle: "Trial Balance",
		prefix: "TB",
		category: "Books of Accounts",
		description:
			"Generate period trial balance from ledger postings and validate total debits equal total credits.",
		coverage: "new",
		accessCapability: "accounting.trial_balance",
		capabilities: ["Debit/credit proof", "Period filters", "Export"],
		linkedPages: [],
		defaultRows: moduleRow("TB", "Generate monthly trial balance", "Accountant", "Open", "Unbalanced runs must block financial statement finalization."),
	},
	{
		slug: "financial-statements",
		title: "Financial Statements",
		shortTitle: "Financial Statements",
		prefix: "FS",
		category: "Reports",
		description:
			"Generate Income Statement, Balance Sheet, Cash Flow Statement, and Statement of Changes in Equity from ledger data.",
		coverage: "new",
		accessCapability: "accounting.financial_statements",
		capabilities: ["Income Statement", "Balance Sheet", "Cash Flow", "Equity statement"],
		linkedPages: [],
		defaultRows: moduleRow("FS", "Prepare monthly statements", "Accountant", "Open", "Statements derive from posted ledger balances only."),
	},
	{
		slug: "bir-reports",
		title: "BIR Reports",
		shortTitle: "BIR Reports",
		prefix: "BIR",
		category: "Reports",
		description:
			"Generate X Reading, Z Reading, Daily Sales, Discount, Void, Refund, VAT, and Sales Summary reports for BIR compliance.",
		coverage: "new",
		accessCapability: "reports.bir",
		capabilities: ["Daily Sales", "Discount reports", "VAT report", "Sales Summary"],
		linkedPages: [],
		defaultRows: moduleRow("BIR", "Generate BIR report pack", "Accountant", "Open", "Reports must expose receipt range, TIN/branch/MIN, sales totals, discounts, voids, refunds, and VAT."),
	},
	{
		slug: "audit-trail",
		title: "Audit Trail",
		shortTitle: "Audit Trail",
		prefix: "AUD",
		category: "Audit and Compliance",
		description:
			"Capture date/time stamp, user ID/name, activity performed, affected module/entity, old values, new values, IP address, and terminal.",
		coverage: "new",
		accessCapability: "audit.trail",
		capabilities: ["Immutable event log", "Value before/after", "User and terminal trace"],
		linkedPages: [],
		defaultRows: moduleRow("AUD", "Review sensitive events", "Auditor", "Open", "Void, refund, discount override, login, backup, and role changes must be traceable."),
	},
	{
		slug: "backup-disaster-recovery",
		title: "Backup and Disaster Recovery",
		shortTitle: "Backup and DR",
		prefix: "BDR",
		category: "Audit and Compliance",
		description:
			"Manage backup jobs, restore tests, recovery objectives, disaster recovery procedures, and compliance evidence.",
		coverage: "new",
		accessCapability: "compliance.backup_dr",
		capabilities: ["Backup procedure", "Restore test", "DR evidence"],
		linkedPages: [],
		defaultRows: moduleRow("BDR", "Run restore test", "IT Administrator", "Open", "Backup and DR plan outputs must be available for operating manual evidence."),
	},
]

export const ACCOUNTING_MODULES_BY_SLUG = new Map(
	ACCOUNTING_MODULES.map(module => [module.slug, module])
)

export function getAccountingModuleBySlug(slug: string) {
	return ACCOUNTING_MODULES_BY_SLUG.get(slug)
}

export function getAccountingModulesByCategory() {
	const categories: Record<AccountingModuleCategory, AccountingModuleDefinition[]> = {
		Setup: [],
		Sales: [],
		"Books of Accounts": [],
		Reports: [],
		"Audit and Compliance": [],
	}

	for (const module of ACCOUNTING_MODULES) {
		categories[module.category].push(module)
	}

	return Object.entries(categories) as Array<[AccountingModuleCategory, AccountingModuleDefinition[]]>
}
