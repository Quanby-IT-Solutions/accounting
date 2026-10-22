"use client"

import { useMemo, useState, type Dispatch, type SetStateAction } from "react"
import { toast } from "sonner"

import {
	APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	USER_MANAGEMENT_ROUTE,
	VISITABLE_APP_ROUTES,
	type AppRoutePath,
} from "@repo/contracts"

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
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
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
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import {
	useCreateUserMutation,
	useDeleteUserMutation,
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
type UserType = NonNullable<V1Inputs["users"]["create"]["userType"]>

type UserFormState = {
	email: string
	password: string
	name: string
	fullname: string
	username: string
	position: string
	userType: UserType
	role: UserRole
	isActive: boolean
	allowedRoutes: AppRoutePath[]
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
	position: getAppRoleDefaultPosition("super_administrator"),
	userType: "SuperAdmin",
	role: "super_administrator",
	isActive: true,
	allowedRoutes: [DASHBOARD_ROUTE],
}

function resetFormState(): UserFormState {
	return {
		...DEFAULT_FORM,
		allowedRoutes: [...DEFAULT_FORM.allowedRoutes],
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

function getPasswordPolicyErrors(password: string) {
	const violations: string[] = []

	if (password.length < 8) violations.push("Password must be at least 8 characters long")

	return violations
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
		userType: user.userType ?? "SuperAdmin",
		role: user.role,
		isActive: !user.isSuspended,
		allowedRoutes,
	}
}

export default function UserManagementPage() {
	const usersQuery = useUsersQuery()
	const createMutation = useCreateUserMutation()
	const updateMutation = useUpdateUserMutation()
	const deleteMutation = useDeleteUserMutation()

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")
	const [dialogMode, setDialogMode] = useState<"create" | "edit" | null>(null)
	const [editingUserId, setEditingUserId] = useState("")
	const [form, setForm] = useState<UserFormState>(resetFormState())
	const [deleteTarget, setDeleteTarget] = useState<UserRecord | null>(null)

	const users = usersQuery.data ?? []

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
			return matchesStatus && (needle.length === 0 || haystack.includes(needle))
		})
	}, [search, statusFilter, users])
	const userPagination = useRecordPagination(
		filteredUsers,
		`${search}|${statusFilter}|${users.length}`
	)

	const metrics = useMemo(
		() => ({
			total: users.length,
			active: users.filter(user => !user.isSuspended).length,
			inactive: users.filter(user => user.isSuspended).length,
			limited: users.filter(user => user.allowedRoutes.length < APP_ROUTE_PATHS.length).length,
		}),
		[users]
	)

	function openCreateDialog() {
		setForm(resetFormState())
		setEditingUserId("")
		setDialogMode("create")
	}

	function openEditDialog(user: UserRecord) {
		setForm(buildFormFromUser(user))
		setEditingUserId(user.id)
		setDialogMode("edit")
	}

	async function handleSave() {
		const allowedRoutes = normalizeAllowedRoutes(form.allowedRoutes)
		const restrictedRedirectPath = DASHBOARD_ROUTE

		if (!form.email.trim() || !form.name.trim()) {
			toast.error("Name and email are required.")
			return
		}

		try {
			if (dialogMode === "create") {
				if (!form.password.trim()) {
					toast.error("Temporary password is required.")
					return
				}
				const passwordErrors = getPasswordPolicyErrors(form.password)
				if (passwordErrors.length > 0) {
					toast.error(passwordErrors.join("; "))
					return
				}
				await createMutation.mutateAsync({
					email: form.email.trim(),
					password: form.password,
					name: form.name.trim(),
					fullname: form.fullname.trim() || undefined,
					username: form.username.trim() || undefined,
					position: form.position.trim() || undefined,
					userType: form.userType,
					role: form.role,
					allowedRoutes,
					restrictedRedirectPath,
				})
				toast.success("User account created.")
			} else {
				await updateMutation.mutateAsync({
					id: editingUserId,
					email: form.email.trim(),
					name: form.name.trim(),
					fullname: form.fullname.trim() || undefined,
					username: form.username.trim() || undefined,
					position: form.position.trim() || undefined,
					userType: form.userType,
					role: form.role,
					isSuspended: !form.isActive,
					allowedRoutes,
					restrictedRedirectPath,
				})
				toast.success("User account updated.")
			}
			setDialogMode(null)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to save user account."))
		}
	}

	async function handleDelete() {
		if (!deleteTarget) return
		try {
			await deleteMutation.mutateAsync({ id: deleteTarget.id })
			toast.success("User account deleted.")
			setDeleteTarget(null)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete user account."))
		}
	}

	return (
		<main className="space-y-6 p-4 md:p-6">
			<div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
				<div>
					<p className="text-muted-foreground text-sm">Setup</p>
					<h1 className="text-2xl font-semibold">User Management</h1>
					<p className="text-muted-foreground mt-1 max-w-2xl text-sm">
						Create accounts, manage status, and control exactly which workspace pages each user can
						visit.
					</p>
				</div>
				<Button onClick={openCreateDialog}>Create Account</Button>
			</div>

			<div className="grid gap-3 md:grid-cols-4">
				<MetricCard label="Users" value={metrics.total} />
				<MetricCard label="Active" value={metrics.active} />
				<MetricCard label="Inactive" value={metrics.inactive} />
				<MetricCard label="Limited Access" value={metrics.limited} />
			</div>

			<Card>
				<CardHeader className="gap-4 md:flex-row md:items-end md:justify-between">
					<CardTitle>User Accounts</CardTitle>
					<div className="grid gap-3 md:grid-cols-[260px_160px]">
						<Input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search users"
						/>
						<Select
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as typeof statusFilter)}
						>
							<SelectTrigger className="h-9 w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">All statuses</SelectItem>
								<SelectItem value="active">Active</SelectItem>
								<SelectItem value="inactive">Inactive</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</CardHeader>
				<CardContent className="space-y-5">
					<div className="overflow-x-auto rounded-lg border">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>User</TableHead>
									<TableHead>Role</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Allowed Pages</TableHead>
									<TableHead>Last Login</TableHead>
									<TableHead className="text-right">Actions</TableHead>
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
											No user accounts match the current filters.
										</TableCell>
									</TableRow>
								) : (
									userPagination.pageItems.map(user => (
										<TableRow key={user.id}>
											<TableCell>
												<div className="font-medium">{user.fullname || user.name}</div>
												<div className="text-muted-foreground text-xs">{user.email}</div>
											</TableCell>
											<TableCell>
												<div>{getAppRoleLabel(user.role)}</div>
												<div className="text-muted-foreground text-xs">
													{user.position || getAppRoleDefaultPosition(user.role)}
												</div>
											</TableCell>
											<TableCell>
												<Badge variant={user.isSuspended ? "outline" : "default"}>
													{user.isSuspended ? "Inactive" : "Active"}
												</Badge>
											</TableCell>
											<TableCell>
												<div>{user.allowedRoutes.length} pages</div>
												<div className="text-muted-foreground text-xs">
													{user.allowedRoutes.includes(USER_MANAGEMENT_ROUTE)
														? "Can manage users"
														: "Limited user admin"}
												</div>
											</TableCell>
											<TableCell>{formatDateTime(user.lastLoginAt)}</TableCell>
											<TableCell>
												<div className="flex justify-end gap-2">
													<Button variant="outline" size="sm" onClick={() => openEditDialog(user)}>
														Edit
													</Button>
													<Button
														variant="destructive"
														size="sm"
														onClick={() => setDeleteTarget(user)}
													>
														Delete
													</Button>
												</div>
											</TableCell>
										</TableRow>
									))
								)}
							</TableBody>
						</Table>
					</div>
					<RecordPagination {...userPagination} itemLabel="users" />
				</CardContent>
			</Card>

			<UserDialog
				mode={dialogMode}
				form={form}
				setForm={setForm}
				onOpenChange={open => {
					if (!open) setDialogMode(null)
				}}
				onSave={handleSave}
				isSaving={createMutation.isPending || updateMutation.isPending}
			/>

			<AlertDialog
				open={Boolean(deleteTarget)}
				onOpenChange={open => !open && setDeleteTarget(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete user account?</AlertDialogTitle>
						<AlertDialogDescription>
							This removes {deleteTarget?.email ?? "this account"} and its saved page access. This
							action cannot be undone.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => void handleDelete()}
							disabled={deleteMutation.isPending}
						>
							{deleteMutation.isPending ? "Deleting..." : "Delete"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</main>
	)
}

function MetricCard({ label, value }: { label: string; value: number }) {
	return (
		<Card>
			<CardContent className="p-4">
				<div className="text-muted-foreground text-sm">{label}</div>
				<div className="mt-2 text-2xl font-semibold">{value}</div>
			</CardContent>
		</Card>
	)
}

function UserDialog({
	mode,
	form,
	setForm,
	onOpenChange,
	onSave,
	isSaving,
}: {
	mode: "create" | "edit" | null
	form: UserFormState
	setForm: Dispatch<SetStateAction<UserFormState>>
	onOpenChange: (open: boolean) => void
	onSave: () => void
	isSaving: boolean
}) {
	const open = Boolean(mode)

	function setValue<K extends keyof UserFormState>(key: K, value: UserFormState[K]) {
		setForm(prev => ({ ...prev, [key]: value }))
	}

	function toggleRoute(routePath: AppRoutePath, checked: boolean) {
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

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
				<DialogHeader className="shrink-0 border-b px-4 py-4 pr-10 sm:px-5 sm:pr-12">
					<DialogTitle>{mode === "create" ? "Create Account" : "Edit Account"}</DialogTitle>
					<DialogDescription>
						Set identity, account status, and the workspace pages this user can access.
					</DialogDescription>
				</DialogHeader>

				<div className="grid min-h-0 min-w-0 flex-1 gap-6 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 sm:py-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
					<section className="space-y-4">
						<div className="grid gap-3">
							<Input
								value={form.email}
								onChange={event => setValue("email", event.target.value)}
								placeholder="Email address"
							/>
							<Input
								value={form.name}
								onChange={event => setValue("name", event.target.value)}
								placeholder="Display name"
							/>
							<Input
								value={form.fullname}
								onChange={event => setValue("fullname", event.target.value)}
								placeholder="Full name"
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
							{mode === "create" ? (
								<Input
									type="password"
									value={form.password}
									onChange={event => setValue("password", event.target.value)}
									placeholder="Temporary password"
								/>
							) : null}
						</div>

						<div className="grid gap-3 rounded-lg border p-3">
							<label className="grid gap-1 text-sm">
								<span className="font-medium">Role</span>
								<Select
									value={form.role}
									onValueChange={value => {
										const nextRole = value as UserRole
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
								>
									<SelectTrigger className="h-10 w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent align="start" alignItemWithTrigger={false}>
										{APP_ROLE_OPTIONS.map(role => (
											<SelectItem key={role.value} value={role.value}>
												{role.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</label>
							<label className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
								<span>
									<span className="block font-medium">Account active</span>
									<span className="text-muted-foreground text-xs">
										Inactive accounts cannot sign in.
									</span>
								</span>
								<Switch
									checked={form.isActive}
									onCheckedChange={checked => setValue("isActive", checked)}
								/>
							</label>
						</div>
					</section>

					<section className="space-y-3">
						<div>
							<h2 className="font-medium">Page Access</h2>
							<p className="text-muted-foreground text-sm">
								Dashboard is always allowed. Checked pages appear in navigation and can be opened
								directly.
							</p>
						</div>
						<div className="space-y-3">
							{Object.entries(routeGroups).map(([category, routes]) => (
								<div key={category} className="rounded-lg border p-3">
									<div className="mb-3 text-sm font-medium">{category}</div>
									<div className="grid gap-2 sm:grid-cols-2">
										{routes.map(route => (
											<label
												key={route.path}
												className="hover:bg-muted/50 flex items-start gap-2 rounded-md px-2 py-1.5 text-sm"
											>
												<Checkbox
													checked={form.allowedRoutes.includes(route.path)}
													disabled={route.path === DASHBOARD_ROUTE}
													onCheckedChange={checked => toggleRoute(route.path, checked === true)}
												/>
												<span>
													<span className="block leading-none font-medium">{route.label}</span>
													<span className="text-muted-foreground text-xs">{route.path}</span>
												</span>
											</label>
										))}
									</div>
								</div>
							))}
						</div>
					</section>
				</div>

				<DialogFooter className="shrink-0 px-4 py-4 sm:px-5">
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button onClick={onSave} disabled={isSaving}>
						{isSaving ? "Saving..." : "Save Account"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
