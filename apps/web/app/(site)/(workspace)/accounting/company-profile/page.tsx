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
		complianceNotes: "Production taxpayer profile used by receipts, BIR reports, and setup gate.",
	},
	{
		id: "company-002",
		referenceNo: "CP-2026-0002",
		status: "For Review",
		legalName: "Quanby Demo Retail Corporation - Cebu",
		tradeName: "Quanby Cebu",
		tin: "009-761-445-001",
		branchCode: "00001",
		rdoCode: "RDO 080 - Cebu City",
		birCertificateOfRegistrationNo: "BIR-2303-QBY-CEB-2026",
		ptuAccreditationNo: "PTU-2026-QBY-0002",
		businessStyle: "Retail branch operations",
		businessAddress: "Cebu Business Park, Cebu City",
		registeredEmail: "cebu@quanby.com",
		registeredPhone: "+63 32 800 0000",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "1.0.0",
		complianceNotes: "Branch PTU package prepared for review.",
	},
	{
		id: "company-003",
		referenceNo: "CP-2026-0003",
		status: "Draft",
		legalName: "Quanby Demo Retail Corporation - Davao",
		tradeName: "Quanby Davao",
		tin: "009-761-445-002",
		branchCode: "00002",
		rdoCode: "RDO 113A - Davao City",
		birCertificateOfRegistrationNo: "Pending",
		ptuAccreditationNo: "",
		businessStyle: "Retail branch operations",
		businessAddress: "JP Laurel Avenue, Davao City",
		registeredEmail: "davao@quanby.com",
		registeredPhone: "+63 82 800 0000",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "1.0.0",
		complianceNotes: "Awaiting final BIR certificate and PTU reference.",
	},
	{
		id: "company-004",
		referenceNo: "CP-2026-0004",
		status: "Archived",
		legalName: "Quanby Training Sandbox",
		tradeName: "Quanby Training",
		tin: "009-761-445-999",
		branchCode: "99999",
		rdoCode: "RDO 043 - Pasig",
		birCertificateOfRegistrationNo: "TRAINING-ONLY",
		ptuAccreditationNo: "PTU-TRAINING-ONLY",
		businessStyle: "Training environment",
		businessAddress: "Internal training environment only",
		registeredEmail: "training@quanby.local",
		registeredPhone: "+63 2 8000 0999",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "0.9.8",
		complianceNotes: "Archived after production setup activation.",
	},
]

function hasValue(record: SetupRecord, key: string) {
	return String(record[key] ?? "").trim().length > 0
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
			beforeContent={<SetupProgressPanel />}
			columns={[
				{ key: "legalName", label: "Registered Name", subKey: "tradeName" },
				{ key: "tin", label: "TIN", subKey: "rdoCode" },
				{ key: "birCertificateOfRegistrationNo", label: "BIR COR", subKey: "ptuAccreditationNo" },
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
				{ key: "businessAddress", label: "Registered Address", type: "textarea", required: true },
				{ key: "registeredEmail", label: "Registered Email", required: true },
				{ key: "registeredPhone", label: "Registered Phone", required: true },
				{ key: "softwareName", label: "Software Name", required: true },
				{ key: "softwareVersion", label: "Software Version", required: true },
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
					detail: "Profiles waiting for compliance review.",
				},
				{
					label: "Required Checks",
					value: `${buildRequirements(rows).filter(item => item.met).length}/4`,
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
						"softwareName",
						"softwareVersion",
					],
				},
				{
					title: "Registered Contact",
					fields: ["businessAddress", "registeredEmail", "registeredPhone", "complianceNotes"],
				},
			]}
			validationNotes={[
				"TIN must follow the format 000-000-000 or 000-000-000-000 (branch suffix).",
				"TIN, RDO code, BIR COR no., PTU/accreditation no., address, email, phone, software name, and version are all required.",
				"Only one company profile can be Active at a time.",
				"Draft and For Review records do not trigger setup completion.",
				"Archived records remain visible for audit and historical report context.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore company profile.",
				"Setup-completion calculation and compliance-field updates.",
				"Receipt/report exports that use taxpayer identity.",
			]}
			seedNotes={[
				"Seed includes one active production profile with all required fields including PTU.",
				"Seed includes For Review and Draft examples for UI status states.",
				"Archived training sandbox record provides audit and restore context.",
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
				complianceNotes: "Initial setup profile for receipts, BIR reports, and accounting records.",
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
				return null
			}}
		/>
	)
}
