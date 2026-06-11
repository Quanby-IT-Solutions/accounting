"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const REQUIRED_ACCOUNT_CODES = [
	"1010",
	"1020",
	"1100",
	"1300",
	"2100",
	"4000",
	"4020",
	"4030",
	"5000",
]

const records: SetupRecord[] = [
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
		requiredUse: "Cash sales",
		notes: "Used by POS cash tenders and X Reading accountability.",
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
		requiredUse: "Bank and treasury",
		notes: "Used by bank transfer, card settlement, and reconciliation.",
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
		requiredUse: "AR control",
		notes: "Customer subsidiary ledger required.",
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
		requiredUse: "Inventory control",
		notes: "Mapped to stock products.",
	},
	{
		id: "coa-2100",
		referenceNo: "COA-2026-0005",
		status: "Active",
		accountCode: "2100",
		accountName: "Output VAT Payable",
		accountType: "Liability",
		normalBalance: "Credit",
		postingUse: "Output VAT credit and reversal",
		taxMapping: "VAT12",
		isPostingAccount: "Yes",
		requiredUse: "Output VAT",
		notes: "Required by VAT tax configurations.",
	},
	{
		id: "coa-4000",
		referenceNo: "COA-2026-0006",
		status: "Active",
		accountCode: "4000",
		accountName: "Sales Revenue",
		accountType: "Income",
		normalBalance: "Credit",
		postingUse: "Product sales revenue",
		taxMapping: "VATable and non-VAT sales",
		isPostingAccount: "Yes",
		requiredUse: "Sales revenue",
		notes: "Default sales account for products.",
	},
	{
		id: "coa-4020",
		referenceNo: "COA-2026-0007",
		status: "Active",
		accountCode: "4020",
		accountName: "Sales Returns",
		accountType: "Contra Income",
		normalBalance: "Debit",
		postingUse: "Refunds and returns",
		taxMapping: "VAT reversal",
		isPostingAccount: "Yes",
		requiredUse: "Returns",
		notes: "Used by refunds and sales returns.",
	},
	{
		id: "coa-4030",
		referenceNo: "COA-2026-0008",
		status: "Active",
		accountCode: "4030",
		accountName: "Sales Discounts",
		accountType: "Contra Income",
		normalBalance: "Debit",
		postingUse: "Statutory and promotional discounts",
		taxMapping: "Discount VAT impact",
		isPostingAccount: "Yes",
		requiredUse: "Discounts",
		notes: "Accountant review required for statutory discount treatment.",
	},
	{
		id: "coa-5000",
		referenceNo: "COA-2026-0009",
		status: "Active",
		accountCode: "5000",
		accountName: "Cost of Sales",
		accountType: "Expense",
		normalBalance: "Debit",
		postingUse: "COGS posting for inventory items",
		taxMapping: "None",
		isPostingAccount: "Yes",
		requiredUse: "COGS",
		notes: "Mapped to stock products.",
	},
]

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const activeCodes = new Set(
		rows.filter(row => row.status === "Active").map(row => row.accountCode)
	)
	const missing = REQUIRED_ACCOUNT_CODES.filter(code => !activeCodes.has(code))
	return [
		{
			label: "Required system accounts",
			detail:
				missing.length === 0
					? "All required POS posting accounts are active."
					: `Missing ${missing.join(", ")}.`,
			met: missing.length === 0,
		},
		{
			label: "Posting accounts enabled",
			detail: "Required accounts are marked as posting accounts.",
			met: REQUIRED_ACCOUNT_CODES.every(code =>
				rows.some(row => row.accountCode === code && row.isPostingAccount === "Yes")
			),
		},
		{
			label: "Normal balances assigned",
			detail: "Every active account has debit or credit normal balance.",
			met: rows.filter(row => row.status === "Active").every(row => Boolean(row.normalBalance)),
		},
		{
			label: "Tax mapping account available",
			detail: "Output VAT account is active for tax configuration.",
			met: rows.some(row => row.accountCode === "2100" && row.status === "Active"),
		},
	]
}

export default function ChartOfAccountsPage() {
	return (
		<SetupModulePage
			title="Chart of Accounts"
			shortTitle="Account"
			description="Maintain posting accounts used by POS sales, VAT, receivables, inventory, discounts, refunds, and books."
			category="Setup"
			accessCapability="setup.chart_of_accounts"
			setupStep="accounts"
			prefix="COA"
			records={records}
			showOnboardingRecords
			columns={[
				{ key: "accountCode", label: "Account", subKey: "accountName" },
				{ key: "accountType", label: "Class", subKey: "normalBalance" },
				{ key: "postingUse", label: "Posting Use", subKey: "requiredUse" },
				{ key: "taxMapping", label: "Tax Mapping" },
				{ key: "isPostingAccount", label: "Posting" },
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
				{ key: "postingUse", label: "Posting Use", required: true },
				{ key: "taxMapping", label: "Tax Mapping" },
				{
					key: "isPostingAccount",
					label: "Posting Account",
					type: "select",
					options: ["Yes", "No"],
					required: true,
				},
				{ key: "requiredUse", label: "Required Use" },
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{ label: "Accounts", value: String(rows.length), detail: "Total chart records." },
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Accounts available for posting.",
				},
				{
					label: "System Accounts",
					value: `${REQUIRED_ACCOUNT_CODES.filter(code => rows.some(row => row.accountCode === code && row.status === "Active")).length}/${REQUIRED_ACCOUNT_CODES.length}`,
					detail: "Required setup account coverage.",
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
					fields: ["postingUse", "requiredUse", "taxMapping", "isPostingAccount", "notes"],
				},
			]}
			validationNotes={[
				"Account code and account name are required.",
				"Account code must be unique within the company.",
				"Required system accounts cannot be archived while mapped.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore accounts.",
				"Required mapping changes and blocked deactivation attempts.",
				"Chart export for accountant review.",
			]}
			seedNotes={[
				"Seed includes required POS, VAT, inventory, AR, discount, return, and COGS accounts.",
				"Seed accounts use active posting flags and normal balances.",
				"Review state is available through the Sales Discounts account.",
			]}
			linkedActions={[
				{
					label: "Tax Configuration",
					href: "/accounting/tax-configuration",
					note: "Map VAT codes to Output VAT.",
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
				requiredUse: "Service revenue",
				notes: "Optional starter account for service items and implementation fees.",
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(
					row => row.accountCode === draft.accountCode && row.id !== draft.id
				)
				if (duplicate) return "Account code must be unique."
				return null
			}}
		/>
	)
}
