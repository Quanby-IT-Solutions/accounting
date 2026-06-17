"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const REQUIRED_ACCOUNT_CODES = [
	"1010", // Cash on Hand
	"1020", // Cash in Bank
	"1100", // Accounts Receivable
	"1300", // Inventory
	"2000", // Accounts Payable
	"2100", // Output VAT Payable
	"3100", // Retained Earnings
	"4000", // Sales Revenue
	"4020", // Sales Returns
	"4030", // Sales Discounts
	"5000", // Cost of Sales
]

const SYSTEM_REQUIRED_SET = new Set(REQUIRED_ACCOUNT_CODES)

export const CHART_OF_ACCOUNT_RECORDS: SetupRecord[] = [
	{
		id: "coa-1010",
		referenceNo: "COA-2026-0001",
		status: "Active",
		accountCode: "1010",
		accountName: "Cash on Hand - POS",
		accountType: "Asset",
		normalBalance: "Debit",
		postingUse: "Cash sale debit and cashier accountability",
		taxMapping: "None",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Cash sales",
		accountNotes: "Used by POS cash tenders and X Reading accountability.",
	},
	{
		id: "coa-1020",
		referenceNo: "COA-2026-0002",
		status: "Active",
		accountCode: "1020",
		accountName: "Cash in Bank",
		accountType: "Asset",
		normalBalance: "Debit",
		postingUse: "Bank deposits, card settlements, and treasury",
		taxMapping: "None",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Bank and treasury",
		accountNotes: "Used by bank transfer, card settlement, and reconciliation.",
	},
	{
		id: "coa-1100",
		referenceNo: "COA-2026-0003",
		status: "Active",
		accountCode: "1100",
		accountName: "Accounts Receivable - Trade",
		accountType: "Asset",
		normalBalance: "Debit",
		postingUse: "Credit sales and collections",
		taxMapping: "None",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "AR control",
		accountNotes: "Customer subsidiary ledger required.",
	},
	{
		id: "coa-1300",
		referenceNo: "COA-2026-0004",
		status: "Active",
		accountCode: "1300",
		accountName: "Inventory",
		accountType: "Asset",
		normalBalance: "Debit",
		postingUse: "Inventory item purchases and returns",
		taxMapping: "None",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Inventory control",
		accountNotes: "Mapped to stock products.",
	},
	{
		id: "coa-2000",
		referenceNo: "COA-2026-0005",
		status: "Active",
		accountCode: "2000",
		accountName: "Accounts Payable",
		accountType: "Liability",
		normalBalance: "Credit",
		postingUse: "Supplier invoices and payments",
		taxMapping: "None",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "AP control",
		accountNotes: "Supplier subsidiary ledger and payment processing.",
	},
	{
		id: "coa-2100",
		referenceNo: "COA-2026-0006",
		status: "Active",
		accountCode: "2100",
		accountName: "Output VAT Payable",
		accountType: "Liability",
		normalBalance: "Credit",
		postingUse: "Output VAT credit and reversal",
		taxMapping: "VAT12",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Output VAT",
		accountNotes: "Required by VAT tax configurations.",
	},
	{
		id: "coa-3100",
		referenceNo: "COA-2026-0007",
		status: "Active",
		accountCode: "3100",
		accountName: "Retained Earnings",
		accountType: "Equity",
		normalBalance: "Credit",
		postingUse: "Closing entry and equity balance",
		taxMapping: "None",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Equity close",
		accountNotes: "Period-end closing entries and beginning retained earnings.",
	},
	{
		id: "coa-4000",
		referenceNo: "COA-2026-0008",
		status: "Active",
		accountCode: "4000",
		accountName: "Sales Revenue",
		accountType: "Income",
		normalBalance: "Credit",
		postingUse: "Product sales revenue",
		taxMapping: "VATable and non-VAT sales",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Sales revenue",
		accountNotes: "Default sales account for products.",
	},
	{
		id: "coa-4020",
		referenceNo: "COA-2026-0009",
		status: "Active",
		accountCode: "4020",
		accountName: "Sales Returns",
		accountType: "Contra Income",
		normalBalance: "Debit",
		postingUse: "Refunds and returns",
		taxMapping: "VAT reversal",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Returns",
		accountNotes: "Used by refunds and sales returns.",
	},
	{
		id: "coa-4030",
		referenceNo: "COA-2026-0010",
		status: "Active",
		accountCode: "4030",
		accountName: "Sales Discounts",
		accountType: "Contra Income",
		normalBalance: "Debit",
		postingUse: "Statutory and promotional discounts",
		taxMapping: "Discount VAT impact",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "Discounts",
		accountNotes: "Accountant review required for statutory discount treatment.",
	},
	{
		id: "coa-5000",
		referenceNo: "COA-2026-0011",
		status: "Active",
		accountCode: "5000",
		accountName: "Cost of Sales",
		accountType: "Expense",
		normalBalance: "Debit",
		postingUse: "COGS posting for inventory items",
		taxMapping: "None",
		isPostingAccount: "Yes",
		isSystemRequired: "Yes",
		requiredUse: "COGS",
		accountNotes: "Mapped to stock products.",
	},
	{
		id: "coa-4010",
		referenceNo: "COA-2026-0012",
		status: "Draft",
		accountCode: "4010",
		accountName: "Service Revenue",
		accountType: "Income",
		normalBalance: "Credit",
		postingUse: "Service sales revenue",
		taxMapping: "VATable and non-VAT sales",
		isPostingAccount: "Yes",
		isSystemRequired: "No",
		requiredUse: "Service revenue",
		accountNotes: "Optional starter account for service items.",
	},
]

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const activeCodes = new Set(
		rows.filter(row => row.status === "Active").map(row => row.accountCode)
	)
	const missing = REQUIRED_ACCOUNT_CODES.filter(code => !activeCodes.has(code))
	const allPostingActive = REQUIRED_ACCOUNT_CODES.every(code =>
		rows.some(row => row.accountCode === code && row.isPostingAccount === "Yes")
	)
	return [
		{
			label: "All 11 required system accounts active",
			detail:
				missing.length === 0
					? "All required POS posting accounts are active."
					: `Missing: ${missing.join(", ")}.`,
			met: missing.length === 0,
		},
		{
			label: "Posting accounts enabled",
			detail: "Required accounts are marked as posting accounts.",
			met: allPostingActive,
		},
		{
			label: "Normal balances assigned",
			detail: "Every active account has a debit or credit normal balance.",
			met: rows.filter(row => row.status === "Active").every(row => Boolean(row.normalBalance)),
		},
		{
			label: "Output VAT account active",
			detail: "Account 2100 is active and available for tax configuration.",
			met: rows.some(row => row.accountCode === "2100" && row.status === "Active"),
		},
	]
}

export default function ChartOfAccountsPage() {
	return (
		<SetupModulePage
			title="Chart of Accounts"
			shortTitle="Account"
			description="Maintain posting accounts used by POS sales, VAT, receivables, payables, inventory, discounts, refunds, and books."
			category="Setup"
			accessCapability="setup.chart_of_accounts"
			setupStep="accounts"
			prefix="COA"
			records={CHART_OF_ACCOUNT_RECORDS}
			showOnboardingRecords
			columns={[
				{ key: "accountCode", label: "Account", subKey: "accountName" },
				{ key: "accountType", label: "Class", subKey: "normalBalance" },
				{ key: "postingUse", label: "Posting Use", subKey: "requiredUse" },
				{ key: "taxMapping", label: "Tax Mapping" },
				{ key: "isSystemRequired", label: "System" },
			]}
			fields={[
				{ key: "accountCode", label: "Account Code", required: true },
				{ key: "accountName", label: "Account Name", required: true },
				{
					key: "accountType",
					label: "Account Class",
					type: "select",
					required: true,
					options: ["Asset", "Liability", "Equity", "Income", "Expense", "Contra Income"],
				},
				{
					key: "normalBalance",
					label: "Normal Balance",
					type: "select",
					required: true,
					options: ["Debit", "Credit"],
				},
				{
					key: "isPostingAccount",
					label: "Posting Account",
					type: "select",
					required: true,
					options: ["Yes", "No"],
				},
				{
					key: "isSystemRequired",
					label: "System Required",
					type: "select",
					required: true,
					options: ["Yes", "No"],
				},
				{ key: "postingUse", label: "Posting Use", required: true },
				{ key: "taxMapping", label: "Tax Mapping" },
				{ key: "requiredUse", label: "Required Use" },
				{ key: "accountNotes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{
					label: "Accounts",
					value: String(rows.filter(r => r.status !== "Archived").length),
					detail: "Active and draft account records.",
				},
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Accounts available for posting.",
				},
				{
					label: "System Accounts",
					value: `${REQUIRED_ACCOUNT_CODES.filter(code => rows.some(row => row.accountCode === code && row.status === "Active")).length}/${REQUIRED_ACCOUNT_CODES.length}`,
					detail: "Required system account coverage.",
				},
				{
					label: "Review Items",
					value: String(rows.filter(row => row.status === "For Review").length),
					detail: "Accounts waiting for accountant review.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{
					title: "Account Setup",
					fields: ["accountCode", "accountName", "accountType", "normalBalance"],
				},
				{
					title: "Posting Control",
					fields: [
						"postingUse",
						"requiredUse",
						"isPostingAccount",
						"isSystemRequired",
						"taxMapping",
					],
				},
				{
					title: "Notes",
					fields: ["accountNotes"],
				},
			]}
			validationNotes={[
				"Account code and account name are required.",
				"Account code must be unique within the company.",
				"Account class and normal balance are required for all accounts.",
				"System-required accounts cannot be archived while active mappings exist.",
				"Required system accounts: 1010, 1020, 1100, 1300, 2000, 2100, 3100, 4000, 4020, 4030, 5000.",
			]}
			auditEvents={[
				"Create, edit, activate, deactivate, archive, and restore accounts.",
				"System-required flag changes and blocked archive attempts.",
				"Required account coverage changes and tax mapping updates.",
				"Chart export for accountant review.",
			]}
			seedNotes={[
				"Seed includes all 11 required system accounts: cash, bank, AR, inventory, AP, VAT, equity, sales, returns, discounts, COGS.",
				"All seed accounts use active posting flags and correct normal balances.",
				"Draft service revenue account demonstrates optional account creation.",
				"System-required flags prevent accidental deactivation via archive.",
			]}
			linkedActions={[
				{
					label: "Tax Configuration",
					href: "/accounting/tax-configuration",
					note: "Map VAT codes to Output VAT (2100).",
				},
				{
					label: "Products and Services",
					href: "/accounting/products-services",
					note: "Assign sales, inventory, and COGS accounts.",
				},
				{
					label: "Accounting Engine",
					href: "/accounting/accounting-engine",
					note: "Generate journal batches from mapped accounts.",
				},
			]}
			defaultDraft={{
				status: "Draft",
				normalBalance: "Debit",
				isPostingAccount: "Yes",
				isSystemRequired: "No",
				taxMapping: "None",
			}}
			onboardingDefaultDraft={{
				status: "Active",
				accountCode: "4010",
				accountName: "Service Revenue",
				accountType: "Income",
				normalBalance: "Credit",
				postingUse: "Service sales revenue",
				taxMapping: "VATable and non-VAT sales",
				isPostingAccount: "Yes",
				isSystemRequired: "No",
				requiredUse: "Service revenue",
				accountNotes: "Optional starter account for service items.",
			}}
			validateDraft={(draft, rows) => {
				const code = String(draft.accountCode ?? "").trim()
				if (code) {
					const duplicate = rows.some(row => row.accountCode === code && row.id !== draft.id)
					if (duplicate) return "Account code must be unique."
				}
				if (draft.status === "Inactive" || draft.status === "Archived") {
					if (draft.isSystemRequired === "Yes") {
						return "System-required accounts cannot be archived or deactivated while active mappings depend on them."
					}
				}
				return null
			}}
			canArchive={record => {
				if (record.isSystemRequired === "Yes") {
					return `Account ${record.accountCode} is a system-required account. Remove all active mappings before archiving.`
				}
				return null
			}}
		/>
	)
}
