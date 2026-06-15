"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const records: SetupRecord[] = [
	{
		id: "user-superadmin",
		referenceNo: "UAM-2026-0001",
		status: "Active",
		userName: "Quanby Admin",
		email: "admin@quanby.com",
		role: "Super Administrator",
		companyContext: "Quanby Demo Retail Corporation",
		branchContext: "Head Office",
		terminalAccess: "HO-POS-01, HO-POS-02",
		passwordStatus: "Current",
		securityStatus: "Active",
		lastReview: "2026-06-08",
		notes: "Seeded workspace owner with full setup and operations access.",
	},
]

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const activeAdmins = rows.filter(
		row => row.status === "Active" && row.role === "Super Administrator"
	)
	const admin = activeAdmins[0]
	return [
		{
			label: "Active Super Administrator",
			detail: "At least one active Super Administrator remains available.",
			met: activeAdmins.length >= 1,
		},
		{
			label: "Single role model",
			detail: "Only the Super Administrator role is available during setup.",
			met: rows.every(row => row.role === "Super Administrator"),
		},
		{
			label: "Workspace context assigned",
			detail: "Company, branch, and terminal context are assigned.",
			met: Boolean(
				admin?.companyContext?.trim() &&
				admin?.branchContext?.trim() &&
				admin?.terminalAccess?.trim()
			),
		},
		{
			label: "Security status reviewed",
			detail: "Password and account status are current before setup finishes.",
			met: Boolean(admin?.passwordStatus === "Current" && admin?.securityStatus === "Active"),
		},
	]
}

export default function UsersRolesPage() {
	return (
		<SetupModulePage
			title="Users and Roles"
			shortTitle="User"
			description="Confirm the single Super Administrator account, workspace context, terminal access, and security status."
			category="Optional"
			accessCapability="setup.users_roles"
			prefix="UAM"
			records={records}
			columns={[
				{ key: "userName", label: "User", subKey: "email" },
				{ key: "role", label: "Role", subKey: "securityStatus" },
				{ key: "companyContext", label: "Company", subKey: "branchContext" },
				{ key: "terminalAccess", label: "Terminal Access" },
				{ key: "passwordStatus", label: "Password", subKey: "lastReview" },
			]}
			fields={[
				{ key: "userName", label: "User Name", required: true },
				{ key: "email", label: "Email", required: true },
				{
					key: "role",
					label: "Role",
					type: "select",
					options: ["Super Administrator"],
					required: true,
				},
				{ key: "companyContext", label: "Company Context", required: true },
				{ key: "branchContext", label: "Branch Context", required: true },
				{ key: "terminalAccess", label: "Terminal Access", required: true },
				{
					key: "passwordStatus",
					label: "Password Status",
					type: "select",
					options: ["Current", "Change Required", "Expired"],
					required: true,
				},
				{
					key: "securityStatus",
					label: "Security Status",
					type: "select",
					options: ["Active", "Locked", "Disabled"],
					required: true,
				},
				{ key: "lastReview", label: "Last Review", type: "date", required: true },
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{ label: "Users", value: String(rows.length), detail: "Total workspace users." },
				{
					label: "Active Admins",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Active Super Administrator accounts.",
				},
				{
					label: "Role Types",
					value: String(new Set(rows.map(row => row.role)).size),
					detail: "Only one role should exist.",
				},
				{
					label: "Required Checks",
					value: `${buildRequirements(rows).filter(item => item.met).length}/4`,
					detail: "Users and roles setup completion checks.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{ title: "User Identity", fields: ["userName", "email", "role"] },
				{
					title: "Workspace Context",
					fields: ["companyContext", "branchContext", "terminalAccess"],
				},
				{ title: "Security", fields: ["passwordStatus", "securityStatus", "lastReview", "notes"] },
			]}
			validationNotes={[
				"Name, email, role, company, branch, terminal access, and security status are required.",
				"Only Super Administrator is allowed.",
				"At least one active Super Administrator must remain.",
			]}
			auditEvents={[
				"User profile, context assignment, and status changes.",
				"Password status and lock/unlock events.",
				"Blocked deactivation of the last active Super Administrator.",
			]}
			seedNotes={[
				"Seed includes one active Super Administrator.",
				"Seed admin is linked to company, head office branch, and POS terminals.",
				"Legacy role types are not exposed in this setup page.",
			]}
			linkedActions={[
				{
					label: "Dashboard",
					href: "/dashboard",
					note: "After setup is complete, the workspace opens normally.",
				},
				{
					label: "Audit Trail",
					href: "/accounting/audit-trail",
					note: "Security and setup events are reviewed in audit logs.",
				},
			]}
			defaultDraft={{
				status: "Draft",
				role: "Super Administrator",
				passwordStatus: "Current",
				securityStatus: "Active",
			}}
			validateDraft={(draft, rows) => {
				if (draft.role !== "Super Administrator") return "Only Super Administrator is allowed."
				const duplicate = rows.some(row => row.email === draft.email && row.id !== draft.id)
				if (duplicate) return "Email must be unique."
				if (draft.status !== "Active") {
					const activeAdmins = rows.filter(row => row.status === "Active" && row.id !== draft.id)
					if (activeAdmins.length === 0) {
						return "At least one active Super Administrator must remain."
					}
				}
				return null
			}}
		/>
	)
}
