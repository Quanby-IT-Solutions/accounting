"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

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
		effectiveFrom: "2026-04-01",
		effectiveTo: "",
		isDefault: "Yes",
		discountVatRule: "VATable base reduced by approved statutory discounts",
		notes: "Default VAT code for standard retail items.",
	},
	{
		id: "tax-vatex",
		referenceNo: "TAX-2026-0002",
		status: "Active",
		code: "VATEX",
		name: "VAT Exempt",
		taxType: "VAT Exempt",
		rate: "0.0000",
		outputVatAccount: "2100 - Output VAT Payable",
		effectiveFrom: "2026-04-01",
		effectiveTo: "",
		isDefault: "No",
		discountVatRule: "No output VAT; report as exempt sales",
		notes: "Used by exempt medicines and statutory sales.",
	},
	{
		id: "tax-zero",
		referenceNo: "TAX-2026-0003",
		status: "Active",
		code: "ZERO",
		name: "Zero Rated",
		taxType: "Zero Rated",
		rate: "0.0000",
		outputVatAccount: "2100 - Output VAT Payable",
		effectiveFrom: "2026-04-01",
		effectiveTo: "",
		isDefault: "No",
		discountVatRule: "Report as zero-rated sales",
		notes: "Used by export service examples.",
	},
	{
		id: "tax-nonvat",
		referenceNo: "TAX-2026-0004",
		status: "Active",
		code: "NONVAT",
		name: "Non-VAT",
		taxType: "Non-VAT",
		rate: "0.0000",
		outputVatAccount: "2100 - Output VAT Payable",
		effectiveFrom: "2026-04-01",
		effectiveTo: "",
		isDefault: "No",
		discountVatRule: "Outside VAT computation",
		notes: "Used by non-VAT setup and training records.",
	},
	{
		id: "tax-review",
		referenceNo: "TAX-2026-0005",
		status: "For Review",
		code: "PROMO-VAT",
		name: "Promo VAT Rule",
		taxType: "VATable",
		rate: "12.0000",
		outputVatAccount: "2100 - Output VAT Payable",
		effectiveFrom: "2026-07-01",
		effectiveTo: "2026-12-31",
		isDefault: "No",
		discountVatRule: "Pending accountant review",
		notes: "Promotion-specific VAT rule under review.",
	},
]

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	return [
		{
			label: "Active VAT code",
			detail: "At least one active VATable tax code has an output VAT account.",
			met: active.some(
				row => row.taxType === "VATable" && String(row.outputVatAccount ?? "").trim().length > 0
			),
		},
		{
			label: "Active non-VAT or exempt code",
			detail: "At least one active VAT-exempt, zero-rated, or non-VAT code exists.",
			met: active.some(row =>
				["VAT Exempt", "Zero Rated", "Non-VAT"].includes(String(row.taxType ?? ""))
			),
		},
		{
			label: "Effective dates assigned",
			detail: "Active tax rules have effective-from dates.",
			met: active.every(row => String(row.effectiveFrom ?? "").trim().length > 0),
		},
		{
			label: "Default sales tax available",
			detail: "A default active tax code can be applied to new products.",
			met: active.some(row => row.isDefault === "Yes"),
		},
	]
}

export default function TaxConfigurationPage() {
	return (
		<SetupModulePage
			title="Tax Configuration"
			shortTitle="Tax Code"
			description="Configure VAT, non-VAT, exempt, and zero-rated tax rules used by products, sales, and BIR reports."
			category="Setup"
			accessCapability="setup.tax_configuration"
			setupStep="tax"
			prefix="TAX"
			records={records}
			showOnboardingRecords
			columns={[
				{ key: "code", label: "Tax Code", subKey: "name" },
				{ key: "taxType", label: "Treatment", subKey: "rate" },
				{ key: "outputVatAccount", label: "Output VAT Account" },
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
				{ key: "rate", label: "Rate", type: "number", required: true },
				{ key: "outputVatAccount", label: "Output VAT Account", required: true },
				{ key: "effectiveFrom", label: "Effective From", type: "date", required: true },
				{ key: "effectiveTo", label: "Effective To", type: "date" },
				{
					key: "isDefault",
					label: "Default",
					type: "select",
					options: ["Yes", "No"],
					required: true,
				},
				{ key: "discountVatRule", label: "Discount VAT Rule", type: "textarea" },
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{
					label: "Tax Codes",
					value: String(rows.length),
					detail: "Total tax configuration records.",
				},
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Tax codes available for products and sales.",
				},
				{
					label: "VATable",
					value: String(
						rows.filter(row => row.status === "Active" && row.taxType === "VATable").length
					),
					detail: "Active VATable tax rules.",
				},
				{
					label: "Required Checks",
					value: `${buildRequirements(rows).filter(item => item.met).length}/4`,
					detail: "Tax setup completion checks.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{ title: "Tax Rule", fields: ["code", "name", "taxType", "rate", "isDefault"] },
				{
					title: "Accounting and Dates",
					fields: ["outputVatAccount", "effectiveFrom", "effectiveTo"],
				},
				{ title: "VAT Treatment", fields: ["discountVatRule", "notes"] },
			]}
			validationNotes={[
				"Tax code, treatment, rate, output VAT account, and effective date are required.",
				"Rate cannot be negative.",
				"Tax code must be unique for the company.",
			]}
			auditEvents={[
				"Create, edit, activate, deactivate, archive, and restore tax codes.",
				"Effective-date and default-tax changes.",
				"Product mapping and sales tax calculation changes.",
			]}
			seedNotes={[
				"Seed includes VAT12, VATEX, ZERO, and NONVAT.",
				"VAT12 is the default active tax code.",
				"All seeded tax codes map to Output VAT Payable for schema completeness.",
			]}
			linkedActions={[
				{
					label: "Chart of Accounts",
					href: "/accounting/chart-of-accounts",
					note: "Output VAT must map to a liability account.",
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
				rate: "12.0000",
				outputVatAccount: "2100 - Output VAT Payable",
				isDefault: "No",
			}}
			onboardingDefaultDraft={{
				status: "Active",
				code: "SRV12",
				name: "Service VAT 12%",
				taxType: "VATable",
				rate: "12.0000",
				outputVatAccount: "2100 - Output VAT Payable",
				effectiveFrom: "2026-06-10",
				effectiveTo: "",
				isDefault: "No",
				discountVatRule: "VATable service base reduced by approved statutory discounts.",
				notes: "Starter VAT code for taxable service items.",
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(row => row.code === draft.code && row.id !== draft.id)
				if (duplicate) return "Tax code must be unique."
				if (Number(draft.rate) < 0) return "Rate cannot be negative."
				return null
			}}
		/>
	)
}
