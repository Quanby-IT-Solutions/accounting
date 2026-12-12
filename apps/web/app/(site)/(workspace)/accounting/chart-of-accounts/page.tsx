"use client"

import { useCompanyTaxRegistration } from "@/features/company-profile/api/use-company-tax-registration"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"
import { SetupPresetPanel } from "../components/setup-preset-panel"
import { ChartCsv } from "./chart-csv"
import { CHART_OF_ACCOUNT_RECORDS } from "./chart-of-account-records"

async function loadChartOfAccounts(nonVat = false): Promise<SetupRecord[]> {
	const response = await fetch("/api/setup/module-records?module=chart-of-accounts", {
		cache: "no-store",
	})
	if (!response.ok) throw new Error("Unable to load chart of accounts. Please try again.")
	const data = (await response.json()) as { records?: SetupRecord[] }
	return (data.records ?? []).map(row =>
		nonVat && ["4000", "4010", "4020", "4030"].includes(String(row.accountCode))
			? { ...row, taxMapping: "NON-VAT sales · no output VAT" }
			: row
	)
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
	const { regime, error } = useCompanyTaxRegistration()
	const nonVat = regime === "non_vat"
	const presetRecords = nonVat
		? [
				...CHART_OF_ACCOUNT_RECORDS.filter(
					row => !["1310", "2100"].includes(row.accountCode ?? "")
				),
				{
					accountCode: "2190",
					accountName: "Percentage Tax Payable",
					accountType: "Liability",
					normalBalance: "Credit",
				},
				{
					accountCode: "5100",
					accountName: "Percentage Tax Expense",
					accountType: "Expense",
					normalBalance: "Debit",
				},
			]
		: CHART_OF_ACCOUNT_RECORDS
	if (regime === "loading")
		return (
			<p role="status" className="text-muted-foreground p-6 text-sm">
				Loading company tax registration…
			</p>
		)
	return (
		<SetupModulePage
			key={regime}
			title="Chart of Accounts"
			shortTitle="Account"
			description={
				nonVat
					? "Maintain accounts for NON-VAT sales, receivables, payables, inventory, discounts, refunds, and applicable business taxes."
					: "Maintain posting accounts used by POS sales, VAT, receivables, payables, inventory, discounts, refunds, and books."
			}
			category="Setup"
			accessCapability="setup.chart_of_accounts"
			setupStep="accounts"
			prefix="COA"
			records={[]}
			beforeContent={({ records, refreshRecords }) =>
				regime === "unconfigured" ? (
					<p role="status" className="text-muted-foreground text-sm">
						{error ??
							"Choose Business Tax Registration in Company Profile to preview the applicable preset."}
					</p>
				) : (
					<>
						<ChartCsv
							records={records}
							refresh={async () => {
								await refreshRecords()
							}}
						/>
						<SetupPresetPanel
							module="accounts"
							savedRecords={records}
							onApplied={refreshRecords}
							title={nonVat ? "NON-VAT chart of accounts" : "Standard chart of accounts"}
							description={
								nonVat
									? "Start with 13 posting accounts, including percentage tax payable and expense for use when applicable. No Input VAT or Output VAT account is added. Percentage tax is recorded separately from sales invoices; confirm the applicable tax regime, including any valid 8% election."
									: "Start with 13 posting accounts for cash, receivables, inventory, payables, tax, equity, sales and costs. You can also add your own accounts."
							}
							rows={presetRecords.map(row => ({
								code: row.accountCode!,
								name:
									row.accountCode === "1010"
										? "Cash on Hand"
										: row.accountCode === "1100"
											? "Accounts Receivable"
											: row.accountName!,
								detail: `${row.accountType} · ${row.normalBalance}`,
							}))}
						/>
					</>
				)
			}
			initialLoad={() => loadChartOfAccounts(nonVat)}
			showOnboardingRecords
			responsiveTable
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
					options: [
						"Asset",
						"Contra Asset",
						"Liability",
						"Equity",
						"Contra Equity",
						"Income",
						"Expense",
						"Contra Income",
					],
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
				"Use the optional standard preset or create accounts that fit your company.",
			]}
			auditEvents={[
				"Create, edit, activate, deactivate, archive, and restore accounts.",
				"System-required flag changes and blocked archive attempts.",
				"Required account coverage changes and tax mapping updates.",
				"Chart export for accountant review.",
			]}
			seedNotes={[
				nonVat
					? "The NON-VAT preset contains 13 posting accounts; percentage tax accounts are optional and can be archived if inapplicable."
					: "The optional preset contains 13 standard posting accounts.",
				"A new company starts empty. Apply a preset explicitly or add your own accounts.",
				"Applying a preset adds missing codes and preserves existing accounts, including archived records.",
			]}
			linkedActions={[
				{
					label: "Tax Configuration",
					href: "/accounting/tax-configuration",
					note: nonVat
						? "Classify NON-VAT and exempt sales without output VAT."
						: "Map VAT codes to Output VAT (2100).",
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
			deriveDraft={(draft, changedKey) =>
				changedKey === "accountType" &&
				(draft.accountType === "Contra Asset" || draft.accountType === "Contra Equity")
					? { ...draft, normalBalance: draft.accountType === "Contra Asset" ? "Credit" : "Debit" }
					: draft
			}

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
