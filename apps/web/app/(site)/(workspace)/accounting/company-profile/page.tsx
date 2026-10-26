"use client"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { authClient } from "@/services/better-auth/auth-client"

import {
	SetupModulePage,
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

const records: SetupRecord[] = [
	{
		id: "company-001",
		referenceNo: "CP-2026-0001",
		status: "Active",
		legalName: "Quanby Solutions Inc.",
		tradeName: "QAcctg",
		logoUrl: "/qaccounting.png",
		logoAlt: "QAcctg logo",
		profileAccentColor: "#ff4040",
		tin: "009-761-445-000",
		branchCode: "00000",
		rdoCode: "RDO 043 - Pasig",
		birCertificateOfRegistrationNo: "BIR-2303-QACCTG-2026",
		ptuAccreditationNo: "PTU-2026-QACCTG-0001",
		businessStyle: "Cloud POS and Accounting Services",
		businessAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
		zipCode: "1605",
		registeredEmail: "admin@quanbyit.com",
		registeredPhone: "+63 2 8000 0000",
		businessTaxRegime: "VAT registered",
		vatTaxpayerClassification: "small",
		taxRelief: "no",
		taxReliefDetails: "",
		softwareName: "QAcctg POS + Accounting",
		softwareVersion: "1.0.0",
		posSupplierName: "Quanby IT Solutions, Inc.",
		posSupplierTin: "009-761-445-000",
		posSupplierAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
		posSupplierAccreditationNo: "ACC-POS-2026-QBY-0001",
		posSupplierAccreditationIssuedAt: "2026-01-01",
		posSupplierAccreditationValidUntil: "2031-01-01",
		complianceNotes: "Production taxpayer profile used by receipts, BIR reports, and setup gate.",
		issuingScope: "Goods and Services",
		invoiceStrategy: "single_mixed",
		dtiPsicDescriptor: "Retail Trade — Computer and Related Equipment (PSIC 4741)",
		defaultGoodsInvoiceTitle: "Invoice",
		defaultServicesInvoiceTitle: "Invoice",
	},
]

const DEFAULT_ONBOARDING_DRAFT: Partial<SetupRecord> = {
	status: "Active",
	legalName: "New Setup Company",
	tradeName: "New Setup Store",
	logoUrl: "/qaccounting.png",
	logoAlt: "New Setup Store logo",
	profileAccentColor: "#ff4040",
	tin: "123-456-789-000",
	branchCode: "00000",
	rdoCode: "RDO 043 - Pasig",
	birCertificateOfRegistrationNo: "BIR-2303-SETUP-2026",
	ptuAccreditationNo: "PTU-2026-SETUP-0001",
	businessStyle: "Retail and Accounting Setup Services",
	businessAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
	zipCode: "1605",
	registeredEmail: "setup@quanbyit.com",
	registeredPhone: "+63 2 8000 0000",
	businessTaxRegime: "Unconfigured",
	vatTaxpayerClassification: "small",
	taxRelief: "no",
	taxReliefDetails: "",
	softwareName: "QAcctg POS + Accounting",
	softwareVersion: "1.0.0",
	posSupplierName: "",
	posSupplierTin: "",
	posSupplierAddress: "",
	posSupplierAccreditationNo: "",
	posSupplierAccreditationIssuedAt: "",
	posSupplierAccreditationValidUntil: "",
	complianceNotes: "Initial setup profile for receipts, BIR reports, and accounting records.",
	issuingScope: "Goods and Services",
	invoiceStrategy: "single_mixed",
	dtiPsicDescriptor: "Retail Trade — Computer and Related Equipment (PSIC 4741)",
	defaultGoodsInvoiceTitle: "Invoice",
	defaultServicesInvoiceTitle: "Invoice",
}

const CHRISMA_ONBOARDING_DRAFT: Partial<SetupRecord> = {
	status: "Active",
	legalName: "Chrisma Accounting and Business Solutions",
	tradeName: "Chrisma Books",
	logoUrl: "/qaccounting.png",
	logoAlt: "Chrisma Books logo",
	profileAccentColor: "#204888",
	tin: "317-842-905-000",
	branchCode: "00000",
	rdoCode: "RDO 050 - South Makati",
	birCertificateOfRegistrationNo: "BIR-2303-CHR-2026",
	ptuAccreditationNo: "PTU-2026-CHR-0001",
	businessStyle: "Accounting, Bookkeeping, and Tax Compliance Services",
	businessAddress: "28F Ayala North Exchange, Makati City, Metro Manila",
	zipCode: "1226",
	registeredEmail: "chrisma@quanbyit.com",
	registeredPhone: "+63 917 842 1905",
	businessTaxRegime: "Unconfigured",
	vatTaxpayerClassification: "small",
	taxRelief: "no",
	taxReliefDetails: "",
	softwareName: "QAcctg POS + Accounting",
	softwareVersion: "1.0.0",
	posSupplierName: "",
	posSupplierTin: "",
	posSupplierAddress: "",
	posSupplierAccreditationNo: "",
	posSupplierAccreditationIssuedAt: "",
	posSupplierAccreditationValidUntil: "",
	complianceNotes: "Chrisma first-login setup profile for service invoice and BIR reports.",
	issuingScope: "Service",
	invoiceStrategy: "single_mixed",
	dtiPsicDescriptor:
		"Accounting, bookkeeping, and auditing activities; tax consultancy (PSIC 6920)",
	defaultGoodsInvoiceTitle: "Service Invoice",
	defaultServicesInvoiceTitle: "Service Invoice",
}

function onboardingDraftForEmail(email: string | undefined | null) {
	const normalized = email?.trim().toLowerCase()
	if (normalized === "chrisma@quanbyit.com") return CHRISMA_ONBOARDING_DRAFT
	if (normalized === "setup@quanbyit.com") return DEFAULT_ONBOARDING_DRAFT
	// Only explicitly named demos receive fictional taxpayer details.
	const blank = Object.fromEntries(Object.keys(DEFAULT_ONBOARDING_DRAFT).map(key => [key, ""]))
	return {
		...blank,
		status: "Active",
		branchCode: "00000",
		profileAccentColor: "#204888",
		registeredEmail: email ?? "",
		businessTaxRegime: "Unconfigured",
		taxRelief: "no",
		softwareName: "QAcctg POS + Accounting",
		softwareVersion: "1.0.0",
		issuingScope: "Goods and Services",
		invoiceStrategy: "single_mixed",
		defaultGoodsInvoiceTitle: "Invoice",
		defaultServicesInvoiceTitle: "Invoice",
	}
}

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
		posSupplierAccreditationIssuedAt: String(draft.posSupplierAccreditationIssuedAt ?? "").slice(
			0,
			10
		),
		posSupplierAccreditationValidUntil: String(
			draft.posSupplierAccreditationValidUntil ?? ""
		).slice(0, 10),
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
	const requiredReceiptSupplierFields = [
		"posSupplierName",
		"posSupplierTin",
		"posSupplierAddress",
		"posSupplierAccreditationNo",
		"posSupplierAccreditationIssuedAt",
		"posSupplierAccreditationValidUntil",
	]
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
			label: "Software identity visible",
			detail: "Software name and version can appear on login, receipts, and BIR reports.",
			met: Boolean(
				active && hasValue(active, "softwareName") && hasValue(active, "softwareVersion")
			),
		},
		{
			label: "POS supplier accreditation footer complete",
			detail:
				"Supplier identity, accreditation validity, PTU, and terminal details are printed on POS invoices.",
			met: Boolean(active && requiredReceiptSupplierFields.every(key => hasValue(active, key))),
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
	const { data: session } = authClient.useSession()
	const onboardingDefaultDraft = onboardingDraftForEmail(session?.user?.email)

	return (
		<SetupModulePage
			title="Company Profile"
			shortTitle="Company Profile"
			description="Maintain taxpayer identity, BIR registration, tax-regime eligibility, PTU/accreditation details, software name, and version visibility."
			category="Setup"
			accessCapability="setup.company_profile"
			setupStep="company"
			prefix="CP"
			records={records}
			initialLoad={loadCompanyProfile}
			onSave={draft => saveCompanyProfile(draft)}
			restoreStatus="Active"
			maxRecords={1}
			profileLayout
			columns={[
				{ key: "legalName", label: "Registered Name", subKey: "tradeName" },
				{ key: "logoUrl", label: "Logo", subKey: "logoAlt" },
				{ key: "tin", label: "TIN", subKey: "rdoCode" },
				{ key: "birCertificateOfRegistrationNo", label: "BIR COR", subKey: "ptuAccreditationNo" },
				{ key: "issuingScope", label: "Issuing Scope", subKey: "businessStyle" },
				{ key: "defaultGoodsInvoiceTitle", label: "BIR Document", subKey: "dtiPsicDescriptor" },
				{ key: "softwareVersion", label: "Software Version", subKey: "softwareName" },
				{ key: "registeredEmail", label: "Contact", subKey: "registeredPhone" },
			]}
			fields={[
				{ key: "legalName", label: "Registered Name", required: true },
				{ key: "tradeName", label: "Trade Name", required: true },
				{ key: "logoUrl", label: "Company Logo", type: "image" },
				{
					key: "profileAccentColor",
					label: "Profile Accent Color",
					placeholder: "#0b5fff",
				},
				{ key: "tin", label: "TIN", required: true, placeholder: "000-000-000-000" },
				{ key: "branchCode", label: "Branch Code", required: true, placeholder: "00000" },
				{ key: "rdoCode", label: "RDO Code", required: true },
				{ key: "birCertificateOfRegistrationNo", label: "BIR COR No.", required: true },
				{
					key: "ptuAccreditationNo",
					label: "PTU / Accreditation No.",
					required: true,
					placeholder: "PTU-2026-XXX-0001",
				},
				{ key: "businessStyle", label: "Business Style" },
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
				{ key: "businessAddress", label: "Registered Address", type: "textarea", required: true },
				{ key: "zipCode", label: "ZIP Code", required: true, placeholder: "1605" },
				{ key: "registeredEmail", label: "Registered Email", required: true },
				{ key: "registeredPhone", label: "Registered Phone", required: true },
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
				{ key: "softwareName", label: "Software Name", required: true },
				{ key: "softwareVersion", label: "Software Version", required: true },
				{ key: "posSupplierName", label: "Accredited POS Supplier Name", required: true },
				{
					key: "posSupplierTin",
					label: "Accredited POS Supplier TIN",
					required: true,
					placeholder: "000-000-000-000",
				},
				{
					key: "posSupplierAddress",
					label: "Accredited POS Supplier Address",
					type: "textarea",
					required: true,
				},
				{
					key: "posSupplierAccreditationNo",
					label: "Supplier Accreditation No.",
					required: true,
				},
				{
					key: "posSupplierAccreditationIssuedAt",
					label: "Supplier Accreditation Date Issued",
					type: "date",
					required: true,
				},
				{
					key: "posSupplierAccreditationValidUntil",
					label: "Supplier Accreditation Valid Until",
					type: "date",
					required: true,
				},
				{ key: "complianceNotes", label: "Compliance Notes", type: "textarea" },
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
					value: `${buildRequirements(rows).filter(item => item.met).length}/8`,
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
						"profileAccentColor",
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
						"softwareName",
						"softwareVersion",
					],
				},
				{
					title: "POS Supplier Receipt Footer",
					fields: [
						"posSupplierName",
						"posSupplierTin",
						"posSupplierAddress",
						"posSupplierAccreditationNo",
						"posSupplierAccreditationIssuedAt",
						"posSupplierAccreditationValidUntil",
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
						"complianceNotes",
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
				"TIN, RDO code, BIR COR no., PTU/accreditation no., address, ZIP code, email, phone, software name, and version are all required.",
				"Receipt footer configuration requires the accredited POS supplier's registered identity and accreditation dates; do not enter taxpayer data in these supplier fields unless they are the actual supplier.",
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
				"Seed includes one active production profile with all required fields including PTU.",
				"Seed is VAT registered; 2550Q is available and 2551Q is intentionally blocked for that tenant.",
				"Seed defaults issuing scope to Goods and Services and automatically uses Invoice.",
				"Seed DTI/PSIC descriptor: Retail Trade — Computer and Related Equipment (PSIC 4741).",
				"Only one company profile is seeded and allowed in the setup workspace.",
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
			defaultDraft={onboardingDefaultDraft}
			onboardingDefaultDraft={onboardingDefaultDraft}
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
