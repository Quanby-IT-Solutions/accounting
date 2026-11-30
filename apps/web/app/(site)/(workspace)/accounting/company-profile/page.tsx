"use client"

import { useEffect, useState } from "react"

import { getCompanyReadinessIssues } from "@repo/contracts/company-readiness"

import { getApiErrorMessage } from "@/core/lib/api-error"

import {
	SetupModulePage,
	type SetupFormSection,
	type SetupLoadResult,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const TIN_PATTERN = /^\d{3}-\d{3}-\d{3}-\d{5}$/
const ISSUING_SCOPE_OPTIONS = ["Goods", "Service", "Goods and Services"] as const
const BUSINESS_TAX_REGIME_OPTIONS = ["Unconfigured", "VAT registered", "Non-VAT"] as const
const VAT_TAXPAYER_CLASSIFICATION_OPTIONS = ["micro", "small", "medium", "large"] as const
const TAX_RELIEF_OPTIONS = ["no", "yes"] as const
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
			"tinIssuanceDate",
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
		description:
			"Business registration used for account templates, invoice taxes, and tax returns.",
		fields: ["businessTaxRegime", "vatTaxpayerClassification", "taxRelief", "taxReliefDetails"],
	},
	{
		id: "invoicing",
		title: "Invoicing & Accreditation",
		description: "Invoice titles, issuing scope, and applicable accreditation references.",
		fields: [
			"issuingScope",
			"defaultGoodsInvoiceTitle",
			"defaultServicesInvoiceTitle",
			"ptuAccreditationNo",
			"databaseUpdateNotice",
			"eInvoicePermitNo",
			"eInvoicePermitIssuedAt",
			"eInvoicePermitValidUntil",
			"statutoryDiscountAccountCode",
			"posSupplierAccreditationNo",
		],
	},
	{
		id: "software",
		title: "System software",
		description: "The accounting software used by your company.",
		fields: ["softwareName", "softwareVersion"],
	},
]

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
		})),
		managedFields: {
			softwareName: data.managedFields?.softwareName ?? "",
			softwareVersion: data.managedFields?.softwareVersion ?? "",
			posSupplierAccreditationNo: data.managedFields?.posSupplierAccreditationNo ?? "",
		},
	}
}

async function saveCompanyProfile(draft: SetupRecord) {
	const companyDraft = { ...draft }
	delete companyDraft.softwareName
	delete companyDraft.softwareVersion
	delete companyDraft.posSupplierAccreditationNo
	const response = await fetch("/api/v1/setup/save-step", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ step: "company", draft: companyDraft }),
	})
	if (response.ok) return null
	const payload = (await response.json().catch(() => null)) as { message?: string } | null
	return getApiErrorMessage(payload, "Unable to save the company profile.")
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
		...draft,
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
		}).map(issue => [issue.field, issue.message])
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
	if (record.tinIssuanceDate && !isCertificateDate(record.tinIssuanceDate))
		issues.tinIssuanceDate = "Enter a valid TIN Issuance Date."
	if (record.businessRegistrationDate && !isCertificateDate(record.businessRegistrationDate))
		issues.businessRegistrationDate =
			"Enter a valid Business Registration Date, or leave this optional reference empty."
	if (
		record.registeredEmail?.trim() &&
		!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.registeredEmail.trim())
	)
		issues.registeredEmail = "Enter a valid Registered Email address."
	if (record.taxRelief === "yes" && !record.taxReliefDetails?.trim())
		issues.taxReliefDetails = "Enter the details or legal basis for the tax relief you selected."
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
		"tinIssuanceDate",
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
				"TIN and branch code, taxpayer name, TIN issuance date, registering office, and registered address are present.",
			met: Boolean(active && requiredBirFields.every(key => hasValue(active, key))),
		},
		{
			label: "Registered contact details complete",
			detail: "ZIP code, email, and phone are available for company correspondence.",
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
	const [discountAccounts, setDiscountAccounts] = useState<string[]>([])
	const [discountAccountsLoaded, setDiscountAccountsLoaded] = useState(false)
	const [discountAccountError, setDiscountAccountError] = useState<string | null>(null)
	useEffect(() => {
		const controller = new AbortController()
		fetch("/api/setup/module-records?module=chart-of-accounts", {
			cache: "no-store",
			signal: controller.signal,
		})
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load the chart of accounts.")
				return response.json()
			})
			.then((data: { records?: Record<string, unknown>[] }) => {
				const options = (data.records ?? [])
					.filter(row => {
						const type = String(row.accountType ?? "")
							.toLowerCase()
							.replaceAll(" ", "_")
						const posting = row.isPostingAccount === true || row.isPostingAccount === "Yes"
						const status = String(row.status ?? "").toLowerCase()
						const active = status === "active"
						return active && posting && type === "contra_income"
					})
					.map(row => `${row.accountCode} ${row.accountName}`.trim())
				setDiscountAccounts(options)
			})
			.catch(error => {
				if (!controller.signal.aborted)
					setDiscountAccountError(
						error instanceof Error ? error.message : "Unable to load discount accounts."
					)
			})
			.finally(() => {
				if (!controller.signal.aborted) setDiscountAccountsLoaded(true)
			})
		return () => controller.abort()
	}, [])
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
			getReadinessIssues={getCompanyProfileReadinessIssues}
			formDescription="Red highlights show details to complete or correct. Fields marked with an asterisk are required for setup; RDO Code is also required before live invoicing."
			columns={[
				{ key: "legalName", label: "Name of Taxpayer", subKey: "tradeName" },
				{ key: "logoUrl", label: "Logo", subKey: "logoAlt" },
				{ key: "tin", label: "TIN", subKey: "branchCode" },
				{ key: "tinIssuanceDate", label: "TIN Issuance Date", subKey: "registeringOffice" },
				{ key: "issuingScope", label: "Issuing Scope" },
				{ key: "defaultGoodsInvoiceTitle", label: "BIR Document", subKey: "dtiPsicDescriptor" },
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
				{ key: "tinIssuanceDate", label: "TIN Issuance Date", type: "date", required: true },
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
					requiredForLive: true,
					placeholder: "Revenue District Office code",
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
					label: "Permit to Issue E-Invoice / E-Receipt No. (optional)",
					placeholder: "PTU / e-invoicing permit number",
					helpText:
						"Printed in the invoice and receipt footer only when this number is saved. Leave it blank if it does not apply.",
				},
				{
					key: "eInvoicePermitIssuedAt",
					label: "E-invoice permit date issued (optional)",
					type: "date",
				},
				{
					key: "eInvoicePermitValidUntil",
					label: "E-invoice permit valid until (optional)",
					type: "date",
					helpText: "Printed with the date issued. It cannot be earlier than the date issued.",
				},
				{
					key: "statutoryDiscountAccountCode",
					label: "Statutory sales discount account",
					type: "select",
					options: discountAccounts.map(option => option.split(" ")[0]!).filter(Boolean),
					helpText: discountAccountError
						? discountAccountError
						: !discountAccountsLoaded
							? "Loading discount accounts…"
							: discountAccounts.length
								? `Choose an active posting contra-income account. ${discountAccounts.join("; ")}. Leave blank to use 4030 only when that account is already a sales discount account.`
								: "No active posting contra-income account is on the chart. Leave blank to use 4030 only when that account is already a sales discount account.",
				},
				{
					key: "ptuAccreditationNo",
					label: "PTU No. (optional)",
					placeholder: "Enter your Permit to Use number, if issued",
					helpText:
						"Your company’s Permit to Use for this system. This is separate from the system supplier’s accreditation.",
				},
				{
					key: "posSupplierAccreditationNo",
					label: "System Supplier Accreditation No. (optional)",
					readOnly: true,
					placeholder: "Not configured by the system owner",
					helpText:
						"Automatically filled from the system owner’s accreditation details. Managed by the system owner and cannot be edited here.",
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
					helpText:
						"Controls account and tax templates and invoice tax options. Non-VAT uses the selling price without VAT; keep the applicable non-VAT or exempt sales treatment. COR entries do not change this setting automatically.",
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
					key: "taxRelief",
					label: "Availing of Tax Relief?",
					type: "select",
					required: true,
					options: TAX_RELIEF_OPTIONS,
				},
				{
					key: "taxReliefDetails",
					label: "Tax Relief Details / Legal Basis",
					helpText: "Required only when you select Yes for tax relief.",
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
				"Use the taxpayer name, TIN issuance date, registering office, and registered address printed on your certificate.",
				"RDO Code is required for live invoicing and tax finalization. Optional COR reference details may remain empty.",
				"PTU No. is optional and belongs to your company. The optional system supplier accreditation number is filled automatically and locked.",
				"Business Tax Registration controls whether this company may generate 2550Q (VAT) or 2551Q (Non-VAT).",
				"Non-VAT invoices do not add or extract VAT. Classify sales as subject to percentage tax or exempt as applicable; withholding can still apply.",
				"Non-VAT does not automatically mean 3% percentage tax: a valid 8% income-tax election or another exemption can change the obligation. Neither rate is added automatically to the customer invoice.",
				"Record the COR taxpayer type, PSIC, registered activity, category, and business registration date when available.",
				"Each registered tax entry records its tax type, form type, filing start date, frequency, and due-date instructions as printed on the COR.",
				"COR taxpayer type, PSIC, registered activity, category, dates, and registered tax entries are optional reference details.",
				"Issuing Scope is required for invoices. Business tax registration, taxpayer size, and tax relief remain required operational tax settings.",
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
					note: "Sales treatments and posting mappings for your business tax registration.",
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
					return "Enter the Permit to Issue E-Invoice / E-Receipt No. for its dates, or leave the dates blank."
				}
				if (
					draft.eInvoicePermitIssuedAt &&
					draft.eInvoicePermitValidUntil &&
					draft.eInvoicePermitValidUntil < draft.eInvoicePermitIssuedAt
				) {
					return "E-invoice permit Valid Until cannot be earlier than the date issued."
				}
				if (draft.tinIssuanceDate) {
					const value = draft.tinIssuanceDate
					const parsed = new Date(`${value}T00:00:00.000Z`)
					if (
						!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
						Number.isNaN(parsed.getTime()) ||
						parsed.toISOString().slice(0, 10) !== value
					)
						return "Enter a valid TIN Issuance Date."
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
				if (draft.taxRelief === "yes" && !draft.taxReliefDetails?.trim())
					return "Tax Relief Details / Legal Basis is required when availing of tax relief."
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
