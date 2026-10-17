"use client"

import { useMemo, useState, type Dispatch, type SetStateAction } from "react"
import { ChartAverageIcon, File01Icon, NoteIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	useCreateDepartmentMutation,
	useDeleteDepartmentMutation,
	useDepartmentsQuery,
	useUpdateDepartmentMutation,
} from "@/features/departments/api/departments.hooks"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

type DepartmentForm = {
	id: string
	name: string
	deptCode: string
}

const DEFAULT_FORM: DepartmentForm = {
	id: "",
	name: "",
	deptCode: "",
}

export default function Page() {
	const [search, setSearch] = useState("")
	const [codeFilter, setCodeFilter] = useState<"All" | "With Code" | "Without Code">("All")
	const [page, setPage] = useState(1)
	const [perPage, setPerPage] = useState(10)
	const [createOpen, setCreateOpen] = useState(false)
	const [editOpen, setEditOpen] = useState(false)
	const [editId, setEditId] = useState("")
	const [form, setForm] = useState<DepartmentForm>(DEFAULT_FORM)

	const departmentsQuery = useDepartmentsQuery(search)
	const createMutation = useCreateDepartmentMutation()
	const updateMutation = useUpdateDepartmentMutation()
	const deleteMutation = useDeleteDepartmentMutation()

	const departments = departmentsQuery.data ?? []
	const filteredDepartments = useMemo(() => {
		if (codeFilter === "With Code")
			return departments.filter(row => (row.deptCode ?? "").trim().length > 0)
		if (codeFilter === "Without Code")
			return departments.filter(row => (row.deptCode ?? "").trim().length === 0)
		return departments
	}, [departments, codeFilter])
	const stats = useMemo(
		() => ({
			total: departments.length,
			withCode: departments.filter(row => (row.deptCode ?? "").trim().length > 0).length,
			withoutCode: departments.filter(row => (row.deptCode ?? "").trim().length === 0).length,
		}),
		[departments]
	)
	const total = filteredDepartments.length
	const totalPages = Math.max(1, Math.ceil(total / perPage))
	const safePage = Math.min(page, totalPages)
	const pageDepartments = useMemo(
		() => filteredDepartments.slice((safePage - 1) * perPage, safePage * perPage),
		[filteredDepartments, perPage, safePage]
	)

	function resetForm() {
		setForm(DEFAULT_FORM)
	}

	function openCreate() {
		resetForm()
		setCreateOpen(true)
	}

	function openEdit(row: (typeof departments)[number]) {
		setEditId(row.id)
		setForm({
			id: row.id,
			name: row.name,
			deptCode: row.deptCode ?? "",
		})
		setEditOpen(true)
	}

	async function onCreateSubmit() {
		if (!form.id || !form.name) {
			toast.error("Department ID and name are required.")
			return
		}
		try {
			await createMutation.mutateAsync({
				id: form.id,
				name: form.name,
				deptCode: form.deptCode || undefined,
			})
			toast.success("Department created.")
			setCreateOpen(false)
			resetForm()
		} catch {
			toast.error("Failed to create department.")
		}
	}

	async function onEditSubmit() {
		if (!editId || !form.name) {
			toast.error("Department name is required.")
			return
		}
		try {
			await updateMutation.mutateAsync({
				id: editId,
				name: form.name,
				deptCode: form.deptCode || null,
			})
			toast.success("Department updated.")
			setEditOpen(false)
		} catch {
			toast.error("Failed to update department.")
		}
	}

	async function onDelete(id: string) {
		try {
			await deleteMutation.mutateAsync({ id })
			toast.success("Department deleted.")
		} catch {
			toast.error("Failed to delete department.")
		}
	}

	if (departmentsQuery.isLoading) {
		return (
			<PsmsModulePage
				title="Departments"
				description="Manage departments and organizational units."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Departments"
			description="Manage departments and organizational units."
			headerChildren={
				<Dialog open={createOpen} onOpenChange={setCreateOpen}>
					<DialogTrigger render={<Button type="button" onClick={openCreate} />}>
						Create Department
					</DialogTrigger>
					<DialogContent className="max-w-xl">
						<DialogHeader>
							<DialogTitle>Create Department</DialogTitle>
						</DialogHeader>
						<DepartmentFormFields form={form} setForm={setForm} isCreate />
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
				<div className="grid gap-3 md:grid-cols-3">
					<ModuleMetricCard
						label="Total Departments"
						value={stats.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
						onClick={() => {
							setCodeFilter("All")
							setPage(1)
						}}
						tooltipText="Click to filter all departments"
						active={codeFilter === "All"}
					/>
					<ModuleMetricCard
						label="With Code"
						value={stats.withCode}
						icon={<HugeiconsIcon icon={ChartAverageIcon} className="size-5" />}
						onClick={() => {
							setCodeFilter("With Code")
							setPage(1)
						}}
						tooltipText="Click to filter departments with code"
						active={codeFilter === "With Code"}
					/>
					<ModuleMetricCard
						label="Without Code"
						value={stats.withoutCode}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						onClick={() => {
							setCodeFilter("Without Code")
							setPage(1)
						}}
						tooltipText="Click to filter departments without code"
						active={codeFilter === "Without Code"}
					/>
				</div>
				<div className="rounded-xl border p-4">
					<div className="mb-4 grid gap-3 md:grid-cols-2">
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search department id, name, code"
						/>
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
					</div>

					<RecordTableViewport
						key={`${codeFilter}-${search}-${page}`}
						className="animate-in fade-in-0 slide-in-from-bottom-1 rounded-lg border duration-200"
					>
						<table className="min-w-full border-collapse">
							<thead>
								<tr className="bg-muted/40 border-b text-left text-sm">
									<th className="px-4 py-3">Department Name</th>
									<th className="px-4 py-3">ID</th>
									<th className="px-4 py-3">Code</th>
									<th className="px-4 py-3 text-center">Actions</th>
								</tr>
							</thead>
							<tbody>
								{pageDepartments.map(row => (
									<tr key={row.id} className="hover:bg-muted/30 border-b text-sm">
										<td className="px-4 py-3">{row.name}</td>
										<td className="px-4 py-3">{row.id}</td>
										<td className="px-4 py-3">{row.deptCode ?? "-"}</td>
										<td className="px-4 py-3 text-center">
											<DataTableRowActions
												row={row}
												onView={() => openEdit(row)}
												onEdit={() => openEdit(row)}
												onDelete={() => void onDelete(row.id)}
											/>
										</td>
									</tr>
								))}
								{pageDepartments.length === 0 && (
									<tr>
										<td colSpan={4} className="text-muted-foreground px-4 py-8 text-center text-sm">
											No departments found.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</RecordTableViewport>

					<div className="mt-3 flex items-center justify-between text-sm">
						<p>
							Showing {(safePage - 1) * perPage + (pageDepartments.length ? 1 : 0)} to{" "}
							{(safePage - 1) * perPage + pageDepartments.length} of {total}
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
				<DialogContent className="max-w-xl">
					<DialogHeader>
						<DialogTitle>Edit Department</DialogTitle>
					</DialogHeader>
					<DepartmentFormFields form={form} setForm={setForm} />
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

function DepartmentFormFields({
	form,
	setForm,
	isCreate = false,
}: {
	form: DepartmentForm
	setForm: Dispatch<SetStateAction<DepartmentForm>>
	isCreate?: boolean
}) {
	function setValue<K extends keyof DepartmentForm>(key: K, value: DepartmentForm[K]) {
		setForm(prev => ({ ...prev, [key]: value }))
	}

	return (
		<div className="grid gap-3">
			<Input
				value={form.id}
				onChange={event => setValue("id", event.target.value)}
				placeholder="Department ID"
				disabled={!isCreate}
			/>
			<Input
				value={form.name}
				onChange={event => setValue("name", event.target.value)}
				placeholder="Department Name"
			/>
			<Input
				value={form.deptCode}
				onChange={event => setValue("deptCode", event.target.value)}
				placeholder="Department Code (optional)"
			/>
		</div>
	)
}
