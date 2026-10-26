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
	defaultRows: AccountingModuleRecord[]
}

const SETUP_STATUSES = ["Draft", "Active", "For Review", "Archived"] as const
const SALES_STATUSES = ["Draft", "Posted", "Paid", "Voided", "Refunded"] as const
const BOOK_STATUSES = ["Queued", "Posted", "Reviewed", "Closed"] as const
const REPORT_STATUSES = ["Generated", "Reviewed", "Filed", "Exported"] as const
const COMPLIANCE_STATUSES = ["Scheduled", "Completed", "Failed", "Reviewed"] as const

const SETUP_TABS = makeTabs(SETUP_STATUSES)
const SALES_TABS = makeTabs(SALES_STATUSES)
const BOOK_TABS = makeTabs(BOOK_STATUSES)
const REPORT_TABS = makeTabs(REPORT_STATUSES)
const COMPLIANCE_TABS = makeTabs(COMPLIANCE_STATUSES)

function makeTabs(statuses: readonly string[]): AccountingModuleStatusTab[] {
	return statuses.map(status => ({ value: status, label: status, matches: [status] }))
}

function field(
	key: string,
	label: string,
	options: Partial<AccountingModuleField> = {}
): AccountingModuleField {
	return { key, label, type: "text", ...options }
}

function column(
	key: string,
	label: string,
	options: Partial<AccountingModuleColumn> = {}
): AccountingModuleColumn {
	return { key, label, format: "text", ...options }
}

function row(
	referenceNo: string,
	status: string,
	data: Omit<AccountingModuleRecord, "id" | "referenceNo" | "status">
): AccountingModuleRecord {
	return {
		id: `${referenceNo}-${status}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
		referenceNo,
		status,
		...data,
	}
}

function section(title: string, fields: readonly string[]): AccountingModulePreviewSection {
	return { title, fields }
}

function defaultMetrics(primaryStatus: string, sumField?: string): AccountingModuleMetric[] {
	const metrics: AccountingModuleMetric[] = [
		{ label: "Records", kind: "count", format: "number" },
		{ label: primaryStatus, kind: "status", statuses: [primaryStatus], format: "number" },
	]

	if (sumField) {
		metrics.push({ label: "Amount", kind: "sum", field: sumField, format: "currency" })
	}

	metrics.push({
		label: "Review Items",
		kind: "status",
		statuses: ["For Review", "Reviewed"],
		format: "number",
	})
	return metrics
}

const companyFields = [
	field("tin", "TIN", { required: true, placeholder: "000-000-000-00000" }),
	field("branchCode", "Branch Code", { required: true, placeholder: "00000" }),
	field("registeredName", "Name of Taxpayer", { required: true }),
	field("tinIssuanceDate", "TIN Issuance Date", { type: "date", required: true }),
	field("registeringOffice", "Registering Office", {
		type: "select",
		required: true,
		options: ["Head office", "Branch"],
	}),
	field("address", "Registered Address", { type: "textarea", required: true }),
	field("tradeName", "Trade / Registered Business Name"),
	field("taxpayerType", "Taxpayer Type (COR)"),
	field("psicCode", "PSIC Code"),
	field("businessRegistrationCategory", "Business Category (COR)"),
	field("businessRegistrationDate", "Business Registration Date (COR)", { type: "date" }),
	field("dtiPsicDescriptor", "Line of Business / Registered Activity", { type: "textarea" }),
	field("issuingScope", "Issuing Scope", {
		type: "select",
		options: ["Goods", "Service", "Goods and Services"],
	}),
	field("rdo", "RDO Code (optional)"),
	field("ptuNo", "PTU No. (optional)"),
]

const chartFields = [
	field("accountCode", "Account Code", { required: true }),
	field("accountName", "Account Name", { required: true }),
	field("accountClass", "Class", {
		options: ["Asset", "Liability", "Equity", "Revenue", "Expense"],
		type: "select",
	}),
	field("normalBalance", "Normal Balance", { options: ["Debit", "Credit"], type: "select" }),
	field("postingUse", "Posting Use"),
	field("taxMapping", "Tax Mapping"),
	field("activeFlag", "Active Flag", { options: ["Yes", "No"], type: "select" }),
	field("notes", "Notes", { type: "textarea" }),
]

const taxFields = [
	field("taxCode", "Tax Code", { required: true }),
	field("rate", "Rate"),
	field("treatment", "Treatment", { required: true }),
	field("effectiveDate", "Effective Date", { type: "date" }),
	field("outputVatAccount", "Output VAT Account"),
	field("discountVatRule", "Discount / VAT Rule"),
	field("notes", "Notes", { type: "textarea" }),
]

const branchFields = [
	field("branchCode", "Branch Code", { required: true }),
	field("branchName", "Branch Name", { required: true }),
	field("rdo", "RDO"),
	field("address", "Address", { type: "textarea" }),
	field("ptuNo", "PTU No."),
	field("branchType", "Branch Type", {
		options: ["Head Office", "Branch", "Training"],
		type: "select",
	}),
	field("notes", "Notes", { type: "textarea" }),
]

const terminalFields = [
	field("terminalNo", "Terminal No.", { required: true }),
	field("min", "Machine Identification No.", { required: true }),
	field("serialNo", "Serial No."),
	field("branch", "Branch"),
	field("receiptSequence", "Receipt Sequence"),
	field("softwareVersion", "Software Version"),
	field("onlineStatus", "Online / Offline", {
		options: ["Online", "Offline", "Training"],
		type: "select",
	}),
	field("notes", "Notes", { type: "textarea" }),
]

const productFields = [
	field("sku", "SKU", { required: true }),
	field("barcode", "Barcode"),
	field("itemName", "Product / Service"),
	field("itemType", "Type", { options: ["Product", "Service", "Fee"], type: "select" }),
	field("price", "Price", { type: "number" }),
	field("taxCode", "Tax Code"),
	field("salesAccount", "Sales Account"),
	field("notes", "Notes", { type: "textarea" }),
]

const customerFields = [
	field("customerNo", "Customer No.", { required: true }),
	field("customerName", "Customer Name", { required: true }),
	field("tin", "TIN"),
	field("address", "Address", { type: "textarea" }),
	field("customerType", "Customer Type", {
		options: ["Walk-in", "Individual", "Corporate", "Government"],
		type: "select",
	}),
	field("creditLimit", "Credit Limit", { type: "number" }),
	field("arStatus", "AR Status", {
		options: ["Cash Only", "Good Standing", "Watchlist", "Blocked"],
		type: "select",
	}),
	field("notes", "Notes", { type: "textarea" }),
]

const userFields = [
	field("userName", "User Name", { required: true }),
	field("email", "Email", { required: true }),
	field("role", "Role", {
		options: ["Super Administrator"],
		type: "select",
	}),
	field("branch", "Branch"),
	field("terminalAccess", "Terminal Access"),
	field("lastReview", "Last Review", { type: "date" }),
	field("notes", "Notes", { type: "textarea" }),
]

const saleFields = [
	field("orSiNo", "Invoice No.", { required: true, defaultValue: "Pending assignment" }),
	field("customer", "Customer", { defaultValue: "Walk-in Customer" }),
	field("invoiceDate", "Invoice Date", { type: "date", defaultValue: "2026-06-08" }),
	field("dueDate", "Due Date", { type: "date", defaultValue: "2026-06-08" }),
	field("branch", "Branch", { defaultValue: "Head Office" }),
	field("terminal", "Terminal", { defaultValue: "HO-POS-01" }),
	field("gross", "Gross", { type: "number" }),
	field("discount", "Discount", { type: "number" }),
	field("vat", "VAT", { type: "number" }),
	field("net", "Net", { type: "number" }),
	field("amountPaid", "Amount Paid", { type: "number" }),
	field("tender", "Tender", { defaultValue: "Cash" }),
	field("postingStatus", "Posting Status"),
	field("terms", "Terms", { type: "textarea" }),
	field("footer", "Footer", { type: "textarea" }),
	field("notes", "Notes", { type: "textarea" }),
	field("lineItemsJson", "Line Items JSON"),
	field("templateJson", "Template JSON"),
]

const primarySalesInvoiceFields = [
	field("invoiceNo", "Invoice No.", { required: true, defaultValue: "Pending assignment" }),
	field("customer", "Customer", { defaultValue: "Walk-in Customer" }),
	field("invoiceDate", "Invoice Date", { type: "date", defaultValue: "2026-06-08" }),
	field("dueDate", "Due Date", { type: "date", defaultValue: "2026-06-08" }),
	field("branch", "Branch", { defaultValue: "Head Office" }),
	field("terminal", "Terminal", { defaultValue: "HO-POS-01" }),
	field("gross", "Gross", { type: "number" }),
	field("discount", "Discount", { type: "number" }),
	field("vat", "VAT", { type: "number" }),
	field("net", "Net", { type: "number" }),
	field("amountPaid", "Amount Paid", { type: "number" }),
	field("paymentStatus", "Payment Status"),
	field("postingStatus", "Posting Status"),
	field("notes", "Notes", { type: "textarea" }),
	field("lineItemsJson", "Line Items JSON"),
]

const receiptTemplateFields = [
	field("brandName", "Brand Name", { required: true }),
	field("brandSubtitle", "Brand Subtitle"),
	field("documentTitle", "Document Title", { required: true }),
	field("footerHtml", "Footer Content", { type: "textarea" }),
	field("showVatBreakdown", "Show VAT Breakdown"),
	field("showDraftBadge", "Show Draft Badge"),
]

const discountFields = [
	field("discountType", "Discount Type"),
	field("beneficiary", "Beneficiary"),
	field("idNo", "ID No."),
	field("orSiNo", "Invoice No."),
	field("gross", "Gross", { type: "number" }),
	field("vatAdjustment", "VAT Adjustment", { type: "number" }),
	field("discountAmount", "Discount Amount", { type: "number" }),
	field("approval", "Approval"),
	field("notes", "Notes", { type: "textarea" }),
]

const paymentFields = [
	field("paymentNo", "Payment No.", { required: true }),
	field("orSiNo", "OR / SI No."),
	field("tender", "Tender"),
	field("reference", "Reference"),
	field("amount", "Amount", { type: "number" }),
	field("change", "Change", { type: "number" }),
	field("cashier", "Cashier"),
	field("reconciliationStatus", "Reconciliation Status"),
	field("notes", "Notes", { type: "textarea" }),
]

const voidFields = [
	field("voidNo", "Void No.", { required: true }),
	field("originalOrSi", "Original OR / SI"),
	field("cashier", "Cashier"),
	field("reason", "Reason", { type: "textarea" }),
	field("approver", "Approver"),
	field("reversalJe", "Reversal JE"),
	field("notes", "Notes", { type: "textarea" }),
]

const refundFields = [
	field("refundNo", "Refund No.", { required: true }),
	field("originalOrSi", "Original OR / SI"),
	field("customer", "Customer"),
	field("tender", "Tender"),
	field("grossRefund", "Gross Refund", { type: "number" }),
	field("vatReversal", "VAT Reversal", { type: "number" }),
	field("approver", "Approver"),
	field("notes", "Notes", { type: "textarea" }),
]

const returnFields = [
	field("returnNo", "Return No.", { required: true }),
	field("originalOrSi", "Original OR / SI"),
	field("item", "Item"),
	field("quantity", "Quantity", { type: "number" }),
	field("reason", "Reason"),
	field("adjustmentAmount", "Adjustment Amount", { type: "number" }),
	field("refundLink", "Refund Link"),
	field("notes", "Notes", { type: "textarea" }),
]

const xReadingFields = [
	field("shiftNo", "Shift No.", { required: true }),
	field("cashier", "Cashier"),
	field("terminal", "Terminal"),
	field("openingCash", "Opening Cash", { type: "number" }),
	field("cashSales", "Cash Sales", { type: "number" }),
	field("nonCashSales", "Non-cash Sales", { type: "number" }),
	field("voids", "Voids", { type: "number" }),
	field("refunds", "Refunds", { type: "number" }),
	field("accountability", "Accountability"),
	field("notes", "Notes", { type: "textarea" }),
]

const zReadingFields = [
	field("zNo", "Z No.", { required: true }),
	field("terminal", "Terminal"),
	field("businessDate", "Business Date", { type: "date" }),
	field("receiptRange", "Receipt Range"),
	field("vatSales", "VAT Sales", { type: "number" }),
	field("exemptSales", "Exempt Sales", { type: "number" }),
	field("discounts", "Discounts", { type: "number" }),
	field("voids", "Voids", { type: "number" }),
	field("resetCounter", "Reset Counter"),
	field("notes", "Notes", { type: "textarea" }),
]

const journalFields = [
	field("jeNo", "JE No.", { required: true }),
	field("date", "Date", { type: "date" }),
	field("sourceDoc", "Source Document"),
	field("account", "Account"),
	field("debit", "Debit", { type: "number" }),
	field("credit", "Credit", { type: "number" }),
	field("preparer", "Preparer"),
	field("postingStatus", "Posting Status"),
	field("notes", "Notes", { type: "textarea" }),
]

const ledgerFields = [
	field("accountCode", "Account Code", { required: true }),
	field("accountName", "Account Name", { required: true }),
	field("period", "Period"),
	field("opening", "Opening", { type: "number" }),
	field("debits", "Debits", { type: "number" }),
	field("credits", "Credits", { type: "number" }),
	field("ending", "Ending", { type: "number" }),
	field("subsidiarySource", "Subsidiary Source"),
	field("notes", "Notes", { type: "textarea" }),
]

const trialBalanceFields = [
	field("runNo", "Run No.", { required: true }),
	field("period", "Period"),
	field("debitTotal", "Debit Total", { type: "number" }),
	field("creditTotal", "Credit Total", { type: "number" }),
	field("variance", "Variance", { type: "number" }),
	field("generatedBy", "Generated By"),
	field("notes", "Notes", { type: "textarea" }),
]

const openingTrialBalanceFields = [
	field("accountCode", "Account Code", { required: true }),
	field("accountName", "Account Name", { required: true }),
	field("normalBalance", "Normal Balance"),
	field("debit", "Debit", { type: "number" }),
	field("credit", "Credit", { type: "number" }),
	field("notes", "Notes", { type: "textarea" }),
]

const statementFields = [
	field("statementType", "Statement Type"),
	field("period", "Period"),
	field("sourceTb", "Source Trial Balance"),
	field("amountSummary", "Amount Summary", { type: "number" }),
	field("preparedBy", "Prepared By"),
	field("reviewStatus", "Review Status"),
	field("notes", "Notes", { type: "textarea" }),
]

const birReportFields = [
	field("reportType", "Report Type"),
	field("periodDate", "Period / Date"),
	field("branch", "Branch"),
	field("terminal", "Terminal"),
	field("receiptRange", "Receipt Range"),
	field("totals", "Totals", { type: "number" }),
	field("generatedBy", "Generated By"),
	field("outputStatus", "Output Status"),
	field("notes", "Notes", { type: "textarea" }),
]

const auditFields = [
	field("timestamp", "Timestamp"),
	field("user", "User"),
	field("role", "Role"),
	field("moduleName", "Module"),
	field("activity", "Activity"),
	field("oldValue", "Old Value"),
	field("newValue", "New Value"),
	field("ipTerminal", "IP / Terminal"),
	field("severity", "Severity"),
	field("notes", "Notes", { type: "textarea" }),
]

const backupFields = [
	field("jobNo", "Job No.", { required: true }),
	field("backupType", "Backup Type"),
	field("storageTarget", "Storage Target"),
	field("rpoRto", "RPO / RTO"),
	field("started", "Started"),
	field("completed", "Completed"),
	field("restoreResult", "Restore Result"),
	field("notes", "Notes", { type: "textarea" }),
]

export const ACCOUNTING_MODULES: AccountingModuleDefinition[] = [
	{
		slug: "company-profile",
		title: "Company Profile",
		shortTitle: "Company Profile",
		prefix: "CP",
		category: "Setup",
		description:
			"Maintain taxpayer identity, COR tax and business details, invoice issuing scope, and registered contact information.",
		coverage: "new",
		accessCapability: "setup.company_profile",
		capabilities: ["Taxpayer profile", "BIR registration data", "Registered contact information"],
		linkedPages: [],
		columns: [
			column("registeredName", "Name of Taxpayer", { subKey: "tradeName" }),
			column("tin", "TIN", { subKey: "branchCode" }),
			column("tinIssuanceDate", "TIN Issuance Date", { subKey: "registeringOffice" }),
		],
		formFields: companyFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("BIR Registration", [
				"tin",
				"branchCode",
				"registeredName",
				"tinIssuanceDate",
				"registeringOffice",
				"address",
			]),
			section("Business Details", ["tradeName", "rdo", "ptuNo"]),
			section("Tax & Invoicing", [
				"taxpayerType",
				"psicCode",
				"businessRegistrationCategory",
				"businessRegistrationDate",
				"dtiPsicDescriptor",
				"issuingScope",
			]),
		],
		defaultRows: [
			row("CP-2026-0001", "Active", {
				tin: "009-761-445-000",
				rdo: "RDO 043 - Pasig",
				registeredName: "Quanby Demo Retail Corporation",
				tradeName: "Quanby Demo Store",
				address: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
				ptuNo: "PTU-2026-QBY-0001",
			}),
		],
	},
	{
		slug: "chart-of-accounts",
		title: "Chart of Accounts",
		shortTitle: "Chart of Accounts",
		prefix: "COA",
		category: "Setup",
		description:
			"Maintain Philippine accounting accounts used by POS posting rules, VAT output, receivables, sales, discounts, and refunds.",
		coverage: "new",
		accessCapability: "setup.chart_of_accounts",
		capabilities: ["Account code control", "Normal balance", "Posting account flags"],
		linkedPages: [],
		columns: [
			column("accountCode", "Account", { subKey: "accountName" }),
			column("accountClass", "Class", { subKey: "normalBalance" }),
			column("postingUse", "Posting Use"),
			column("taxMapping", "Tax Mapping"),
			column("activeFlag", "Active"),
		],
		formFields: chartFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("Account Setup", ["accountCode", "accountName", "accountClass", "normalBalance"]),
			section("Posting Control", ["postingUse", "taxMapping", "activeFlag", "notes"]),
		],
		defaultRows: [
			row("COA-2026-0001", "Active", {
				accountCode: "1010",
				accountName: "Cash on Hand - POS",
				accountClass: "Asset",
				normalBalance: "Debit",
				postingUse: "Cash sale debit and cashier accountability",
				taxMapping: "None",
				activeFlag: "Yes",
				notes: "Used by cash, cash over, and cash short reconciliation.",
			}),
			row("COA-2026-0002", "Active", {
				accountCode: "1120",
				accountName: "Accounts Receivable - Trade",
				accountClass: "Asset",
				normalBalance: "Debit",
				postingUse: "Credit sale and collection tracking",
				taxMapping: "None",
				activeFlag: "Yes",
				notes: "Customer subsidiary ledger required.",
			}),
			row("COA-2026-0003", "Active", {
				accountCode: "4000",
				accountName: "Sales Revenue",
				accountClass: "Revenue",
				normalBalance: "Credit",
				postingUse: "Product sales credit",
				taxMapping: "VATable and non-VAT sales",
				activeFlag: "Yes",
				notes: "Mapped to product sales.",
			}),
			row("COA-2026-0004", "Active", {
				accountCode: "4010",
				accountName: "Service Revenue",
				accountClass: "Revenue",
				normalBalance: "Credit",
				postingUse: "Service sales credit",
				taxMapping: "VATable and non-VAT sales",
				activeFlag: "Yes",
				notes: "Mapped to Quanby platform fees and service items.",
			}),
			row("COA-2026-0005", "Active", {
				accountCode: "2050",
				accountName: "Output VAT Payable",
				accountClass: "Liability",
				normalBalance: "Credit",
				postingUse: "Output VAT credit and refund reversal",
				taxMapping: "VAT 12%",
				activeFlag: "Yes",
				notes: "Feeds VAT report.",
			}),
			row("COA-2026-0006", "For Review", {
				accountCode: "5020",
				accountName: "Sales Discounts",
				accountClass: "Expense",
				normalBalance: "Debit",
				postingUse: "SC, PWD, National Athlete/Coach, promo discounts",
				taxMapping: "Discount VAT impact",
				activeFlag: "Yes",
				notes: "Requires final accountant review for statutory discounts.",
			}),
			row("COA-2026-0007", "Active", {
				accountCode: "5030",
				accountName: "Sales Returns",
				accountClass: "Expense",
				normalBalance: "Debit",
				postingUse: "Refund and return postings",
				taxMapping: "VAT reversal",
				activeFlag: "Yes",
				notes: "Used by refund posting rule.",
			}),
		],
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
		columns: [
			column("taxCode", "Tax Code", { subKey: "treatment" }),
			column("rate", "Rate"),
			column("effectiveDate", "Effective Date"),
			column("outputVatAccount", "VAT Account"),
			column("discountVatRule", "Discount Rule"),
		],
		formFields: taxFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("Tax Rule", ["taxCode", "rate", "treatment", "effectiveDate"]),
			section("Accounting Impact", ["outputVatAccount", "discountVatRule", "notes"]),
		],
		defaultRows: [
			row("TAX-2026-0001", "Active", {
				taxCode: "VAT12",
				rate: "12",
				treatment: "VATable sale",
				effectiveDate: "2026-01-01",
				outputVatAccount: "2050 - Output VAT Payable",
				discountVatRule: "VAT computed on net VATable base",
				notes: "Default for VAT-registered goods and services.",
			}),
			row("TAX-2026-0002", "Active", {
				taxCode: "VATEX",
				rate: "0",
				treatment: "VAT-exempt sale",
				effectiveDate: "2026-01-01",
				outputVatAccount: "Not applicable",
				discountVatRule: "SC/PWD statutory VAT exemption applies before discount",
				notes: "Used for qualified statutory discount transactions.",
			}),
			row("TAX-2026-0003", "Active", {
				taxCode: "ZERO",
				rate: "0",
				treatment: "Zero-rated sale",
				effectiveDate: "2026-01-01",
				outputVatAccount: "2050 - Output VAT Payable",
				discountVatRule: "No output VAT amount",
				notes: "Requires supporting BIR documentation.",
			}),
			row("TAX-2026-0004", "For Review", {
				taxCode: "NONVAT",
				rate: "0",
				treatment: "Non-VAT sale",
				effectiveDate: "2026-06-01",
				outputVatAccount: "Not applicable",
				discountVatRule: "Discount reduces gross receipt",
				notes: "For non-VAT taxpayer configuration validation.",
			}),
		],
	},
	{
		slug: "branch-setup",
		title: "Branch Setup",
		shortTitle: "Branch Setup",
		prefix: "BR",
		category: "Optional",
		description:
			"Maintain branch code, address, RDO code, Permit to Use details, and head-office/branch status.",
		coverage: "new",
		accessCapability: "setup.branch_setup",
		capabilities: ["Branch code", "RDO details", "Permit to Use reference"],
		linkedPages: [],
		columns: [
			column("branchCode", "Branch", { subKey: "branchName" }),
			column("rdo", "RDO"),
			column("address", "Address"),
			column("ptuNo", "PTU No."),
			column("branchType", "Type"),
		],
		formFields: branchFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("Branch Details", ["branchCode", "branchName", "branchType", "address"]),
			section("BIR Setup", ["rdo", "ptuNo", "notes"]),
		],
		defaultRows: [
			row("BR-2026-0001", "Active", {
				branchCode: "HO",
				branchName: "Head Office",
				rdo: "RDO 043 - Pasig",
				address: "Unit 1201 Ortigas Center, Pasig City",
				ptuNo: "PTU-NCR-2026-00124",
				branchType: "Head Office",
				notes: "Primary branch for BIR reporting and sequence registration.",
			}),
			row("BR-2026-0002", "Active", {
				branchCode: "CEB",
				branchName: "Cebu Branch",
				rdo: "RDO 080 - Cebu City",
				address: "Cebu Business Park, Cebu City",
				ptuNo: "PTU-VIS-2026-00039",
				branchType: "Branch",
				notes: "Uses separate receipt sequence and terminal MIN.",
			}),
			row("BR-2026-0003", "For Review", {
				branchCode: "DVO",
				branchName: "Davao Branch",
				rdo: "RDO 113A - Davao City",
				address: "JP Laurel Avenue, Davao City",
				ptuNo: "For PTU issuance",
				branchType: "Branch",
				notes: "Awaiting final PTU approval.",
			}),
			row("BR-2026-0004", "Archived", {
				branchCode: "TRN",
				branchName: "Training Branch",
				rdo: "Internal",
				address: "Training environment only",
				ptuNo: "Not for production",
				branchType: "Training",
				notes: "Archived and hidden from production receipt issuing.",
			}),
		],
	},
	{
		slug: "pos-terminals",
		title: "POS Terminals",
		shortTitle: "POS Terminals",
		prefix: "POS",
		category: "Optional",
		description:
			"Register POS machines, machine identification numbers, serial numbers, software version, PTU details, and online/offline status.",
		coverage: "new",
		accessCapability: "setup.pos_terminals",
		capabilities: ["MIN registry", "Online/offline indicator", "Receipt sequence assignment"],
		linkedPages: [],
		columns: [
			column("terminalNo", "Terminal", { subKey: "branch" }),
			column("min", "MIN", { subKey: "serialNo" }),
			column("receiptSequence", "Sequence"),
			column("softwareVersion", "Version"),
			column("onlineStatus", "Status"),
		],
		formFields: terminalFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("Terminal Registry", ["terminalNo", "branch", "min", "serialNo"]),
			section("Receipt Control", ["receiptSequence", "softwareVersion", "onlineStatus", "notes"]),
		],
		defaultRows: [
			row("POS-2026-0001", "Active", {
				terminalNo: "HO-POS-01",
				min: "MIN-HO-0001",
				serialNo: "SN-QBY-001001",
				branch: "Head Office",
				receiptSequence: "SI-HO-2026-000001 to SI-HO-2026-999999",
				softwareVersion: "v1.0.0",
				onlineStatus: "Online",
				notes: "Primary cashier terminal.",
			}),
			row("POS-2026-0002", "Active", {
				terminalNo: "HO-POS-02",
				min: "MIN-HO-0002",
				serialNo: "SN-QBY-001002",
				branch: "Head Office",
				receiptSequence: "SI-HO2-2026-000001 to SI-HO2-2026-999999",
				softwareVersion: "v1.0.0",
				onlineStatus: "Online",
				notes: "Backup cashier terminal.",
			}),
			row("POS-2026-0003", "Active", {
				terminalNo: "CEB-POS-01",
				min: "MIN-CEB-0001",
				serialNo: "SN-QBY-002001",
				branch: "Cebu Branch",
				receiptSequence: "SI-CEB-2026-000001 to SI-CEB-2026-999999",
				softwareVersion: "v1.0.0",
				onlineStatus: "Offline",
				notes: "Offline mode allowed with sync audit trail.",
			}),
			row("POS-2026-0004", "Draft", {
				terminalNo: "DVO-POS-01",
				min: "Pending MIN",
				serialNo: "SN-QBY-003001",
				branch: "Davao Branch",
				receiptSequence: "Pending sequence approval",
				softwareVersion: "v1.0.0",
				onlineStatus: "Training",
				notes: "Blocked from production sales until PTU is approved.",
			}),
		],
	},
	{
		slug: "opening-trial-balance",
		title: "Opening Trial Balance",
		shortTitle: "Opening Trial Balance",
		prefix: "OTB",
		category: "Setup",
		description:
			"Enter beginning debit and credit balances for chart-of-account accounts before sales activity starts.",
		coverage: "new",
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
		columns: [
			column("accountCode", "Account", { subKey: "accountName" }),
			column("normalBalance", "Normal Balance"),
			column("debit", "Debit", { format: "currency" }),
			column("credit", "Credit", { format: "currency" }),
			column("notes", "Notes"),
		],
		formFields: openingTrialBalanceFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active", "debit"),
		previewSections: [
			section("Opening Account", ["accountCode", "accountName", "normalBalance"]),
			section("Opening Balance", ["debit", "credit", "notes"]),
		],
		defaultRows: [
			row("OTB-2026-0001", "Active", {
				accountCode: "1010",
				accountName: "Cash on Hand - POS",
				normalBalance: "Debit",
				debit: "50000.00",
				credit: "0.00",
				notes: "Beginning cash balance before sales launch.",
			}),
			row("OTB-2026-0002", "Active", {
				accountCode: "1120",
				accountName: "Accounts Receivable - Trade",
				normalBalance: "Debit",
				debit: "25000.00",
				credit: "0.00",
				notes: "Beginning receivable balance.",
			}),
			row("OTB-2026-0003", "Active", {
				accountCode: "3010",
				accountName: "Owner's Equity",
				normalBalance: "Credit",
				debit: "0.00",
				credit: "75000.00",
				notes: "Opening equity to balance setup.",
			}),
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
		coverage: "new",
		accessCapability: "setup.products_services",
		capabilities: ["SKU and barcode", "Tax rule", "Sales account mapping"],
		linkedPages: [{ label: "Inventory Listing", href: "/accounting/inventory-listing" }],
		columns: [
			column("sku", "SKU", { subKey: "barcode" }),
			column("itemName", "Item", { subKey: "itemType" }),
			column("price", "Price", { format: "currency" }),
			column("taxCode", "Tax"),
			column("salesAccount", "Sales Account"),
		],
		formFields: productFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active", "price"),
		previewSections: [
			section("Catalog Item", ["sku", "barcode", "itemName", "itemType", "price"]),
			section("Posting Setup", ["taxCode", "salesAccount", "notes"]),
		],
		defaultRows: [
			row("PS-2026-0001", "Active", {
				sku: "SKU-VAT-001",
				barcode: "480000100001",
				itemName: "VATable Retail Item",
				itemType: "Product",
				price: "1250.00",
				taxCode: "VAT12",
				salesAccount: "4000 - Sales Revenue",
				notes: "Standard VATable item.",
			}),
			row("PS-2026-0002", "Active", {
				sku: "SKU-EX-001",
				barcode: "480000100002",
				itemName: "VAT-exempt Medicine Item",
				itemType: "Product",
				price: "850.00",
				taxCode: "VATEX",
				salesAccount: "4000 - Sales Revenue",
				notes: "Marked VAT-exempt for qualified sale.",
			}),
			row("PS-2026-0003", "Active", {
				sku: "SVC-ZR-001",
				barcode: "SVC-ZERO-001",
				itemName: "Zero-rated Export Service",
				itemType: "Service",
				price: "5000.00",
				taxCode: "ZERO",
				salesAccount: "4010 - Service Revenue",
				notes: "Requires supporting zero-rated documentation.",
			}),
			row("PS-2026-0004", "For Review", {
				sku: "FEE-SETUP-001",
				barcode: "FEE-SETUP-001",
				itemName: "Implementation Setup Fee",
				itemType: "Fee",
				price: "2500.00",
				taxCode: "VAT12",
				salesAccount: "4010 - Service Revenue",
				notes: "Awaiting service bundle pricing approval.",
			}),
			row("PS-2026-0005", "Archived", {
				sku: "TRN-ITEM-001",
				barcode: "TRAINING-ONLY",
				itemName: "Training Item",
				itemType: "Product",
				price: "1.00",
				taxCode: "NONVAT",
				salesAccount: "4000 - Sales Revenue",
				notes: "Not available to production terminals.",
			}),
		],
	},
	{
		slug: "customers",
		title: "Customers",
		shortTitle: "Customers",
		prefix: "CUS",
		category: "Optional",
		description:
			"Maintain customer records for named invoices, credit sales, receivables, and BIR-facing details.",
		coverage: "new",
		accessCapability: "setup.customers",
		capabilities: ["Customer number", "TIN and address", "Credit sale support"],
		linkedPages: [],
		columns: [
			column("customerNo", "Customer No.", { subKey: "customerName" }),
			column("tin", "TIN"),
			column("customerType", "Type"),
			column("creditLimit", "Credit Limit", { format: "currency" }),
			column("arStatus", "AR Status"),
		],
		formFields: customerFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active", "creditLimit"),
		previewSections: [
			section("Customer Identity", [
				"customerNo",
				"customerName",
				"tin",
				"address",
				"customerType",
			]),
			section("Receivable Controls", ["creditLimit", "arStatus", "notes"]),
		],
		defaultRows: [
			row("CUS-2026-0001", "Active", {
				customerNo: "CUS-WALKIN",
				customerName: "Walk-in Customer",
				tin: "000-000-000-000",
				address: "Not applicable",
				customerType: "Walk-in",
				creditLimit: "0.00",
				arStatus: "Cash Only",
				notes: "Default POS customer for unnamed receipts.",
			}),
			row("CUS-2026-0002", "Active", {
				customerNo: "CUS-0002",
				customerName: "Juan Dela Cruz",
				tin: "123-456-789-000",
				address: "Mandaluyong City",
				customerType: "Individual",
				creditLimit: "10000.00",
				arStatus: "Good Standing",
				notes: "Supports named sales invoice and AR collections.",
			}),
			row("CUS-2026-0003", "Active", {
				customerNo: "CUS-0003",
				customerName: "ABC Trading Corp.",
				tin: "234-567-890-000",
				address: "Makati City",
				customerType: "Corporate",
				creditLimit: "150000.00",
				arStatus: "Good Standing",
				notes: "Credit sale enabled with monthly statement.",
			}),
			row("CUS-2026-0004", "For Review", {
				customerNo: "CUS-0004",
				customerName: "Maria Santos",
				tin: "345-678-901-000",
				address: "Quezon City",
				customerType: "Individual",
				creditLimit: "0.00",
				arStatus: "Cash Only",
				notes: "Senior Citizen demo customer; ID validation required at sale.",
			}),
		],
	},
	{
		slug: "user-management",
		title: "User Management",
		shortTitle: "User Management",
		prefix: "USR",
		category: "Setup",
		description:
			"Create user accounts, manage account status, and assign per-user page access with restricted-route redirects.",
		coverage: "new",
		accessCapability: "setup.users_roles",
		capabilities: ["Account management", "Per-user page access", "Restricted-route redirect"],
		linkedPages: [],
		columns: [
			column("userName", "User", { subKey: "email" }),
			column("role", "Role"),
			column("securityStatus", "Status"),
			column("allowedRoutes", "Allowed Pages"),
			column("redirectPath", "Restricted Redirect"),
		],
		formFields: userFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("User Identity", ["userName", "email", "role"]),
			section("Access Control", ["allowedRoutes", "redirectPath", "notes"]),
		],
		defaultRows: [
			row("USR-2026-0001", "Active", {
				userName: "Quanby Admin",
				email: "admin@quanby.com",
				role: "Super Administrator",
				securityStatus: "Active",
				allowedRoutes: "All pages",
				redirectPath: "/dashboard",
				notes: "Seeded administrator can manage page access for other users.",
			}),
		],
	},
	{
		slug: "users-roles",
		title: "Users and Roles",
		shortTitle: "Users and Roles",
		prefix: "UAM",
		category: "Optional",
		description:
			"Manage Quanby users under one Super Administrator role with full POS, accounting, reporting, and compliance access.",
		coverage: "new",
		accessCapability: "setup.users_roles",
		capabilities: ["Role-based access", "Branch assignment", "Security controls"],
		linkedPages: [],
		columns: [
			column("userName", "User", { subKey: "email" }),
			column("role", "Role"),
			column("branch", "Branch"),
			column("terminalAccess", "Terminal Access"),
			column("lastReview", "Last Review"),
		],
		formFields: userFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("User Identity", ["userName", "email", "role"]),
			section("Access Control", ["branch", "terminalAccess", "lastReview", "notes"]),
		],
		defaultRows: [
			row("UAM-2026-0001", "Active", {
				userName: "Anton Superadmin",
				email: "superadmin@quanby.test",
				role: "Super Administrator",
				branch: "All branches",
				terminalAccess: "All terminals",
				lastReview: "2026-06-01",
				notes: "Full Quanby access and role administration.",
			}),
			row("UAM-2026-0002", "Active", {
				userName: "Bea Admin",
				email: "admin-ops@quanby.test",
				role: "Super Administrator",
				branch: "All branches",
				terminalAccess: "All terminals",
				lastReview: "2026-06-01",
				notes: "Operations backup with the same single Quanby role.",
			}),
			row("UAM-2026-0003", "Active", {
				userName: "Carlo Admin",
				email: "admin-branch@quanby.test",
				role: "Super Administrator",
				branch: "All branches",
				terminalAccess: "All terminals",
				lastReview: "2026-06-02",
				notes: "Branch operations user under the single role model.",
			}),
			row("UAM-2026-0004", "Active", {
				userName: "Dina Admin",
				email: "admin-pos@quanby.test",
				role: "Super Administrator",
				branch: "All branches",
				terminalAccess: "All terminals",
				lastReview: "2026-06-02",
				notes: "POS operations user under the single role model.",
			}),
			row("UAM-2026-0005", "For Review", {
				userName: "Erika Admin",
				email: "admin-accounting@quanby.test",
				role: "Super Administrator",
				branch: "All branches",
				terminalAccess: "All terminals",
				lastReview: "2026-05-28",
				notes: "Accounting user pending recertification under the single role model.",
			}),
			row("UAM-2026-0006", "Active", {
				userName: "Felix Admin",
				email: "admin-audit@quanby.test",
				role: "Super Administrator",
				branch: "All branches",
				terminalAccess: "All terminals",
				lastReview: "2026-06-03",
				notes: "Audit review user under the single role model.",
			}),
			row("UAM-2026-0007", "Active", {
				userName: "Gio Admin",
				email: "admin-it@quanby.test",
				role: "Super Administrator",
				branch: "All branches",
				terminalAccess: "All terminals",
				lastReview: "2026-06-03",
				notes: "Technical admin under the single role model.",
			}),
		],
	},
	{
		slug: "receipt-template",
		title: "Invoice Template",
		shortTitle: "Invoice Template",
		prefix: "RT",
		category: "Setup",
		description:
			"Customize the sales invoice document used by previews, downloads, and PDF exports.",
		coverage: "new",
		accessCapability: "sales.invoice_receipt",
		capabilities: ["Invoice layout", "Export template", "Sales invoice preview"],
		linkedPages: [
			{
				label: "Sales Invoice",
				href: "/accounting/sales-invoice",
				note: "Invoice template changes reflect in sale previews and exports.",
			},
		],
		columns: [
			column("brandName", "Brand", { subKey: "brandSubtitle" }),
			column("documentTitle", "Document Title"),
			column("showVatBreakdown", "VAT"),
			column("showDraftBadge", "Draft Badge"),
		],
		formFields: receiptTemplateFields,
		statusTabs: SETUP_TABS,
		statusOptions: SETUP_STATUSES,
		metrics: defaultMetrics("Active"),
		previewSections: [
			section("Header", ["brandName", "brandSubtitle", "documentTitle"]),
			section("Display Rules", ["showVatBreakdown", "showDraftBadge", "footerHtml"]),
		],
		defaultRows: [
			row("RT-2026-0001", "Active", {
				brandName: "Quanby",
				brandSubtitle: "POS + Accounting",
				documentTitle: "Invoice",
				accentColor: "#000000",
				showVatBreakdown: "Yes",
				showDraftBadge: "Yes",
				footerHtml:
					"<p>This invoice is system-generated and recorded in the accounting ledger. Keep this copy for audit and BIR compliance.</p>",
			}),
		],
	},
	{
		slug: "sales-invoice",
		title: "Sales Invoice",
		shortTitle: "Sales Invoice",
		prefix: "SI",
		formVariant: "salesInvoice",
		category: "Sales",
		description:
			"Create primary sales invoice drafts, post one compliant invoice number, and review invoice-first transaction details.",
		coverage: "new",
		accessCapability: "sales.invoice_receipt",
		capabilities: ["Primary invoice numbering", "Draft posting", "Invoice preview"],
		linkedPages: [],
		columns: [
			column("invoiceNo", "Invoice No.", { subKey: "customer" }),
			column("branch", "Branch", { subKey: "terminal" }),
			column("gross", "Gross", { format: "currency" }),
			column("discount", "Discount", { format: "currency" }),
			column("net", "Net", { format: "currency" }),
			column("paymentStatus", "Payment"),
		],
		formFields: primarySalesInvoiceFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Posted", "net"),
		previewSections: [
			section("Primary Invoice", ["invoiceNo", "customer", "branch", "terminal", "paymentStatus"]),
			section("Amounts", ["gross", "discount", "vat", "net", "postingStatus", "notes"]),
		],
		defaultRows: [
			row("SI-2026-0001", "Paid", {
				invoiceNo: "SI-HO-2026-000001",
				customer: "Walk-in Customer",
				branch: "Head Office",
				terminal: "HO-POS-01",
				gross: "1250.00",
				discount: "0.00",
				vat: "133.93",
				net: "1250.00",
				amountPaid: "1250.00",
				paymentStatus: "Paid",
				postingStatus: "Posted to JE-2026-0001",
				notes: "Cash VAT sale with one primary invoice number.",
			}),
			row("SI-2026-0002", "Posted", {
				invoiceNo: "SI-HO-2026-000002",
				customer: "ABC Trading Corp.",
				branch: "Head Office",
				terminal: "HO-POS-02",
				gross: "25000.00",
				discount: "0.00",
				vat: "2678.57",
				net: "25000.00",
				amountPaid: "0.00",
				paymentStatus: "Unpaid",
				postingStatus: "AR posted",
				notes: "Credit sale debits Accounts Receivable.",
			}),
			row("SI-2026-0003", "Draft", {
				invoiceNo: "Pending assignment",
				customer: "Maria Santos",
				branch: "Head Office",
				terminal: "HO-POS-01",
				gross: "850.00",
				discount: "151.79",
				vat: "91.07",
				net: "698.21",
				amountPaid: "0.00",
				paymentStatus: "Unpaid",
				postingStatus: "Draft",
				notes: "Invoice number is assigned only when posted.",
			}),
		],
	},
	{
		slug: "discounts",
		title: "Discounts",
		shortTitle: "Discounts",
		prefix: "DISC",
		category: "Optional",
		description:
			"Apply statutory Senior Citizen and PWD discounts with 20% discount, VAT exemption, and ID capture.",
		coverage: "new",
		accessCapability: "sales.discounts",
		capabilities: ["Discount ID capture", "VAT impact", "Discount reports"],
		linkedPages: [],
		columns: [
			column("discountType", "Type", { subKey: "beneficiary" }),
			column("idNo", "ID No."),
			column("orSiNo", "Invoice No."),
			column("gross", "Gross", { format: "currency" }),
			column("discountAmount", "Discount", { format: "currency" }),
			column("approval", "Approval"),
		],
		formFields: discountFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Posted", "discountAmount"),
		previewSections: [
			section("Beneficiary", ["discountType", "beneficiary", "idNo", "approval"]),
			section("VAT and Discount Impact", [
				"orSiNo",
				"gross",
				"vatAdjustment",
				"discountAmount",
				"notes",
			]),
		],
		defaultRows: [
			row("DISC-2026-0001", "Posted", {
				discountType: "Senior Citizen",
				beneficiary: "Maria Santos",
				idNo: "SC-2026-00421",
				orSiNo: "SI-HO-2026-000003",
				gross: "850.00",
				vatAdjustment: "91.07",
				discountAmount: "151.79",
				approval: "Auto-validated by Cashier",
				notes: "Senior Citizen ID captured on receipt.",
			}),
			row("DISC-2026-0002", "Posted", {
				discountType: "PWD",
				beneficiary: "Jose Reyes",
				idNo: "PWD-NCR-11902",
				orSiNo: "SI-HO-2026-000006",
				gross: "1200.00",
				vatAdjustment: "128.57",
				discountAmount: "214.29",
				approval: "Branch Manager override",
				notes: "PWD booklet number captured.",
			}),
			row("DISC-2026-0003", "Posted", {
				discountType: "National Athlete / Coach",
				beneficiary: "Ana Lim",
				idNo: "PNSTM-2026-88021",
				orSiNo: "SI-CEB-2026-000004",
				gross: "640.00",
				vatAdjustment: "0.00",
				discountAmount: "128.00",
				approval: "Cashier validation",
				notes: "National Athlete/Coach discount report ready.",
			}),
			row("DISC-2026-0004", "Draft", {
				discountType: "National Athlete / Coach",
				beneficiary: "Ramon Cruz",
				idNo: "PSC-ATH-2026-017",
				orSiNo: "Pending sale",
				gross: "3200.00",
				vatAdjustment: "0.00",
				discountAmount: "640.00",
				approval: "Awaiting ID scan",
				notes: "Requires document capture before posting.",
			}),
			row("DISC-2026-0005", "Posted", {
				discountType: "Promo",
				beneficiary: "Walk-in Customer",
				idNo: "PROMO-JUNE",
				orSiNo: "SI-HO-2026-000007",
				gross: "1800.00",
				vatAdjustment: "0.00",
				discountAmount: "180.00",
				approval: "Promo rule",
				notes: "Non-statutory discount separated from SC/PWD reports.",
			}),
		],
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
		columns: [
			column("paymentNo", "Payment", { subKey: "orSiNo" }),
			column("tender", "Tender", { subKey: "reference" }),
			column("amount", "Amount", { format: "currency" }),
			column("change", "Change", { format: "currency" }),
			column("cashier", "Cashier"),
			column("reconciliationStatus", "Reconciliation"),
		],
		formFields: paymentFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Paid", "amount"),
		previewSections: [
			section("Tender Details", ["paymentNo", "orSiNo", "tender", "reference"]),
			section("Cashier Accountability", [
				"amount",
				"change",
				"cashier",
				"reconciliationStatus",
				"notes",
			]),
		],
		defaultRows: [
			row("PAY-2026-0001", "Paid", {
				paymentNo: "PAY-HO-000001",
				orSiNo: "SI-HO-2026-000001",
				tender: "Cash",
				reference: "Drawer HO-POS-01",
				amount: "1250.00",
				change: "0.00",
				cashier: "Dina Cashier",
				reconciliationStatus: "Matched to X-2026-0001",
				notes: "Cash counted in shift accountability.",
			}),
			row("PAY-2026-0002", "Paid", {
				paymentNo: "PAY-HO-000002",
				orSiNo: "SI-HO-2026-000008",
				tender: "Card",
				reference: "AUTH-887120",
				amount: "7200.00",
				change: "0.00",
				cashier: "Dina Cashier",
				reconciliationStatus: "For bank settlement",
				notes: "Card terminal batch reference captured.",
			}),
			row("PAY-2026-0003", "Paid", {
				paymentNo: "PAY-CEB-000001",
				orSiNo: "SI-CEB-2026-000001",
				tender: "GCash",
				reference: "GCASH-449120",
				amount: "2500.00",
				change: "0.00",
				cashier: "Mina Cashier",
				reconciliationStatus: "Matched to e-wallet report",
				notes: "Mixed tender paired with cash line.",
			}),
			row("PAY-2026-0004", "Posted", {
				paymentNo: "PAY-BNK-000001",
				orSiNo: "SI-HO-2026-000002",
				tender: "Bank Transfer",
				reference: "BPI-TRF-20260608",
				amount: "25000.00",
				change: "0.00",
				cashier: "Erika Accountant",
				reconciliationStatus: "Collection of receivable",
				notes: "Dr Bank, Cr Accounts Receivable.",
			}),
		],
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
		columns: [
			column("voidNo", "Void No.", { subKey: "originalOrSi" }),
			column("cashier", "Cashier"),
			column("approver", "Approver"),
			column("reversalJe", "Reversal JE"),
			column("reason", "Reason"),
		],
		formFields: voidFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Voided"),
		previewSections: [
			section("Void Control", ["voidNo", "originalOrSi", "cashier", "approver"]),
			section("Audit and Accounting", ["reason", "reversalJe", "notes"]),
		],
		defaultRows: [
			row("VOID-2026-0001", "Voided", {
				voidNo: "VOID-HO-000001",
				originalOrSi: "SI-HO-2026-000004",
				cashier: "Dina Cashier",
				reason: "Wrong tender selected before customer payment settlement",
				approver: "Carlo Manager",
				reversalJe: "JE-REV-2026-0001",
				notes: "Original receipt preserved and marked void.",
			}),
			row("VOID-2026-0002", "Voided", {
				voidNo: "VOID-HO-000002",
				originalOrSi: "SI-HO-2026-000005",
				cashier: "Dina Cashier",
				reason: "Duplicate sale posted by mistake",
				approver: "Carlo Manager",
				reversalJe: "JE-REV-2026-0002",
				notes: "Audit trail contains old and new posting values.",
			}),
			row("VOID-2026-0003", "Draft", {
				voidNo: "VOID-CEB-000001",
				originalOrSi: "SI-CEB-2026-000002",
				cashier: "Mina Cashier",
				reason: "Cashier error under manager review",
				approver: "Pending",
				reversalJe: "Pending approval",
				notes: "No accounting reversal until approved.",
			}),
			row("VOID-2026-0004", "Posted", {
				voidNo: "VOID-HO-000003",
				originalOrSi: "SI-HO-2026-000009",
				cashier: "Dina Cashier",
				reason: "Rejected void request; sale remains valid",
				approver: "Carlo Manager",
				reversalJe: "Not created",
				notes: "Rejected request retained for audit trail.",
			}),
		],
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
		columns: [
			column("refundNo", "Refund", { subKey: "originalOrSi" }),
			column("customer", "Customer"),
			column("tender", "Tender"),
			column("grossRefund", "Gross Refund", { format: "currency" }),
			column("vatReversal", "VAT Reversal", { format: "currency" }),
			column("approver", "Approver"),
		],
		formFields: refundFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Refunded", "grossRefund"),
		previewSections: [
			section("Refund Document", ["refundNo", "originalOrSi", "customer", "tender", "approver"]),
			section("Accounting Impact", ["grossRefund", "vatReversal", "notes"]),
		],
		defaultRows: [
			row("REF-2026-0001", "Refunded", {
				refundNo: "REF-HO-000001",
				originalOrSi: "SI-HO-2026-000010",
				customer: "Walk-in Customer",
				tender: "Cash",
				grossRefund: "1250.00",
				vatReversal: "133.93",
				approver: "Carlo Manager",
				notes: "Dr Sales Returns, Dr Output VAT, Cr Cash.",
			}),
			row("REF-2026-0002", "Refunded", {
				refundNo: "REF-HO-000002",
				originalOrSi: "SI-HO-2026-000011",
				customer: "Juan Dela Cruz",
				tender: "Card",
				grossRefund: "7200.00",
				vatReversal: "771.43",
				approver: "Carlo Manager",
				notes: "Card refund reference attached.",
			}),
			row("REF-2026-0003", "Posted", {
				refundNo: "REF-CEB-000001",
				originalOrSi: "SI-CEB-2026-000006",
				customer: "ABC Trading Corp.",
				tender: "AR Credit Memo",
				grossRefund: "5000.00",
				vatReversal: "535.71",
				approver: "Branch Manager Cebu",
				notes: "Partial refund offsets receivable balance.",
			}),
			row("REF-2026-0004", "Draft", {
				refundNo: "REF-HO-000003",
				originalOrSi: "SI-HO-2026-000012",
				customer: "Maria Santos",
				tender: "Cash",
				grossRefund: "698.21",
				vatReversal: "0.00",
				approver: "Pending",
				notes: "Return-linked refund awaiting manager approval.",
			}),
		],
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
		columns: [
			column("returnNo", "Return", { subKey: "originalOrSi" }),
			column("item", "Item"),
			column("quantity", "Qty", { format: "number" }),
			column("reason", "Reason"),
			column("adjustmentAmount", "Adjustment", { format: "currency" }),
			column("refundLink", "Refund Link"),
		],
		formFields: returnFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Refunded", "adjustmentAmount"),
		previewSections: [
			section("Return Document", ["returnNo", "originalOrSi", "item", "quantity", "reason"]),
			section("Adjustment", ["adjustmentAmount", "refundLink", "notes"]),
		],
		defaultRows: [
			row("RET-2026-0001", "Refunded", {
				returnNo: "RET-HO-000001",
				originalOrSi: "SI-HO-2026-000010",
				item: "VATable Retail Item",
				quantity: "1",
				reason: "Damaged item returned by customer",
				adjustmentAmount: "1250.00",
				refundLink: "REF-HO-000001",
				notes: "Refund completed and inventory return tagged.",
			}),
			row("RET-2026-0002", "Posted", {
				returnNo: "RET-HO-000002",
				originalOrSi: "SI-HO-2026-000011",
				item: "Implementation Setup Fee",
				quantity: "1",
				reason: "Wrong service package billed",
				adjustmentAmount: "2500.00",
				refundLink: "Credit memo pending",
				notes: "Service reversal requires accountant review.",
			}),
			row("RET-2026-0003", "Draft", {
				returnNo: "RET-CEB-000001",
				originalOrSi: "SI-CEB-2026-000006",
				item: "VAT-exempt Medicine Item",
				quantity: "2",
				reason: "Wrong item picked",
				adjustmentAmount: "1700.00",
				refundLink: "Pending",
				notes: "Awaiting branch manager approval.",
			}),
			row("RET-2026-0004", "Posted", {
				returnNo: "RET-HO-000003",
				originalOrSi: "SI-HO-2026-000013",
				item: "Zero-rated Export Service",
				quantity: "1",
				reason: "Partial service reversal",
				adjustmentAmount: "3000.00",
				refundLink: "REF-HO-000004",
				notes: "Supporting zero-rated document retained.",
			}),
		],
	},
	{
		slug: "x-reading",
		title: "End-of-Shift / X Reading",
		shortTitle: "X Reading",
		prefix: "X",
		category: "Sales",
		description:
			"Generate cashier accountability and end-of-shift report without resetting terminal daily totals.",
		coverage: "new",
		accessCapability: "reading.x_reading",
		capabilities: ["Cashier accountability", "Shift totals", "No reset"],
		linkedPages: [],
		columns: [
			column("shiftNo", "Shift", { subKey: "cashier" }),
			column("terminal", "Terminal"),
			column("openingCash", "Opening", { format: "currency" }),
			column("cashSales", "Cash Sales", { format: "currency" }),
			column("nonCashSales", "Non-cash", { format: "currency" }),
			column("accountability", "Accountability"),
		],
		formFields: xReadingFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Posted", "cashSales"),
		previewSections: [
			section("Shift", ["shiftNo", "cashier", "terminal", "accountability"]),
			section("Tender Totals", [
				"openingCash",
				"cashSales",
				"nonCashSales",
				"voids",
				"refunds",
				"notes",
			]),
		],
		defaultRows: [
			row("X-2026-0001", "Posted", {
				shiftNo: "SHIFT-HO-AM-0608",
				cashier: "Dina Cashier",
				terminal: "HO-POS-01",
				openingCash: "5000.00",
				cashSales: "18450.00",
				nonCashSales: "7200.00",
				voids: "1250.00",
				refunds: "0.00",
				accountability: "Balanced",
				notes: "Morning shift X Reading; no reset performed.",
			}),
			row("X-2026-0002", "Posted", {
				shiftNo: "SHIFT-HO-PM-0608",
				cashier: "Dina Cashier",
				terminal: "HO-POS-01",
				openingCash: "5000.00",
				cashSales: "22100.00",
				nonCashSales: "15100.00",
				voids: "0.00",
				refunds: "1250.00",
				accountability: "Cash short PHP 50.00",
				notes: "Cash variance requires manager review.",
			}),
			row("X-2026-0003", "Posted", {
				shiftNo: "SHIFT-CEB-AM-0608",
				cashier: "Mina Cashier",
				terminal: "CEB-POS-01",
				openingCash: "3000.00",
				cashSales: "14200.00",
				nonCashSales: "2500.00",
				voids: "0.00",
				refunds: "0.00",
				accountability: "Balanced",
				notes: "Offline sync completed after shift close.",
			}),
			row("X-2026-0004", "Draft", {
				shiftNo: "SHIFT-HO-AM-0609",
				cashier: "Dina Cashier",
				terminal: "HO-POS-02",
				openingCash: "5000.00",
				cashSales: "0.00",
				nonCashSales: "0.00",
				voids: "0.00",
				refunds: "0.00",
				accountability: "Open shift",
				notes: "Shift still open.",
			}),
		],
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
		columns: [
			column("zNo", "Z No.", { subKey: "businessDate" }),
			column("terminal", "Terminal"),
			column("receiptRange", "Receipt Range"),
			column("vatSales", "VAT Sales", { format: "currency" }),
			column("discounts", "Discounts", { format: "currency" }),
			column("resetCounter", "Reset"),
		],
		formFields: zReadingFields,
		statusTabs: SALES_TABS,
		statusOptions: SALES_STATUSES,
		metrics: defaultMetrics("Posted", "vatSales"),
		previewSections: [
			section("Daily Close", ["zNo", "terminal", "businessDate", "receiptRange", "resetCounter"]),
			section("Sales Summary", ["vatSales", "exemptSales", "discounts", "voids", "notes"]),
		],
		defaultRows: [
			row("Z-2026-0001", "Posted", {
				zNo: "Z-HO-0608-001",
				terminal: "HO-POS-01",
				businessDate: "2026-06-08",
				receiptRange: "SI-HO-2026-000001 to SI-HO-2026-000090",
				vatSales: "84500.00",
				exemptSales: "850.00",
				discounts: "151.79",
				voids: "1250.00",
				resetCounter: "000012",
				notes: "End-of-day reset completed.",
			}),
			row("Z-2026-0002", "Posted", {
				zNo: "Z-HO2-0608-001",
				terminal: "HO-POS-02",
				businessDate: "2026-06-08",
				receiptRange: "SI-HO2-2026-000001 to SI-HO2-2026-000041",
				vatSales: "45200.00",
				exemptSales: "0.00",
				discounts: "180.00",
				voids: "0.00",
				resetCounter: "000008",
				notes: "No refunds for this terminal.",
			}),
			row("Z-2026-0003", "Posted", {
				zNo: "Z-CEB-0608-001",
				terminal: "CEB-POS-01",
				businessDate: "2026-06-08",
				receiptRange: "SI-CEB-2026-000001 to SI-CEB-2026-000055",
				vatSales: "61200.00",
				exemptSales: "1700.00",
				discounts: "564.00",
				voids: "0.00",
				resetCounter: "000004",
				notes: "Offline transactions synced before Z Reading.",
			}),
			row("Z-2026-0004", "Draft", {
				zNo: "Z-DVO-0608-001",
				terminal: "DVO-POS-01",
				businessDate: "2026-06-08",
				receiptRange: "Training receipts only",
				vatSales: "0.00",
				exemptSales: "0.00",
				discounts: "0.00",
				voids: "0.00",
				resetCounter: "Training",
				notes: "Production close disabled until PTU approval.",
			}),
		],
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
		columns: [
			column("jeNo", "JE No.", { subKey: "date" }),
			column("sourceDoc", "Source"),
			column("account", "Account"),
			column("debit", "Debit", { format: "currency" }),
			column("credit", "Credit", { format: "currency" }),
			column("preparer", "Preparer"),
		],
		formFields: journalFields,
		statusTabs: BOOK_TABS,
		statusOptions: BOOK_STATUSES,
		metrics: defaultMetrics("Posted", "debit"),
		previewSections: [
			section("Journal Header", ["jeNo", "date", "sourceDoc", "preparer", "postingStatus"]),
			section("Journal Line", ["account", "debit", "credit", "notes"]),
		],
		defaultRows: [
			row("GJ-2026-0001", "Posted", {
				jeNo: "JE-2026-0001",
				date: "2026-06-08",
				sourceDoc: "SI-HO-2026-000001",
				account: "1100 Accounts Receivable / 4010 Service Revenue / 2100 Output VAT",
				debit: "1250.00",
				credit: "1250.00",
				preparer: "System Posting",
				postingStatus: "Posted",
				notes: "Invoice auto journal entry.",
			}),
			row("GJ-2026-0002", "Posted", {
				jeNo: "JE-2026-0002",
				date: "2026-06-08",
				sourceDoc: "SI-HO-2026-000002",
				account: "1100 Accounts Receivable / 4010 Service Revenue / 2100 Output VAT",
				debit: "25000.00",
				credit: "25000.00",
				preparer: "System Posting",
				postingStatus: "Posted",
				notes: "Credit sale auto journal entry.",
			}),
			row("GJ-2026-0003", "Posted", {
				jeNo: "JE-2026-0003",
				date: "2026-06-08",
				sourceDoc: "PAY-BNK-000001",
				account: "1020 Cash in Bank / 1100 Accounts Receivable",
				debit: "25000.00",
				credit: "25000.00",
				preparer: "Erika Accountant",
				postingStatus: "Posted",
				notes: "Collection of receivable.",
			}),
			row("GJ-2026-0004", "Reviewed", {
				jeNo: "JE-REV-2026-0001",
				date: "2026-06-08",
				sourceDoc: "VOID-HO-000001",
				account: "Reverse original cash sale accounts",
				debit: "1250.00",
				credit: "1250.00",
				preparer: "System Posting",
				postingStatus: "Reviewed",
				notes: "Void reversal preserving original journal.",
			}),
			row("GJ-2026-0005", "Queued", {
				jeNo: "JE-REF-2026-0001",
				date: "2026-06-08",
				sourceDoc: "REF-HO-000001",
				account: "5030 Sales Returns / 2050 Output VAT / 1010 Cash",
				debit: "1250.00",
				credit: "1250.00",
				preparer: "System Posting",
				postingStatus: "Queued",
				notes: "Awaiting refund approval before posting.",
			}),
		],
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
		columns: [
			column("accountCode", "Account", { subKey: "accountName" }),
			column("period", "Period"),
			column("opening", "Opening", { format: "currency" }),
			column("debits", "Debits", { format: "currency" }),
			column("credits", "Credits", { format: "currency" }),
			column("ending", "Ending", { format: "currency" }),
		],
		formFields: ledgerFields,
		statusTabs: BOOK_TABS,
		statusOptions: BOOK_STATUSES,
		metrics: defaultMetrics("Reviewed", "ending"),
		previewSections: [
			section("Ledger Account", ["accountCode", "accountName", "period", "subsidiarySource"]),
			section("Balances", ["opening", "debits", "credits", "ending", "notes"]),
		],
		defaultRows: [
			row("GL-2026-0001", "Reviewed", {
				accountCode: "1010",
				accountName: "Cash on Hand - POS",
				period: "June 2026",
				opening: "150000.00",
				debits: "18450.00",
				credits: "1250.00",
				ending: "167200.00",
				subsidiarySource: "Cashier shifts and payments",
				notes: "Ties to X/Z cash accountability.",
			}),
			row("GL-2026-0002", "Reviewed", {
				accountCode: "1120",
				accountName: "Accounts Receivable - Trade",
				period: "June 2026",
				opening: "82000.00",
				debits: "25000.00",
				credits: "25000.00",
				ending: "82000.00",
				subsidiarySource: "Customer AR ledger",
				notes: "Credit sale and collection netted.",
			}),
			row("GL-2026-0003", "Posted", {
				accountCode: "4010",
				accountName: "Service Revenue",
				period: "June 2026",
				opening: "0.00",
				debits: "0.00",
				credits: "129700.00",
				ending: "129700.00",
				subsidiarySource: "Posted sales invoices",
				notes: "Revenue account carries credit balance.",
			}),
			row("GL-2026-0004", "Posted", {
				accountCode: "2050",
				accountName: "Output VAT Payable",
				period: "June 2026",
				opening: "0.00",
				debits: "133.93",
				credits: "13920.00",
				ending: "13786.07",
				subsidiarySource: "VAT report",
				notes: "Refund reversal debited to Output VAT.",
			}),
			row("GL-2026-0005", "Queued", {
				accountCode: "5020",
				accountName: "Sales Discounts",
				period: "June 2026",
				opening: "0.00",
				debits: "579.79",
				credits: "0.00",
				ending: "579.79",
				subsidiarySource: "Discount reports",
				notes: "Pending statutory discount review.",
			}),
		],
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
		columns: [
			column("runNo", "Run No.", { subKey: "period" }),
			column("debitTotal", "Debit Total", { format: "currency" }),
			column("creditTotal", "Credit Total", { format: "currency" }),
			column("variance", "Variance", { format: "currency" }),
			column("generatedBy", "Generated By"),
		],
		formFields: trialBalanceFields,
		statusTabs: BOOK_TABS,
		statusOptions: BOOK_STATUSES,
		metrics: defaultMetrics("Reviewed", "debitTotal"),
		previewSections: [
			section("Trial Balance Run", ["runNo", "period", "generatedBy"]),
			section("Balance Proof", ["debitTotal", "creditTotal", "variance", "notes"]),
		],
		defaultRows: [
			row("TB-2026-0001", "Reviewed", {
				runNo: "TB-APR-2026",
				period: "April 2026",
				debitTotal: "1845000.00",
				creditTotal: "1845000.00",
				variance: "0.00",
				generatedBy: "Erika Accountant",
				notes: "Approved monthly trial balance.",
			}),
			row("TB-2026-0002", "Posted", {
				runNo: "TB-MAY-2026-DRAFT",
				period: "May 2026",
				debitTotal: "2112500.00",
				creditTotal: "2112500.00",
				variance: "0.00",
				generatedBy: "Erika Accountant",
				notes: "Draft run ready for review.",
			}),
			row("TB-2026-0003", "Queued", {
				runNo: "TB-JUN-2026-PRE",
				period: "June 2026",
				debitTotal: "590129.79",
				creditTotal: "590079.79",
				variance: "50.00",
				generatedBy: "System Posting",
				notes: "Cash shortage variance under review.",
			}),
			row("TB-2026-0004", "Closed", {
				runNo: "TB-MAR-2026",
				period: "March 2026",
				debitTotal: "1722400.00",
				creditTotal: "1722400.00",
				variance: "0.00",
				generatedBy: "Erika Accountant",
				notes: "Closed period trial balance.",
			}),
		],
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
		columns: [
			column("statementType", "Statement", { subKey: "period" }),
			column("sourceTb", "Source TB"),
			column("amountSummary", "Amount", { format: "currency" }),
			column("preparedBy", "Prepared By"),
			column("reviewStatus", "Review"),
		],
		formFields: statementFields,
		statusTabs: REPORT_TABS,
		statusOptions: REPORT_STATUSES,
		metrics: defaultMetrics("Reviewed", "amountSummary"),
		previewSections: [
			section("Statement Run", ["statementType", "period", "sourceTb", "preparedBy"]),
			section("Review", ["amountSummary", "reviewStatus", "notes"]),
		],
		defaultRows: [
			row("FS-2026-0001", "Generated", {
				statementType: "Income Statement",
				period: "June 2026",
				sourceTb: "TB-JUN-2026-PRE",
				amountSummary: "129700.00",
				preparedBy: "Erika Accountant",
				reviewStatus: "Revenue and discount schedules attached",
				notes: "Generated from posted ledger balances.",
			}),
			row("FS-2026-0002", "Generated", {
				statementType: "Balance Sheet",
				period: "June 2026",
				sourceTb: "TB-JUN-2026-PRE",
				amountSummary: "272986.07",
				preparedBy: "Erika Accountant",
				reviewStatus: "Cash variance pending",
				notes: "Assets, liabilities, and equity mapped from GL.",
			}),
			row("FS-2026-0003", "Reviewed", {
				statementType: "Cash Flow Statement",
				period: "May 2026",
				sourceTb: "TB-MAY-2026-DRAFT",
				amountSummary: "452000.00",
				preparedBy: "Erika Accountant",
				reviewStatus: "Reviewed by Business Owner",
				notes: "Operating cash receipts reconciled to payments.",
			}),
			row("FS-2026-0004", "Filed", {
				statementType: "Statement of Changes in Equity",
				period: "April 2026",
				sourceTb: "TB-APR-2026",
				amountSummary: "350000.00",
				preparedBy: "Erika Accountant",
				reviewStatus: "Filed in monthly close pack",
				notes: "Owner contribution and retained earnings movements included.",
			}),
		],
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
		columns: [
			column("reportType", "Report", { subKey: "periodDate" }),
			column("branch", "Branch", { subKey: "terminal" }),
			column("receiptRange", "Receipt Range"),
			column("totals", "Totals", { format: "currency" }),
			column("outputStatus", "Output"),
		],
		formFields: birReportFields,
		statusTabs: REPORT_TABS,
		statusOptions: REPORT_STATUSES,
		metrics: defaultMetrics("Generated", "totals"),
		previewSections: [
			section("Report Scope", ["reportType", "periodDate", "branch", "terminal", "receiptRange"]),
			section("Output", ["totals", "generatedBy", "outputStatus", "notes"]),
		],
		defaultRows: [
			row("BIR-2026-0001", "Generated", {
				reportType: "X Reading",
				periodDate: "2026-06-08 AM Shift",
				branch: "Head Office",
				terminal: "HO-POS-01",
				receiptRange: "SI-HO-2026-000001 to SI-HO-2026-000042",
				totals: "25650.00",
				generatedBy: "Dina Cashier",
				outputStatus: "Printable cashier accountability",
				notes: "No terminal reset.",
			}),
			row("BIR-2026-0002", "Generated", {
				reportType: "Z Reading",
				periodDate: "2026-06-08",
				branch: "Head Office",
				terminal: "HO-POS-01",
				receiptRange: "SI-HO-2026-000001 to SI-HO-2026-000090",
				totals: "85350.00",
				generatedBy: "Carlo Manager",
				outputStatus: "Daily reset report",
				notes: "Reset counter 000012.",
			}),
			row("BIR-2026-0003", "Reviewed", {
				reportType: "Daily Sales Report",
				periodDate: "2026-06-08",
				branch: "All branches",
				terminal: "All terminals",
				receiptRange: "All issued receipt ranges",
				totals: "192900.00",
				generatedBy: "Erika Accountant",
				outputStatus: "Reviewed for BIR file",
				notes: "Includes sales, voids, refunds, discounts, VAT.",
			}),
			row("BIR-2026-0004", "Generated", {
				reportType: "VAT Report",
				periodDate: "June 2026",
				branch: "All branches",
				terminal: "All terminals",
				receiptRange: "June receipt ranges",
				totals: "13786.07",
				generatedBy: "Erika Accountant",
				outputStatus: "Output VAT schedule",
				notes: "Ties to GL account 2050.",
			}),
			row("BIR-2026-0005", "Generated", {
				reportType: "Discount Report",
				periodDate: "June 2026",
				branch: "All branches",
				terminal: "All terminals",
				receiptRange: "Discounted receipts",
				totals: "579.79",
				generatedBy: "Erika Accountant",
				outputStatus: "SC/PWD/NA split",
				notes: "Statutory and promo discounts separated.",
			}),
			row("BIR-2026-0006", "Generated", {
				reportType: "Void Report",
				periodDate: "June 2026",
				branch: "Head Office",
				terminal: "HO-POS-01",
				receiptRange: "Voided receipts only",
				totals: "2500.00",
				generatedBy: "Carlo Manager",
				outputStatus: "Manager approval attached",
				notes: "Void reasons and reversal JE included.",
			}),
			row("BIR-2026-0007", "Generated", {
				reportType: "Refund Report",
				periodDate: "June 2026",
				branch: "All branches",
				terminal: "All terminals",
				receiptRange: "Refunded receipts only",
				totals: "14450.00",
				generatedBy: "Erika Accountant",
				outputStatus: "Refund tender split",
				notes: "VAT reversals included.",
			}),
			row("BIR-2026-0008", "Exported", {
				reportType: "Sales Summary",
				periodDate: "June 2026",
				branch: "All branches",
				terminal: "All terminals",
				receiptRange: "Consolidated June ranges",
				totals: "592000.00",
				generatedBy: "Business Owner",
				outputStatus: "Exported PDF",
				notes: "Ready for operating manual evidence.",
			}),
		],
	},
	{
		slug: "task-manager",
		title: "Task Manager",
		shortTitle: "Task Manager",
		prefix: "TSK",
		category: "Audit and Compliance",
		description:
			"Create, assign, template, and track workflow tasks linked to accounting modules, source records, and audit activity.",
		coverage: "new",
		accessCapability: "module.accounting.workflow-task-management",
		capabilities: ["Task assignment", "Workflow templates", "Source record links"],
		linkedPages: [
			{ label: "Audit Trail", href: "/accounting/audit-trail" },
			{ label: "BI Analytics", href: "/accounting/bi-analytics" },
		],
		columns: [
			column("taskCode", "Task Code"),
			column("title", "Title"),
			column("category", "Category"),
			column("assignedTo", "Assigned To"),
			column("priority", "Priority"),
			column("deadline", "Due Date"),
			column("status", "Status", { format: "status" }),
		],
		formFields: [
			field("title", "Task Title", { required: true }),
			field("category", "Category", {
				type: "select",
				options: [
					"Setup Review",
					"Report Filing",
					"Reconciliation Follow-up",
					"Backup Review",
					"Overdue AR",
					"AP Discrepancy",
					"Tax Filing",
					"Other",
				],
			}),
			field("assignedTo", "Assigned To"),
			field("priority", "Priority", {
				type: "select",
				options: ["Low", "Medium", "High", "Critical"],
			}),
			field("deadline", "Due Date", { type: "date" }),
			field("relatedModule", "Source Module"),
			field("notes", "Notes", { type: "textarea" }),
		],
		statusTabs: makeTabs(["Open", "In Progress", "Blocked", "Done", "Cancelled", "Archived"]),
		statusOptions: ["Open", "In Progress", "Blocked", "Done", "Cancelled", "Archived"],
		metrics: [
			{ label: "Tasks", kind: "count", format: "number" },
			{ label: "In Progress", kind: "status", statuses: ["In Progress"], format: "number" },
			{ label: "Blocked", kind: "status", statuses: ["Blocked"], format: "number" },
			{ label: "Done", kind: "status", statuses: ["Done"], format: "number" },
		],
		previewSections: [
			section("Task", ["taskCode", "title", "category", "priority", "status"]),
			section("Assignment", ["assignedTo", "deadline", "relatedModule", "notes"]),
		],
		defaultRows: [
			row("TASK-2026-0001", "Open", {
				taskCode: "TASK-2026-0001",
				title: "Investigate overdue AR exposure",
				category: "Overdue AR",
				assignedTo: "Maria Santos",
				priority: "High",
				deadline: "2026-04-22",
				relatedModule: "Accounts Receivable",
				notes: "Follow up balances above collection threshold.",
			}),
			row("TASK-2026-0002", "Blocked", {
				taskCode: "TASK-2026-0002",
				title: "File Q1 VAT return",
				category: "Tax Filing",
				assignedTo: "Carlos Dela Cruz",
				priority: "Critical",
				deadline: "2026-04-15",
				relatedModule: "Tax Management",
				notes: "Blocked pending corrected sales discount classification.",
			}),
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
		coverage: "new",
		accessCapability: "audit.trail",
		capabilities: ["Immutable event log", "Value before/after", "User and terminal trace"],
		linkedPages: [],
		columns: [
			column("timestamp", "Timestamp", { subKey: "user" }),
			column("role", "Role"),
			column("moduleName", "Module"),
			column("activity", "Activity"),
			column("ipTerminal", "IP / Terminal"),
			column("severity", "Severity"),
		],
		formFields: auditFields,
		statusTabs: COMPLIANCE_TABS,
		statusOptions: COMPLIANCE_STATUSES,
		metrics: defaultMetrics("Reviewed"),
		previewSections: [
			section("Event", ["timestamp", "user", "role", "moduleName", "activity", "severity"]),
			section("Values and Source", ["oldValue", "newValue", "ipTerminal", "notes"]),
		],
		defaultRows: [
			row("AUD-2026-0001", "Completed", {
				timestamp: "2026-06-08 08:02:10",
				user: "Anton Superadmin",
				role: "Super Administrator",
				moduleName: "Users and Roles",
				activity: "Role updated",
				oldValue: "Cashier",
				newValue: "Branch Manager",
				ipTerminal: "192.168.1.10 / Admin Console",
				severity: "High",
				notes: "Privilege change recorded with before and after values.",
			}),
			row("AUD-2026-0002", "Completed", {
				timestamp: "2026-06-08 09:14:02",
				user: "Carlo Manager",
				role: "Super Administrator",
				moduleName: "Void Transactions",
				activity: "Void approved",
				oldValue: "Pending",
				newValue: "Voided",
				ipTerminal: "192.168.1.25 / HO-POS-01",
				severity: "High",
				notes: "Void approval linked to JE reversal.",
			}),
			row("AUD-2026-0003", "Reviewed", {
				timestamp: "2026-06-08 10:05:55",
				user: "Erika Accountant",
				role: "Super Administrator",
				moduleName: "Tax Configuration",
				activity: "Tax rule changed",
				oldValue: "NONVAT inactive",
				newValue: "NONVAT for review",
				ipTerminal: "192.168.1.16 / Browser",
				severity: "Medium",
				notes: "Tax change requires audit review.",
			}),
			row("AUD-2026-0004", "Completed", {
				timestamp: "2026-06-08 23:00:05",
				user: "Gio IT",
				role: "Super Administrator",
				moduleName: "Backup and DR",
				activity: "Backup completed",
				oldValue: "Scheduled",
				newValue: "Completed",
				ipTerminal: "10.0.0.5 / Backup Worker",
				severity: "Medium",
				notes: "Nightly encrypted backup completed.",
			}),
			row("AUD-2026-0005", "Failed", {
				timestamp: "2026-06-08 23:45:12",
				user: "Unknown",
				role: "Unauthenticated",
				moduleName: "Dashboard",
				activity: "Failed access",
				oldValue: "No session",
				newValue: "Rejected",
				ipTerminal: "203.0.113.10 / Browser",
				severity: "Critical",
				notes: "Failed access attempt retained for review.",
			}),
		],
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
		columns: [
			column("jobNo", "Job", { subKey: "backupType" }),
			column("storageTarget", "Storage"),
			column("rpoRto", "RPO / RTO"),
			column("started", "Started"),
			column("completed", "Completed"),
			column("restoreResult", "Restore Result"),
		],
		formFields: backupFields,
		statusTabs: COMPLIANCE_TABS,
		statusOptions: COMPLIANCE_STATUSES,
		metrics: defaultMetrics("Completed"),
		previewSections: [
			section("Backup Job", ["jobNo", "backupType", "storageTarget", "rpoRto"]),
			section("Execution Evidence", ["started", "completed", "restoreResult", "notes"]),
		],
		defaultRows: [
			row("BDR-2026-0001", "Completed", {
				jobNo: "BKP-NIGHTLY-0608",
				backupType: "Nightly incremental backup",
				storageTarget: "Encrypted cloud storage - Manila region",
				rpoRto: "RPO 24h / RTO 4h",
				started: "2026-06-08 23:00",
				completed: "2026-06-08 23:08",
				restoreResult: "Checksum verified",
				notes: "Included database and receipt print templates.",
			}),
			row("BDR-2026-0002", "Completed", {
				jobNo: "BKP-WEEKLY-0607",
				backupType: "Weekly full backup",
				storageTarget: "Encrypted cloud storage + offline archive",
				rpoRto: "RPO 24h / RTO 8h",
				started: "2026-06-07 22:00",
				completed: "2026-06-07 22:41",
				restoreResult: "Verified",
				notes: "Weekly full backup retained for compliance evidence.",
			}),
			row("BDR-2026-0003", "Reviewed", {
				jobNo: "RST-TEST-0606",
				backupType: "Restore test",
				storageTarget: "Staging database",
				rpoRto: "RPO 24h / RTO 4h",
				started: "2026-06-06 09:00",
				completed: "2026-06-06 10:10",
				restoreResult: "Successful restore",
				notes: "Restore test signed off by IT Administrator.",
			}),
			row("BDR-2026-0004", "Scheduled", {
				jobNo: "DR-DRILL-Q3",
				backupType: "Disaster recovery drill",
				storageTarget: "Secondary environment",
				rpoRto: "RPO 24h / RTO 8h",
				started: "2026-09-15 09:00",
				completed: "Pending",
				restoreResult: "Scheduled",
				notes: "Quarterly DR drill pending.",
			}),
			row("BDR-2026-0005", "Failed", {
				jobNo: "BKP-ALERT-0605",
				backupType: "Nightly incremental backup",
				storageTarget: "Encrypted cloud storage - Manila region",
				rpoRto: "RPO 24h / RTO 4h",
				started: "2026-06-05 23:00",
				completed: "Failed at 23:04",
				restoreResult: "Retry completed under BKP-NIGHTLY-0606",
				notes: "Network interruption logged and resolved.",
			}),
		],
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
	const categories: Record<AccountingModuleCategory, AccountingModuleDefinition[]> = {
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

	return Object.entries(categories) as Array<
		[AccountingModuleCategory, AccountingModuleDefinition[]]
	>
}
