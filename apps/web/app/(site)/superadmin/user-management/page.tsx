"use client"

import { useMemo, useState, type Dispatch, type SetStateAction } from "react"
import { CheckmarkCircle02Icon, NoteIcon, TaskDone01Icon, UserIcon, UserListIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { APP_ROLE_OPTIONS, getAppRoleDefaultPosition, getAppRoleLabel } from "@/core/lib/app-access"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import {
	useCreateUserMutation,
	useDeleteUserMutation,
	useUpdateUserMutation,
	useUsersQuery,
} from "@/features/users/api/users.hooks"
import type { V1Inputs } from "@/services/orpc/contract-types"

type Role = V1Inputs["users"]["create"]["role"]
type UserType = "SuperAdmin" | "Admin" | "User" | "Head"

type UserFormState = {
	email: string
	password: string
	name: string
	fullname: string
	username: string
	position: string
	userType: UserType
	role: Role
}

const DEFAULT_FORM: UserFormState = {
	email: "",
	password: "",
	name: "",
	fullname: "",
	username: "",
	position: getAppRoleDefaultPosition("department_user"),
	userType: "User",
	role: "department_user",
}

export default function Page() {
	const [search, setSearch] = useState("")
	const [roleFilter, setRoleFilter] = useState<Role | "">("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Active" | "Inactive">("All")
	const [page, setPage] = useState(1)
	const [perPage, setPerPage] = useState(10)
	const [createOpen, setCreateOpen] = useState(false)
	const [editOpen, setEditOpen] = useState(false)
	const [editId, setEditId] = useState<string>("")
	const [form, setForm] = useState<UserFormState>(DEFAULT_FORM)

	const usersQuery = useUsersQuery(roleFilter || undefined)
	const createMutation = useCreateUserMutation()
	const updateMutation = useUpdateUserMutation()
	const deleteMutation = useDeleteUserMutation()

	const users = usersQuery.data ?? []

	const filteredUsers = useMemo(() => {
		const keyword = search.trim().toLowerCase()
		return users.filter(user => {
			const matchedStatus =
				statusFilter === "All" ||
				(statusFilter === "Active" ? !user.isSuspended : user.isSuspended)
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
			const matchedSearch = keyword.length === 0 || values.some(value => value.toLowerCase().includes(keyword))
			return matchedStatus && matchedSearch
		})
	}, [users, search, statusFilter])

	const stats = useMemo(
		() => ({
			total: users.length,
			active: users.filter(user => !user.isSuspended).length,
			inactive: users.filter(user => user.isSuspended).length,
			systemAdmin: users.filter(user => user.role === "system_admin").length,
			financeTeam: users.filter(user =>
				user.role === "budget_officer" ||
				user.role === "accounting_officer" ||
				user.role === "treasury_collections_officer" ||
				user.role === "internal_auditor",
			).length,
		}),
		[users],
	)

	const total = filteredUsers.length
	const totalPages = Math.max(1, Math.ceil(total / perPage))
	const safePage = Math.min(page, totalPages)
	const pageUsers = filteredUsers.slice((safePage - 1) * perPage, safePage * perPage)

	function resetForm() {
		setForm(DEFAULT_FORM)
	}

	function openCreate() {
		resetForm()
		setCreateOpen(true)
	}

	function openEdit(user: (typeof users)[number]) {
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
			resetForm()
		} catch {
			toast.error("Failed to create user.")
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
			})
			toast.success("User updated.")
			setEditOpen(false)
		} catch {
			toast.error("Failed to update user.")
		}
	}

	async function onDelete(id: string) {
		try {
			await deleteMutation.mutateAsync({ id })
			toast.success("User deleted.")
		} catch {
			toast.error("Failed to delete user.")
		}
	}

	if (usersQuery.isLoading) {
		return (
			<PsmsModulePage title="User Management" description="Manage users, roles, and account access.">
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="User Management"
			description="Manage users, roles, and account access."
			headerChildren={
				<Dialog open={createOpen} onOpenChange={setCreateOpen}>
					<DialogTrigger render={<Button type="button" onClick={openCreate} />}>Create User</DialogTrigger>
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
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-5">
					<ModuleMetricCard
						label="Total Users"
						value={stats.total}
						icon={<HugeiconsIcon icon={UserListIcon} className="size-5" />}
						onClick={() => {
							setStatusFilter("All")
							setPage(1)
						}}
						tooltipText="Click to filter all users"
						active={statusFilter === "All"}
					/>
					<ModuleMetricCard
						label="Active"
						value={stats.active}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						onClick={() => {
							setStatusFilter("Active")
							setPage(1)
						}}
						tooltipText="Click to filter active users"
						active={statusFilter === "Active"}
					/>
					<ModuleMetricCard
						label="Inactive"
						value={stats.inactive}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						onClick={() => {
							setStatusFilter("Inactive")
							setPage(1)
						}}
						tooltipText="Click to filter inactive users"
						active={statusFilter === "Inactive"}
					/>
					<ModuleMetricCard
						label="System Admin"
						value={stats.systemAdmin}
						icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
						onClick={() => {
							setRoleFilter("system_admin")
							setStatusFilter("All")
							setPage(1)
						}}
						tooltipText="Click to filter system administrators"
						active={roleFilter === "system_admin"}
					/>
					<ModuleMetricCard
						label="Finance Team"
						value={stats.financeTeam}
						icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
						onClick={() => {
							setRoleFilter("accounting_officer")
							setStatusFilter("All")
							setPage(1)
						}}
						tooltipText="Click to filter accounting officers"
						active={roleFilter === "accounting_officer"}
					/>
				</div>
				<div className="rounded-xl border p-4">
					<div className="mb-4">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as "All" | "Active" | "Inactive")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: stats.total },
								{ value: "Active", label: "Active", count: stats.active },
								{ value: "Inactive", label: "Inactive", count: stats.inactive },
							]}
						/>
					</div>
					<div className="mb-4 grid gap-3 md:grid-cols-3">
						<Input
							value={search}
							onChange={event => {
							setSearch(event.target.value)
							setPage(1)
						}}
						placeholder="Search name, email, username, role"
					/>
					<select
						value={roleFilter}
						onChange={event => {
							setRoleFilter(event.target.value as Role | "")
							setPage(1)
						}}
						className="h-9 rounded-lg border bg-background px-3 text-sm"
					>
						<option value="">All Roles</option>
						{APP_ROLE_OPTIONS.map(role => (
							<option key={role.value} value={role.value}>
								{role.label}
							</option>
						))}
					</select>
					<select
						value={String(perPage)}
						onChange={event => {
							setPerPage(Number(event.target.value))
							setPage(1)
						}}
						className="h-9 rounded-lg border bg-background px-3 text-sm"
					>
						<option value="10">10 per page</option>
						<option value="20">20 per page</option>
							<option value="50">50 per page</option>
						</select>
					</div>

				<div
					key={`${statusFilter}-${roleFilter}-${search}-${page}`}
					className="overflow-x-auto rounded-lg border animate-in fade-in-0 slide-in-from-bottom-1 duration-200"
				>
					<table className="min-w-full border-collapse">
						<thead>
							<tr className="border-b bg-muted/40 text-left text-sm">
								<th className="px-4 py-3">Full Name</th>
								<th className="px-4 py-3">Email</th>
								<th className="px-4 py-3">Username</th>
								<th className="px-4 py-3">Role</th>
								<th className="px-4 py-3">Position</th>
								<th className="px-4 py-3">User Type</th>
								<th className="px-4 py-3">Status</th>
								<th className="px-4 py-3 text-center">Actions</th>
							</tr>
						</thead>
						<tbody>
							{pageUsers.map(user => (
								<tr key={user.id} className="border-b text-sm hover:bg-muted/30">
									<td className="px-4 py-3">{user.fullname || user.name}</td>
									<td className="px-4 py-3">{user.email}</td>
									<td className="px-4 py-3">{user.username || "-"}</td>
									<td className="px-4 py-3">{getAppRoleLabel(user.role as Role)}</td>
									<td className="px-4 py-3">
										{user.position || getAppRoleDefaultPosition(user.role as Role)}
									</td>
									<td className="px-4 py-3">{user.userType || "-"}</td>
									<td className="px-4 py-3">{user.isSuspended ? "Inactive" : "Active"}</td>
									<td className="px-4 py-3 text-center">
										<DataTableRowActions
											row={user}
											onView={() => openEdit(user)}
											onEdit={() => openEdit(user)}
											onDelete={() => void onDelete(user.id)}
										/>
									</td>
								</tr>
							))}
							{pageUsers.length === 0 && (
								<tr>
									<td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
										No users found.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="mt-3 flex items-center justify-between text-sm">
					<p>
						Showing {(safePage - 1) * perPage + (pageUsers.length ? 1 : 0)} to {(safePage - 1) * perPage + pageUsers.length} of {total}
					</p>
					<div className="flex items-center gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={safePage <= 1}
							onClick={() => setPage(prev => Math.max(1, prev - 1))}
						>
							Previous
						</Button>
						<span>
							Page {safePage} of {totalPages}
						</span>
						<Button
							type="button"
							variant="outline"
							disabled={safePage >= totalPages}
							onClick={() => setPage(prev => Math.min(totalPages, prev + 1))}
						>
							Next
						</Button>
					</div>
				</div>
			</div>
			</div>

			<Dialog open={editOpen} onOpenChange={setEditOpen}>
				<DialogContent className="max-w-2xl">
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2">
							<HugeiconsIcon icon={UserIcon} className="h-4 w-4" />
							Edit User
						</DialogTitle>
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
			<Input value={form.email} onChange={event => setValue("email", event.target.value)} placeholder="Email (gmail)" />
			<Input value={form.name} onChange={event => setValue("name", event.target.value)} placeholder="Display Name" />
			<Input value={form.fullname} onChange={event => setValue("fullname", event.target.value)} placeholder="Full Name" />
			<Input value={form.username} onChange={event => setValue("username", event.target.value)} placeholder="Username" />
			<Input value={form.position} onChange={event => setValue("position", event.target.value)} placeholder="Position" />
			<select
				value={form.userType}
				onChange={event => setValue("userType", event.target.value as UserType)}
				className="h-9 rounded-lg border bg-background px-3 text-sm"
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
							prev.position.trim().length === 0 || prev.position === getAppRoleDefaultPosition(prev.role)
								? getAppRoleDefaultPosition(nextRole)
								: prev.position,
					}))
				}}
				className="h-9 rounded-lg border bg-background px-3 text-sm"
			>
				{APP_ROLE_OPTIONS.map(role => (
					<option key={role.value} value={role.value}>
						{role.label}
					</option>
				))}
			</select>
			{isCreate && (
				<Input
					type="password"
					value={form.password}
					onChange={event => setValue("password", event.target.value)}
					placeholder="Password"
				/>
			)}
		</div>
	)
}
