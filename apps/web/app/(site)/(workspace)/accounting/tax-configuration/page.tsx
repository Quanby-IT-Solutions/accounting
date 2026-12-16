"use client"

import { useCompanyTaxRegistration } from "@/features/company-profile/api/use-company-tax-registration"

import { SetupLoadingSkeleton } from "../components/setup-loading-skeleton"
import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"
import { SetupPresetPanel } from "../components/setup-preset-panel"

const VAT_TREATMENTS = new Set(["VATable"])
const EXEMPT_SALES = "Exempt sales (no VAT / percentage tax)"
const NON_VAT_TREATMENTS = new Set([
	"VAT Exempt",
	EXEMPT_SALES,
	"Zero Rated",
	"Non-VAT",
	"Out of Scope",
])

const TAX_PRESET_ROWS = [
	{ code: "VAT12", name: "VAT 12%", detail: "VATable · 12%" },
	{ code: "VATEX", name: "VAT Exempt", detail: "VAT Exempt · 0%" },
	{ code: "ZERO", name: "Zero Rated", detail: "Zero Rated · 0%" },
	{ code: "NONVAT", name: "Non-VAT", detail: "Non-VAT · 0%" },
	{ code: "OOS", name: "Out of Scope", detail: "Out of Scope · 0%" },
] as const

const NON_VAT_PRESET_ROWS = [
	{
		code: "NONVAT",
		name: "Non-VAT sales (percentage tax if applicable)",
		detail: "No VAT charged · 0% invoice tax",
	},
	{ code: "VATEX", name: EXEMPT_SALES, detail: "Exempt sales · 0% invoice tax" },
	{ code: "OOS", name: "Out of Scope", detail: "Outside sales tax scope · 0%" },
] as const

const VATABLE_RATE = "12"

const PRESET_NAMES = new Set<string>(
	[...TAX_PRESET_ROWS, ...NON_VAT_PRESET_ROWS].map(row => row.name)
)

function treatmentHint(treatment: unknown, nonVat: boolean) {
	switch (treatment) {
		case "VATable":
			return "A regular sale with VAT."
		case "VAT Exempt":
			return "The law exempts this sale from VAT, so no VAT is charged."
		case EXEMPT_SALES:
			return "The law exempts this sale, so no VAT or percentage tax applies."
		case "Zero Rated":
			return "VAT applies to this sale at 0%, such as a qualified export sale."
		case "Non-VAT":
			return nonVat
				? "The usual choice for a Non-VAT business. No VAT is charged; any percentage tax is filed separately."
				: "No VAT is charged on this sale."
		case "Out of Scope":
			return "This is outside sales tax, so no tax is charged."
		default:
			return "Choose how this sale is taxed."
	}
}

/** A name the system wrote. Anything else was typed by someone and is kept as it is. */
function isStandardTaxName(value: unknown) {
	const name = String(value ?? "").trim()
	return !name || PRESET_NAMES.has(name) || /^VAT \d+(\.\d+)?%$/.test(name)
}

function standardTaxName(treatment: unknown, rate: unknown, nonVat: boolean) {
	if (treatment === "VATable") return `VAT ${Number(rate)}%`
	if (treatment === "Non-VAT" && nonVat) return NON_VAT_PRESET_ROWS[0].name
	return String(treatment ?? "")
}

async function loadTaxConfigurations(nonVat = false): Promise<SetupRecord[]> {
	const response = await fetch("/api/setup/module-records?module=tax-configuration", {
		cache: "no-store",
	})
	if (!response.ok) throw new Error("Unable to load tax configurations. Please try again.")
	const data = (await response.json()) as { records?: SetupRecord[] }
	return (data.records ?? []).map(row =>
		nonVat && row.taxType === "VAT Exempt" ? { ...row, taxType: EXEMPT_SALES } : row
	)
}

function parseDate(value: unknown): Date | null {
	if (typeof value !== "string" || !value.trim()) return null
	const d = new Date(value)
	return Number.isNaN(d.getTime()) ? null : d
}

function invoiceTaxDraft(draft: SetupRecord, changedKey?: string, nonVat = false): SetupRecord {
	const result = { ...draft }
	for (const key of [
		"outputVatAccount",
		"outputVatAccountId",
		"birPaymentTaxTypeCode",
		"birPaymentAtc",
	])
		delete result[key]

	// The treatment decides the rate: only a VATable sale carries one.
	const rate = String(result.rate ?? "").trim()
	if (NON_VAT_TREATMENTS.has(String(result.taxType))) {
		if (!rate || Number(rate) !== 0) result.rate = "0"
	} else if (changedKey === "taxType" && result.taxType === "VATable" && Number(rate) === 0) {
		result.rate = VATABLE_RATE
	}

	// The name follows the treatment too. A saved name changes only when its treatment or rate does.
	const follows =
		changedKey === "taxType" ||
		changedKey === "rate" ||
		(changedKey !== "name" && (!result.id || !String(result.name ?? "").trim()))
	if (follows && result.taxType && isStandardTaxName(result.name))
		result.name = standardTaxName(result.taxType, result.rate, nonVat)
	return result
}

function buildRequirements(rows: SetupRecord[], nonVat = false): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	const hasActiveVat = active.some(row => VAT_TREATMENTS.has(String(row.taxType)))
	const hasActiveNonVat = active.some(row => NON_VAT_TREATMENTS.has(String(row.taxType)))
	const allHaveEffectiveDates = active.every(row => Boolean(String(row.effectiveFrom ?? "").trim()))
	const noInvalidPeriods = active.every(row => {
		const from = parseDate(row.effectiveFrom)
		const to = parseDate(row.effectiveTo)
		if (!from) return false
		if (to && to <= from) return false
		return true
	})
	return [
		{
			label: nonVat ? "NON-VAT sales classification" : "Active VAT code",
			detail: nonVat
				? "At least one active Non-VAT, exempt, or out-of-scope code has a zero invoice tax rate."
				: "At least one active VATable invoice tax code is available.",
			met: nonVat
				? active.some(
						row =>
							["Non-VAT", EXEMPT_SALES, "VAT Exempt", "Out of Scope"].includes(
								String(row.taxType)
							) && Number(row.rate) === 0
					)
				: hasActiveVat,
		},
		{
			label: nonVat ? "No VAT sales rules" : "Active non-VAT or exempt code",
			detail: nonVat
				? "Active NON-VAT sales classifications cannot charge VAT or use zero-rated VAT."
				: "At least one active VAT-exempt, zero-rated, non-VAT, or out-of-scope code exists.",
			met: nonVat
				? active.every(
						row =>
							!["VATable", "Zero Rated"].includes(String(row.taxType)) && Number(row.rate) === 0
					)
				: hasActiveNonVat,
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
	]
}

export default function TaxConfigurationPage() {
	const { regime, error } = useCompanyTaxRegistration()
	const nonVat = regime === "non_vat"
	const requirements = (rows: SetupRecord[]) => buildRequirements(rows, nonVat)
	if (regime === "loading") return <SetupLoadingSkeleton variant="tax" />
	return (
		<SetupModulePage
			key={regime}
			title="Tax Configuration"
			shortTitle="Tax Code"
			formDescription="Choose the treatment first. The rate is filled in for you."
			description={
				nonVat
					? "Classify NON-VAT, exempt and out-of-scope invoice sales without charging VAT."
					: "Configure tax treatments, rates and effective dates used by invoice items."
			}
			category="Setup"
			accessCapability="setup.tax_configuration"
			setupStep="tax"
			prefix="TAX"
			records={[]}
			beforeContent={({ records, refreshRecords }) => {
				const incompatible = nonVat
					? records.filter(
							record =>
								(record.status === "Active" || record.isDefault === "Yes") &&
								(!["Non-VAT", EXEMPT_SALES, "Out of Scope"].includes(String(record.taxType)) ||
									Number(record.rate) !== 0)
						)
					: []
				return regime === "unconfigured" ? (
					<p role="status" className="text-muted-foreground text-sm">
						{error ??
							"Choose Business Tax Registration in Company Profile to preview the applicable preset."}
					</p>
				) : (
					<div className="space-y-3">
						{incompatible.length ? (
							<p
								role="alert"
								className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
							>
								Existing VAT settings are still saved:{" "}
								{incompatible
									.map(
										record =>
											`${record.code} (${record.name}${record.isDefault === "Yes" ? ", default" : ""})`
									)
									.join(", ")}
								. Applying adds missing codes; it does not rename existing records or change their
								settings. Review these codes, choose a compatible zero-tax default, and archive
								incompatible rules when appropriate.
							</p>
						) : null}
						<SetupPresetPanel
							module="tax"
							savedRecords={records}
							onApplied={refreshRecords}
							title={nonVat ? "NON-VAT sales classifications" : "Standard tax configurations"}
							description={
								nonVat
									? "Add three zero-tax invoice sales classifications. Choose treatments that match your registered business."
									: "Add five common invoice tax treatments. Review which treatments apply to your registered business."
							}
							rows={nonVat ? NON_VAT_PRESET_ROWS : TAX_PRESET_ROWS}
						/>
					</div>
				)
			}}
			initialLoad={() => loadTaxConfigurations(nonVat)}
			showOnboardingRecords
			columns={[
				{ key: "code", label: "Tax Code", subKey: "name" },
				{ key: "taxType", label: "Treatment", subKey: "rate" },
				{ key: "effectiveFrom", label: "Effective From", subKey: "effectiveTo" },
				{ key: "isDefault", label: "Default" },
			]}
			fields={[
				{
					key: "taxType",
					label: "Treatment",
					type: "select",
					required: true,
					options: nonVat
						? ["Non-VAT", EXEMPT_SALES, "Out of Scope"]
						: ["VATable", "VAT Exempt", "Zero Rated", "Non-VAT", "Out of Scope"],
					hint: draft => treatmentHint(draft.taxType, nonVat),
				},
				{
					key: "code",
					label: "Tax Code",
					required: true,
					placeholder: nonVat ? "Example: NONVAT" : "Example: VAT12",
					hint: () => "A short code to find this tax in your list.",
				},
				{
					// Only a label, and the same as the treatment unless someone wrote their own.
					key: "name",
					label: "Tax Name",
					visibleWhen: (_draft, saved) => Boolean(saved) && !isStandardTaxName(saved?.name),
					hint: () => "Your own name for this code. Leave it blank to use the standard name.",
				},
				{
					key: "rate",
					label: nonVat ? "Invoice tax rate (%)" : "Rate (%)",
					type: "number",
					required: true,
					lockedWhen: draft => NON_VAT_TREATMENTS.has(String(draft.taxType)),
					hint: draft =>
						NON_VAT_TREATMENTS.has(String(draft.taxType))
							? "Always 0 for this treatment."
							: "The standard VAT rate is 12%.",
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
				{
					key: "discountVatRule",
					label: "Discount VAT Rule",
					type: "textarea",
					// A note that changes no calculation: shown only where one was already written.
					visibleWhen: (_draft, saved) =>
						!nonVat && Boolean(String(saved?.discountVatRule ?? "").trim()),
				},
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
					label: nonVat ? "NON-VAT" : "VATable",
					value: String(
						rows.filter(
							row =>
								row.status === "Active" &&
								(nonVat ? NON_VAT_TREATMENTS : VAT_TREATMENTS).has(String(row.taxType))
						).length
					),
					detail: nonVat
						? "Active sales classifications without VAT."
						: "Active VATable invoice tax codes.",
				},
				{
					label: "Required Checks",
					value: `${requirements(rows).filter(item => item.met).length}/${requirements(rows).length}`,
					detail: "Tax setup completion checks.",
				},
			]}
			requirements={requirements}
			previewSections={[
				{
					title: "Tax Rule",
					fields: ["code", "name", "taxType", "rate", "isDefault"],
				},
				{
					title: "Effective Dates",
					fields: ["effectiveFrom", "effectiveTo"],
				},
				{
					title: nonVat ? "Sales Classification" : "VAT Treatment",
					fields: ["discountVatRule", "taxNotes"],
				},
			]}
			validationNotes={[
				"Tax code, treatment, rate, and effective-from date are required.",
				"NON-VAT sales classifications use zero invoice tax.",
				"VATable sales need a rate above 0. Every other treatment uses 0.",
				"Effective-to date, if set, must be after effective-from date.",
				"Tax code must be unique for the company.",
			]}
			auditEvents={[
				"Create, edit, activate, deactivate, archive, and restore tax codes.",
				"Default-tax and effective-date changes.",
				"Blocked archive attempts on default or sole active VATable codes.",
				"Invoice tax treatment and calculation changes.",
			]}
			seedNotes={[
				nonVat
					? "The NON-VAT preset contains NONVAT, VATEX (Exempt sales), and OOS. VAT12 and ZERO are excluded."
					: "The optional preset contains VAT12, VATEX, ZERO, NONVAT and OOS.",
				"A new company starts empty. Apply a preset explicitly or add your own tax codes.",
				"Existing codes, archived statuses and default-tax choices are preserved.",
				"Confirm the tax treatments that apply to your registered business.",
			]}
			linkedActions={[
				{
					label: "Products and Services",
					href: "/accounting/products-services",
					note: "Products inherit tax treatment from active tax codes.",
				},
			]}
			defaultDraft={{
				status: "Draft",
				taxType: nonVat ? "Non-VAT" : "VATable",
				rate: nonVat ? "0" : VATABLE_RATE,
				name: standardTaxName(nonVat ? "Non-VAT" : "VATable", VATABLE_RATE, nonVat),
				isDefault: "No",
				effectiveFrom: new Date().toISOString().slice(0, 10),
			}}
			deriveDraft={(draft, changedKey) => invoiceTaxDraft(draft, changedKey, nonVat)}
			validateDraft={(draft, rows) => {
				const code = String(draft.code ?? "").trim()
				if (code) {
					const duplicate = rows.some(row => row.code === code && row.id !== draft.id)
					if (duplicate) return "Tax code must be unique."
				}

				const rate = Number(draft.rate)
				if (!Number.isFinite(rate) || rate < 0) return "Rate must be a non-negative number."

				const treatment = String(draft.taxType ?? "")
				if (
					nonVat &&
					(!["Non-VAT", EXEMPT_SALES, "Out of Scope"].includes(treatment) || rate !== 0)
				) {
					return "NON-VAT companies must use a zero-tax Non-VAT, exempt, or out-of-scope sales classification."
				}

				if (treatment === "VATable" && rate === 0)
					return "Enter the VAT rate. A VATable sale cannot use 0%."
				if (NON_VAT_TREATMENTS.has(treatment) && rate !== 0)
					return `${treatment} sales must use a 0% rate.`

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
				if (!nonVat && VAT_TREATMENTS.has(String(record.taxType))) {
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
