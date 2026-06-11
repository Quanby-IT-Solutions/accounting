"use client"

import Link from "next/link"
import { ArrowRight01Icon, Building03Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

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
		businessStyle: "Cloud POS and Accounting Services",
		businessAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
		registeredEmail: "admin@quanby.com",
		registeredPhone: "+63 2 8000 0000",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "1.0.0",
		notes: "Production taxpayer profile used by receipts, BIR reports, and setup gate.",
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
		businessStyle: "Retail branch operations",
		businessAddress: "Cebu Business Park, Cebu City",
		registeredEmail: "cebu@quanby.com",
		registeredPhone: "+63 32 800 0000",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "1.0.0",
		notes: "Branch PTU package prepared for review.",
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
		businessStyle: "Retail branch operations",
		businessAddress: "JP Laurel Avenue, Davao City",
		registeredEmail: "davao@quanby.com",
		registeredPhone: "+63 82 800 0000",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "1.0.0",
		notes: "Awaiting final BIR certificate reference.",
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
		businessStyle: "Training environment",
		businessAddress: "Internal training environment only",
		registeredEmail: "training@quanby.local",
		registeredPhone: "+63 2 8000 0999",
		softwareName: "Quanby POS + Accounting",
		softwareVersion: "0.9.8",
		notes: "Archived after production setup activation.",
	},
]

function hasValue(record: SetupRecord, key: string) {
	return String(record[key] ?? "").trim().length > 0
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.find(row => row.status === "Active")
	return [
		{
			label: "One active taxpayer profile",
			detail: "Exactly one production company profile is active.",
			met: rows.filter(row => row.status === "Active").length === 1,
		},
		{
			label: "BIR registration complete",
			detail: "TIN, branch code, RDO code, and COR number are present.",
			met: Boolean(
				active &&
				["tin", "branchCode", "rdoCode", "birCertificateOfRegistrationNo"].every(key =>
					hasValue(active, key)
				)
			),
		},
		{
			label: "Registered contact details complete",
			detail: "Registered address, email, and phone are available for reports and receipts.",
			met: Boolean(
				active &&
				["businessAddress", "registeredEmail", "registeredPhone"].every(key =>
					hasValue(active, key)
				)
			),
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

function SetupIntro() {
	const setupSteps = [
		["Company Profile", "/accounting/company-profile"],
		["Chart of Accounts", "/accounting/chart-of-accounts"],
		["Tax Configuration", "/accounting/tax-configuration"],
	] as const

	return (
		<section className="overflow-hidden rounded-lg border bg-white shadow-sm">
			<div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_21rem]">
				<div className="p-5 md:p-6">
					<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
						<div className="max-w-2xl">
							<Badge variant="default">First login setup</Badge>
							<h2 className="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">
								Setup your account
							</h2>
							<p className="text-muted-foreground mt-2 max-w-xl text-sm md:text-base">
								Complete the required taxpayer, chart of accounts, and tax records before operating
								modules unlock. Branches, terminals, items, and customers can be configured later.
							</p>
						</div>
						<Button nativeButton={false} render={<Link href="/accounting/chart-of-accounts" />}>
							Continue setup
							<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" />
						</Button>
					</div>
					<div className="mt-5 grid gap-2 sm:grid-cols-3">
						{setupSteps.map(([label, href], index) => (
							<Link
								key={href}
								href={href}
								className="hover:border-primary/50 hover:bg-primary/5 rounded-lg border p-3 text-sm transition"
							>
								<div className="text-muted-foreground text-xs">Step {index + 1}</div>
								<div className="mt-1 font-semibold">{label}</div>
							</Link>
						))}
					</div>
				</div>
				<div className="bg-muted/30 border-t p-5 md:p-6 lg:border-t-0 lg:border-l">
					<div className="bg-primary text-primary-foreground flex size-12 items-center justify-center rounded-full">
						<HugeiconsIcon icon={Building03Icon} className="size-6" />
					</div>
					<h3 className="mt-4 font-semibold">Workspace gate</h3>
					<p className="text-muted-foreground mt-2 text-sm">
						Operating pages stay locked until the setup checklist has complete records.
					</p>
					<div className="mt-4 space-y-2">
						{["BIR identity", "Chart of accounts", "Tax setup"].map(item => (
							<div key={item} className="flex items-center gap-2 text-sm">
								<span className="flex size-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
									<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3.5" />
								</span>
								{item}
							</div>
						))}
					</div>
				</div>
			</div>
		</section>
	)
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
			beforeContent={<SetupIntro />}
			columns={[
				{ key: "legalName", label: "Registered Name", subKey: "tradeName" },
				{ key: "tin", label: "TIN", subKey: "rdoCode" },
				{ key: "birCertificateOfRegistrationNo", label: "BIR COR", subKey: "branchCode" },
				{ key: "softwareVersion", label: "Software Version", subKey: "softwareName" },
				{ key: "registeredEmail", label: "Contact", subKey: "registeredPhone" },
			]}
			fields={[
				{ key: "legalName", label: "Registered Name", required: true },
				{ key: "tradeName", label: "Trade Name", required: true },
				{ key: "tin", label: "TIN", required: true, placeholder: "000-000-000-000" },
				{ key: "branchCode", label: "Branch Code", required: true },
				{ key: "rdoCode", label: "RDO Code", required: true },
				{ key: "birCertificateOfRegistrationNo", label: "BIR COR No.", required: true },
				{ key: "businessStyle", label: "Business Style" },
				{ key: "businessAddress", label: "Registered Address", type: "textarea", required: true },
				{ key: "registeredEmail", label: "Registered Email", required: true },
				{ key: "registeredPhone", label: "Registered Phone", required: true },
				{ key: "softwareName", label: "Software Name", required: true },
				{ key: "softwareVersion", label: "Software Version", required: true },
				{ key: "notes", label: "Compliance Notes", type: "textarea" },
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
					title: "BIR and Software",
					fields: [
						"birCertificateOfRegistrationNo",
						"businessStyle",
						"softwareName",
						"softwareVersion",
					],
				},
				{
					title: "Registered Contact",
					fields: ["businessAddress", "registeredEmail", "registeredPhone", "notes"],
				},
			]}
			validationNotes={[
				"TIN, RDO, BIR COR, address, email, phone, software name, and version are required.",
				"Only one production company profile can be Active.",
				"Archived records stay visible for audit and historical report context.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore company profile.",
				"Setup-completion calculation and compliance-field updates.",
				"Receipt/report exports that use taxpayer identity.",
			]}
			seedNotes={[
				"Seed includes one active production company profile.",
				"Seed includes draft, review, and archived examples for UI states.",
				"Seed values satisfy required BIR and contact fields.",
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
				businessStyle: "Cloud POS and Accounting Services",
				businessAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
				registeredEmail: "admin@quanby.com",
				registeredPhone: "+63 2 8000 0000",
				softwareName: "Quanby POS + Accounting",
				softwareVersion: "1.0.0",
				notes: "Initial setup profile for receipts, BIR reports, and accounting records.",
			}}
			validateDraft={(draft, rows) => {
				const duplicateTin = rows.some(row => row.tin === draft.tin && row.id !== draft.id)
				if (duplicateTin) return "TIN must be unique."
				if (draft.status === "Active") {
					const otherActive = rows.some(row => row.status === "Active" && row.id !== draft.id)
					if (otherActive) return "Only one company profile can be Active."
				}
				return null
			}}
		/>
	)
}
