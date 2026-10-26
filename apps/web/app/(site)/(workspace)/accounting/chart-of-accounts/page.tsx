"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"
import { CHART_OF_ACCOUNT_RECORDS } from "./chart-of-account-records"

async function loadChartOfAccounts(): Promise<SetupRecord[]> {
	const response = await fetch("/api/setup/module-records?module=chart-of-accounts", {
		cache: "no-store",
	})
	if (!response.ok) throw new Error("Unable to load chart of accounts. Please try again.")
	const data = (await response.json()) as { records?: SetupRecord[] }
	return data.records ?? []
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	return [
		{
			label: "Company accounts configured",
			detail:
				"At least one active posting account is required. Custom account codes are supported.",
			met: active.some(row => row.isPostingAccount === "Yes"),
		},
		{
			label: "Normal balances assigned",
			detail: "Active accounts have a debit or credit normal balance.",
			met: active.length > 0 && active.every(row => Boolean(row.normalBalance)),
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
			initialLoad={loadChartOfAccounts}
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
				{ key: "postingUse", label: "Posting Use", readOnly: true },
				{ key: "taxMapping", label: "Tax Mapping", readOnly: true },
				{ key: "requiredUse", label: "Required Use", readOnly: true },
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
					label: "Posting Accounts",
					value: String(
						rows.filter(row => row.status === "Active" && row.isPostingAccount === "Yes").length
					),
					detail: "Active company accounts enabled for posting.",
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
				"Required system accounts: 1010, 1020, 1100, 1300, 2000, 2100, 3100, 4000, 4010, 4020, 4030, 5000.",
			]}
			auditEvents={[
				"Create, edit, activate, deactivate, archive, and restore accounts.",
				"System-required flag changes and blocked archive attempts.",
				"Required account coverage changes and tax mapping updates.",
				"Chart export for accountant review.",
			]}
			seedNotes={[
				"Setup includes all 12 required system accounts: cash, bank, AR, inventory, AP, VAT, equity, product and service revenue, returns, discounts, and COGS.",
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
					label: "General Journal",
					href: "/accounting/general-journal",
					note: "Use mapped accounts in balanced journal entries.",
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
