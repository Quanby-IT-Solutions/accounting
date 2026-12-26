"use client"

import { getCompanyReadinessIssues } from "@repo/contracts/company-readiness"
import type { RbeTaxRegime } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

import { getApiErrorMessage } from "@/core/lib/api-error"

import {
	SetupModulePage,
	type SetupFormSection,
	type SetupLoadResult,
	type SetupOnboardingLayout,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

/**
 * BIR Revenue District Office codes for the Company Profile dropdown (owner,
 * 2026-12-18). The stored value is the code; the dropdown shows the office.
 * A code saved before this list keeps showing, so nothing on file is lost.
 */
const RDO_OFFICES: Readonly<Record<string, string>> = {
	"001": "Laoag City, Ilocos Norte",
	"002": "Vigan, Ilocos Sur",
	"003": "San Fernando, La Union",
	"004": "Calasiao, West Pangasinan",
	"005": "Alaminos, Pangasinan",
	"006": "Urdaneta, Pangasinan",
	"007": "Bangued, Abra",
	"008": "Baguio City",
	"009": "La Trinidad, Benguet",
	"010": "Bontoc, Mt. Province",
	"011": "Tabuk City, Kalinga",
	"012": "Lagawe, Ifugao",
	"013": "Tuguegarao, Cagayan",
	"014": "Bayombong, Nueva Vizcaya",
	"015": "Naguilian, Isabela",
	"016": "Cabarroguis, Quirino",
	"17A": "Tarlac City, Tarlac",
	"17B": "Paniqui, Tarlac",
	"018": "Olongapo City",
	"019": "Subic Bay Freeport Zone",
	"020": "Balanga, Bataan",
	"21A": "North Pampanga",
	"21B": "South Pampanga",
	"21C": "Clark Freeport Zone",
	"022": "Baler, Aurora",
	"23A": "North Nueva Ecija",
	"23B": "South Nueva Ecija",
	"024": "Valenzuela City",
	"25A": "West Bulacan (Plaridel)",
	"25B": "East Bulacan (Sta. Maria)",
	"026": "Malabon-Navotas",
	"027": "Caloocan City",
	"028": "Novaliches",
	"029": "Tondo – San Nicolas",
	"030": "Binondo",
	"031": "Sta. Cruz",
	"032": "Quiapo-Sampaloc-San Miguel-Sta. Mesa",
	"033": "Intramuros-Ermita-Malate",
	"034": "Paco-Pandacan-Sta. Ana-San Andres",
	"035": "Romblon",
	"036": "Puerto Princesa",
	"037": "San Jose, Occidental Mindoro",
	"038": "North Quezon City",
	"039": "South Quezon City",
	"040": "Cubao",
	"041": "Mandaluyong City",
	"042": "San Juan",
	"043": "Pasig",
	"044": "Taguig-Pateros",
	"045": "Marikina",
	"046": "Cainta-Taytay",
	"047": "East Makati",
	"048": "West Makati",
	"049": "North Makati",
	"050": "South Makati",
	"051": "Pasay City",
	"052": "Parañaque",
	"53A": "Las Piñas City",
	"53B": "Muntinlupa City",
	"54A": "Trece Martires City, East Cavite",
	"54B": "Kawit, West Cavite",
	"055": "San Pablo City",
	"056": "Calamba, Laguna",
	"057": "Biñan, Laguna",
	"058": "Batangas City",
	"059": "Lipa City",
	"060": "Lucena City",
	"061": "Gumaca, Quezon",
	"062": "Boac, Marinduque",
	"063": "Calapan, Oriental Mindoro",
	"064": "Talisay, Camarines Norte",
	"065": "Naga City",
	"066": "Iriga City",
	"067": "Legazpi City, Albay",
	"068": "Sorsogon, Sorsogon",
	"069": "Virac, Catanduanes",
	"070": "Masbate, Masbate",
	"071": "Kalibo, Aklan",
	"072": "Roxas City",
	"073": "San Jose, Antique",
	"074": "Iloilo City",
	"075": "Zarraga, Iloilo",
	"076": "Victorias City, Negros Occidental",
	"077": "Bacolod City",
	"078": "Binalbagan, Negros Occidental",
	"079": "Dumaguete City",
	"080": "Mandaue City",
	"081": "Cebu City North",
	"082": "Cebu City South",
	"083": "Talisay City, Cebu",
	"084": "Tagbilaran City",
	"085": "Catarman, Northern Samar",
	"086": "Borongan, Eastern Samar",
	"087": "Calbayog City, Samar",
	"088": "Tacloban City",
	"089": "Ormoc City",
	"090": "Maasin, Southern Leyte",
	"091": "Dipolog City",
	"092": "Pagadian City, Zamboanga del Sur",
	"093A": "Zamboanga City, Zamboanga del Sur",
	"093B": "Ipil, Zamboanga Sibugay",
	"094": "Isabela, Basilan",
	"095": "Jolo, Sulu",
	"096": "Bongao, Tawi-Tawi",
	"097": "Gingoog City",
	"098": "Cagayan de Oro City",
	"099": "Malaybalay City, Bukidnon",
	"100": "Ozamiz City",
	"101": "Iligan City",
	"102": "Marawi City",
	"103": "Butuan City",
	"104": "Bayugan City, Agusan del Sur",
	"105": "Surigao City",
	"106": "Tandag, Surigao del Sur",
	"107": "Cotabato City",
	"108": "Kidapawan, North Cotabato",
	"109": "Tacurong, Sultan Kudarat",
	"110": "General Santos City",
	"111": "Koronadal City, South Cotabato",
	"112": "Tagum, Davao del Norte",
	"113A": "West Davao City",
	"113B": "East Davao City",
	"114": "Mati, Davao Oriental",
	"115": "Digos, Davao del Sur",
	"116": "Large Taxpayers",
	"121": "Large Taxpayers",
	"123": "Large Taxpayers",
	"124": "Large Taxpayers",
	"125": "Large Taxpayers",
	"126": "Large Taxpayers",
	"127": "Large Taxpayers",
}

const RDO_CODES = Object.keys(RDO_OFFICES)

const RDO_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
	RDO_CODES.map(code => [code, `${code} – ${RDO_OFFICES[code]}`])
)

const TIN_PATTERN = /^\d{3}-\d{3}-\d{3}-\d{5}$/
const ISSUING_SCOPE_OPTIONS = ["Goods", "Service", "Goods and Services"] as const
const BUSINESS_TAX_REGIME_OPTIONS = ["Unconfigured", "VAT registered", "Non-VAT"] as const
const RBE_TAX_REGIME_LABELS = {
	regular: "Regular registration (no RBE incentives)",
	rbe_scit: "RBE – Special Corporate Income Tax (SCIT)",
	rbe_gie: "RBE – Gross Income Earned (GIE)",
	rbe_ith: "RBE – Income Tax Holiday (ITH)",
	rbe_edr: "RBE – Enhanced Deductions Regime (EDR)",
} satisfies Record<"regular" | RbeTaxRegime, string>
const VAT_TAXPAYER_CLASSIFICATION_OPTIONS = ["micro", "small", "medium", "large"] as const
const REGISTERING_OFFICE_OPTIONS = ["Head office", "Branch"] as const
const INVOICE_TITLE_BY_SCOPE: Record<string, string> = {
	goods_only: "Sales Invoice",
	services_only: "Service Invoice",
	goods_and_services: "Invoice",
}
const SCOPE_LABEL_BY_VALUE: Record<string, string> = {
	goods_only: "Goods",
	services_only: "Service",
	goods_and_services: "Goods and Services",
}

const EMPTY_COMPANY_DRAFT: Partial<SetupRecord> = {
	status: "Active",
	branchCode: "00000",
	businessTaxRegime: "Unconfigured",
	rbeTaxRegime: "regular",
	issuingScope: "Goods and Services",
	invoiceStrategy: "single_mixed",
	defaultGoodsInvoiceTitle: "Sales Invoice",
	defaultServicesInvoiceTitle: "Service Invoice",
}

const COMPANY_FORM_SECTIONS: readonly SetupFormSection[] = [
	{
		id: "identity",
		title: "Company Identity",
		description: "Business name and logo used across your company records.",
		fields: ["tradeName", "logoUrl"],
	},
	{
		id: "registration",
		title: "BIR Registration",
		description: "Registration details as printed on your Certificate of Registration.",
		fields: [
			"tin",
			"branchCode",
			"legalName",
			"rdoCode",
			"registeringOffice",
			"businessAddress",
			"taxpayerType",
			"businessRegistrationDate",
			"psicCode",
			"businessRegistrationCategory",
			"dtiPsicDescriptor",
			"birCertificateOfRegistrationNo",
		],
	},
	{
		id: "contact",
		title: "Registered Contact",
		description: "Contact information for company correspondence.",
		fields: ["zipCode", "registeredEmail", "registeredPhone"],
	},
	{
		id: "registered-taxes",
		title: "Registered Taxes",
		description: "Registered forms, filing frequencies, and filing instructions from your COR.",
		fields: ["registeredTaxTypes"],
	},
	{
		id: "tax-settings",
		title: "Tax Settings",
		description: "Business registration used for invoice tax treatment.",
		fields: ["businessTaxRegime", "vatTaxpayerClassification", "rbeTaxRegime"],
	},
	{
		id: "invoicing",
		title: "Invoicing & references",
		description: "Issuing scope and your BIR permit to issue e-invoices.",
		fields: [
			"issuingScope",
			"databaseUpdateNotice",
			"eInvoicePermitNo",
			"eInvoicePermitIssuedAt",
			"eInvoicePermitValidUntil",
		],
	},
	{
		id: "software",
		title: "System software",
		description: "The invoicing software used by your company.",
		fields: ["softwareName", "softwareVersion"],
	},
]

// First-time setup asks only for what onboarding did not already collect. The fields
// printed on an invoice (BIR Functional Checklist A.1 and A.3) come first. Registered taxes
// are a filing reference, not an invoice detail, so they stay in the full Company Profile only.
const COMPANY_ONBOARDING_LAYOUT: SetupOnboardingLayout = {
	description:
		"We kept the details you already gave us. Add the few that are missing so your invoices meet BIR requirements.",
	needed: {
		id: "needed",
		title: "Details we still need",
		description: "Copy these from your BIR Certificate of Registration (Form 2303).",
		fields: ["businessTaxRegime", "issuingScope"],
	},
	onFile: {
		id: "on-file",
		title: "Details already on file",
		description: "Check that these match your Certificate of Registration.",
		fields: [
			"legalName",
			"tradeName",
			"tin",
			"branchCode",
			"registeringOffice",
			"rdoCode",
			"businessAddress",
			"zipCode",
			"registeredEmail",
			"registeredPhone",
			"vatTaxpayerClassification",
		],
	},
	sections: [
		{
			id: "permit",
			title: "Permit to Issue (PTI)",
			description:
				"Your BIR office (RDO or Large Taxpayers office) issues this permit to your business. It is kept on file here and is not printed on your invoices. If you do not have it yet, leave this blank and add it in Company Profile later.",
			fields: ["eInvoicePermitNo", "eInvoicePermitIssuedAt", "eInvoicePermitValidUntil"],
		},
	],
	optional: {
		id: "optional",
		title: "Optional details",
		description:
			"Your logo, other Certificate of Registration references, and system information. You can add these later in Company Profile.",
	},
	profileOnly: ["registeredTaxTypes"],
}

async function loadCompanyProfile(): Promise<SetupLoadResult> {
	const response = await fetch("/api/setup/module-records?module=company-profile", {
		cache: "no-store",
	})
	const data = (await response.json()) as {
		records?: SetupRecord[]
		managedFields?: {
			softwareName?: string
			softwareVersion?: string
			posSupplierAccreditationNo?: string
		}
		message?: string
	}
	if (!response.ok)
		throw new Error(getApiErrorMessage(data, "Unable to load your company profile."))
	return {
		records: (data.records ?? []).map(record => ({
			...record,
			issuingScope: issuingScopeLabel(String(record.issuingScope ?? "")),
			...(Object.hasOwn(record, "rbeTaxRegime") && {
				rbeTaxRegime: record.rbeTaxRegime || "regular",
			}),
		})),
		managedFields: {
			softwareName: data.managedFields?.softwareName ?? "",
			softwareVersion: data.managedFields?.softwareVersion ?? "",
			posSupplierAccreditationNo: data.managedFields?.posSupplierAccreditationNo ?? "",
		},
	}
}

async function saveCompanyProfile(draft: SetupRecord) {
	const companyDraft = invoiceCompanyDraft(draft)
	if (companyDraft.rbeTaxRegime === "regular") companyDraft.rbeTaxRegime = ""
	delete companyDraft.softwareName
	delete companyDraft.softwareVersion
	delete companyDraft.posSupplierAccreditationNo
	// The PTU has no field now (owner, 2026-12-18: it is part of the PTI certificate).
	// A placeholder left on file would block invoicing with nothing to correct, so a
	// save clears it; a real number on file is kept as it is.
	if (
		/\b(sample|placeholder)\b|do[- ]not[- ]file|not[- ]valid|^tmp-/i.test(
			String(companyDraft.ptuAccreditationNo ?? "")
		)
	)
		companyDraft.ptuAccreditationNo = ""
	const response = await fetch("/api/v1/setup/save-step", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ step: "company", draft: companyDraft }),
	})
	if (response.ok) return null
	const payload = (await response.json().catch(() => null)) as { message?: string } | null
	return getApiErrorMessage(payload, "Unable to save the company profile.")
}

function invoiceCompanyDraft(draft: SetupRecord): SetupRecord {
	const result = { ...draft }
	delete result.statutoryDiscountAccountCode
	delete result.statutoryDiscountAccountId
	return result
}

function hasValue(record: SetupRecord, key: string) {
	return String(record[key] ?? "").trim().length > 0
}

function isCertificateDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false
	const parsed = new Date(`${value}T00:00:00.000Z`)
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function validateRegisteredTaxes(value: string | undefined) {
	if (!value?.trim()) return null
	let rows: unknown
	try {
		rows = JSON.parse(value)
	} catch {
		return "The registered tax entries could not be read. Reload the profile and try again."
	}
	if (!Array.isArray(rows) || rows.length > 50)
		return "Enter up to 50 registered tax entries from your certificate."
	for (const [index, row] of rows.entries()) {
		if (!row || typeof row !== "object" || Array.isArray(row))
			return `Registered tax entry ${index + 1} is invalid.`
		for (const [key, label] of [
			["taxType", "Tax Type"],
			["formType", "Form Type"],
			["filingStartDate", "Filing Start Date"],
			["filingFrequency", "Filing Frequency"],
			["filingDueDate", "Filing Due Date"],
		] as const) {
			if (row[key] !== undefined && row[key] !== null && typeof row[key] !== "string")
				return `${label} must be text for registered tax entry ${index + 1}.`
		}
		if (
			typeof row.filingStartDate === "string" &&
			row.filingStartDate.trim() &&
			!isCertificateDate(row.filingStartDate.trim())
		)
			return `Enter a valid Filing Start Date for registered tax entry ${index + 1}.`
	}
	return null
}

function goodsTitleRequired(scope: string | null) {
	return scope === "goods_only" || scope === "goods_and_services"
}

function servicesTitleRequired(scope: string | null) {
	return scope === "services_only" || scope === "goods_and_services"
}

function normalizeIssuingScope(scope: string) {
	const normalized = scope.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")
	if (normalized === "goods" || normalized === "goods only") return "goods_only"
	if (["service", "services", "service only", "services only"].includes(normalized)) {
		return "services_only"
	}
	if (normalized === "goods and services") return "goods_and_services"
	return null
}

function issuingScopeLabel(scope: string) {
	const normalized = normalizeIssuingScope(scope)
	return normalized ? (SCOPE_LABEL_BY_VALUE[normalized] ?? scope.trim()) : scope.trim()
}

function expectedInvoiceTitle(scope: string) {
	return INVOICE_TITLE_BY_SCOPE[normalizeIssuingScope(scope) ?? ""] ?? "Invoice"
}

function formatTin(value: unknown) {
	const digits = String(value ?? "")
		.replace(/\D/g, "")
		.slice(0, 14)
	return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9), digits.slice(9)]
		.filter(Boolean)
		.join("-")
}

function deriveBirDraft(draft: SetupRecord): SetupRecord {
	return {
		...invoiceCompanyDraft(draft),
		logoAlt: `${draft.tradeName || draft.legalName || "Company"} logo`,
		tin: formatTin(draft.tin),
		issuingScope: issuingScopeLabel(String(draft.issuingScope ?? "")),
		invoiceStrategy: "single_mixed",
		defaultGoodsInvoiceTitle: "Sales Invoice",
		defaultServicesInvoiceTitle: "Service Invoice",
	}
}

function getCompanyProfileReadinessIssues(record: SetupRecord): Record<string, string> {
	const taxRegime =
		record.businessTaxRegime === "VAT registered"
			? "vat"
			: record.businessTaxRegime === "Non-VAT"
				? "non_vat"
				: record.businessTaxRegime
	const issues = Object.fromEntries(
		getCompanyReadinessIssues({
			...record,
			status: String(record.status ?? "")
				.toLowerCase()
				.replace(/\s+/g, "_"),
			businessTaxRegime: taxRegime,
		})
			// The PTU has no field now; a placeholder is cleared on save (see saveCompanyProfile).
			.filter(issue => issue.field !== "ptuAccreditationNo")
			.map(issue => [issue.field, issue.message])
	)
	if (issues.status) {
		issues.status =
			record.status === "Draft"
				? "Save the completed company profile to activate it before live invoicing."
				: "This company profile is not Active. Ask your administrator to review its status before live invoicing."
	}
	if (record.tin?.trim() && !TIN_PATTERN.test(record.tin.trim()))
		issues.tin =
			"Enter a TIN in the format 000-000-000-00000, including the five-digit branch suffix."
	if (record.branchCode?.trim() && !/^\d{5}$/.test(record.branchCode))
		issues.branchCode = "Branch Code must contain exactly five digits."
	if (record.businessRegistrationDate && !isCertificateDate(record.businessRegistrationDate))
		issues.businessRegistrationDate =
			"Enter a valid Business Registration Date, or leave this optional reference empty."
	if (
		record.registeredEmail?.trim() &&
		!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.registeredEmail.trim())
	)
		issues.registeredEmail = "Enter a valid Registered Email address."
	if (!normalizeIssuingScope(String(record.issuingScope ?? "")))
		issues.issuingScope = "Choose Goods, Service, or Goods and Services for Issuing Scope."
	const taxError = validateRegisteredTaxes(record.registeredTaxTypes)
	if (taxError) issues.registeredTaxTypes = taxError
	return issues
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.find(row => row.status === "Active")
	const requiredBirFields = [
		"tin",
		"branchCode",
		"legalName",
		"registeringOffice",
		"businessAddress",
	]
	const requiredContactFields = ["zipCode", "registeredEmail", "registeredPhone"]
	const scope = normalizeIssuingScope(String(active?.issuingScope ?? ""))
	return [
		{
			label: "One active taxpayer profile",
			detail: "Exactly one production company profile is active.",
			met: rows.filter(row => row.status === "Active").length === 1,
		},
		{
			label: "BIR registration complete",
			detail:
				"TIN and branch code, taxpayer name, registering office, and registered address are present.",
			met: Boolean(active && requiredBirFields.every(key => hasValue(active, key))),
		},
		{
			label: "Registered contact details complete",
			detail: "ZIP code, email, and phone are available for company correspondence.",
			met: Boolean(active && requiredContactFields.every(key => hasValue(active, key))),
		},
		{
			label: "Business tax regime configured",
			detail: "Choose VAT registered or Non-VAT before preparing invoice tax treatments.",
			met: Boolean(
				active && ["VAT registered", "Non-VAT"].includes(String(active.businessTaxRegime))
			),
		},
		{
			label: "Issuing scope set",
			detail: "The goods/services issuing scope is configured for invoices.",
			met: Boolean(active && scope),
		},
		{
			label: "BIR invoice title matches issuing scope",
			detail:
				"Goods use Sales Invoice, services use Service Invoice, and combined goods/services use Invoice.",
			met: Boolean(
				active &&
				scope &&
				(!goodsTitleRequired(scope) || active.defaultGoodsInvoiceTitle === "Sales Invoice") &&
				(!servicesTitleRequired(scope) || active.defaultServicesInvoiceTitle === "Service Invoice")
			),
		},
	]
}

export default function CompanyProfilePage() {
	return (
		<SetupModulePage
			title="Company Profile"
			shortTitle="Company Profile"
			description="Set up your company’s identity, registration, and contact details. We’ll use these across your invoices and reports."
			category="Setup"
			accessCapability="setup.company_profile"
			setupStep="company"
			prefix="CP"
			records={[]}
			initialLoad={loadCompanyProfile}
			onSave={draft => saveCompanyProfile(draft)}
			restoreStatus="Active"
			maxRecords={1}
			profileLayout
			formSections={COMPANY_FORM_SECTIONS}
			onboardingLayout={COMPANY_ONBOARDING_LAYOUT}
			getReadinessIssues={getCompanyProfileReadinessIssues}
			formDescription="Red highlights show details to complete or correct. Fields marked with an asterisk are required for setup; RDO Code is also required before live invoicing."
			columns={[
				{ key: "legalName", label: "Name of Taxpayer", subKey: "tradeName" },
				{ key: "logoUrl", label: "Logo", subKey: "logoAlt" },
				{ key: "tin", label: "TIN", subKey: "branchCode" },
				{ key: "rdoCode", label: "RDO Code", subKey: "registeringOffice" },
				{ key: "issuingScope", label: "Issuing Scope" },
				{ key: "registeredEmail", label: "Contact", subKey: "registeredPhone" },
			]}
			fields={[
				{
					key: "legalName",
					label: "Name of Taxpayer",
					required: true,
					fullWidth: true,
					placeholder: "Name of taxpayer printed on the certificate",
				},
				{
					key: "tradeName",
					label: "Trade / Registered Business Name",
					required: true,
					fullWidth: true,
					placeholder: "Enter your trade or registered business name",
				},
				{ key: "logoUrl", label: "Company Logo", type: "image" },
				{ key: "tin", label: "TIN", required: true, placeholder: "000-000-000-00000" },
				{
					key: "branchCode",
					label: "Branch Code",
					required: true,
					placeholder: "00000",
					helpText:
						"Exactly five digits. 00000 is the head office. A blank code is shown and printed as 00000; existing companies are not rewritten.",
				},
				{
					key: "registeringOffice",
					label: "Registering Office",
					type: "select",
					required: true,
					options: REGISTERING_OFFICE_OPTIONS,
				},
				{
					key: "rdoCode",
					label: "RDO Code",
					type: "select",
					requiredForLive: true,
					options: RDO_CODES,
					optionLabels: RDO_LABELS,
					helpText:
						"Required for live invoicing and tax finalization. You can save your profile while completing this field.",
				},
				{
					key: "birCertificateOfRegistrationNo",
					label: "Legacy COR reference (optional)",
					keepVisibleWhileEditing: true,
					visibleWhen: record => Boolean(record.birCertificateOfRegistrationNo?.trim()),
					helpText:
						"An existing reference saved with this profile. Clear any placeholder, or keep the actual reference if available. This is not required from your certificate.",
				},
				{
					key: "databaseUpdateNotice",
					label: "Database update",
					readOnly: true,
					fullWidth: true,
					visibleWhen: record => Boolean(String(record.databaseUpdateNotice ?? "").trim()),
				},
				{
					key: "eInvoicePermitNo",
					label: "PTI No. (optional)",
					placeholder: "Permit to Issue e-invoice number",
				},
				{
					key: "eInvoicePermitIssuedAt",
					label: "PTI date issued (optional)",
					type: "date",
				},
				{
					key: "eInvoicePermitValidUntil",
					label: "PTI valid until (optional)",
					type: "date",
					helpText:
						"Kept on file, not printed on your invoices. It cannot be earlier than the date issued.",
				},
				{
					key: "softwareName",
					label: "Software Name",
					readOnly: true,
					fullWidth: true,
					helpText: "Provided automatically by the system.",
				},
				{
					key: "softwareVersion",
					label: "Software Version",
					readOnly: true,
					helpText: "The version configured by the system owner.",
				},
				{
					key: "issuingScope",
					label: "Issuing Scope",
					type: "select",
					required: true,
					options: ISSUING_SCOPE_OPTIONS,
				},
				{
					key: "dtiPsicDescriptor",
					label: "Line of Business / Registered Activity",
					type: "textarea",
					placeholder: "Copy the line of business printed under Business Information Details",
					helpText:
						"Optional reference from your COR. Enter the PSIC code separately above if available.",
				},
				{
					key: "taxpayerType",
					label: "Taxpayer Type (COR)",
					placeholder: "Copy the taxpayer type printed on your certificate",
					helpText: "This is separate from the taxpayer size used for tax-return preparation.",
				},
				{
					key: "businessRegistrationDate",
					label: "Business Registration Date (COR)",
					type: "date",
					helpText: "The registration date under Business Information Details.",
				},
				{
					key: "psicCode",
					label: "PSIC Code",
					placeholder: "Code printed under PSIC on your COR",
				},
				{
					key: "businessRegistrationCategory",
					label: "Business Category (COR)",
					placeholder: "Copy the category printed on your certificate",
				},
				{
					key: "registeredTaxTypes",
					label: "Registered Taxes (COR)",
					type: "registered-taxes",
					fullWidth: true,
				},
				{
					key: "businessAddress",
					label: "Registered Address",
					type: "textarea",
					required: true,
					placeholder: "Building, street, barangay, city, and province",
				},
				{
					key: "zipCode",
					label: "ZIP Code",
					required: true,
					placeholder: "Enter the registered ZIP code",
				},
				{
					key: "registeredEmail",
					label: "Registered Email",
					required: true,
					placeholder: "Email for company correspondence",
				},
				{
					key: "registeredPhone",
					label: "Registered Phone",
					required: true,
					placeholder: "Company contact number",
				},
				{
					key: "businessTaxRegime",
					label: "Business Tax Registration",
					type: "select",
					required: true,
					options: BUSINESS_TAX_REGIME_OPTIONS,
					helpText:
						"Controls invoice tax options for your business registration. Non-VAT uses the selling price without VAT; keep the applicable non-VAT or exempt sales treatment. COR entries do not change this setting automatically.",
				},
				{
					key: "vatTaxpayerClassification",
					label: "Taxpayer Size Classification",
					type: "select",
					required: true,
					options: VAT_TAXPAYER_CLASSIFICATION_OPTIONS,
					helpText:
						"Additional tax-return setting; this is not the Taxpayer Type printed on the COR.",
				},
				{
					key: "rbeTaxRegime",
					label: "RBE incentive registration",
					type: "select",
					fullWidth: true,
					options: Object.keys(RBE_TAX_REGIME_LABELS),
					optionLabels: RBE_TAX_REGIME_LABELS,
					helpText:
						"Choose your registered business enterprise incentive. This enables the applicable tax treatment for eligible domestic sales.",
				},
			]}
			metrics={rows => [
				{ label: "Profiles", value: String(rows.length), detail: "Total company profile records." },
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Production taxpayer profiles.",
				},
				{
					label: "Review Items",
					value: String(rows.filter(row => row.status === "For Review").length),
					detail: "The single company profile waiting for compliance review.",
				},
				{
					label: "Required Checks",
					value: `${buildRequirements(rows).filter(item => item.met).length}/${buildRequirements(rows).length}`,
					detail: "Company profile setup completion checks.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[...COMPANY_FORM_SECTIONS]}
			validationNotes={[
				"TIN must follow the format 000-000-000-00000, including the five-digit branch suffix.",
				"Use the taxpayer name, registering office, and registered address printed on your certificate.",
				"RDO Code is required for invoicing setup. Optional COR reference details may remain empty.",
				"The PTI number comes from your BIR Permit to Issue certificate, which also carries the PTU number; a POS terminal keeps its own PTU in POS Terminals. Saving it does not register this product or grant BIR approval.",
				"Business Tax Registration controls VAT or Non-VAT invoice treatment. BIR filing is not available in this workspace.",
				"Non-VAT invoices do not add or extract VAT. Classify sales as subject to percentage tax or exempt as applicable; withholding can still apply.",
				"Non-VAT does not automatically mean 3% percentage tax: a valid 8% income-tax election or another exemption can change the obligation. Neither rate is added automatically to the customer invoice.",
				"Record the COR taxpayer type, PSIC, registered activity, category, and business registration date when available.",
				"Each registered tax entry records its tax type, form type, filing start date, frequency, and due-date instructions as printed on the COR.",
				"COR taxpayer type, PSIC, registered activity, category, dates, and registered tax entries are optional reference details.",
				"Issuing Scope is required for invoices. Business tax registration and taxpayer size remain required operational tax settings.",
				"Goods only must issue Sales Invoice; services only must issue Service Invoice; goods and services must issue Invoice.",
				"Only one company profile can be Active at a time.",
				"Company Profile is limited to one record. Edit the existing profile for changes.",
				"Draft and For Review status does not trigger setup completion.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore company profile.",
				"Setup-completion calculation and compliance-field updates.",
				"Receipt/report exports that use taxpayer identity.",
			]}
			seedNotes={[
				"Enter the company’s registered details exactly as they appear on its BIR documents.",
				"Only details saved for this company appear in its profile, invoices, and reports.",
				"Document numbering is managed separately through company-level invoice series.",
			]}
			linkedActions={[
				{
					label: "Tax Configuration",
					href: "/accounting/tax-configuration",
					note: "Invoice sales treatments for your business tax registration.",
				},
				{
					label: "Invoice Template",
					href: "/accounting/receipt-template",
					note: "Company-level invoice wording and preview.",
				},
			]}
			defaultDraft={EMPTY_COMPANY_DRAFT}
			onboardingDefaultDraft={EMPTY_COMPANY_DRAFT}
			validateDraft={(draft, rows) => {
				const tin = String(draft.tin ?? "").trim()
				if (tin && !TIN_PATTERN.test(tin)) {
					return "TIN must be in the format 000-000-000-00000."
				}
				if (draft.branchCode && !/^\d{5}$/.test(draft.branchCode)) {
					return "Branch Code must contain exactly five digits."
				}
				if (
					(draft.eInvoicePermitIssuedAt || draft.eInvoicePermitValidUntil) &&
					!draft.eInvoicePermitNo?.trim()
				) {
					return "Enter the PTI No. for its dates, or leave the dates blank."
				}
				if (
					draft.eInvoicePermitIssuedAt &&
					draft.eInvoicePermitValidUntil &&
					draft.eInvoicePermitValidUntil < draft.eInvoicePermitIssuedAt
				) {
					return "PTI Valid Until cannot be earlier than the date issued."
				}
				if (
					draft.registeringOffice &&
					!REGISTERING_OFFICE_OPTIONS.includes(draft.registeringOffice as "Head office" | "Branch")
				)
					return "Choose Head office or Branch for Registering Office."
				if (draft.businessRegistrationDate && !isCertificateDate(draft.businessRegistrationDate))
					return "Enter a valid Business Registration Date."
				const registeredTaxError = validateRegisteredTaxes(draft.registeredTaxTypes)
				if (registeredTaxError) return registeredTaxError
				const duplicateTin = rows.some(row => row.tin === tin && row.id !== draft.id)
				if (duplicateTin) return "TIN must be unique across all company profiles."
				if (draft.status === "Active") {
					const otherActive = rows.some(row => row.status === "Active" && row.id !== draft.id)
					if (otherActive) return "Only one company profile can be Active."
				}
				if (!["VAT registered", "Non-VAT"].includes(String(draft.businessTaxRegime ?? ""))) {
					return "Choose VAT registered or Non-VAT before saving the company profile."
				}
				if (
					(draft.rbeTaxRegime === "rbe_ith" || draft.rbeTaxRegime === "rbe_edr") &&
					draft.businessTaxRegime !== "VAT registered"
				)
					return "ITH and EDR require VAT registration."
				const scope = normalizeIssuingScope(String(draft.issuingScope ?? ""))
				if (!scope) return "Choose Goods, Service, or Goods and Services for Issuing Scope."
				const expectedTitle = expectedInvoiceTitle(scope)
				if (
					goodsTitleRequired(scope) &&
					String(draft.defaultGoodsInvoiceTitle ?? "").trim() !== "Sales Invoice"
				) {
					return `${expectedTitle} is required for the selected BIR issuing scope.`
				}
				if (
					servicesTitleRequired(scope) &&
					String(draft.defaultServicesInvoiceTitle ?? "").trim() !== "Service Invoice"
				) {
					return `${expectedTitle} is required for the selected BIR issuing scope.`
				}
				return null
			}}
			deriveDraft={deriveBirDraft}
		/>
	)
}
