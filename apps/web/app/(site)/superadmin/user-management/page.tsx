"use client"

import { useMemo, useState, type Dispatch, type SetStateAction } from "react"
import { toast } from "sonner"

import {
	APP_ROLE_LABELS,
	QUANBY_APP_ROLES,
	ROLE_CAPABILITY_MAP,
	isSuperAdministrator,
	roleHasAnyCapability,
	type AppCapability,
	type AppRole,
} from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { APP_ROLE_OPTIONS, getAppRoleDefaultPosition, getAppRoleLabel } from "@/core/lib/app-access"
import { ROUTE_ACCESS_RULES } from "@/core/lib/route-access"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModuleSearchFilterRow,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import {
	useCreateUserMutation,
	useDeleteUserMutation,
	useSecurityEventsQuery,
	useSecurityReportsQuery,
	useUpdateUserMutation,
	useUsersQuery,
} from "@/features/users/api/users.hooks"

type ManagementTab = "accounts" | "security-reports" | "access-matrix"
type Role = NonNullable<V1Inputs["users"]["create"]["role"]>
type UserType = "SuperAdmin" | "Admin" | "User" | "Head"
type UserRecord = V1Outputs["users"]["list"][number]
type SecurityReportType = V1Inputs["securityEvents"]["securityReports"]["reportType"]
type SecurityEventType = NonNullable<V1Inputs["securityEvents"]["list"]["eventType"]>
type SecurityReportRow = V1Outputs["securityEvents"]["securityReports"][number]
type SecurityEventRow = V1Outputs["securityEvents"]["list"][number]

type UserFormState = {
	email: string
	password: string
	name: string
	fullname: string
	username: string
	position: string
	userType: UserType
	role: Role
	isSuspended: boolean
}

type AccessMatrixRow = {
	id: string
	route: string
	accessType: "Role" | "Capability" | "Open"
	allowedRoles: AppRole[]
	requiredCapabilities: AppCapability[]
	permissionLevels: string[]
	summary: string
}

const DEFAULT_FORM: UserFormState = {
	email: "",
	password: "",
	name: "",
	fullname: "",
	username: "",
	position: getAppRoleDefaultPosition("super_administrator"),
	userType: "User",
	role: "super_administrator",
	isSuspended: false,
}

const REPORT_TYPE_OPTIONS: Array<{ value: SecurityReportType; label: string }> = [
	{ value: "account-change-history", label: "Account Change History" },
	{ value: "active-accounts", label: "Active Accounts" },
	{ value: "deactivated-accounts", label: "Deactivated Accounts" },
	{ value: "deleted-accounts", label: "Deleted Accounts" },
	{ value: "expired-role-assignments", label: "Expired Role Assignments" },
	{ value: "expired-accounts", label: "Expired Accounts" },
	{ value: "locked-accounts", label: "Locked Accounts" },
	{ value: "last-login-history", label: "Last Login History" },
	{ value: "dormant-accounts", label: "Dormant Accounts" },
	{ value: "role-change-history", label: "Role Change History" },
	{ value: "roles-and-permissions", label: "Roles and Permissions" },
	{ value: "failed-logins", label: "Failed Logins" },
]

const EVENT_TYPE_OPTIONS: Array<{ value: SecurityEventType; label: string }> = [
	{ value: "account_change", label: "Account Change" },
	{ value: "account_deactivated", label: "Account Deactivated" },
	{ value: "account_deleted", label: "Account Deleted" },
	{ value: "role_assignment_expired", label: "Role Assignment Expired" },
	{ value: "account_expired", label: "Account Expired" },
	{ value: "account_locked", label: "Account Locked" },
	{ value: "successful_login", label: "Successful Login" },
	{ value: "dormant_account_flagged", label: "Dormant Account Flagged" },
	{ value: "role_changed", label: "Role Changed" },
	{ value: "permission_snapshot", label: "Permission Snapshot" },
	{ value: "password_change", label: "Password Change" },
	{ value: "failed_login", label: "Failed Login" },
]

function resetFormState() {
	return { ...DEFAULT_FORM }
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim()) return error.message
	return fallback
}

function formatDateTime(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function serializeDetails(details: Record<string, unknown> | null | undefined) {
	return JSON.stringify(details ?? {}, null, 2)
}

function getPermissionLevel(capability: AppCapability | "*") {
	if (capability === "*") return "Full Control"
	if (
		capability.startsWith("reports.") ||
		capability === "workspace.dashboard" ||
		capability === "workspace.shared_suppliers"
	) {
		return "Read"
	}
	if (
		capability.startsWith("admin.") ||
		capability.includes("user-access-and-management") ||
		capability.includes("system-configurability") ||
		capability.includes("integration-capabilities") ||
		capability.includes("security-and-audit-trail")
	) {
		return "Manage"
	}
	if (capability.startsWith("workflow.") || capability.includes("workflow-task-management")) {
		return "Approve"
	}
	return "Operate"
}

function buildAccessMatrixRows(): AccessMatrixRow[] {
	return Object.entries(ROUTE_ACCESS_RULES)
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([route, rule]) => {
			const requiredCapabilities = [...(rule?.capabilities ?? [])]
			const allowedRoles = new Set<AppRole>(["super_administrator"])
			for (const role of rule?.roles ?? []) {
				allowedRoles.add(role)
			}
			if (requiredCapabilities.length > 0) {
				for (const role of QUANBY_APP_ROLES) {
					if (isSuperAdministrator(role) || roleHasAnyCapability(role, requiredCapabilities)) {
						allowedRoles.add(role)
					}
				}
			}

			const accessType: AccessMatrixRow["accessType"] = rule?.roles?.length
				? "Role"
				: requiredCapabilities.length > 0
					? "Capability"
					: "Open"
			const permissionLevels = requiredCapabilities.length
				? requiredCapabilities.map(capability => getPermissionLevel(capability))
				: [accessType === "Role" ? "Role-based" : "Open"]

			const roleLabels = Array.from(allowedRoles).map(role => APP_ROLE_LABELS[role])
			const summary =
				accessType === "Capability"
					? `${roleLabels.join(", ")} can access ${route} through capability checks.`
					: accessType === "Role"
						? `${roleLabels.join(", ")} can access ${route} through explicit role rules.`
						: `${route} is available without an explicit access rule.`

			return {
				id: route,
				route,
				accessType,
				allowedRoles: Array.from(allowedRoles),
				requiredCapabilities,
				permissionLevels,
				summary,
			}
		})
}

function EmptyTableRow({ colSpan, message }: { colSpan: number; message: string }) {
	return (
		<tr>
			<td colSpan={colSpan} className="text-muted-foreground px-4 py-8 text-center text-sm">
				{message}
			</td>
		</tr>
	)
}

export default function Page() {
	const [activeTab, setActiveTab] = useState<ManagementTab>("accounts")

	const [search, setSearch] = useState("")
	const [roleFilter, setRoleFilter] = useState<Role | "">("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Active" | "Inactive">("All")
	const [page, setPage] = useState(1)
	const [perPage, setPerPage] = useState(10)
	const [createOpen, setCreateOpen] = useState(false)
	const [editOpen, setEditOpen] = useState(false)
	const [editId, setEditId] = useState<string>("")
	const [form, setForm] = useState<UserFormState>(resetFormState())

	const [selectedReportType, setSelectedReportType] =
		useState<SecurityReportType>("account-change-history")
	const [reportSearch, setReportSearch] = useState("")
	const [reportRoleFilter, setReportRoleFilter] = useState<AppRole | "">("")
	const [reportUserId, setReportUserId] = useState("")
	const [eventSearch, setEventSearch] = useState("")
	const [eventTypeFilter, setEventTypeFilter] = useState<SecurityEventType | "">("")
	const [accessSearch, setAccessSearch] = useState("")
	const [accessRoleFilter, setAccessRoleFilter] = useState<AppRole | "">("")

	const usersQuery = useUsersQuery(roleFilter || undefined)
	const createMutation = useCreateUserMutation()
	const updateMutation = useUpdateUserMutation()
	const deleteMutation = useDeleteUserMutation()
	const reportQuery = useSecurityReportsQuery({
		reportType: selectedReportType,
		search: reportSearch || undefined,
		role: reportRoleFilter || undefined,
		userId: reportUserId || undefined,
	})
	const securityEventsQuery = useSecurityEventsQuery({
		search: eventSearch || undefined,
		userId: reportUserId || undefined,
		eventType: eventTypeFilter || undefined,
	})

	const users = usersQuery.data ?? []
	const securityReportRows = reportQuery.data ?? []
	const rawSecurityEvents = securityEventsQuery.data ?? []
	const accessMatrixRows = useMemo(() => buildAccessMatrixRows(), [])

	const filteredUsers = useMemo(() => {
		const keyword = search.trim().toLowerCase()
		return users.filter(user => {
			const matchedStatus =
				statusFilter === "All" || (statusFilter === "Active" ? !user.isSuspended : user.isSuspended)
			const values = [
				user.name,
				user.email,
				user.firstname ?? "",
				user.lastname ?? "",
				user.fullname ?? "",
				user.username ?? "",
				user.position ?? "",
				user.role,
			]
			const matchedSearch =
				keyword.length === 0 || values.some(value => value.toLowerCase().includes(keyword))
			return matchedStatus && matchedSearch
		})
	}, [users, search, statusFilter])

	const pagedUsers = useMemo(() => {
		const totalPages = Math.max(1, Math.ceil(filteredUsers.length / perPage))
		const safePage = Math.min(page, totalPages)
		return {
			totalPages,
			safePage,
			rows: filteredUsers.slice((safePage - 1) * perPage, safePage * perPage),
		}
	}, [filteredUsers, page, perPage])

	const filteredSecurityEvents = useMemo(() => {
		return rawSecurityEvents.filter(event => !reportRoleFilter || event.role === reportRoleFilter)
	}, [rawSecurityEvents, reportRoleFilter])

	const filteredAccessRows = useMemo(() => {
		const needle = accessSearch.trim().toLowerCase()
		return accessMatrixRows.filter(row => {
			const matchesRole = !accessRoleFilter || row.allowedRoles.includes(accessRoleFilter)
			const haystack = [
				row.route,
				row.accessType,
				row.summary,
				row.requiredCapabilities.join(" "),
				row.allowedRoles.map(role => APP_ROLE_LABELS[role]).join(" "),
			]
				.join(" ")
				.toLowerCase()
			const matchesSearch = needle.length === 0 || haystack.includes(needle)
			return matchesRole && matchesSearch
		})
	}, [accessMatrixRows, accessRoleFilter, accessSearch])

	const userStats = useMemo(
		() => ({
			total: users.length,
			active: users.filter(user => !user.isSuspended).length,
			inactive: users.filter(user => user.isSuspended).length,
			locked: users.filter(user => Boolean(user.lockedAt)).length,
			dormant: users.filter(user => Boolean(user.dormantFlaggedAt)).length,
		}),
		[users]
	)

	const reportStats = useMemo(
		() => ({
			rows: securityReportRows.length,
			failedLogins: filteredSecurityEvents.filter(event => event.eventType === "failed_login")
				.length,
			lockedAccounts: users.filter(user => Boolean(user.lockedAt)).length,
			dormantAccounts: users.filter(user => Boolean(user.dormantFlaggedAt)).length,
		}),
		[filteredSecurityEvents, securityReportRows.length, users]
	)

	const accessStats = useMemo(
		() => ({
			routes: accessMatrixRows.length,
			capabilityRoutes: accessMatrixRows.filter(row => row.accessType === "Capability").length,
			roleRoutes: accessMatrixRows.filter(row => row.accessType === "Role").length,
			coveredRoles: QUANBY_APP_ROLES.length,
		}),
		[accessMatrixRows]
	)

	function openCreate() {
		setForm(resetFormState())
		setCreateOpen(true)
	}

	function openEdit(
		user: Pick<
			UserRecord,
			| "id"
			| "email"
			| "name"
			| "fullname"
			| "username"
			| "position"
			| "userType"
			| "role"
			| "isSuspended"
		>
	) {
		setEditId(user.id)
		setForm({
			email: user.email,
			password: "",
			name: user.name,
			fullname: user.fullname ?? "",
			username: user.username ?? "",
			position: user.position ?? "",
			userType: (user.userType ?? "User") as UserType,
			role: user.role as Role,
			isSuspended: user.isSuspended,
		})
		setEditOpen(true)
	}

	async function onCreateSubmit() {
		if (!form.email || !form.password || !form.name) {
			toast.error("Email, password, and name are required.")
			return
		}

		try {
			await createMutation.mutateAsync({
				email: form.email,
				password: form.password,
				name: form.name,
				fullname: form.fullname || undefined,
				username: form.username || undefined,
				position: form.position || undefined,
				userType: form.userType,
				role: form.role,
			})
			toast.success("User created.")
			setCreateOpen(false)
			setForm(resetFormState())
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to create user."))
		}
	}

	async function onEditSubmit() {
		if (!editId || !form.email || !form.name) {
			toast.error("Email and name are required.")
			return
		}

		try {
			await updateMutation.mutateAsync({
				id: editId,
				email: form.email,
				name: form.name,
				fullname: form.fullname || undefined,
				username: form.username || undefined,
				position: form.position || undefined,
				userType: form.userType,
				role: form.role,
				isSuspended: form.isSuspended,
			})
			toast.success("User updated.")
			setEditOpen(false)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to update user."))
		}
	}

	async function onDelete(id: string) {
		if (!window.confirm("Delete this user account?")) return
		try {
			await deleteMutation.mutateAsync({ id })
			toast.success("User deleted.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete user."))
		}
	}

	async function handleExportPdf() {
		try {
			const [{ default: JsPdf }, { default: autoTable }] = await Promise.all([
				import("jspdf"),
				import("jspdf-autotable"),
			])
			const doc = new JsPdf({ orientation: "landscape", unit: "mm", format: "a4" })
			doc.setFontSize(16)

			if (activeTab === "accounts") {
				doc.text("User Management - Accounts", 14, 14)
				autoTable(doc, {
					startY: 22,
					head: [["Name", "Email", "Role", "Position", "Status", "Last Login", "Locked"]],
					body: filteredUsers.map(user => [
						user.fullname || user.name,
						user.email,
						getAppRoleLabel(user.role as Role),
						user.position || getAppRoleDefaultPosition(user.role as Role),
						user.isSuspended ? "Inactive" : "Active",
						formatDateTime(user.lastLoginAt),
						user.lockedAt ? "Yes" : "No",
					]),
				})
				doc.save("user-management-accounts.pdf")
				toast.success("Accounts exported to PDF.")
				return
			}

			if (activeTab === "security-reports") {
				doc.text(
					`Security Report - ${REPORT_TYPE_OPTIONS.find(option => option.value === selectedReportType)?.label ?? selectedReportType}`,
					14,
					14
				)
				autoTable(doc, {
					startY: 22,
					head: [["User", "Email", "Role", "Status", "Source", "Occurred At", "Description"]],
					body: securityReportRows.map(row => [
						row.userName ?? "—",
						row.email ?? "—",
						row.role ? APP_ROLE_LABELS[row.role] : "—",
						row.status ?? "—",
						row.source ?? "—",
						formatDateTime(row.occurredAt),
						row.description,
					]),
				})
				autoTable(doc, {
					startY:
						((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
							22) + 8,
					head: [["Event", "User", "Email", "Occurred At", "IP Address", "Terminal"]],
					body: filteredSecurityEvents.map(event => [
						event.eventType,
						event.userName ?? "—",
						event.email ?? "—",
						formatDateTime(event.occurredAt),
						event.ipAddress ?? "—",
						event.terminalId ?? "—",
					]),
				})
				doc.save(`security-report-${selectedReportType}.pdf`)
				toast.success("Security report exported to PDF.")
				return
			}

			doc.text("Access Matrix", 14, 14)
			autoTable(doc, {
				startY: 22,
				head: [["Route", "Access Type", "Allowed Roles", "Capabilities", "Permission Levels"]],
				body: filteredAccessRows.map(row => [
					row.route,
					row.accessType,
					row.allowedRoles.map(role => APP_ROLE_LABELS[role]).join(", "),
					row.requiredCapabilities.join(", ") || "—",
					row.permissionLevels.join(", "),
				]),
			})
			doc.save("access-matrix.pdf")
			toast.success("Access matrix exported to PDF.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to export PDF."))
		}
	}

	async function handleExportXlsx() {
		try {
			const XLSX = await import("xlsx")
			const workbook = XLSX.utils.book_new()

			if (activeTab === "accounts") {
				const sheet = XLSX.utils.json_to_sheet(
					filteredUsers.map(user => ({
						Name: user.fullname || user.name,
						Email: user.email,
						Role: getAppRoleLabel(user.role as Role),
						Position: user.position || getAppRoleDefaultPosition(user.role as Role),
						Status: user.isSuspended ? "Inactive" : "Active",
						LastLoginAt: user.lastLoginAt ?? "",
						LockedAt: user.lockedAt ?? "",
						MustChangePassword: user.mustChangePassword,
						PasswordExpiresAt: user.passwordExpiresAt ?? "",
					}))
				)
				XLSX.utils.book_append_sheet(workbook, sheet, "Accounts")
				XLSX.writeFile(workbook, "user-management-accounts.xlsx")
				toast.success("Accounts exported to XLSX.")
				return
			}

			if (activeTab === "security-reports") {
				const reportSheet = XLSX.utils.json_to_sheet(
					securityReportRows.map(row => ({
						ReportType: row.reportType,
						User: row.userName ?? "",
						Email: row.email ?? "",
						Role: row.role ? APP_ROLE_LABELS[row.role] : "",
						Status: row.status ?? "",
						Source: row.source ?? "",
						OccurredAt: row.occurredAt ?? "",
						Description: row.description,
						Details: serializeDetails(row.details),
					}))
				)
				const eventSheet = XLSX.utils.json_to_sheet(
					filteredSecurityEvents.map(event => ({
						EventType: event.eventType,
						User: event.userName ?? "",
						Email: event.email ?? "",
						Role: event.role ? APP_ROLE_LABELS[event.role] : "",
						OccurredAt: event.occurredAt,
						IPAddress: event.ipAddress ?? "",
						TerminalId: event.terminalId ?? "",
						Details: serializeDetails(event.details),
					}))
				)
				XLSX.utils.book_append_sheet(workbook, reportSheet, "Report")
				XLSX.utils.book_append_sheet(workbook, eventSheet, "Events")
				XLSX.writeFile(workbook, `security-report-${selectedReportType}.xlsx`)
				toast.success("Security report exported to XLSX.")
				return
			}

			const sheet = XLSX.utils.json_to_sheet(
				filteredAccessRows.map(row => ({
					Route: row.route,
					AccessType: row.accessType,
					AllowedRoles: row.allowedRoles.map(role => APP_ROLE_LABELS[role]).join(", "),
					RequiredCapabilities: row.requiredCapabilities.join(", "),
					PermissionLevels: row.permissionLevels.join(", "),
					Summary: row.summary,
				}))
			)
			XLSX.utils.book_append_sheet(workbook, sheet, "AccessMatrix")
			XLSX.writeFile(workbook, "access-matrix.xlsx")
			toast.success("Access matrix exported to XLSX.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to export XLSX."))
		}
	}

	const isLoading = usersQuery.isLoading || reportQuery.isLoading || securityEventsQuery.isLoading
	const hasError = usersQuery.error || reportQuery.error || securityEventsQuery.error

	if (
		isLoading &&
		users.length === 0 &&
		securityReportRows.length === 0 &&
		rawSecurityEvents.length === 0
	) {
		return (
			<PsmsModulePage
				title="User Management"
				description="Manage users, security reports, and access controls."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="User Management"
			description="Manage users, review security administrator reports, and validate route access by role and capability."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Button variant="outline" onClick={() => void handleExportPdf()}>
						Export PDF
					</Button>
					<Button onClick={() => void handleExportXlsx()}>Export XLSX</Button>
					{activeTab === "accounts" ? <Button onClick={openCreate}>Create User</Button> : null}
				</div>
			}
		>
			<div className="space-y-5">
				{hasError ? (
					<div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
						{getErrorMessage(hasError, "Failed to load user management data.")}
					</div>
				) : null}

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as ManagementTab)}>
					<TabsList className="border-border/70 bg-muted/30 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						<TabsTrigger value="accounts">Accounts</TabsTrigger>
						<TabsTrigger value="security-reports">Security Reports</TabsTrigger>
						<TabsTrigger value="access-matrix">Access Matrix</TabsTrigger>
					</TabsList>

					<TabsContent value="accounts" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
							<ModuleMetricCard label="Total Users" value={userStats.total} />
							<ModuleMetricCard label="Active" value={userStats.active} />
							<ModuleMetricCard label="Inactive" value={userStats.inactive} />
							<ModuleMetricCard label="Locked" value={userStats.locked} />
							<ModuleMetricCard label="Dormant Flagged" value={userStats.dormant} />
						</div>

						<Card>
							<CardHeader>
								<CardTitle>Accounts Directory</CardTitle>
								<CardDescription>
									Review account status, role assignments, lockouts, and password compliance
									signals.
								</CardDescription>
							</CardHeader>
							<CardContent className="space-y-4">
								<ModuleSearchFilterRow>
									<Input
										value={search}
										onChange={event => {
											setSearch(event.target.value)
											setPage(1)
										}}
										placeholder="Search name, email, username, or role"
										className="md:col-span-2"
									/>
									<select
										value={roleFilter}
										onChange={event => {
											setRoleFilter(event.target.value as Role | "")
											setPage(1)
										}}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="">All Roles</option>
										{APP_ROLE_OPTIONS.map(role => (
											<option key={role.value} value={role.value}>
												{role.label}
											</option>
										))}
									</select>
									<select
										value={statusFilter}
										onChange={event => {
											setStatusFilter(event.target.value as typeof statusFilter)
											setPage(1)
										}}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="All">All Statuses</option>
										<option value="Active">Active</option>
										<option value="Inactive">Inactive</option>
									</select>
									<select
										value={String(perPage)}
										onChange={event => {
											setPerPage(Number(event.target.value))
											setPage(1)
										}}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="10">10 per page</option>
										<option value="20">20 per page</option>
										<option value="50">50 per page</option>
									</select>
								</ModuleSearchFilterRow>

								<ModuleTableShell className="mt-0">
									<table className="min-w-240 w-full border-collapse text-sm">
										<thead>
											<tr className="bg-muted/40 text-muted-foreground text-left text-xs uppercase tracking-wide">
												<th className="px-4 py-3">Name</th>
												<th className="px-4 py-3">Email</th>
												<th className="px-4 py-3">Role</th>
												<th className="px-4 py-3">Status</th>
												<th className="px-4 py-3">Last Login</th>
												<th className="px-4 py-3">Password</th>
												<th className="px-4 py-3 text-right">Actions</th>
											</tr>
										</thead>
										<tbody>
											{pagedUsers.rows.length === 0 ? (
												<EmptyTableRow colSpan={7} message="No users found." />
											) : (
												pagedUsers.rows.map(user => (
													<tr key={user.id} className="border-t align-top">
														<td className="px-4 py-3">
															<div className="font-medium">{user.fullname || user.name}</div>
															<div className="text-muted-foreground mt-1 text-xs">
																{user.username || "—"}
															</div>
														</td>
														<td className="px-4 py-3">{user.email}</td>
														<td className="px-4 py-3">
															<div>{getAppRoleLabel(user.role as Role)}</div>
															<div className="text-muted-foreground mt-1 text-xs">
																{user.position || getAppRoleDefaultPosition(user.role as Role)}
															</div>
														</td>
														<td className="px-4 py-3">
															<div>{user.isSuspended ? "Inactive" : "Active"}</div>
															<div className="text-muted-foreground mt-1 text-xs">
																{user.lockedAt
																	? "Locked"
																	: user.dormantFlaggedAt
																		? "Dormant flagged"
																		: "Normal"}
															</div>
														</td>
														<td className="px-4 py-3">{formatDateTime(user.lastLoginAt)}</td>
														<td className="px-4 py-3">
															<div>{user.mustChangePassword ? "Change required" : "Compliant"}</div>
															<div className="text-muted-foreground mt-1 text-xs">
																Expires {formatDateTime(user.passwordExpiresAt)}
															</div>
														</td>
														<td className="px-4 py-3">
															<div className="flex justify-end gap-2">
																<Button
																	variant="outline"
																	className="h-8"
																	onClick={() => openEdit(user)}
																>
																	Edit
																</Button>
																<Button
																	className="h-8 bg-rose-600 text-white hover:bg-rose-700"
																	onClick={() => void onDelete(user.id)}
																>
																	Delete
																</Button>
															</div>
														</td>
													</tr>
												))
											)}
										</tbody>
									</table>
								</ModuleTableShell>

								<div className="flex items-center justify-between text-sm">
									<p>
										Showing {(pagedUsers.safePage - 1) * perPage + (pagedUsers.rows.length ? 1 : 0)}{" "}
										to {(pagedUsers.safePage - 1) * perPage + pagedUsers.rows.length} of{" "}
										{filteredUsers.length}
									</p>
									<div className="flex items-center gap-2">
										<Button
											variant="outline"
											disabled={pagedUsers.safePage <= 1}
											onClick={() => setPage(prev => Math.max(1, prev - 1))}
										>
											Previous
										</Button>
										<span>
											Page {pagedUsers.safePage} of {pagedUsers.totalPages}
										</span>
										<Button
											variant="outline"
											disabled={pagedUsers.safePage >= pagedUsers.totalPages}
											onClick={() => setPage(prev => Math.min(pagedUsers.totalPages, prev + 1))}
										>
											Next
										</Button>
									</div>
								</div>
							</CardContent>
						</Card>
					</TabsContent>

					<TabsContent value="security-reports" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard label="Report Rows" value={reportStats.rows} />
							<ModuleMetricCard label="Failed Logins" value={reportStats.failedLogins} />
							<ModuleMetricCard label="Locked Accounts" value={reportStats.lockedAccounts} />
							<ModuleMetricCard label="Dormant Accounts" value={reportStats.dormantAccounts} />
						</div>

						<Card>
							<CardHeader>
								<CardTitle>Security Administrator Reports</CardTitle>
								<CardDescription>
									Choose one of the 12 required security datasets, then filter by user, role, or
									search terms.
								</CardDescription>
							</CardHeader>
							<CardContent className="space-y-4">
								<ModuleSearchFilterRow>
									<select
										value={selectedReportType}
										onChange={event =>
											setSelectedReportType(event.target.value as SecurityReportType)
										}
										className="bg-background h-9 rounded-lg border px-3 text-sm md:col-span-2"
									>
										{REPORT_TYPE_OPTIONS.map(option => (
											<option key={option.value} value={option.value}>
												{option.label}
											</option>
										))}
									</select>
									<Input
										value={reportSearch}
										onChange={event => setReportSearch(event.target.value)}
										placeholder="Search report rows"
									/>
									<select
										value={reportRoleFilter}
										onChange={event => setReportRoleFilter(event.target.value as AppRole | "")}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="">All Roles</option>
										{APP_ROLE_OPTIONS.map(role => (
											<option key={role.value} value={role.value}>
												{role.label}
											</option>
										))}
									</select>
									<select
										value={reportUserId}
										onChange={event => setReportUserId(event.target.value)}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="">All Users</option>
										{users.map(user => (
											<option key={user.id} value={user.id}>
												{user.name} ({user.email})
											</option>
										))}
									</select>
								</ModuleSearchFilterRow>

								<ModuleTableShell className="mt-0">
									<table className="min-w-260 w-full border-collapse text-sm">
										<thead>
											<tr className="bg-muted/40 text-muted-foreground text-left text-xs uppercase tracking-wide">
												<th className="px-4 py-3">User</th>
												<th className="px-4 py-3">Role</th>
												<th className="px-4 py-3">Status</th>
												<th className="px-4 py-3">Source</th>
												<th className="px-4 py-3">Occurred At</th>
												<th className="px-4 py-3">Description</th>
											</tr>
										</thead>
										<tbody>
											{securityReportRows.length === 0 ? (
												<EmptyTableRow
													colSpan={6}
													message="No security report rows match the current filters."
												/>
											) : (
												securityReportRows.map(row => (
													<tr key={row.id} className="border-t align-top">
														<td className="px-4 py-3">
															<div className="font-medium">{row.userName ?? "—"}</div>
															<div className="text-muted-foreground mt-1 text-xs">
																{row.email ?? "—"}
															</div>
														</td>
														<td className="px-4 py-3">
															{row.role ? APP_ROLE_LABELS[row.role] : "—"}
														</td>
														<td className="px-4 py-3">{row.status ?? "—"}</td>
														<td className="px-4 py-3">{row.source ?? "—"}</td>
														<td className="px-4 py-3">{formatDateTime(row.occurredAt)}</td>
														<td className="px-4 py-3">
															<div>{row.description}</div>
															<pre className="bg-muted/20 text-muted-foreground mt-2 overflow-x-auto rounded-md p-2 text-[11px] leading-5">
																{serializeDetails(row.details)}
															</pre>
														</td>
													</tr>
												))
											)}
										</tbody>
									</table>
								</ModuleTableShell>
							</CardContent>
						</Card>

						<Card>
							<CardHeader>
								<CardTitle>Security Event Log</CardTitle>
								<CardDescription>
									Filter raw security events to review lockouts, password changes, successful
									logins, and dormant account actions.
								</CardDescription>
							</CardHeader>
							<CardContent className="space-y-4">
								<ModuleSearchFilterRow>
									<Input
										value={eventSearch}
										onChange={event => setEventSearch(event.target.value)}
										placeholder="Search event log"
										className="md:col-span-2"
									/>
									<select
										value={eventTypeFilter}
										onChange={event =>
											setEventTypeFilter(event.target.value as SecurityEventType | "")
										}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="">All Event Types</option>
										{EVENT_TYPE_OPTIONS.map(option => (
											<option key={option.value} value={option.value}>
												{option.label}
											</option>
										))}
									</select>
								</ModuleSearchFilterRow>

								<ModuleTableShell className="mt-0">
									<table className="min-w-240 w-full border-collapse text-sm">
										<thead>
											<tr className="bg-muted/40 text-muted-foreground text-left text-xs uppercase tracking-wide">
												<th className="px-4 py-3">Event</th>
												<th className="px-4 py-3">User</th>
												<th className="px-4 py-3">Occurred At</th>
												<th className="px-4 py-3">IP Address</th>
												<th className="px-4 py-3">Terminal</th>
												<th className="px-4 py-3">Details</th>
											</tr>
										</thead>
										<tbody>
											{filteredSecurityEvents.length === 0 ? (
												<EmptyTableRow
													colSpan={6}
													message="No security events match the current filters."
												/>
											) : (
												filteredSecurityEvents.map(event => (
													<tr key={event.id} className="border-t align-top">
														<td className="px-4 py-3">{event.eventType}</td>
														<td className="px-4 py-3">
															<div className="font-medium">{event.userName ?? "—"}</div>
															<div className="text-muted-foreground mt-1 text-xs">
																{event.email ?? "—"}
															</div>
														</td>
														<td className="px-4 py-3">{formatDateTime(event.occurredAt)}</td>
														<td className="px-4 py-3">{event.ipAddress ?? "—"}</td>
														<td className="px-4 py-3">{event.terminalId ?? "—"}</td>
														<td className="px-4 py-3">
															<pre className="bg-muted/20 text-muted-foreground overflow-x-auto rounded-md p-2 text-[11px] leading-5">
																{serializeDetails(event.details)}
															</pre>
														</td>
													</tr>
												))
											)}
										</tbody>
									</table>
								</ModuleTableShell>
							</CardContent>
						</Card>
					</TabsContent>

					<TabsContent value="access-matrix" className="space-y-4 pt-3">
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
							<ModuleMetricCard label="Mapped Routes" value={accessStats.routes} />
							<ModuleMetricCard label="Capability Rules" value={accessStats.capabilityRoutes} />
							<ModuleMetricCard label="Role Rules" value={accessStats.roleRoutes} />
							<ModuleMetricCard label="Roles Covered" value={accessStats.coveredRoles} />
						</div>

						<Card>
							<CardHeader>
								<CardTitle>Route Access Matrix</CardTitle>
								<CardDescription>
									Cross-check route protection against the shared capability map so access reviews
									stay honest.
								</CardDescription>
							</CardHeader>
							<CardContent className="space-y-4">
								<ModuleSearchFilterRow>
									<Input
										value={accessSearch}
										onChange={event => setAccessSearch(event.target.value)}
										placeholder="Search routes, roles, or capabilities"
										className="md:col-span-3"
									/>
									<select
										value={accessRoleFilter}
										onChange={event => setAccessRoleFilter(event.target.value as AppRole | "")}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="">All Roles</option>
										{APP_ROLE_OPTIONS.map(role => (
											<option key={role.value} value={role.value}>
												{role.label}
											</option>
										))}
									</select>
								</ModuleSearchFilterRow>

								<ModuleTableShell className="mt-0">
									<table className="min-w-260 w-full border-collapse text-sm">
										<thead>
											<tr className="bg-muted/40 text-muted-foreground text-left text-xs uppercase tracking-wide">
												<th className="px-4 py-3">Route</th>
												<th className="px-4 py-3">Access Type</th>
												<th className="px-4 py-3">Allowed Roles</th>
												<th className="px-4 py-3">Capabilities</th>
												<th className="px-4 py-3">Permission Levels</th>
											</tr>
										</thead>
										<tbody>
											{filteredAccessRows.length === 0 ? (
												<EmptyTableRow
													colSpan={5}
													message="No access matrix rows match the current filters."
												/>
											) : (
												filteredAccessRows.map(row => (
													<tr key={row.id} className="border-t align-top">
														<td className="px-4 py-3">
															<div className="font-medium">{row.route}</div>
															<div className="text-muted-foreground mt-1 text-xs">
																{row.summary}
															</div>
														</td>
														<td className="px-4 py-3">{row.accessType}</td>
														<td className="px-4 py-3">
															{row.allowedRoles.map(role => APP_ROLE_LABELS[role]).join(", ")}
														</td>
														<td className="px-4 py-3">
															{row.requiredCapabilities.join(", ") || "—"}
														</td>
														<td className="px-4 py-3">{row.permissionLevels.join(", ")}</td>
													</tr>
												))
											)}
										</tbody>
									</table>
								</ModuleTableShell>

								<Card className="border-border/70 bg-muted/15">
									<CardHeader>
										<CardTitle className="text-base">Role Capability Reference</CardTitle>
										<CardDescription>
											A quick companion list showing which capabilities are available per
											application role.
										</CardDescription>
									</CardHeader>
									<CardContent className="space-y-3">
										{QUANBY_APP_ROLES.map(role => (
											<div key={role} className="bg-background rounded-lg border px-4 py-3">
												<div className="font-medium">{APP_ROLE_LABELS[role]}</div>
												<div className="text-muted-foreground mt-1 text-sm">
													{isSuperAdministrator(role)
														? "Full control over all capabilities."
														: ROLE_CAPABILITY_MAP[role].join(", ")}
												</div>
											</div>
										))}
									</CardContent>
								</Card>
							</CardContent>
						</Card>
					</TabsContent>
				</Tabs>

				<Dialog open={createOpen} onOpenChange={setCreateOpen}>
					<DialogContent className="max-w-2xl">
						<DialogHeader>
							<DialogTitle>Create User</DialogTitle>
						</DialogHeader>
						<UserForm form={form} setForm={setForm} isCreate />
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
								Cancel
							</Button>
							<Button type="button" onClick={onCreateSubmit} disabled={createMutation.isPending}>
								{createMutation.isPending ? "Saving..." : "Save"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog open={editOpen} onOpenChange={setEditOpen}>
					<DialogContent className="max-w-2xl">
						<DialogHeader>
							<DialogTitle>Edit User</DialogTitle>
						</DialogHeader>
						<UserForm form={form} setForm={setForm} />
						<DialogFooter>
							<Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
								Cancel
							</Button>
							<Button type="button" onClick={onEditSubmit} disabled={updateMutation.isPending}>
								{updateMutation.isPending ? "Updating..." : "Update"}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</div>
		</PsmsModulePage>
	)
}

function UserForm({
	form,
	setForm,
	isCreate = false,
}: {
	form: UserFormState
	setForm: Dispatch<SetStateAction<UserFormState>>
	isCreate?: boolean
}) {
	function setValue<K extends keyof UserFormState>(key: K, value: UserFormState[K]) {
		setForm(prev => ({ ...prev, [key]: value }))
	}

	return (
		<div className="grid gap-3 md:grid-cols-2">
			<Input
				value={form.email}
				onChange={event => setValue("email", event.target.value)}
				placeholder="Email address"
			/>
			<Input
				value={form.name}
				onChange={event => setValue("name", event.target.value)}
				placeholder="Display Name"
			/>
			<Input
				value={form.fullname}
				onChange={event => setValue("fullname", event.target.value)}
				placeholder="Full Name"
			/>
			<Input
				value={form.username}
				onChange={event => setValue("username", event.target.value)}
				placeholder="Username"
			/>
			<Input
				value={form.position}
				onChange={event => setValue("position", event.target.value)}
				placeholder="Position"
			/>
			<select
				value={form.userType}
				onChange={event => setValue("userType", event.target.value as UserType)}
				className="bg-background h-9 rounded-lg border px-3 text-sm"
			>
				<option value="SuperAdmin">SuperAdmin</option>
				<option value="Admin">Admin</option>
				<option value="User">User</option>
				<option value="Head">Head</option>
			</select>
			<select
				value={form.role}
				onChange={event => {
					const nextRole = event.target.value as Role
					setForm(prev => ({
						...prev,
						role: nextRole,
						position:
							prev.position.trim().length === 0 ||
							prev.position === getAppRoleDefaultPosition(prev.role)
								? getAppRoleDefaultPosition(nextRole)
								: prev.position,
					}))
				}}
				className="bg-background h-9 rounded-lg border px-3 text-sm"
			>
				{APP_ROLE_OPTIONS.map(role => (
					<option key={role.value} value={role.value}>
						{role.label}
					</option>
				))}
			</select>
			<label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm md:col-span-2">
				<input
					type="checkbox"
					checked={form.isSuspended}
					onChange={event => setValue("isSuspended", event.target.checked)}
					disabled={isCreate}
				/>
				<span>Mark account as inactive</span>
			</label>
			{isCreate ? (
				<Input
					type="password"
					value={form.password}
					onChange={event => setValue("password", event.target.value)}
					placeholder="Temporary password"
					className="md:col-span-2"
				/>
			) : null}
		</div>
	)
}
