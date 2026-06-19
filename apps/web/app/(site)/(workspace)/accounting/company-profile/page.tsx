"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"
import { SetupProgressPanel } from "./components/setup-progress-panel"

const TIN_PATTERN = /^\d{3}-\d{3}-\d{3}(-\d{3,5})?$/

const records: SetupRecord[] = [
	{
		id: "company-001",
		referenceNo: "CP-2026-0001",
		status: "Active",
		legalName: "Quanby Demo Retail Corporation",
		tradeName: "Quanby Demo Store",
		tin: "009-761-445-000",
		branchCode: "00000",
		rdoCode: "RDO 043 - Pasig",
		birCertificateOfRegistrationNo: "BIR-2303-QBY-2026",
		ptuAccreditationNo: "PTU-2026-QBY-0001",
		businessStyle: "Cloud POS and Accounting Services",
		businessAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
		registeredEmail: "admin@quanby.com",
		registeredPhone: "+63 2 8000 0000",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "1.0.0",
		issuingScope: "Goods and Services",
		complianceNotes: "Production taxpayer profile used by receipts, BIR reports, and setup gate.",
		issuingScope: "goods_and_services",
		invoiceStrategy: "single_mixed",
		dtiPsicDescriptor: "Retail Trade — Computer and Related Equipment (PSIC 4741)",
		defaultGoodsInvoiceTitle: "Sales Invoice",
		defaultServicesInvoiceTitle: "Official Receipt",
	},
]

function hasValue(record: SetupRecord, key: string) {
	return String(record[key] ?? "").trim().length > 0
}

function goodsTitleRequired(scope: string) {
	return scope === "goods_only" || scope === "goods_and_services"
}

function servicesTitleRequired(scope: string) {
	return scope === "services_only" || scope === "goods_and_services"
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
	const requiredContactFields = ["businessAddress", "registeredEmail", "registeredPhone"]
	const scope = String(active?.issuingScope ?? "")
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
			detail: "Registered address, email, and phone are available for reports and receipts.",
			met: Boolean(active && requiredContactFields.every(key => hasValue(active, key))),
		},
		{
			label: "Software identity visible",
			detail: "Software name and version can appear on login, receipts, and BIR reports.",
			met: Boolean(
				active && hasValue(active, "softwareName") && hasValue(active, "softwareVersion")
			),
		},
		{
			label: "Issuing scope and DTI/PSIC descriptor set",
			detail:
				"Goods/services issuing scope, invoice strategy, and DTI/PSIC business descriptor are required for ATP and BIR Form 1906.",
			met: Boolean(
				active &&
					hasValue(active, "issuingScope") &&
					hasValue(active, "invoiceStrategy") &&
					hasValue(active, "dtiPsicDescriptor")
			),
		},
		{
			label: "Invoice titles match issuing scope",
			detail:
				"Default goods invoice title required for goods; default services invoice title required for services.",
			met: Boolean(
				active &&
					(!goodsTitleRequired(scope) || hasValue(active, "defaultGoodsInvoiceTitle")) &&
					(!servicesTitleRequired(scope) || hasValue(active, "defaultServicesInvoiceTitle"))
			),
		},
	]
}

export default function CompanyProfilePage() {
	return (
		<SetupModulePage
			title="Company Profile"
			shortTitle="Company Profile"
			description="Maintain taxpayer identity, BIR registration, PTU/accreditation details, software name, and version visibility."
			category="Setup"
			accessCapability="setup.company_profile"
			setupStep="company"
			prefix="CP"
			records={records}
			maxRecords={1}
			beforeContent={<SetupProgressPanel />}
			columns={[
				{ key: "legalName", label: "Registered Name", subKey: "tradeName" },
				{ key: "tin", label: "TIN", subKey: "rdoCode" },
				{ key: "birCertificateOfRegistrationNo", label: "BIR COR", subKey: "ptuAccreditationNo" },
				{ key: "issuingScope", label: "Issuing Scope", subKey: "businessStyle" },
				{ key: "softwareVersion", label: "Software Version", subKey: "softwareName" },
				{ key: "registeredEmail", label: "Contact", subKey: "registeredPhone" },
			]}
			fields={[
				{ key: "legalName", label: "Registered Name", required: true },
				{ key: "tradeName", label: "Trade Name", required: true },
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
					options: ["Goods Only", "Services Only", "Goods and Services"],
					required: true,
				},
				{ key: "businessAddress", label: "Registered Address", type: "textarea", required: true },
				{ key: "registeredEmail", label: "Registered Email", required: true },
				{ key: "registeredPhone", label: "Registered Phone", required: true },
				{ key: "softwareName", label: "Software Name", required: true },
				{ key: "softwareVersion", label: "Software Version", required: true },
				{ key: "complianceNotes", label: "Compliance Notes", type: "textarea" },
				{
					key: "issuingScope",
					label: "Issuing Scope",
					type: "select",
					required: true,
					options: ["goods_only", "services_only", "goods_and_services"] as const,
				},
				{
					key: "invoiceStrategy",
					label: "Invoice Strategy",
					type: "select",
					required: true,
					options: ["single_mixed", "separate_goods_services"] as const,
				},
				{
					key: "dtiPsicDescriptor",
					label: "DTI/PSIC Business Descriptor",
					required: true,
					placeholder: "e.g. Retail Trade — Computer and Related Equipment (PSIC 4741)",
				},
				{ key: "defaultGoodsInvoiceTitle", label: "Default Goods Invoice Title", placeholder: "Sales Invoice" },
				{ key: "defaultServicesInvoiceTitle", label: "Default Services Invoice Title", placeholder: "Official Receipt" },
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
					value: `${buildRequirements(rows).filter(item => item.met).length}/6`,
					detail: "Company profile setup completion checks.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{
					title: "Taxpayer Identity",
					fields: ["legalName", "tradeName", "tin", "branchCode", "rdoCode"],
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
					title: "Registered Contact",
					fields: ["businessAddress", "registeredEmail", "registeredPhone", "complianceNotes"],
				},
				{
					title: "Issuing Scope and Invoice Setup",
					fields: [
						"issuingScope",
						"invoiceStrategy",
						"dtiPsicDescriptor",
						"defaultGoodsInvoiceTitle",
						"defaultServicesInvoiceTitle",
					],
				},
			]}
			validationNotes={[
				"TIN must follow the format 000-000-000 or 000-000-000-000 (branch suffix).",
				"TIN, RDO code, BIR COR no., PTU/accreditation no., address, email, phone, software name, and version are all required.",
				"Issuing scope, invoice strategy, and DTI/PSIC business descriptor are required (BIR RMC 77-2024 / Form 1906).",
				"Default goods invoice title is required when issuing scope is goods_only or goods_and_services.",
				"Default services invoice title is required when issuing scope is services_only or goods_and_services.",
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
				"Seed defaults issuing scope to goods_and_services, invoice strategy to single_mixed.",
				"Seed DTI/PSIC descriptor: Retail Trade — Computer and Related Equipment (PSIC 4741).",
				"Only one company profile is seeded and allowed in the setup workspace.",
				"Branch identities are managed separately under Optional > Branch Setup.",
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
					label: "Branch Setup",
					href: "/accounting/branch-setup",
					note: "Branch compliance records for receipt identity.",
				},
			]}
			defaultDraft={{
				status: "Draft",
				softwareName: "Quanby POS + Accounting",
				softwareVersion: "1.0.0",
				issuingScope: "goods_and_services",
				invoiceStrategy: "single_mixed",
				defaultGoodsInvoiceTitle: "Sales Invoice",
				defaultServicesInvoiceTitle: "Official Receipt",
			}}
			onboardingDefaultDraft={{
				status: "Active",
				legalName: "Quanby Demo Retail Corporation",
				tradeName: "Quanby Demo Store",
				tin: "009-761-445-000",
				branchCode: "00000",
				rdoCode: "RDO 043 - Pasig",
				birCertificateOfRegistrationNo: "BIR-2303-QBY-2026",
				ptuAccreditationNo: "PTU-2026-QBY-0001",
				businessStyle: "Cloud POS and Accounting Services",
				businessAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
				registeredEmail: "admin@quanby.com",
				registeredPhone: "+63 2 8000 0000",
				softwareName: "Quanby POS + Accounting",
				softwareVersion: "1.0.0",
				issuingScope: "Goods and Services",
				complianceNotes: "Initial setup profile for receipts, BIR reports, and accounting records.",
				issuingScope: "goods_and_services",
				invoiceStrategy: "single_mixed",
				dtiPsicDescriptor: "Retail Trade — Computer and Related Equipment (PSIC 4741)",
				defaultGoodsInvoiceTitle: "Sales Invoice",
				defaultServicesInvoiceTitle: "Official Receipt",
			}}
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
				const scope = String(draft.issuingScope ?? "").trim()
				const validScopes = ["goods_only", "services_only", "goods_and_services"]
				if (scope && !validScopes.includes(scope)) {
					return "Issuing scope must be goods_only, services_only, or goods_and_services."
				}
				const strategy = String(draft.invoiceStrategy ?? "").trim()
				const validStrategies = ["single_mixed", "separate_goods_services"]
				if (strategy && !validStrategies.includes(strategy)) {
					return "Invoice strategy must be single_mixed or separate_goods_services."
				}
				if (goodsTitleRequired(scope) && !String(draft.defaultGoodsInvoiceTitle ?? "").trim()) {
					return "Default goods invoice title is required for the selected issuing scope."
				}
				if (servicesTitleRequired(scope) && !String(draft.defaultServicesInvoiceTitle ?? "").trim()) {
					return "Default services invoice title is required for the selected issuing scope."
				}
				return null
			}}
		/>
	)
}
