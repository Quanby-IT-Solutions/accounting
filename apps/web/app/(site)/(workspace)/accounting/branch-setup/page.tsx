"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

async function loadBranches(): Promise<SetupRecord[]> {
	const res = await fetch("/api/v1/branches")
	if (!res.ok) return []
	const data = (await res.json()) as { records?: SetupRecord[] }
	return data.records ?? []
}

async function saveBranch(draft: SetupRecord, mode: "create" | "edit"): Promise<string | null> {
	const res = await fetch("/api/v1/branches", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ...draft, mode }),
	})
	const data = (await res.json()) as { message?: string }
	if (!res.ok) return data.message ?? "Failed to save branch."
	return null
}

async function archiveBranch(record: SetupRecord): Promise<string | null> {
	return saveBranch({ ...record, status: "Archived" }, "edit")
}

const records: SetupRecord[] = [
	{
		id: "branch-ho",
		referenceNo: "BR-2026-0001",
		status: "Active",
		code: "HO",
		name: "Head Office",
		branchType: "Head Office",
		isHeadOffice: "Yes",
		rdoCode: "RDO 043 - Pasig",
		permitToUseNo: "PTU-NCR-2026-00124",
		address: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
		contactEmail: "admin@quanby.com",
		contactPhone: "+63 2 8000 0000",
		notes: "Primary compliant branch used by default setup.",
		linkedTerminals: "2",
	},
	{
		id: "branch-ceb",
		referenceNo: "BR-2026-0002",
		status: "Active",
		code: "CEB",
		name: "Cebu Branch",
		branchType: "Branch",
		isHeadOffice: "No",
		rdoCode: "RDO 080 - Cebu City",
		permitToUseNo: "PTU-VIS-2026-00039",
		address: "Cebu Business Park, Cebu City",
		contactEmail: "cebu@quanby.com",
		contactPhone: "+63 32 800 0000",
		notes: "Branch terminal ready for activation.",
		linkedTerminals: "1",
	},
	{
		id: "branch-dvo",
		referenceNo: "BR-2026-0003",
		status: "For Review",
		code: "DVO",
		name: "Davao Branch",
		branchType: "Branch",
		isHeadOffice: "No",
		rdoCode: "RDO 113A - Davao City",
		permitToUseNo: "PTU-MIN-2026-00021",
		address: "JP Laurel Avenue, Davao City",
		contactEmail: "davao@quanby.com",
		contactPhone: "+63 82 800 0000",
		notes: "PTU package pending final compliance review.",
		linkedTerminals: "1",
	},
	{
		id: "branch-trn",
		referenceNo: "BR-2026-0004",
		status: "Archived",
		code: "TRN",
		name: "Training Branch",
		branchType: "Training",
		isHeadOffice: "No",
		rdoCode: "RDO 043 - Pasig",
		permitToUseNo: "TRAINING-ONLY",
		address: "Internal training environment",
		contactEmail: "training@quanby.local",
		contactPhone: "+63 2 8000 0999",
		notes: "Archived after production branch setup completed.",
		linkedTerminals: "0",
	},
]

function hasCompliance(row: SetupRecord) {
	return ["rdoCode", "permitToUseNo", "address"].every(key => row[key]?.trim())
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	const headOffices = active.filter(row => row.isHeadOffice === "Yes")
	const headOffice = headOffices[0]
	return [
		{
			label: "One active head office",
			detail: "The setup gate requires one compliant active head office.",
			met: headOffices.length === 1,
		},
		{
			label: "Head office compliance data",
			detail: "Head office has RDO, PTU, and registered address.",
			met: Boolean(headOffices.length === 1 && headOffice && hasCompliance(headOffice)),
		},
		{
			label: "Branch codes are unique",
			detail: "Each branch code identifies a single branch.",
			met: new Set(rows.map(row => row.code)).size === rows.length,
		},
		{
			label: "Active branches complete",
			detail: "All active branches have RDO, PTU, and address values.",
			met: active.every(hasCompliance),
		},
	]
}

export default function BranchSetupPage() {
	return (
		<SetupModulePage
			title="Branch Setup"
			shortTitle="Branch"
			description="Maintain branch identity, RDO, permit-to-use details, and head office designation for receipts and BIR reports."
			category="Optional"
			accessCapability="setup.branch_setup"
			prefix="BR"
			records={records}
			columns={[
				{ key: "code", label: "Branch", subKey: "name" },
				{ key: "branchType", label: "Type", subKey: "isHeadOffice" },
				{ key: "rdoCode", label: "RDO" },
				{ key: "permitToUseNo", label: "PTU No." },
				{ key: "address", label: "Address" },
			]}
			fields={[
				{ key: "code", label: "Branch Code", required: true },
				{ key: "name", label: "Branch Name", required: true },
				{
					key: "branchType",
					label: "Branch Type",
					type: "select",
					required: true,
					options: ["Head Office", "Branch", "Training"],
				},
				{
					key: "isHeadOffice",
					label: "Head Office",
					type: "select",
					options: ["Yes", "No"],
					required: true,
				},
				{ key: "rdoCode", label: "RDO Code", required: true },
				{ key: "permitToUseNo", label: "Permit To Use No.", required: true },
				{ key: "address", label: "Address", type: "textarea", required: true },
				{ key: "contactEmail", label: "Contact Email" },
				{ key: "contactPhone", label: "Contact Phone" },
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{ label: "Branches", value: String(rows.length), detail: "Total branch records." },
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Branches available for terminals and users.",
				},
				{
					label: "Head Office",
					value: String(
						rows.filter(row => row.status === "Active" && row.isHeadOffice === "Yes").length
					),
					detail: "Active head office records.",
				},
				{
					label: "Review Items",
					value: String(rows.filter(row => row.status === "For Review").length),
					detail: "Branches waiting for compliance review.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{ title: "Branch Identity", fields: ["code", "name", "branchType", "isHeadOffice"] },
				{ title: "BIR Compliance", fields: ["rdoCode", "permitToUseNo", "address"] },
				{ title: "Contact", fields: ["contactEmail", "contactPhone", "notes"] },
			]}
			validationNotes={[
				"Branch code, name, RDO, PTU, and address are required.",
				"Only one active branch can be marked as head office.",
				"Linked branches should be archived, not deleted.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore branch records.",
				"Head office designation changes.",
				"Compliance data changes used by receipt/report output.",
			]}
			seedNotes={[
				"Seed includes active Head Office and Cebu branch.",
				"Seed includes Davao review and Training archived examples.",
				"Seed branch records include required RDO and PTU data.",
			]}
			linkedActions={[
				{
					label: "POS Terminals",
					href: "/accounting/pos-terminals",
					note: "Assign terminals to active branches.",
				},
				{
					label: "Users and Roles",
					href: "/accounting/users-roles",
					note: "Assign Super Administrator branch context.",
				},
				{
					label: "BIR Reports",
					href: "/accounting/bir-reports",
					note: "Branch identity appears on report output.",
				},
			]}
			initialLoad={loadBranches}
			onSave={saveBranch}
			onArchive={archiveBranch}
			defaultDraft={{
				status: "Draft",
				branchType: "Branch",
				isHeadOffice: "No",
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(row => row.code === draft.code && row.id !== draft.id)
				if (duplicate) return "Branch code must be unique."
				if (draft.status === "Active" && draft.isHeadOffice === "Yes") {
					const otherHeadOffice = rows.some(
						row => row.status === "Active" && row.isHeadOffice === "Yes" && row.id !== draft.id
					)
					if (otherHeadOffice) return "Only one active head office branch is allowed."
				}
				if (draft.status === "Archived") {
					const original = rows.find(row => row.id === draft.id)
					const terminals = Number(original?.linkedTerminals ?? "0")
					if (terminals > 0) {
						return `Cannot archive a branch with ${terminals} active terminal${terminals > 1 ? "s" : ""}. Reassign or deactivate terminals first.`
					}
				}
				return null
			}}
		/>
	)
}
