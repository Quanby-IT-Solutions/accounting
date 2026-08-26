"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const VAT_TREATMENTS = new Set(["VATable"])
const NON_VAT_TREATMENTS = new Set(["VAT Exempt", "Zero Rated", "Non-VAT", "Out of Scope"])
const PAYMENT_MAPPED_TREATMENTS = new Set(["VATable", "Non-VAT"])

const records: SetupRecord[] = [
	{
		id: "tax-vat12",
		referenceNo: "TAX-2026-0001",
		status: "Active",
		code: "VAT12",
		name: "VAT 12%",
		taxType: "VATable",
		rate: "12.0000",
		outputVatAccount: "2100 - Output VAT Payable",
		birPaymentTaxTypeCode: "VAT",
		birPaymentAtc: "VT010",
		effectiveFrom: "2026-01-01",
		effectiveTo: "",
		isDefault: "Yes",
		discountVatRule:
			"VATable base reduced by approved statutory discounts (senior citizen, PWD, solo parent).",
		taxNotes:
			"Standard VAT code for retail products. Required by BIR for VAT-registered taxpayers.",
	},
	{
		id: "tax-vatex",
		referenceNo: "TAX-2026-0002",
		status: "Active",
		code: "VATEX",
		name: "VAT Exempt",
		taxType: "VAT Exempt",
		rate: "0.0000",
		outputVatAccount: "",
		effectiveFrom: "2026-01-01",
		effectiveTo: "",
		isDefault: "No",
		discountVatRule:
			"No output VAT; report as exempt sales. Statutory discounts reduce exempt base.",
		taxNotes: "Used by exempt medicines, medical devices, and items under RA 10963.",
	},
	{
		id: "tax-zero",
		referenceNo: "TAX-2026-0003",
		status: "Active",
		code: "ZERO",
		name: "Zero Rated",
		taxType: "Zero Rated",
		rate: "0.0000",
		outputVatAccount: "",
		effectiveFrom: "2026-01-01",
		effectiveTo: "",
		isDefault: "No",
		discountVatRule: "Report as zero-rated sales. Output VAT is zero; input VAT is creditable.",
		taxNotes: "Export sales, sales to ecozone enterprises, and BOI-registered buyers.",
	},
	{
		id: "tax-nonvat",
		referenceNo: "TAX-2026-0004",
		status: "Active",
		code: "NONVAT",
		name: "Non-VAT",
		taxType: "Non-VAT",
		rate: "0.0000",
		outputVatAccount: "",
		birPaymentTaxTypeCode: "PT",
		birPaymentAtc: "PT010",
		effectiveFrom: "2026-01-01",
		effectiveTo: "",
		isDefault: "No",
		discountVatRule: "Outside VAT computation. Subject to percentage tax under TRAIN Law.",
		taxNotes: "Non-VAT registered taxpayers. Sales below VAT threshold.",
	},
	{
		id: "tax-oos",
		referenceNo: "TAX-2026-0005",
		status: "Active",
		code: "OOS",
		name: "Out of Scope",
		taxType: "Out of Scope",
		rate: "0.0000",
		outputVatAccount: "",
		effectiveFrom: "2026-01-01",
		effectiveTo: "",
		isDefault: "No",
		discountVatRule: "Not within VAT or percentage tax scope. No output tax applies.",
		taxNotes: "Government service charges, internal transfers, and non-taxable reimbursements.",
	},
	{
		id: "tax-review",
		referenceNo: "TAX-2026-0006",
		status: "For Review",
		code: "PROMO-VAT",
		name: "Promo VAT Rule",
		taxType: "VATable",
		rate: "12.0000",
		outputVatAccount: "2100 - Output VAT Payable",
		effectiveFrom: "2026-07-01",
		effectiveTo: "2026-12-31",
		isDefault: "No",
		discountVatRule: "Promotion-specific VAT rule pending accountant review.",
		taxNotes: "Temporary VAT rule for promotional pricing period. Subject to expiry.",
	},
]

async function loadTaxConfigurations(): Promise<SetupRecord[]> {
	const response = await fetch("/api/setup/module-records?module=tax-configuration", {
		cache: "no-store",
	})
	if (!response.ok) return []
	const data = (await response.json()) as { records?: SetupRecord[] }
	return data.records ?? []
}

async function saveTaxConfiguration(draft: SetupRecord) {
	const response = await fetch("/api/v1/setup/save-step", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ step: "tax", draft }),
	})
	if (response.ok) return null
	const payload = (await response.json().catch(() => null)) as { message?: string } | null
	return payload?.message ?? "Unable to save the tax configuration."
}

function parseDate(value: unknown): Date | null {
	if (typeof value !== "string" || !value.trim()) return null
	const d = new Date(value)
	return Number.isNaN(d.getTime()) ? null : d
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	const hasActiveVat = active.some(
		row =>
			VAT_TREATMENTS.has(String(row.taxType)) &&
			String(row.outputVatAccount ?? "").trim().length > 0
	)
	const hasActiveNonVat = active.some(row => NON_VAT_TREATMENTS.has(String(row.taxType)))
	const allHaveEffectiveDates = active.every(row => Boolean(String(row.effectiveFrom ?? "").trim()))
	const noInvalidPeriods = active.every(row => {
		const from = parseDate(row.effectiveFrom)
		const to = parseDate(row.effectiveTo)
		if (!from) return false
		if (to && to <= from) return false
		return true
	})
	const reportableRulesHavePaymentMappings = active
		.filter(row => PAYMENT_MAPPED_TREATMENTS.has(String(row.taxType)))
		.every(
			row =>
				Boolean(String(row.birPaymentTaxTypeCode ?? "").trim()) &&
				Boolean(String(row.birPaymentAtc ?? "").trim())
		)
	return [
		{
			label: "Active VAT code with output account",
			detail: "At least one active VATable code maps to an output VAT account.",
			met: hasActiveVat,
		},
		{
			label: "Active non-VAT or exempt code",
			detail: "At least one active VAT-exempt, zero-rated, non-VAT, or out-of-scope code exists.",
			met: hasActiveNonVat,
		},
		{
			label: "Effective dates assigned",
			detail: "All active tax rules have valid effective-from dates.",
			met: allHaveEffectiveDates,
		},
		{
			label: "No invalid date periods",
			detail: "Effective-to dates, when set, are after effective-from dates.",
			met: noInvalidPeriods,
		},
		{
			label: "0605 payment mappings verified",
			detail:
				"Each active VATable or Non-VAT rule has a BIR payment tax-type code and ATC for linked 0605 drafts.",
			met: reportableRulesHavePaymentMappings,
		},
	]
}

export default function TaxConfigurationPage() {
	return (
		<SetupModulePage
			title="Tax Configuration"
			shortTitle="Tax Code"
			description="Configure VAT, non-VAT, exempt, zero-rated, and out-of-scope tax rules used by products, sales, BIR returns, and verified 0605 payment mappings."
			category="Setup"
			accessCapability="setup.tax_configuration"
			setupStep="tax"
			prefix="TAX"
			records={records}
			initialLoad={loadTaxConfigurations}
			onSave={draft => saveTaxConfiguration(draft)}
			showOnboardingRecords
			columns={[
				{ key: "code", label: "Tax Code", subKey: "name" },
				{ key: "taxType", label: "Treatment", subKey: "rate" },
				{ key: "outputVatAccount", label: "Output VAT Account" },
				{ key: "birPaymentTaxTypeCode", label: "0605 Tax Type", subKey: "birPaymentAtc" },
				{ key: "effectiveFrom", label: "Effective From", subKey: "effectiveTo" },
				{ key: "isDefault", label: "Default" },
			]}
			fields={[
				{ key: "code", label: "Tax Code", required: true },
				{ key: "name", label: "Tax Name", required: true },
				{
					key: "taxType",
					label: "Treatment",
					type: "select",
					required: true,
					options: ["VATable", "VAT Exempt", "Zero Rated", "Non-VAT", "Out of Scope"],
				},
				{ key: "rate", label: "Rate (%)", type: "number", required: true },
				{ key: "outputVatAccount", label: "Output VAT Account" },
				{
					key: "birPaymentTaxTypeCode",
					label: "BIR 0605 Tax Type Code",
					placeholder: "e.g. VAT or PT",
					visibleWhen: draft => PAYMENT_MAPPED_TREATMENTS.has(String(draft.taxType)),
				},
				{
					key: "birPaymentAtc",
					label: "BIR 0605 ATC",
					placeholder: "Verified ATC",
					visibleWhen: draft => PAYMENT_MAPPED_TREATMENTS.has(String(draft.taxType)),
				},
				{ key: "effectiveFrom", label: "Effective From", type: "date", required: true },
				{ key: "effectiveTo", label: "Effective To (expiry)", type: "date" },
				{
					key: "isDefault",
					label: "Default Tax Code",
					type: "select",
					required: true,
					options: ["Yes", "No"],
				},
				{ key: "discountVatRule", label: "Discount VAT Rule", type: "textarea" },
				{ key: "taxNotes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{
					label: "Tax Codes",
					value: String(rows.filter(r => r.status !== "Archived").length),
					detail: "Active and draft tax configuration records.",
				},
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Tax codes available for products and sales.",
				},
				{
					label: "VATable",
					value: String(
						rows.filter(row => row.status === "Active" && VAT_TREATMENTS.has(String(row.taxType)))
							.length
					),
					detail: "Active VATable codes with output VAT mapping.",
				},
				{
					label: "Required Checks",
					value: `${buildRequirements(rows).filter(item => item.met).length}/5`,
					detail: "Tax setup completion checks.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{
					title: "Tax Rule",
					fields: ["code", "name", "taxType", "rate", "isDefault"],
				},
				{
					title: "Accounting and Dates",
					fields: ["outputVatAccount", "effectiveFrom", "effectiveTo"],
				},
				{
					title: "VAT Treatment",
					fields: ["discountVatRule", "taxNotes"],
				},
				{
					title: "BIR Payment Mapping",
					fields: ["birPaymentTaxTypeCode", "birPaymentAtc"],
				},
			]}
			validationNotes={[
				"Tax code, treatment, rate, and effective-from date are required.",
				"VATable codes require an output VAT account (2100).",
				"Rate must be numeric and not negative.",
				"Effective-to date, if set, must be after effective-from date.",
				"VATable and Non-VAT rules require verified BIR 0605 tax-type and ATC values before a linked payment form can be generated.",
				"Tax code must be unique for the company.",
			]}
			auditEvents={[
				"Create, edit, activate, deactivate, archive, and restore tax codes.",
				"Default-tax and effective-date changes.",
				"Blocked archive attempts on default or sole active VATable codes.",
				"Product mapping and sales tax calculation changes.",
			]}
			seedNotes={[
				"Seed includes VAT12 (12%), VATEX, ZERO, NONVAT, and OOS.",
				"VAT12 is the default active tax code for retail products.",
				"VAT12 and NONVAT include demo payment mappings. Confirm each BIR 0605 mapping for your production taxpayer.",
				"VAT Exempt, Zero Rated, Non-VAT, and Out of Scope cover all BIR sales categories.",
				"Promo VAT rule in For Review state shows dated expiry example.",
			]}
			linkedActions={[
				{
					label: "Chart of Accounts",
					href: "/accounting/chart-of-accounts",
					note: "Output VAT account 2100 must be active before mapping.",
				},
				{
					label: "Products and Services",
					href: "/accounting/products-services",
					note: "Products inherit tax treatment from active tax codes.",
				},
				{
					label: "BIR Reports",
					href: "/accounting/bir-reports",
					note: "VAT, exempt, and zero-rated totals feed BIR reports.",
				},
			]}
			defaultDraft={{
				status: "Draft",
				taxType: "VATable",
				rate: "0.0000",
				isDefault: "No",
			}}
			onboardingDefaultDraft={{
				status: "Active",
				code: "SRV12",
				name: "Service VAT 12%",
				taxType: "VATable",
				rate: "12.0000",
				outputVatAccount: "2100 - Output VAT Payable",
				birPaymentTaxTypeCode: "VAT",
				birPaymentAtc: "VT010",
				effectiveFrom: "2026-06-01",
				effectiveTo: "",
				isDefault: "No",
				discountVatRule: "VATable service base reduced by approved statutory discounts.",
				taxNotes: "Starter VAT code for taxable service items.",
			}}
			validateDraft={(draft, rows) => {
				const code = String(draft.code ?? "").trim()
				if (code) {
					const duplicate = rows.some(row => row.code === code && row.id !== draft.id)
					if (duplicate) return "Tax code must be unique."
				}

				const rate = Number(draft.rate)
				if (!Number.isFinite(rate) || rate < 0) return "Rate must be a non-negative number."

				const treatment = String(draft.taxType ?? "")
				if (VAT_TREATMENTS.has(treatment)) {
					const outputAccount = String(draft.outputVatAccount ?? "").trim()
					if (!outputAccount) return "VATable tax codes require an output VAT account."
				}
				if (PAYMENT_MAPPED_TREATMENTS.has(treatment)) {
					if (!String(draft.birPaymentTaxTypeCode ?? "").trim()) {
						return "Enter the verified BIR 0605 tax-type code."
					}
					if (!String(draft.birPaymentAtc ?? "").trim()) {
						return "Enter the verified BIR 0605 ATC."
					}
				}

				const from = parseDate(draft.effectiveFrom)
				const to = parseDate(draft.effectiveTo)
				if (from && to && to <= from) {
					return "Effective-to date must be after effective-from date."
				}

				return null
			}}
			canArchive={(record, rows) => {
				if (record.isDefault === "Yes") {
					return `Tax code ${record.code} is the default tax code. Assign another default before archiving.`
				}
				if (VAT_TREATMENTS.has(String(record.taxType))) {
					const otherActiveVat = rows.filter(
						r =>
							r.id !== record.id && r.status === "Active" && VAT_TREATMENTS.has(String(r.taxType))
					)
					if (otherActiveVat.length === 0) {
						return `Tax code ${record.code} is the only active VAT code. At least one active VATable code is required for sales and setup completion.`
					}
				}
				return null
			}}
		/>
	)
}
