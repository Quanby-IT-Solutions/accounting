"use client"

import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react"
import {
	Add01Icon,
	Edit02Icon,
	Search01Icon,
	SecurityCheckIcon,
	UserBlock01Icon,
	UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROUTE_PATHS,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	VISITABLE_APP_ROUTES,
	type AppRoutePath,
} from "@repo/contracts"
import { getPasswordPolicyErrors, PASSWORD_REQUIREMENTS } from "@repo/contracts/password-policy"

import { DirectorySummaryCard } from "@/core/components/directory-summary-card"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Switch } from "@/core/components/ui/switch"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { APP_ROLE_OPTIONS, getAppRoleDefaultPosition, getAppRoleLabel } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { PasswordInput } from "@/features/auth/components/password-input"
import type { ClientWorkspace } from "@/features/client-workspaces/api/client-workspaces"
import { useClientWorkspaces } from "@/features/client-workspaces/components/client-workspaces-provider"
import {
	useCreateUserMutation,
	useUpdateUserMutation,
	useUsersQuery,
} from "@/features/users/api/users.hooks"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"

type UserContractRecord = V1Outputs["users"]["list"][number]
type UserRecord = Omit<
	UserContractRecord,
	"lockedAt" | "lastLoginAt" | "dormantFlaggedAt" | "passwordExpiresAt" | "createdAt" | "updatedAt"
> & {
	lockedAt: string | null
	lastLoginAt: string | null
	dormantFlaggedAt: string | null
	passwordExpiresAt: string | null
	createdAt: string
	updatedAt: string
}
type UserRole = NonNullable<V1Inputs["users"]["create"]["role"]>

type UserFormState = {
	email: string
	password: string
	name: string
	fullname: string
	username: string
	position: string
	role: UserRole
	isActive: boolean
	allowedRoutes: AppRoutePath[]
	clientWorkspaceIds: string[]
}
type FormErrors = Partial<
	Record<"email" | "name" | "password" | "clientWorkspaceIds" | "form", string>
>
type ClientAssignmentOptions = {
	workspaces: ClientWorkspace[]
	canManage: boolean
	isHomeContext: boolean
	isLoading: boolean
	error: string | null
	assignmentsKnown: boolean
	reload: () => Promise<unknown>
	names: Record<string, string>
	homeName: string
}

function effectiveRoutes(user: UserRecord): AppRoutePath[] {
	if (user.isPlatformAdmin) return [...APP_ROUTE_PATHS]
	if (user.isAdmin) return [...COMPANY_ADMIN_APP_ROUTE_PATHS]
	return normalizeAllowedRoutes(user.allowedRoutes).filter(route =>
		user.role === "accountant" ? ACCOUNTANT_APP_ROUTE_PATHS.includes(route) : true
	)
}

function initials(name: string) {
	return (
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map(part => part[0])
			.join("")
			.toUpperCase() || "U"
	)
}

const routeGroups = VISITABLE_APP_ROUTES.reduce(
	(groups, route) => {
		if (route.path === "/accounting/users-roles") return groups
		const routes = groups[route.category] ?? []
		routes.push(route)
		groups[route.category] = routes
		return groups
	},
	{} as Record<string, Array<(typeof VISITABLE_APP_ROUTES)[number]>>
)

const DEFAULT_FORM: UserFormState = {
	email: "",
	password: "",
	name: "",
	fullname: "",
	username: "",
	position: getAppRoleDefaultPosition("accountant"),
	role: "accountant",
	isActive: true,
	allowedRoutes: ACCOUNTANT_APP_ROUTE_PATHS,
	clientWorkspaceIds: [],
}

function resetFormState(): UserFormState {
	return {
		...DEFAULT_FORM,
		allowedRoutes: [...DEFAULT_FORM.allowedRoutes],
		clientWorkspaceIds: [],
	}
}

function formatDateTime(value: Date | string | null | undefined) {
	if (!value) return "Never"
	const parsed = value instanceof Date ? value : new Date(value)
	if (Number.isNaN(parsed.getTime())) return "Never"
	return parsed.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim()) return error.message
	return fallback
}

function normalizeAllowedRoutes(routes: readonly string[]): AppRoutePath[] {
	const routeSet = new Set<AppRoutePath>([DASHBOARD_ROUTE])
	for (const route of routes) {
		if (APP_ROUTE_PATHS.includes(route as AppRoutePath)) routeSet.add(route as AppRoutePath)
	}
	return APP_ROUTE_PATHS.filter(route => routeSet.has(route))
}

function buildFormFromUser(user: UserRecord): UserFormState {
	const allowedRoutes = normalizeAllowedRoutes(user.allowedRoutes)
	return {
		email: user.email,
		password: "",
		name: user.name,
		fullname: user.fullname ?? "",
		username: user.username ?? "",
		position: user.position ?? getAppRoleDefaultPosition(user.role),
		role: user.role,
		isActive: !user.isSuspended,
		allowedRoutes,
		clientWorkspaceIds: [...(user.clientWorkspaceIds ?? [])],
	}
}

export default function UserManagementPage() {
	const usersQuery = useUsersQuery()
	const createMutation = useCreateUserMutation()
	const updateMutation = useUpdateUserMutation()
	const { data: session } = authClient.useSession()
	const workspaceAccess = useClientWorkspaces()

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")
	const [dialogMode, setDialogMode] = useState<"create" | "edit" | null>(null)
	const [editingUserId, setEditingUserId] = useState("")
	const [form, setForm] = useState<UserFormState>(resetFormState())
	const [deleteTarget, setDeleteTarget] = useState<UserRecord | null>(null)
	const [roleChanged, setRoleChanged] = useState(false)
	const [routesChanged, setRoutesChanged] = useState(false)
	const [clientAssignmentsChanged, setClientAssignmentsChanged] = useState(false)
	const [clientAssignmentsKnown, setClientAssignmentsKnown] = useState(true)
	const [errors, setErrors] = useState<FormErrors>({})
	const [isSubmitting, setIsSubmitting] = useState(false)
	const [roleFilter, setRoleFilter] = useState("all")
	const submitting = useRef(false)
	const editingActive = useRef(true)
	const editingEmail = useRef("")

	const users = usersQuery.data ?? []
	const currentUser = users.find(user => user.id === session?.user.id)
	const platformAdmin = currentUser?.isPlatformAdmin === true
	const canManageUsers = platformAdmin || Boolean(currentUser?.isAdmin && currentUser.companyId)
	const canCreateUsers = canManageUsers && Boolean(currentUser?.companyId)
	const grantableRoutes = platformAdmin ? APP_ROUTE_PATHS : COMPANY_ADMIN_APP_ROUTE_PATHS
	const editingUser = users.find(user => user.id === editingUserId)
	const isSelf = Boolean(editingUserId && editingUserId === session?.user.id)
	const legacyReadonly = Boolean(
		editingUser &&
		!editingUser.isAdmin &&
		!editingUser.isPlatformAdmin &&
		editingUser.role !== "accountant" &&
		!roleChanged
	)
	const busy = isSubmitting || createMutation.isPending || updateMutation.isPending
	const directory = workspaceAccess.directory
	const isHomeContext = Boolean(
		directory?.homeCompanyId &&
		directory.activeCompanyId === directory.homeCompanyId &&
		currentUser?.companyId === directory.homeCompanyId
	)
	const clientWorkspaces = (directory?.workspaces ?? []).filter(
		workspace => !workspace.isHome && !workspace.isArchived && workspace.canManage === true
	)
	const canAssignClients = Boolean(
		canManageUsers &&
		directory?.canManage &&
		isHomeContext &&
		!workspaceAccess.isLoading &&
		!workspaceAccess.error
	)

	const filteredUsers = useMemo(() => {
		const needle = search.trim().toLowerCase()
		return users.filter(user => {
			const matchesStatus =
				statusFilter === "all" || (statusFilter === "active" ? !user.isSuspended : user.isSuspended)
			const haystack = [
				user.name,
				user.email,
				user.fullname ?? "",
				user.username ?? "",
				user.position ?? "",
			]
				.join(" ")
				.toLowerCase()
			const userRole =
				user.isAdmin || user.isPlatformAdmin
					? "admin"
					: user.role === "accountant"
						? "accountant"
						: "legacy"
			return (
				matchesStatus &&
				(roleFilter === "all" || userRole === roleFilter) &&
				(needle.length === 0 || haystack.includes(needle))
			)
		})
	}, [search, statusFilter, roleFilter, users])
	const userPagination = useRecordPagination(
		filteredUsers,
		`${search}|${statusFilter}|${roleFilter}|${users.length}`
	)

	const metrics = useMemo(
		() => ({
			total: users.length,
			active: users.filter(user => !user.isSuspended && !user.lockedAt).length,
			inactive: users.filter(user => user.isSuspended).length,
			limited: users.filter(
				user =>
					!user.isAdmin &&
					!user.isPlatformAdmin &&
					effectiveRoutes(user).length < ACCOUNTANT_APP_ROUTE_PATHS.length
			).length,
		}),
		[users]
	)

	function openCreateDialog() {
		if (submitting.current || !canCreateUsers) return
		setForm(resetFormState())
		editingActive.current = true
		editingEmail.current = ""
		setRoleChanged(false)
		setRoutesChanged(false)
		setClientAssignmentsChanged(false)
		setClientAssignmentsKnown(true)
		setErrors({})
		setEditingUserId("")
		setDialogMode("create")
	}

	function openEditDialog(user: UserRecord) {
		if (submitting.current || !canManageUsers || (user.isPlatformAdmin && !platformAdmin)) return
		setForm(buildFormFromUser(user))
		editingActive.current = !user.isSuspended
		editingEmail.current = user.email.trim().toLowerCase()
		setRoleChanged(false)
		setRoutesChanged(false)
		setClientAssignmentsChanged(false)
		setClientAssignmentsKnown(Array.isArray(user.clientWorkspaceIds))
		setErrors({})
		setEditingUserId(user.id)
		setDialogMode("edit")
	}

	async function handleSave() {
		if (submitting.current || !canManageUsers || !dialogMode) return
		const allowedRoutes = normalizeAllowedRoutes(
			editingUser?.isPlatformAdmin
				? APP_ROUTE_PATHS
				: form.role === "super_administrator" && !legacyReadonly
					? COMPANY_ADMIN_APP_ROUTE_PATHS
					: form.allowedRoutes
		).filter(
			route =>
				grantableRoutes.includes(route) &&
				(form.role !== "accountant" || ACCOUNTANT_APP_ROUTE_PATHS.includes(route))
		)
		const restrictedRedirectPath = DASHBOARD_ROUTE

		const nextErrors: FormErrors = {}
		const email = form.email.trim().toLowerCase()
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) nextErrors.email = "Enter a valid email address."
		if (!form.name.trim()) nextErrors.name = "Enter the user's display name."
		if (users.some(user => user.id !== editingUserId && user.email.toLowerCase() === email))
			nextErrors.email = "An account with this email already exists."
		if (dialogMode === "create") {
			const passwordErrors = getPasswordPolicyErrors(form.password)
			if (passwordErrors.length) nextErrors.password = passwordErrors.join("; ")
			if (!canCreateUsers)
				nextErrors.form = "Complete your company profile before creating team accounts."
		}
		if (isSelf && (form.role !== editingUser?.role || !form.isActive))
			nextErrors.form = "You cannot change your own role or deactivate your own account."
		const assignmentEligible =
			form.role === "accountant" && form.isActive && !editingUser?.isPlatformAdmin
		const savingClientAssignments =
			assignmentEligible &&
			(dialogMode === "create" ? form.clientWorkspaceIds.length > 0 : clientAssignmentsChanged)
		if (savingClientAssignments) {
			if (!canAssignClients || !clientAssignmentsKnown)
				nextErrors.clientWorkspaceIds =
					"Reload client workspaces before saving assignment changes. Your selections are preserved."
			else if (
				form.clientWorkspaceIds.some(id => !clientWorkspaces.some(client => client.id === id))
			)
				nextErrors.clientWorkspaceIds =
					"Remove unavailable client workspaces before saving assignment changes."
		}
		setErrors(nextErrors)
		if (Object.keys(nextErrors).length) return
		submitting.current = true
		setIsSubmitting(true)
		const clientAssignmentInput =
			savingClientAssignments && canAssignClients && clientAssignmentsKnown
				? { clientWorkspaceIds: [...form.clientWorkspaceIds] }
				: {}

		try {
			if (dialogMode === "create") {
				await createMutation.mutateAsync({
					email,
					password: form.password,
					name: form.name.trim(),
					fullname: form.fullname.trim() || undefined,
					username: form.username.trim() || undefined,
					position: form.position.trim() || undefined,
					role: form.role,
					isSuspended: !form.isActive,
					allowedRoutes,
					restrictedRedirectPath,
					...clientAssignmentInput,
				})
				setSearch("")
				setStatusFilter("all")
				setRoleFilter("all")
				toast.success("Account created. The temporary password must be changed at first sign-in.")
			} else {
				await updateMutation.mutateAsync({
					id: editingUserId,
					...(email !== editingEmail.current ? { email } : {}),
					name: form.name.trim(),
					fullname: form.fullname.trim(),
					username: form.username.trim(),
					position: form.position.trim(),
					...(roleChanged ? { role: form.role } : {}),
					...(form.isActive !== editingActive.current ? { isSuspended: !form.isActive } : {}),
					...(routesChanged && !legacyReadonly && !editingUser?.isPlatformAdmin
						? { allowedRoutes }
						: {}),
					restrictedRedirectPath,
					...clientAssignmentInput,
				})
				toast.success("User account updated.")
			}
			setDialogMode(null)
		} catch (error) {
			const message = getErrorMessage(error, "Failed to save user account.")
			setErrors({ form: message })
			toast.error(message)
		} finally {
			submitting.current = false
			setIsSubmitting(false)
		}
	}

	async function handleDelete() {
		if (
			!deleteTarget ||
			submitting.current ||
			!canManageUsers ||
			deleteTarget.id === session?.user.id
		)
			return
		submitting.current = true
		setIsSubmitting(true)
		setErrors({})
		try {
			await updateMutation.mutateAsync({ id: deleteTarget.id, isSuspended: true })
			toast.success("User account deactivated. All records were preserved.")
			setDeleteTarget(null)
		} catch (error) {
			const message = getErrorMessage(error, "Failed to deactivate user account.")
			setErrors({ form: message })
			toast.error(message)
		} finally {
			submitting.current = false
			setIsSubmitting(false)
		}
	}

	return (
		<PsmsModulePage
			title="User Management"
			description="Manage your team, sign-in status, and access to the company workspace."
			headerChildren={
				<div className="flex w-full flex-wrap gap-2 sm:w-auto">
					<Button
						variant="outline"
						size="sm"
						className="flex-1 sm:flex-none"
						onClick={() => void usersQuery.refetch()}
						disabled={busy || usersQuery.isFetching}
						aria-busy={usersQuery.isFetching}
					>
						Refresh users
					</Button>
					<Button
						size="sm"
						className="flex-1 gap-1.5 sm:flex-none"
						onClick={openCreateDialog}
						disabled={!canCreateUsers || busy || usersQuery.isLoading || usersQuery.isError}
					>
						<HugeiconsIcon icon={Add01Icon} className="size-4" />
						Create Account
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{usersQuery.isError ? (
					<div
						role="alert"
						className="border-destructive/25 bg-destructive/5 text-destructive flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm"
					>
						<p>{getErrorMessage(usersQuery.error, "User accounts could not be loaded.")}</p>
						<Button variant="outline" size="sm" onClick={() => void usersQuery.refetch()}>
							Try again
						</Button>
					</div>
				) : null}
				{canManageUsers && !currentUser?.companyId ? (
					<p className="border-primary/20 bg-primary/5 text-muted-foreground rounded-xl border p-4 text-sm">
						Set up your company profile before creating team accounts.{" "}
						<a
							href="/accounting/company-profile"
							className="text-primary font-medium underline underline-offset-4"
						>
							Open Company Profile
						</a>
					</p>
				) : null}
				{!usersQuery.isLoading && !usersQuery.isError && !canManageUsers ? (
					<p
						role="status"
						className="bg-muted/40 text-muted-foreground rounded-xl border p-4 text-sm"
					>
						Only company administrators can create accounts or change team permissions.
					</p>
				) : null}
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
					<DirectorySummaryCard
						label="Team members"
						value={usersQuery.isLoading ? "—" : metrics.total}
					/>
					<DirectorySummaryCard
						valueClassName="text-emerald-600 dark:text-emerald-400"
						label="Active accounts"
						value={usersQuery.isLoading ? "—" : metrics.active}
					/>
					<DirectorySummaryCard
						valueClassName="text-slate-500 dark:text-slate-400"
						label="Inactive accounts"
						value={usersQuery.isLoading ? "—" : metrics.inactive}
					/>
					<DirectorySummaryCard
						label="Custom access"
						value={usersQuery.isLoading ? "—" : metrics.limited}
					/>
				</div>

				<div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px_160px]">
					<div className="min-w-0">
						<Label htmlFor="user-search" className="sr-only">
							Search team
						</Label>
						<div className="relative">
							<HugeiconsIcon
								icon={Search01Icon}
								className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
							/>
							<Input
								id="user-search"
								className="pl-9"
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Name, email, or position"
							/>
						</div>
					</div>
					<div className="min-w-0">
						<Label htmlFor="user-role-filter" className="sr-only">
							Role
						</Label>
						<Select value={roleFilter} onValueChange={value => setRoleFilter(value ?? "all")}>
							<SelectTrigger id="user-role-filter" className="h-8 w-full">
								<SelectValue>
									{roleFilter === "all"
										? "All roles"
										: roleFilter === "admin"
											? "Admin"
											: roleFilter === "accountant"
												? "Accountant"
												: "Legacy read-only"}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">All roles</SelectItem>
								<SelectItem value="admin">Admin</SelectItem>
								<SelectItem value="accountant">Accountant</SelectItem>
								<SelectItem value="legacy">Legacy read-only</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<div className="min-w-0">
						<Label htmlFor="user-status-filter" className="sr-only">
							Status
						</Label>
						<Select
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as typeof statusFilter)}
						>
							<SelectTrigger id="user-status-filter" className="h-8 w-full">
								<SelectValue>
									{statusFilter === "all"
										? "All statuses"
										: statusFilter === "active"
											? "Active"
											: "Inactive"}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">All statuses</SelectItem>
								<SelectItem value="active">Active</SelectItem>
								<SelectItem value="inactive">Inactive</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>
				{!usersQuery.isLoading ? (
					<p role="status" className="text-muted-foreground text-sm">
						{filteredUsers.length} of {users.length} accounts match the current filters.
					</p>
				) : null}
				<section
					aria-label="Team directory"
					className="bg-background min-w-0 overflow-hidden rounded-lg border shadow-xs"
				>
					<Table
						sizing="natural"
						stackOnSmallScreens
						className="w-full text-sm"
						containerClassName="rounded-none border-0"
					>
						<colgroup>
							<col style={{ width: "26%" }} />
							<col style={{ width: "13%" }} />
							<col style={{ width: "16%" }} />
							<col style={{ width: "21%" }} />
							<col style={{ width: "14%" }} />
							<col style={{ width: "10%" }} />
						</colgroup>
						<TableHeader>
							<TableRow>
								<TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
									User
								</TableHead>
								<TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
									Role
								</TableHead>
								<TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
									Status
								</TableHead>
								<TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
									Workspace access
								</TableHead>
								<TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
									Last Login
								</TableHead>
								<TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
									Actions
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{usersQuery.isLoading ? (
								<TableRow>
									<TableCell colSpan={6} className="text-muted-foreground py-8 text-center">
										Loading user accounts...
									</TableCell>
								</TableRow>
							) : filteredUsers.length === 0 ? (
								<TableRow>
									<TableCell colSpan={6} className="text-muted-foreground py-8 text-center">
										<HugeiconsIcon icon={UserIcon} className="mx-auto mb-2 size-10 opacity-30" />
										<p>No user accounts match the current filters.</p>
										{search || roleFilter !== "all" || statusFilter !== "all" ? (
											<button
												type="button"
												className="text-primary mt-2 text-xs hover:underline"
												onClick={() => {
													setSearch("")
													setRoleFilter("all")
													setStatusFilter("all")
												}}
											>
												Clear filters
											</button>
										) : null}
									</TableCell>
								</TableRow>
							) : (
								userPagination.pageItems.map(user => (
									<TableRow key={user.id}>
										<TableCell data-label="User" className="px-4 py-3 align-top">
											<div>
												<div className="flex items-center gap-3">
													<span
														aria-hidden="true"
														className="bg-primary/8 text-primary flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold"
													>
														{initials(user.fullname || user.name)}
													</span>
													<div className="min-w-0">
														<div className="flex flex-wrap items-center gap-2 font-medium">
															{user.fullname || user.name}
															{user.id === session?.user.id ? (
																<span className="text-muted-foreground rounded-md border px-1.5 py-0.5 text-[10px] font-normal">
																	You
																</span>
															) : null}
														</div>
														<div className="text-muted-foreground mt-1 text-xs">{user.email}</div>
													</div>
												</div>
											</div>
										</TableCell>
										<TableCell data-label="Role" className="px-4 py-3 align-top">
											<div>
												<Badge
													variant="outline"
													className={
														user.isAdmin || user.isPlatformAdmin
															? "bg-primary/5 text-primary border-primary/20"
															: ""
													}
												>
													{user.isPlatformAdmin
														? "Platform Admin"
														: !user.isAdmin && user.role !== "accountant"
															? "Legacy read-only"
															: getAppRoleLabel(user.role)}
												</Badge>
												<div className="text-muted-foreground text-xs">
													{user.position || getAppRoleDefaultPosition(user.role)}
												</div>
											</div>
										</TableCell>
										<TableCell data-label="Status" className="px-4 py-3 align-top">
											<div>
												<Badge
													variant="outline"
													className={
														user.isSuspended
															? "text-muted-foreground"
															: user.lockedAt
																? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
																: "border-emerald-600/20 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300"
													}
												>
													<span
														aria-hidden="true"
														className="mr-1 size-1.5 rounded-full bg-current"
													/>
													{user.isSuspended ? "Inactive" : user.lockedAt ? "Locked" : "Active"}
												</Badge>
												{user.mustChangePassword && !user.isSuspended ? (
													<p className="text-muted-foreground mt-1.5 text-[11px]">
														Password change required
													</p>
												) : null}
											</div>
										</TableCell>
										<TableCell data-label="Workspace access" className="px-4 py-3 align-top">
											<div>
												<div className="font-medium">
													{user.isPlatformAdmin
														? "Platform access"
														: user.isAdmin
															? "Full company access"
															: `${effectiveRoutes(user).length} ${effectiveRoutes(user).length === 1 ? "page" : "pages"}`}
												</div>
												<div className="text-muted-foreground text-xs">
													{user.isAdmin ? "Includes team management" : "Assigned workspace pages"}
												</div>
												{user.role === "accountant" &&
												!user.isAdmin &&
												Array.isArray(user.clientWorkspaceIds) ? (
													<p className="text-muted-foreground mt-1 text-xs">
														{user.clientWorkspaceIds.length} assigned client{" "}
														{user.clientWorkspaceIds.length === 1 ? "workspace" : "workspaces"}
													</p>
												) : null}
											</div>
										</TableCell>
										<TableCell data-label="Last Login" className="px-4 py-3 align-top">
											<div>{formatDateTime(user.lastLoginAt)}</div>
										</TableCell>
										<TableCell data-label="Actions" className="px-4 py-3 align-top">
											<div>
												<div className="flex flex-wrap items-center gap-1">
													<Button
														variant="ghost"
														size="icon"
														className="size-8 text-slate-400"
														aria-label={`Edit ${user.fullname || user.name}`}
														title="Edit"
														onClick={() => openEditDialog(user)}
														disabled={
															busy || !canManageUsers || (user.isPlatformAdmin && !platformAdmin)
														}
													>
														<HugeiconsIcon icon={Edit02Icon} className="size-4" />
													</Button>
													<Button
														variant="ghost"
														size="icon"
														aria-label={`Deactivate ${user.fullname || user.name}`}
														title="Deactivate"
														onClick={() => {
															if (!submitting.current) {
																setErrors({})
																setDeleteTarget(user)
															}
														}}
														className="text-muted-foreground hover:text-destructive size-8"
														disabled={
															busy ||
															!canManageUsers ||
															user.id === session?.user.id ||
															user.isSuspended ||
															(user.isPlatformAdmin && !platformAdmin)
														}
													>
														<HugeiconsIcon icon={UserBlock01Icon} className="size-4" />
													</Button>
												</div>
											</div>
										</TableCell>
									</TableRow>
								))
							)}
						</TableBody>
					</Table>
					<div className="px-4 pb-3">
						<RecordPagination {...userPagination} itemLabel="users" />
					</div>
				</section>

				<UserDialog
					key={`${dialogMode ?? "closed"}:${editingUserId}`}
					mode={dialogMode}
					form={form}
					setForm={setForm}
					onOpenChange={open => {
						if (!open && !submitting.current) setDialogMode(null)
					}}
					onSave={handleSave}
					isSaving={busy}
					isSelf={isSelf}
					isPlatformTarget={editingUser?.isPlatformAdmin === true}
					legacyReadonly={legacyReadonly}
					errors={errors}
					onRoleChange={() => {
						setRoleChanged(true)
						setRoutesChanged(true)
					}}
					onRoutesChange={() => setRoutesChanged(true)}
					onClientAssignmentsChange={() => setClientAssignmentsChanged(true)}
					clientAssignments={{
						workspaces: clientWorkspaces,
						canManage: directory?.canManage === true && canManageUsers,
						isHomeContext,
						isLoading: workspaceAccess.isLoading,
						error: workspaceAccess.error,
						assignmentsKnown: clientAssignmentsKnown,
						reload: workspaceAccess.reload,
						homeName: directory?.firm?.name || "your home company",
						names: Object.fromEntries(
							(editingUser?.clientWorkspaces ?? []).map(client => [
								client.id,
								client.tradeName || client.name,
							])
						),
					}}
					onClearError={key =>
						setErrors(current => ({ ...current, [key]: undefined, form: undefined }))
					}
					grantableRoutes={grantableRoutes}
				/>

				<AlertDialog
					open={Boolean(deleteTarget)}
					onOpenChange={open => {
						if (!open && !submitting.current) setDeleteTarget(null)
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Deactivate user account?</AlertDialogTitle>
							<AlertDialogDescription>
								This prevents {deleteTarget?.email ?? "this account"} from signing in. Saved
								records, permissions, and history are preserved. You can reactivate the account
								later.
							</AlertDialogDescription>
						</AlertDialogHeader>
						{errors.form ? (
							<p
								role="alert"
								className="text-destructive bg-destructive/5 border-destructive/20 rounded-lg border p-3 text-sm"
							>
								{errors.form}
							</p>
						) : null}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
							<AlertDialogAction
								variant="destructive"
								onClick={event => {
									event.preventDefault()
									void handleDelete()
								}}
								disabled={busy}
							>
								{busy ? "Deactivating..." : "Deactivate"}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</div>
		</PsmsModulePage>
	)
}

function UserDialog({
	mode,
	form,
	setForm,
	onOpenChange,
	onSave,
	isSaving,
	grantableRoutes,
	isSelf,
	isPlatformTarget,
	legacyReadonly,
	errors,
	onRoleChange,
	onRoutesChange,
	onClientAssignmentsChange,
	clientAssignments,
	onClearError,
}: {
	mode: "create" | "edit" | null
	form: UserFormState
	setForm: Dispatch<SetStateAction<UserFormState>>
	onOpenChange: (open: boolean) => void
	onSave: () => void
	isSaving: boolean
	grantableRoutes: readonly AppRoutePath[]
	isSelf: boolean
	isPlatformTarget: boolean
	legacyReadonly: boolean
	errors: FormErrors
	onRoleChange: () => void
	onRoutesChange: () => void
	onClientAssignmentsChange: () => void
	clientAssignments: ClientAssignmentOptions
	onClearError: (key: keyof FormErrors) => void
}) {
	const open = Boolean(mode)
	const [routeSearch, setRouteSearch] = useState("")
	const [clientSearch, setClientSearch] = useState("")
	const readOnlyAccess = legacyReadonly || isPlatformTarget || form.role === "super_administrator"
	const allowedRoleRoutes = isPlatformTarget
		? APP_ROUTE_PATHS
		: form.role === "accountant"
			? ACCOUNTANT_APP_ROUTE_PATHS
			: COMPANY_ADMIN_APP_ROUTE_PATHS
	const selectedRoutes = isPlatformTarget
		? APP_ROUTE_PATHS
		: form.role === "super_administrator" && !legacyReadonly
			? COMPANY_ADMIN_APP_ROUTE_PATHS
			: form.allowedRoutes
	const visibleRouteGroups = Object.entries(routeGroups)
		.map(
			([category, routes]) =>
				[
					category,
					routes.filter(
						route =>
							grantableRoutes.includes(route.path) &&
							allowedRoleRoutes.includes(route.path) &&
							`${route.label} ${category}`.toLowerCase().includes(routeSearch.trim().toLowerCase())
					),
				] as const
		)
		.filter(([, routes]) => routes.length > 0)

	function setValue<K extends keyof UserFormState>(key: K, value: UserFormState[K]) {
		if (isSaving) return
		onClearError(key as keyof FormErrors)
		setForm(prev => ({ ...prev, [key]: value }))
	}

	function toggleRoute(routePath: AppRoutePath, checked: boolean) {
		if (isSaving || readOnlyAccess) return
		onRoutesChange()
		setForm(prev => {
			const routeSet = new Set(prev.allowedRoutes)
			if (checked) routeSet.add(routePath)
			else if (routePath !== DASHBOARD_ROUTE) routeSet.delete(routePath)

			const allowedRoutes = normalizeAllowedRoutes(Array.from(routeSet))
			return {
				...prev,
				allowedRoutes,
			}
		})
	}
	const clientAssignmentsDisabled =
		isSaving ||
		!clientAssignments.canManage ||
		!clientAssignments.isHomeContext ||
		clientAssignments.isLoading ||
		Boolean(clientAssignments.error) ||
		!clientAssignments.assignmentsKnown ||
		!form.isActive
	const visibleClients = clientAssignments.workspaces.filter(client =>
		`${client.name} ${client.tradeName ?? ""} ${client.tin ?? ""}`
			.toLowerCase()
			.includes(clientSearch.trim().toLowerCase())
	)
	const unavailableClientIds = form.clientWorkspaceIds.filter(
		id => !clientAssignments.workspaces.some(client => client.id === id)
	)
	function toggleClient(id: string, checked: boolean) {
		if (clientAssignmentsDisabled) return
		onClientAssignmentsChange()
		onClearError("clientWorkspaceIds")
		setForm(previous => ({
			...previous,
			clientWorkspaceIds: checked
				? Array.from(new Set([...previous.clientWorkspaceIds, id]))
				: previous.clientWorkspaceIds.filter(value => value !== id),
		}))
	}

	return (
		<Dialog
			open={open}
			onOpenChange={next => {
				if (!isSaving) onOpenChange(next)
			}}
		>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
				<DialogHeader className="shrink-0 border-b px-4 py-4 pr-10 sm:px-5 sm:pr-12">
					<DialogTitle className="flex items-center gap-2.5">
						<span className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg">
							<HugeiconsIcon icon={UserIcon} className="size-4" />
						</span>
						{mode === "create" ? "Create Account" : "Edit Account"}
					</DialogTitle>
					<DialogDescription>
						{mode === "create"
							? "Add a team member and choose their role in this company."
							: "Update this team member’s identity, sign-in status, and access."}
					</DialogDescription>
				</DialogHeader>

				<form
					id="user-account-form"
					aria-busy={isSaving}
					onSubmit={event => {
						event.preventDefault()
						if (!isSaving) onSave()
					}}
					className="grid min-h-0 min-w-0 flex-1 gap-6 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 sm:py-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
					noValidate
				>
					{errors.form ? (
						<p
							role="alert"
							className="border-destructive/25 bg-destructive/5 text-destructive rounded-xl border p-3 text-sm lg:col-span-2"
						>
							{errors.form}
						</p>
					) : null}
					<section className="space-y-4">
						<div>
							<h2 className="text-sm font-semibold">Account details</h2>
							<p className="text-muted-foreground mt-1 text-xs leading-5">
								Use a valid email address for sign-in and account recovery.
							</p>
						</div>
						<div className="grid gap-3">
							<div className="space-y-2">
								<Label htmlFor="user-email">
									Email address <span className="text-destructive">*</span>
								</Label>
								<Input
									id="user-email"
									type="email"
									autoComplete="off"
									disabled={isSaving}
									required
									aria-invalid={Boolean(errors.email) || undefined}
									aria-describedby={errors.email ? "user-email-error" : undefined}
									value={form.email}
									onChange={event => setValue("email", event.target.value)}
									placeholder="Email address"
								/>
								{errors.email ? (
									<p id="user-email-error" className="text-destructive text-xs">
										{errors.email}
									</p>
								) : null}
							</div>
							<div className="space-y-2">
								<Label htmlFor="user-name">
									Display name <span className="text-destructive">*</span>
								</Label>
								<Input
									id="user-name"
									autoComplete="off"
									disabled={isSaving}
									required
									aria-invalid={Boolean(errors.name) || undefined}
									aria-describedby={errors.name ? "user-name-error" : undefined}
									value={form.name}
									onChange={event => setValue("name", event.target.value)}
									placeholder="Display name"
								/>
								{errors.name ? (
									<p id="user-name-error" className="text-destructive text-xs">
										{errors.name}
									</p>
								) : null}
							</div>
							<div className="grid gap-3 sm:grid-cols-2">
								<div className="space-y-2">
									<Label htmlFor="user-fullname">
										Full name{" "}
										<span className="text-muted-foreground text-xs font-normal">Optional</span>
									</Label>
									<Input
										id="user-fullname"
										disabled={isSaving}
										value={form.fullname}
										onChange={event => setValue("fullname", event.target.value)}
										placeholder="Full name"
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="user-username">
										Username{" "}
										<span className="text-muted-foreground text-xs font-normal">Optional</span>
									</Label>
									<Input
										id="user-username"
										autoComplete="off"
										disabled={isSaving}
										value={form.username}
										onChange={event => setValue("username", event.target.value)}
										placeholder="Username"
									/>
								</div>
							</div>
							<div className="space-y-2">
								<Label htmlFor="user-position">
									Position{" "}
									<span className="text-muted-foreground text-xs font-normal">Optional</span>
								</Label>
								<Input
									id="user-position"
									disabled={isSaving}
									value={form.position}
									onChange={event => setValue("position", event.target.value)}
									placeholder="Position"
								/>
							</div>
							{mode === "create" ? (
								<div className="space-y-2">
									<Label htmlFor="user-password">
										Temporary password <span className="text-destructive">*</span>
									</Label>
									<PasswordInput
										id="user-password"
										autoComplete="new-password"
										disabled={isSaving}
										required
										aria-invalid={Boolean(errors.password) || undefined}
										aria-describedby={`user-password-help${errors.password ? " user-password-error" : ""}`}
										value={form.password}
										onChange={event => setValue("password", event.target.value)}
										placeholder="Temporary password"
										title={PASSWORD_REQUIREMENTS}
										minLength={12}
										maxLength={128}
									/>
									{errors.password ? (
										<p id="user-password-error" className="text-destructive text-xs">
											{errors.password}
										</p>
									) : null}
									<p id="user-password-help" className="text-muted-foreground text-xs leading-5">
										{PASSWORD_REQUIREMENTS}
									</p>
									<p className="text-muted-foreground text-xs leading-5">
										Share this temporary password securely. The user must change it at first
										sign-in.
									</p>
								</div>
							) : null}
						</div>
						<div className="grid gap-3 rounded-lg border p-3">
							<div className="grid gap-2 text-sm">
								<Label htmlFor="user-role">Role</Label>
								<Select
									value={legacyReadonly ? "legacy_readonly" : form.role}
									disabled={isSaving || isSelf || isPlatformTarget}
									onValueChange={value => {
										if (
											isSaving ||
											isSelf ||
											isPlatformTarget ||
											!APP_ROLE_OPTIONS.some(role => role.value === value)
										)
											return
										const nextRole = value as UserRole
										onRoleChange()
										setForm(prev => ({
											...prev,
											role: nextRole,
											allowedRoutes: [
												...(nextRole === "accountant"
													? ACCOUNTANT_APP_ROUTE_PATHS
													: COMPANY_ADMIN_APP_ROUTE_PATHS),
											].filter(route => grantableRoutes.includes(route)),
											position:
												prev.position.trim().length === 0 ||
												prev.position === getAppRoleDefaultPosition(prev.role)
													? getAppRoleDefaultPosition(nextRole)
													: prev.position,
										}))
									}}
								>
									<SelectTrigger id="user-role" aria-label="Role" className="h-10 w-full">
										<SelectValue>
											{legacyReadonly
												? "Legacy read-only — choose a role"
												: getAppRoleLabel(form.role)}
										</SelectValue>
									</SelectTrigger>
									<SelectContent align="start" alignItemWithTrigger={false}>
										{legacyReadonly ? (
											<SelectItem value="legacy_readonly" disabled>
												Legacy read-only — choose a role
											</SelectItem>
										) : null}
										{APP_ROLE_OPTIONS.map(role => (
											<SelectItem key={role.value} value={role.value}>
												{role.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								<p className="text-muted-foreground text-xs leading-5">
									{isSelf
										? "Your own role is protected. Another administrator can change it."
										: isPlatformTarget
											? "Platform authority is managed by the system owner."
											: legacyReadonly
												? "Existing access is preserved until you explicitly assign a role."
												: "Changing the role loads that role’s default page access."}
								</p>
							</div>
							<label className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
								<span>
									<span className="block font-medium">Account active</span>
									<span className="text-muted-foreground text-xs">
										Inactive accounts cannot sign in.
									</span>
								</span>
								<Switch
									aria-label="Account active"
									disabled={isSaving || isSelf}
									checked={form.isActive}
									onCheckedChange={checked => setValue("isActive", checked)}
								/>
							</label>
							{isSelf ? (
								<p className="text-muted-foreground text-xs">
									You cannot deactivate your own account.
								</p>
							) : null}
						</div>
						{form.role === "accountant" && !legacyReadonly && !isPlatformTarget ? (
							<section
								className="space-y-3 rounded-lg border p-3"
								aria-label="Client workspace assignments"
							>
								<div className="flex items-center justify-between gap-3">
									<h2 className="text-sm font-semibold">
										Client workspaces{" "}
										<span className="text-muted-foreground ml-1 text-xs font-normal">Optional</span>
									</h2>
									<Badge variant="secondary">
										{clientAssignments.assignmentsKnown
											? `${form.clientWorkspaceIds.length} assigned`
											: "Not verified"}
									</Badge>
								</div>
								<p className="text-muted-foreground text-xs leading-5">
									This account can have no assigned clients. Choose clients now or assign them
									later.
								</p>
								<p className="text-muted-foreground text-xs leading-5">
									Manage existing Viewer and Client Administrator access in{" "}
									<a
										href="/accounting/client-workspaces"
										className="text-primary underline underline-offset-4"
									>
										Client Workspaces
									</a>
									.
								</p>
								{errors.clientWorkspaceIds ? (
									<p role="alert" className="text-destructive text-xs">
										{errors.clientWorkspaceIds}
									</p>
								) : null}
								{clientAssignments.isLoading ? (
									<p role="status" className="text-muted-foreground text-sm">
										Loading client workspaces… Existing assignments are preserved.
									</p>
								) : clientAssignments.error ? (
									<div role="alert" className="space-y-2 text-sm">
										<p>{clientAssignments.error} Existing assignments are preserved.</p>
										<Button
											type="button"
											size="sm"
											variant="outline"
											disabled={isSaving}
											onClick={() => void clientAssignments.reload()}
										>
											Reload client workspaces
										</Button>
									</div>
								) : !clientAssignments.isHomeContext || !clientAssignments.canManage ? (
									<p className="text-muted-foreground text-xs leading-5">
										{clientAssignments.canManage
											? `To assign clients, switch to ${clientAssignments.homeName} using the client picker, then open User Management.`
											: "Only your firm’s administrator can assign clients to firm staff."}
									</p>
								) : !clientAssignments.assignmentsKnown ? (
									<p role="alert" className="text-muted-foreground text-sm">
										The saved assignments could not be verified. Reload user accounts and reopen
										Edit; existing assignments will stay unchanged.
									</p>
								) : (
									<>
										{!form.isActive ? (
											<p className="text-muted-foreground text-xs">
												Reactivate this Accountant to change client assignments. Inactive accounts
												cannot enter client workspaces.
											</p>
										) : null}
										{clientAssignments.workspaces.length ? (
											<>
												<Input
													aria-label="Find a client to assign"
													value={clientSearch}
													onChange={event => setClientSearch(event.target.value)}
													placeholder="Find a client by name or TIN"
													disabled={clientAssignmentsDisabled}
												/>
												<div className="max-h-56 space-y-2 overflow-y-auto">
													{visibleClients.map(client => (
														<label
															key={client.id}
															className="hover:bg-muted/40 flex items-start gap-3 rounded-lg border p-3"
														>
															<Checkbox
																aria-label={`Assign ${client.name}`}
																checked={form.clientWorkspaceIds.includes(client.id)}
																disabled={clientAssignmentsDisabled}
																onCheckedChange={checked =>
																	toggleClient(client.id, checked === true)
																}
															/>
															<span className="min-w-0 text-sm">
																<span className="block font-medium">
																	{client.tradeName || client.name}
																</span>
																{client.tradeName && client.tradeName !== client.name ? (
																	<span className="text-muted-foreground block text-xs">
																		{client.name}
																	</span>
																) : null}
																<span className="text-muted-foreground block text-xs">
																	{client.tin ? `TIN ${client.tin}` : "Client workspace"}
																</span>
															</span>
														</label>
													))}
													{!visibleClients.length ? (
														<p className="text-muted-foreground py-3 text-center text-sm">
															No clients match this search.
														</p>
													) : null}
												</div>
											</>
										) : (
											<p className="text-muted-foreground text-xs">
												No active client workspaces yet. Create clients in{" "}
												<a
													href="/accounting/client-workspaces"
													className="text-primary underline underline-offset-4"
												>
													Client Workspaces
												</a>
												, then return to assign them.
											</p>
										)}
										{unavailableClientIds.map(id => (
											<div
												key={id}
												className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 p-3 text-xs"
											>
												<p>
													{clientAssignments.names[id] || "Previously assigned client"}
													<span className="text-muted-foreground block">
														Archived or unavailable. Preserved unless you remove it.
													</span>
												</p>
												<Button
													type="button"
													variant="outline"
													size="sm"
													disabled={clientAssignmentsDisabled}
													aria-label={`Remove unavailable client ${clientAssignments.names[id] || id}`}
													onClick={() => toggleClient(id, false)}
												>
													Remove
												</Button>
											</div>
										))}
									</>
								)}
							</section>
						) : null}
					</section>

					<section className="bg-muted/20 min-w-0 space-y-4 rounded-xl border p-4">
						<div>
							<h2 className="flex items-center gap-2 text-sm font-semibold">
								<HugeiconsIcon icon={SecurityCheckIcon} className="text-primary size-4" />
								Page access{" "}
								<Badge variant="secondary" className="ml-auto text-xs">
									{selectedRoutes.length} pages
								</Badge>
							</h2>
							<p className="text-muted-foreground text-sm">
								{legacyReadonly
									? "This legacy account keeps its existing read-only permissions. Assign a role to change access."
									: isPlatformTarget
										? "This account has deployment-managed platform access."
										: form.role === "super_administrator"
											? "Admins have full access to this company’s workspace, including team management."
											: "Choose the pages this Accountant can use. Dashboard is always included."}
							</p>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<Input
								aria-label="Find a permission"
								value={routeSearch}
								onChange={event => setRouteSearch(event.target.value)}
								placeholder="Find a page or category"
								className="bg-background h-9 min-w-0 flex-1"
							/>
							{!readOnlyAccess ? (
								<>
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={isSaving}
										onClick={() => {
											onRoutesChange()
											setForm(prev => ({
												...prev,
												allowedRoutes: ACCOUNTANT_APP_ROUTE_PATHS.filter(route =>
													grantableRoutes.includes(route)
												),
											}))
										}}
									>
										Select all
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										disabled={isSaving}
										onClick={() => {
											onRoutesChange()
											setForm(prev => ({ ...prev, allowedRoutes: [DASHBOARD_ROUTE] }))
										}}
									>
										Clear
									</Button>
								</>
							) : (
								<Badge variant="outline">
									{legacyReadonly ? "Existing access" : "Role preset"}
								</Badge>
							)}
						</div>
						<div className="space-y-3">
							{visibleRouteGroups.map(([category, routes]) => (
								<div key={category} className="bg-background rounded-lg border p-3">
									<div className="mb-3 flex items-center justify-between gap-2 text-xs font-semibold">
										{category}
										<span className="text-muted-foreground font-normal">
											{routes.filter(route => selectedRoutes.includes(route.path)).length}/
											{routes.length}
										</span>
									</div>
									<div className="grid gap-2 sm:grid-cols-2">
										{routes.map(route => (
											<label
												key={route.path}
												className={`flex min-w-0 items-start gap-2 rounded-md px-2 py-2 text-sm ${readOnlyAccess ? "" : "hover:bg-muted/50"}`}
											>
												<Checkbox
													aria-label={`${route.label} (${route.path})`}
													checked={selectedRoutes.includes(route.path)}
													disabled={isSaving || readOnlyAccess || route.path === DASHBOARD_ROUTE}
													onCheckedChange={checked => toggleRoute(route.path, checked === true)}
												/>
												<span>
													<span className="block leading-none font-medium">{route.label}</span>
													{route.path === DASHBOARD_ROUTE ? (
														<span className="text-muted-foreground text-[10px]">
															Always included
														</span>
													) : null}
												</span>
											</label>
										))}
									</div>
								</div>
							))}
							{visibleRouteGroups.length === 0 ? (
								<p className="text-muted-foreground py-6 text-center text-sm">
									No pages match this search.
								</p>
							) : null}
						</div>
					</section>
				</form>

				<DialogFooter className="shrink-0 px-4 py-4 sm:px-5">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isSaving}
					>
						Cancel
					</Button>
					<Button type="submit" form="user-account-form" disabled={isSaving}>
						{isSaving ? "Saving..." : mode === "create" ? "Create Account" : "Save Changes"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
