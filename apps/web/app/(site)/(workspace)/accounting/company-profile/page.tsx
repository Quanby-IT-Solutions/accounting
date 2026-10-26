"use client"

import { getApiErrorMessage } from "@/core/lib/api-error"

import {
	SetupModulePage,
	type SetupFormSection,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const TIN_PATTERN = /^\d{3}-\d{3}-\d{3}(?:-\d{3})?$/
const ISSUING_SCOPE_OPTIONS = ["Goods", "Service", "Goods and Services"] as const
const BUSINESS_TAX_REGIME_OPTIONS = ["Unconfigured", "VAT registered", "Non-VAT"] as const
const VAT_TAXPAYER_CLASSIFICATION_OPTIONS = ["micro", "small", "medium", "large"] as const
const TAX_RELIEF_OPTIONS = ["no", "yes"] as const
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
	issuingScope: "Goods and Services",
	invoiceStrategy: "single_mixed",
	defaultGoodsInvoiceTitle: "Sales Invoice",
	defaultServicesInvoiceTitle: "Service Invoice",
}

const COMPANY_FORM_SECTIONS: readonly SetupFormSection[] = [
	{
		id: "identity",
		title: "Company identity",
		description: "Introduce your business with its registered name and branding.",
		fields: ["legalName", "tradeName", "businessStyle", "logoUrl"],
	},
	{
		id: "registration",
		title: "BIR registration",
		description: "Use the details on your Certificate of Registration and company permits.",
		fields: [
			"tin",
			"branchCode",
			"rdoCode",
			"birCertificateOfRegistrationNo",
			"ptuAccreditationNo",
		],
	},
	{
		id: "contact",
		title: "Registered contact",
		description: "The official address and contact information for this company.",
		fields: ["businessAddress", "zipCode", "registeredEmail", "registeredPhone"],
	},
	{
		id: "tax-invoicing",
		title: "Tax & invoicing",
		description: "Set the tax registration and invoice details that apply to your business.",
		fields: [
			"businessTaxRegime",
			"vatTaxpayerClassification",
			"taxRelief",
			"taxReliefDetails",
			"issuingScope",
			"dtiPsicDescriptor",
			"defaultGoodsInvoiceTitle",
			"defaultServicesInvoiceTitle",
		],
	},
]

async function loadCompanyProfile(): Promise<SetupRecord[]> {
	const response = await fetch("/api/setup/module-records?module=company-profile", {
		cache: "no-store",
	})
	const data = (await response.json()) as { records?: SetupRecord[]; message?: string }
	if (!response.ok)
		throw new Error(getApiErrorMessage(data, "Unable to load your company profile."))
	return data.records ?? []
}

async function saveCompanyProfile(draft: SetupRecord) {
	const response = await fetch("/api/v1/setup/save-step", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ step: "company", draft }),
	})
	if (response.ok) return null
	const payload = (await response.json().catch(() => null)) as { message?: string } | null
	return getApiErrorMessage(payload, "Unable to save the company profile.")
}

function hasValue(record: SetupRecord, key: string) {
	return String(record[key] ?? "").trim().length > 0
}

function goodsTitleRequired(scope: string) {
	return scope === "goods_only" || scope === "goods_and_services"
}

function servicesTitleRequired(scope: string) {
	return scope === "services_only" || scope === "goods_and_services"
}

function normalizeIssuingScope(scope: string) {
	const normalized = scope.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")
	if (normalized === "goods" || normalized === "goods only") return "goods_only"
	if (normalized === "service" || normalized === "services" || normalized === "services only") {
		return "services_only"
	}
	return "goods_and_services"
}

function issuingScopeLabel(scope: string) {
	return SCOPE_LABEL_BY_VALUE[normalizeIssuingScope(scope)] ?? "Goods and Services"
}

function expectedInvoiceTitle(scope: string) {
	return INVOICE_TITLE_BY_SCOPE[normalizeIssuingScope(scope)] ?? "Invoice"
}

function formatTin(value: unknown) {
	const digits = String(value ?? "")
		.replace(/\D/g, "")
		.slice(0, 12)
	return digits.match(/.{1,3}/g)?.join("-") ?? ""
}

function deriveBirDraft(draft: SetupRecord): SetupRecord {
	const scope = normalizeIssuingScope(String(draft.issuingScope ?? "Goods and Services"))
	return {
		...draft,
		logoAlt: `${draft.tradeName || draft.legalName || "Company"} logo`,
		tin: formatTin(draft.tin),
		issuingScope: issuingScopeLabel(scope),
		invoiceStrategy: "single_mixed",
		defaultGoodsInvoiceTitle: "Sales Invoice",
		defaultServicesInvoiceTitle: "Service Invoice",
	}
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.find(row => row.status === "Active")
	const requiredBirFields = [
		"tin",
		"branchCode",
		"rdoCode",
		"birCertificateOfRegistrationNo",
		"ptuAccreditationNo",
	]
	const requiredContactFields = ["businessAddress", "zipCode", "registeredEmail", "registeredPhone"]
	const scope = normalizeIssuingScope(String(active?.issuingScope ?? ""))
	return [
		{
			label: "One active taxpayer profile",
			detail: "Exactly one production company profile is active.",
			met: rows.filter(row => row.status === "Active").length === 1,
		},
		{
			label: "BIR registration and PTU complete",
			detail: "TIN, branch code, RDO code, BIR COR, and PTU/accreditation number are all present.",
			met: Boolean(active && requiredBirFields.every(key => hasValue(active, key))),
		},
		{
			label: "Registered contact details complete",
			detail:
				"Registered address, ZIP code, email, and phone are available for BIR forms, reports, and receipts.",
			met: Boolean(active && requiredContactFields.every(key => hasValue(active, key))),
		},
		{
			label: "Business tax regime configured",
			detail:
				"Choose VAT registered or Non-VAT before the system can prepare the matching quarterly return.",
			met: Boolean(
				active && ["VAT registered", "Non-VAT"].includes(String(active.businessTaxRegime))
			),
		},
		{
			label: "Issuing scope and DTI/PSIC descriptor set",
			detail:
				"Goods/services issuing scope and DTI/PSIC business descriptor are required for ATP and BIR Form 1906.",
			met: Boolean(
				active && hasValue(active, "issuingScope") && hasValue(active, "dtiPsicDescriptor")
			),
		},
		{
			label: "BIR invoice title matches issuing scope",
			detail:
				"Goods use Sales Invoice, services use Service Invoice, and combined goods/services use Invoice.",
			met: Boolean(
				active &&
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
			formDescription="Update your company’s registered details. Fields marked with an asterisk are required."
			columns={[
				{ key: "legalName", label: "Registered Name", subKey: "tradeName" },
				{ key: "logoUrl", label: "Logo", subKey: "logoAlt" },
				{ key: "tin", label: "TIN", subKey: "rdoCode" },
				{ key: "birCertificateOfRegistrationNo", label: "BIR COR", subKey: "ptuAccreditationNo" },
				{ key: "issuingScope", label: "Issuing Scope", subKey: "businessStyle" },
				{ key: "defaultGoodsInvoiceTitle", label: "BIR Document", subKey: "dtiPsicDescriptor" },
				{ key: "registeredEmail", label: "Contact", subKey: "registeredPhone" },
			]}
			fields={[
				{
					key: "legalName",
					label: "Registered Name",
					required: true,
					placeholder: "Company name on your BIR registration",
				},
				{
					key: "tradeName",
					label: "Trade Name",
					required: true,
					placeholder: "Name your customers know",
				},
				{ key: "logoUrl", label: "Company Logo", type: "image" },
				{ key: "tin", label: "TIN", required: true, placeholder: "000-000-000-000" },
				{ key: "branchCode", label: "Branch Code", required: true, placeholder: "00000" },
				{
					key: "rdoCode",
					label: "RDO Code",
					required: true,
					placeholder: "Revenue District Office code",
				},
				{
					key: "birCertificateOfRegistrationNo",
					label: "BIR COR No.",
					required: true,
					placeholder: "Certificate of Registration number",
				},
				{
					key: "ptuAccreditationNo",
					label: "PTU / Accreditation No.",
					required: true,
					placeholder: "Enter the company’s PTU / accreditation number",
				},
				{
					key: "businessStyle",
					label: "Business Style",
					placeholder: "Registered business activity",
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
					label: "DTI/PSIC Business Descriptor",
					required: true,
					placeholder: "e.g. Retail Trade — Computer and Related Equipment (PSIC 4741)",
				},
				{
					key: "defaultGoodsInvoiceTitle",
					label: "Default Goods Invoice Title",
					readOnly: true,
					placeholder: "Sales Invoice",
				},
				{
					key: "defaultServicesInvoiceTitle",
					label: "Default Services Invoice Title",
					readOnly: true,
					placeholder: "Service Invoice",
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
				},
				{
					key: "vatTaxpayerClassification",
					label: "Taxpayer Size Classification",
					type: "select",
					required: true,
					options: VAT_TAXPAYER_CLASSIFICATION_OPTIONS,
				},
				{
					key: "taxRelief",
					label: "Availing of Tax Relief?",
					type: "select",
					required: true,
					options: TAX_RELIEF_OPTIONS,
				},
				{ key: "taxReliefDetails", label: "Tax Relief Details / Legal Basis" },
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
			previewSections={[
				{
					title: "Taxpayer Identity",
					fields: [
						"legalName",
						"tradeName",
						"logoUrl",
						"tin",
						"branchCode",
						"rdoCode",
					],
				},
				{
					title: "BIR Registration and PTU",
					fields: [
						"birCertificateOfRegistrationNo",
						"ptuAccreditationNo",
						"businessStyle",
						"issuingScope",
					],
				},
				{
					title: "Registered Contact",
					fields: [
						"businessAddress",
						"zipCode",
						"registeredEmail",
						"registeredPhone",
						"businessTaxRegime",
						"vatTaxpayerClassification",
						"taxRelief",
						"taxReliefDetails",
					],
				},
				{
					title: "BIR Configuration",
					fields: [
						"issuingScope",
						"dtiPsicDescriptor",
						"defaultGoodsInvoiceTitle",
						"defaultServicesInvoiceTitle",
					],
				},
			]}
			validationNotes={[
				"TIN must follow the format 000-000-000 or 000-000-000-000 (branch suffix).",
				"TIN, RDO code, BIR COR no., PTU/accreditation no., address, ZIP code, email, and phone are all required.",
				"Business Tax Registration controls whether this company may generate 2550Q (VAT) or 2551Q (Non-VAT).",
				"BIR issuing scope and DTI/PSIC business descriptor are required.",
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
					label: "Chart of Accounts",
					href: "/accounting/chart-of-accounts",
					note: "Next required setup step for posting accounts.",
				},
				{
					label: "Tax Configuration",
					href: "/accounting/tax-configuration",
					note: "VAT and non-VAT rules used by products and sales.",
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
					return "TIN must be in the format 000-000-000 or 000-000-000-000."
				}
				const duplicateTin = rows.some(row => row.tin === tin && row.id !== draft.id)
				if (duplicateTin) return "TIN must be unique across all company profiles."
				if (draft.status === "Active") {
					const otherActive = rows.some(row => row.status === "Active" && row.id !== draft.id)
					if (otherActive) return "Only one company profile can be Active."
				}
				if (!["VAT registered", "Non-VAT"].includes(String(draft.businessTaxRegime ?? ""))) {
					return "Choose VAT registered or Non-VAT before saving the company profile."
				}
				const scope = normalizeIssuingScope(String(draft.issuingScope ?? ""))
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
