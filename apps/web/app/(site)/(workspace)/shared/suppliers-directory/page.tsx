"use client"

import { useMemo, useState } from "react"
import {
	Add01Icon,
	Building03Icon,
	Delete02Icon,
	Edit02Icon,
	Mail01Icon,
	SearchIcon,
	SmartPhone01Icon,
	UserAccountIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DirectorySummaryCard } from "@/core/components/directory-summary-card"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	useCreateSupplierMutation,
	useDeleteSupplierMutation,
	useSuppliersQuery,
	useUpdateSupplierMutation,
} from "@/features/gam/suppliers/api/use-suppliers"
import { TableSkeletonRows } from "@/app/(site)/(workspace)/accounting/components/table-skeleton-rows"

// ─── Types ───────────────────────────────────────────────────────────────────

type SupplierStatus = "Active" | "Inactive" | "Blacklisted"

type SupplierFormData = {
	name: string
	tin: string
	philgepsNo: string
	address: string
	contactPerson: string
	contactNo: string
	email: string
	category: string
	status: SupplierStatus
	notes: string
}

const EMPTY_FORM: SupplierFormData = {
	name: "",
	tin: "",
	philgepsNo: "",
	address: "",
	contactPerson: "",
	contactNo: "",
	email: "",
	category: "",
	status: "Active",
	notes: "",
}

const SUPPLIER_CATEGORIES = [
	"Office Supplies",
	"Information Technology",
	"Equipment & Machinery",
	"Medical & Dental",
	"Construction & Maintenance",
	"Food & Catering",
	"Printing & Publishing",
	"Transportation",
	"Security Services",
	"Janitorial Services",
	"Other",
]

const STATUS_COLORS: Record<SupplierStatus, string> = {
	Active: "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300",
	Inactive: "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300",
	Blacklisted: "bg-red-100 dark:bg-red-950/40 text-red-800 dark:text-red-300",
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function Page() {
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"All" | SupplierStatus>("All")
	const [categoryFilter, setCategoryFilter] = useState("All")
	const [page, setPage] = useState(1)
	const PAGE_SIZE = 15

	// Modal states
	const [formOpen, setFormOpen] = useState(false)
	const [deleteOpen, setDeleteOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [deletingId, setDeletingId] = useState<number | null>(null)
	const [form, setForm] = useState<SupplierFormData>(EMPTY_FORM)
	const [formError, setFormError] = useState("")

	const { data: suppliers = [], isLoading, isError, error, refetch } = useSuppliersQuery()
	const createMutation = useCreateSupplierMutation()
	const updateMutation = useUpdateSupplierMutation()
	const deleteMutation = useDeleteSupplierMutation()

	// ─── Derived data ──────────────────────────────────────────────────────────

	const categories = useMemo(() => {
		const cats = new Set(suppliers.map(s => s.category).filter(Boolean) as string[])
		return ["All", ...Array.from(cats).sort()]
	}, [suppliers])

	const filtered = useMemo(() => {
		let rows = suppliers
		if (search.trim()) {
			const q = search.toLowerCase()
			rows = rows.filter(
				s =>
					s.name.toLowerCase().includes(q) ||
					(s.tin ?? "").toLowerCase().includes(q) ||
					(s.philgepsNo ?? "").toLowerCase().includes(q) ||
					(s.contactPerson ?? "").toLowerCase().includes(q) ||
					(s.email ?? "").toLowerCase().includes(q) ||
					(s.address ?? "").toLowerCase().includes(q)
			)
		}
		if (statusFilter !== "All") rows = rows.filter(s => s.status === statusFilter)
		if (categoryFilter !== "All") rows = rows.filter(s => s.category === categoryFilter)
		return rows
	}, [suppliers, search, statusFilter, categoryFilter])

	const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
	const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

	const counts = useMemo(
		() => ({
			total: suppliers.length,
			active: suppliers.filter(s => s.status === "Active").length,
			inactive: suppliers.filter(s => s.status === "Inactive").length,
			blacklisted: suppliers.filter(s => s.status === "Blacklisted").length,
		}),
		[suppliers]
	)

	// ─── Handlers ─────────────────────────────────────────────────────────────

	function openCreate() {
		setEditingId(null)
		setForm(EMPTY_FORM)
		setFormError("")
		setFormOpen(true)
	}

	function openEdit(supplier: (typeof suppliers)[number]) {
		setEditingId(supplier.id)
		setForm({
			name: supplier.name,
			tin: supplier.tin ?? "",
			philgepsNo: supplier.philgepsNo ?? "",
			address: supplier.address ?? "",
			contactPerson: supplier.contactPerson ?? "",
			contactNo: supplier.contactNo ?? "",
			email: supplier.email ?? "",
			category: supplier.category ?? "",
			status: (supplier.status as SupplierStatus) ?? "Active",
			notes: supplier.notes ?? "",
		})
		setFormError("")
		setFormOpen(true)
	}

	function openDelete(id: number) {
		setDeletingId(id)
		setDeleteOpen(true)
	}

	function setField<K extends keyof SupplierFormData>(key: K, value: SupplierFormData[K]) {
		setForm(prev => ({ ...prev, [key]: value }))
	}

	async function handleSubmit() {
		if (!form.name.trim()) {
			setFormError("Supplier name is required.")
			return
		}
		setFormError("")
		const payload = {
			name: form.name.trim(),
			tin: form.tin.trim(),
			philgepsNo: form.philgepsNo.trim(),
			address: form.address.trim(),
			contactPerson: form.contactPerson.trim(),
			contactNo: form.contactNo.trim(),
			email: form.email.trim(),
			category: form.category.trim(),
			status: form.status,
			notes: form.notes.trim(),
		}
		try {
			if (editingId !== null) {
				await updateMutation.mutateAsync({ id: editingId, ...payload })
			} else {
				await createMutation.mutateAsync(payload)
			}
			setFormOpen(false)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Unable to save this supplier.")
		}
	}

	async function handleDelete() {
		if (deletingId === null) return
		await deleteMutation.mutateAsync({ id: deletingId })
		setDeleteOpen(false)
	}

	const isSaving = createMutation.isPending || updateMutation.isPending

	// ─── Render ───────────────────────────────────────────────────────────────

	return (
		<PsmsModulePage
			title="Suppliers Directory"
			description="Manage your list of accredited suppliers, vendors, and service providers."
			headerChildren={
				<Button onClick={openCreate} size="sm" className="gap-1.5">
					<HugeiconsIcon icon={Add01Icon} className="size-4" />
					Add Supplier
				</Button>
			}
		>
			<div className="space-y-4">
				{/* ── Metric cards ─────────────────────────────────────────────── */}
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
					{(
						[
							{
								label: "Total Suppliers",
								value: counts.total,
								color: "text-slate-700 dark:text-slate-300",
							},
							{
								label: "Active",
								value: counts.active,
								color: "text-emerald-600 dark:text-emerald-400",
							},
							{
								label: "Inactive",
								value: counts.inactive,
								color: "text-slate-500 dark:text-slate-400",
							},
							{
								label: "Blacklisted",
								value: counts.blacklisted,
								color: "text-red-600 dark:text-red-400",
							},
						] as const
					).map(card => (
						<DirectorySummaryCard
							key={card.label}
							label={card.label}
							value={card.value}
							valueClassName={card.color}
						/>
					))}
				</div>

				{/* ── Filters ──────────────────────────────────────────────────── */}
				<div className="flex flex-wrap items-center gap-2">
					<div className="relative min-w-52 flex-1">
						<HugeiconsIcon
							icon={SearchIcon}
							className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400"
						/>
						<Input
							className="pl-8"
							placeholder="Search name, TIN, PhilGEPS, email…"
							value={search}
							onChange={e => {
								setSearch(e.target.value)
								setPage(1)
							}}
						/>
					</div>

					{/* Status filter */}
					<div className="bg-background flex gap-1 rounded-lg border p-1">
						{(["All", "Active", "Inactive", "Blacklisted"] as const).map(s => (
							<button
								key={s}
								onClick={() => {
									setStatusFilter(s)
									setPage(1)
								}}
								className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
									statusFilter === s
										? "bg-primary text-white"
										: "dark:hover:bg-muted/65 text-slate-500 hover:bg-slate-100 dark:text-slate-400"
								}`}
							>
								{s}
							</button>
						))}
					</div>

					{/* Category filter */}
					<select
						className="focus:ring-primary/20 bg-background h-8 rounded-lg border px-2.5 text-sm text-slate-700 outline-none focus:ring-2 dark:text-slate-300"
						value={categoryFilter}
						onChange={e => {
							setCategoryFilter(e.target.value)
							setPage(1)
						}}
					>
						{categories.map(c => (
							<option key={c} value={c}>
								{c}
							</option>
						))}
					</select>
				</div>

				{/* ── Table ────────────────────────────────────────────────────── */}
				<div className="bg-background overflow-hidden rounded-lg border shadow-xs">
					{isLoading ? (
						<div role="status" aria-label="Loading suppliers">
							<RecordTableViewport>
								<table className="min-w-full text-sm" aria-hidden="true">
									<thead className="dark:bg-muted/35 border-b bg-gray-50">
										<tr>
											{[
												"Supplier",
												"TIN / PhilGEPS",
												"Contact",
												"Category",
												"Status",
												"Actions",
											].map(label => (
												<th
													key={label}
													className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
												>
													{label}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										<TableSkeletonRows columnCount={6} />
									</tbody>
								</table>
							</RecordTableViewport>
						</div>
					) : isError ? (
						<div className="flex flex-col items-center justify-center gap-3 py-20 text-center text-slate-500 dark:text-slate-400">
							<HugeiconsIcon icon={Building03Icon} className="size-10 opacity-30" />
							<p className="text-sm font-medium">Unable to load suppliers.</p>
							<p className="max-w-md text-xs text-slate-400">
								{error instanceof Error ? error.message : "Please try again."}
							</p>
							<Button variant="outline" size="sm" onClick={() => void refetch()}>
								Retry
							</Button>
						</div>
					) : filtered.length === 0 ? (
						<div className="flex flex-col items-center justify-center gap-2 py-20 text-slate-400">
							<HugeiconsIcon icon={Building03Icon} className="size-10 opacity-30" />
							<p className="text-sm">No suppliers found.</p>
							{search && (
								<button
									onClick={() => setSearch("")}
									className="text-primary text-xs hover:underline"
								>
									Clear search
								</button>
							)}
						</div>
					) : (
						<>
							<RecordTableViewport className="">
								<table className="min-w-full text-sm">
									<thead className="dark:bg-muted/35 border-b bg-gray-50">
										<tr>
											<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
												Supplier
											</th>
											<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
												TIN / PhilGEPS
											</th>
											<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
												Contact
											</th>
											<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
												Category
											</th>
											<th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
												Status
											</th>
											<th className="px-4 py-3 text-center text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
												Actions
											</th>
										</tr>
									</thead>
									<tbody className="dark:divide-border divide-y divide-gray-100">
										{paginated.map(s => (
											<tr key={s.id} className="hover:bg-muted/60 transition-colors">
												<td className="px-4 py-3">
													<p className="dark:text-foreground font-medium text-slate-800">
														{s.name}
													</p>
													{s.address && (
														<p className="mt-0.5 line-clamp-1 text-xs text-slate-400">
															{s.address}
														</p>
													)}
												</td>
												<td className="px-4 py-3">
													{s.tin && (
														<p className="text-xs text-slate-600 dark:text-slate-300">
															<span className="font-medium text-slate-400">TIN</span> {s.tin}
														</p>
													)}
													{s.philgepsNo && (
														<p className="text-xs text-slate-600 dark:text-slate-300">
															<span className="font-medium text-slate-400">PhilGEPS</span>{" "}
															{s.philgepsNo}
														</p>
													)}
													{!s.tin && !s.philgepsNo && (
														<span className="text-xs text-slate-300 italic">—</span>
													)}
												</td>
												<td className="px-4 py-3">
													{s.contactPerson && (
														<p className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
															<HugeiconsIcon
																icon={UserAccountIcon}
																className="size-3 shrink-0 text-slate-400"
															/>
															{s.contactPerson}
														</p>
													)}
													{s.contactNo && (
														<p className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
															<HugeiconsIcon
																icon={SmartPhone01Icon}
																className="size-3 shrink-0 text-slate-400"
															/>
															{s.contactNo}
														</p>
													)}
													{s.email && (
														<p className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
															<HugeiconsIcon
																icon={Mail01Icon}
																className="size-3 shrink-0 text-slate-400"
															/>
															{s.email}
														</p>
													)}
													{!s.contactPerson && !s.contactNo && !s.email && (
														<span className="text-xs text-slate-300 italic">—</span>
													)}
												</td>
												<td className="px-4 py-3">
													{s.category ? (
														<span className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
															{s.category}
														</span>
													) : (
														<span className="text-xs text-slate-300 italic">—</span>
													)}
												</td>
												<td className="px-4 py-3">
													<span
														className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[s.status as SupplierStatus] ?? "dark:bg-muted/65 bg-slate-100 text-slate-600 dark:text-slate-300"}`}
													>
														{s.status}
													</span>
												</td>
												<td className="px-4 py-3">
													<div className="flex items-center justify-center gap-1">
														<button
															onClick={() => openEdit(s)}
															className="dark:hover:bg-muted/65 rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:text-slate-300"
															title="Edit"
														>
															<HugeiconsIcon icon={Edit02Icon} className="size-4" />
														</button>
														<button
															onClick={() => openDelete(s.id)}
															className="rounded p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
															title="Delete"
														>
															<HugeiconsIcon icon={Delete02Icon} className="size-4" />
														</button>
													</div>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</RecordTableViewport>

							{/* Pagination */}
							{totalPages > 1 && (
								<div className="flex items-center justify-between border-t px-4 py-2.5">
									<p className="text-xs text-slate-500 dark:text-slate-400">
										Showing{" "}
										<span className="font-medium">
											{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)}
										</span>{" "}
										of <span className="font-medium">{filtered.length}</span>
									</p>
									<div className="flex items-center gap-1">
										<button
											onClick={() => setPage(p => Math.max(1, p - 1))}
											disabled={page === 1}
											className="dark:hover:bg-muted/65 rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400"
										>
											← Prev
										</button>
										{Array.from({ length: Math.min(totalPages, 7) }, (_, i) => i + 1).map(p => (
											<button
												key={p}
												onClick={() => setPage(p)}
												className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
													p === page
														? "bg-primary text-white"
														: "dark:hover:bg-muted/65 text-slate-500 hover:bg-slate-100 dark:text-slate-400"
												}`}
											>
												{p}
											</button>
										))}
										<button
											onClick={() => setPage(p => Math.min(totalPages, p + 1))}
											disabled={page === totalPages}
											className="dark:hover:bg-muted/65 rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400"
										>
											Next →
										</button>
									</div>
								</div>
							)}
						</>
					)}
				</div>
			</div>


			{/* ── Add / Edit Modal ───────────────────────────────────────────────── */}
			<Dialog open={formOpen} onOpenChange={setFormOpen}>
				<DialogContent
					className="
						flex w-[calc(100%-1rem)] max-w-4xl
						max-h-[min(92dvh,900px)]
						flex-col gap-0 overflow-hidden
						rounded-2xl border border-border
						bg-background p-0 shadow-2xl
						sm:w-[calc(100%-2rem)]
					"
				>
					{/* HEADER */}
					<DialogHeader className="shrink-0 border-b border-border bg-muted/30 px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
						<div className="flex items-start gap-3">
							<div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:size-11">
								<span className="text-lg font-bold">S</span>
							</div>

							<div className="min-w-0 flex-1 space-y-1">
								<DialogTitle className="text-base font-semibold tracking-tight sm:text-lg">
									{editingId ? "Edit Supplier" : "Add New Supplier"}
								</DialogTitle>

								<DialogDescription className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
									{editingId
										? "Update the supplier's business, contact, and registration information."
										: "Register a new supplier by providing their business, contact, and registration information."}
								</DialogDescription>
							</div>
						</div>
					</DialogHeader>

					{/* FORM CONTENT */}
					<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
						<div className="mx-auto max-w-3xl space-y-7 sm:space-y-8">

							{/* ========================================= */}
							{/* 01 - BUSINESS INFORMATION */}
							{/* ========================================= */}
							<section className="space-y-4">
								<div className="flex items-center gap-3">
									<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
										01
									</span>

									<div className="min-w-0">
										<h3 className="text-sm font-semibold text-foreground">
											Business Information
										</h3>
										<p className="text-xs text-muted-foreground">
											Business identification and registration details
										</p>
									</div>
								</div>

								<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">

									{/* Supplier Name */}
									<div className="space-y-1.5 sm:col-span-2">
										<label className="text-sm font-medium text-foreground">
											Registered Business Name <span className="text-destructive">*</span>
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. ABC Trading Corporation"
											value={form.name}
											onChange={e => setField("name", e.target.value)}
										/>
									</div>

									{/* TIN */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											TIN
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. 123-456-789-000"
											value={form.tin}
											onChange={e => setField("tin", e.target.value)}
										/>

										<p className="text-[11px] text-muted-foreground">
											Tax Identification Number
										</p>
									</div>

									{/* PhilGEPS */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											PhilGEPS Registration No.
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. 1234567"
											value={form.philgepsNo}
											onChange={e => setField("philgepsNo", e.target.value)}
										/>
									</div>

									{/* Business Address */}
									<div className="space-y-1.5 sm:col-span-2">
										<label className="text-sm font-medium text-foreground">
											Registered Business Address
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. 123 Quezon Ave., Quezon City"
											value={form.address}
											onChange={e => setField("address", e.target.value)}
										/>
									</div>
								</div>
							</section>

							<div className="border-t border-border" />

							{/* ========================================= */}
							{/* 02 - CONTACT INFORMATION */}
							{/* ========================================= */}
							<section className="space-y-4">
								<div className="flex items-center gap-3">
									<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
										02
									</span>

									<div className="min-w-0">
										<h3 className="text-sm font-semibold text-foreground">
											Contact Information
										</h3>
										<p className="text-xs text-muted-foreground">
											Contact details for supplier communication
										</p>
									</div>
								</div>

								<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">

									{/* Contact Person */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											Contact Person
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. Juan dela Cruz"
											value={form.contactPerson}
											onChange={e => setField("contactPerson", e.target.value)}
										/>
									</div>

									{/* Contact Number */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											Contact Number
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. 09XX-XXX-XXXX"
											value={form.contactNo}
											onChange={e => setField("contactNo", e.target.value)}
										/>
									</div>

									{/* Email */}
									<div className="space-y-1.5 sm:col-span-2">
										<label className="text-sm font-medium text-foreground">
											Email Address
										</label>

										<Input
											type="email"
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. supplier@company.com"
											value={form.email}
											onChange={e => setField("email", e.target.value)}
										/>
									</div>
								</div>
							</section>

							<div className="border-t border-border" />

							{/* ========================================= */}
							{/* 03 - CLASSIFICATION & NOTES */}
							{/* ========================================= */}
							<section className="space-y-4">
								<div className="flex items-center gap-3">
									<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
										03
									</span>

									<div className="min-w-0">
										<h3 className="text-sm font-semibold text-foreground">
											Classification & Notes
										</h3>
										<p className="text-xs text-muted-foreground">
											Categorize and manage supplier records
										</p>
									</div>
								</div>

								<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">

									{/* Category */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											Supplier Category
										</label>

										<select
											className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/20"
											value={form.category}
											onChange={e => setField("category", e.target.value)}
										>
											<option value="">— Select category —</option>

											{SUPPLIER_CATEGORIES.map(c => (
												<option key={c} value={c}>
													{c}
												</option>
											))}
										</select>
									</div>

									{/* Status */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											Status
										</label>

										<select
											className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/20"
											value={form.status}
											onChange={e => setField("status", e.target.value as SupplierStatus)}
										>
											<option value="Active">Active</option>
											<option value="Inactive">Inactive</option>
											<option value="Blacklisted">Blacklisted</option>
										</select>
									</div>

									{/* Notes */}
									<div className="space-y-1.5 sm:col-span-2">
										<label className="text-sm font-medium text-foreground">
											Notes <span className="text-xs font-normal text-muted-foreground">(Optional)</span>
										</label>

										<textarea
											rows={4}
											placeholder="Add any additional remarks or notes about this supplier..."
											value={form.notes}
											onChange={e => setField("notes", e.target.value)}
											className="min-h-24 w-full resize-y rounded-xl border border-border bg-background px-3.5 py-3 text-sm text-foreground shadow-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-primary/20"
										/>
									</div>
								</div>
							</section>

							<div className="border-t border-border" />

							{/* ========================================= */}
							{/* 04 - TAX INFORMATION */}
							{/* ========================================= */}
							<section className="space-y-4">
								<div className="flex items-center gap-3">
									<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
										04
									</span>

									<div className="min-w-0">
										<h3 className="text-sm font-semibold text-foreground">
											Tax Information
										</h3>
										<p className="text-xs text-muted-foreground">
											Supplier tax classification and registration details
										</p>
									</div>
								</div>

								<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">

									{/* Taxpayer Classification */}
									<div className="space-y-1.5 sm:col-span-2">
										<label className="text-sm font-medium text-foreground">
											Taxpayer Classification
										</label>

										<select
											defaultValue=""
											className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/20"
										>
											<option value="" disabled>
												Select taxpayer classification
											</option>
											<option value="individual">
												Individual / Sole Proprietor
											</option>
											<option value="corporation">
												Corporation / Partnership
											</option>
										</select>
									</div>

									{/* VAT Registration */}
									<div className="space-y-2 sm:col-span-2">
										<label className="text-sm font-medium text-foreground">
											VAT Registration
										</label>

										<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

											<label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-background p-3.5 transition-colors hover:bg-muted/50">
												<input
													type="radio"
													name="vatRegistration"
													value="vat"
													className="size-4 shrink-0 accent-primary"
												/>

												<div className="min-w-0">
													<p className="text-sm font-medium text-foreground">
														VAT Registered
													</p>
													<p className="text-xs text-muted-foreground">
														Registered as a VAT taxpayer
													</p>
												</div>
											</label>

											<label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-background p-3.5 transition-colors hover:bg-muted/50">
												<input
													type="radio"
													name="vatRegistration"
													value="non-vat"
													className="size-4 shrink-0 accent-primary"
												/>

												<div className="min-w-0">
													<p className="text-sm font-medium text-foreground">
														Non-VAT Registered
													</p>
													<p className="text-xs text-muted-foreground">
														Not registered as a VAT taxpayer
													</p>
												</div>
											</label>
										</div>
									</div>

									{/* ATC */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											ATC
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="e.g. WC010"
										/>

										<p className="text-[11px] text-muted-foreground">
											Alphanumeric Tax Code
										</p>
									</div>

									{/* Tax Type Code */}
									<div className="space-y-1.5">
										<label className="text-sm font-medium text-foreground">
											Tax Type Code
										</label>

										<Input
											className="h-11 w-full rounded-xl border-border bg-background px-3.5 text-sm shadow-sm transition-colors focus-visible:ring-primary/20"
											placeholder="Enter tax type code"
										/>

										<p className="text-[11px] text-muted-foreground">
											Registered tax type classification
										</p>
									</div>
								</div>
							</section>

							<div className="border-t border-border" />

							{/* ========================================= */}
							{/* 05 - BIR REGISTRATION DOCUMENT */}
							{/* ========================================= */}
							<section className="space-y-4">
								<div className="flex items-center gap-3">
									<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
										05
									</span>

									<div className="min-w-0">
										<h3 className="text-sm font-semibold text-foreground">
											BIR Registration Document
										</h3>
										<p className="text-xs text-muted-foreground">
											Manage the supplier's Certificate of Registration
										</p>
									</div>
								</div>

								<div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-3.5 sm:p-5">

									{/* Document Header */}
									<div className="flex flex-wrap items-center gap-3">
										<div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
											<span className="text-lg font-bold">PDF</span>
										</div>

										<div className="min-w-0 flex-1">
											<p className="text-sm font-semibold text-foreground">
												BIR Certificate of Registration
											</p>
											<p className="text-xs text-muted-foreground">
												BIR Form 2303
											</p>
										</div>

										<span className="rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
											Required Document
										</span>
									</div>

									{/* Upload Area - UI only */}
									<label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-background px-4 py-8 text-center transition-colors hover:border-primary/50 hover:bg-primary/5 sm:py-10">

										<div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
											<span className="text-2xl">↑</span>
										</div>

										<div className="space-y-1">
											<p className="text-sm font-semibold text-foreground">
												Upload BIR Form 2303
											</p>

											<p className="text-xs text-muted-foreground">
												Click to browse or drag and drop your document
											</p>
										</div>

										<span className="rounded-lg bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground">
											Browse Files
										</span>

										<p className="text-[10px] text-muted-foreground">
											PDF, JPG or PNG · Maximum file size 10 MB
										</p>

										<input
											type="file"
											accept=".pdf,.jpg,.jpeg,.png"
											className="sr-only"
											disabled
										/>
									</label>

									{/* Empty Document State */}
									<div className="flex items-start gap-3 rounded-xl border border-border bg-background p-3.5">
										<div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
											<span className="text-lg">📄</span>
										</div>

										<div className="min-w-0 flex-1">
											<p className="text-xs font-medium text-foreground">
												No document uploaded
											</p>

											<p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
												The supplier's BIR Certificate of Registration will appear here once uploaded.
											</p>
										</div>
									</div>
								</div>
							</section>
						</div>

						{/* ERROR MESSAGE */}
						{formError && (
							<div className="mx-auto mt-6 flex max-w-3xl items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
								<p>{formError}</p>
							</div>
						)}
					</div>

					{/* FOOTER */}
					<DialogFooter
						className="
							shrink-0 flex-col-reverse gap-2
							border-t border-border bg-muted/20
							px-4 py-3
							sm:flex-row sm:items-center
							sm:justify-end sm:px-6 sm:py-4
							lg:px-8
						"
					>
						<DialogClose
							render={
								<Button
									variant="outline"
									size="default"
									className="h-11 w-full rounded-xl px-6 sm:w-auto"
								>
									Cancel
								</Button>
							}
						/>

						<Button
							size="default"
							className="h-11 w-full rounded-xl px-7 font-medium shadow-sm transition-all sm:w-auto"
							onClick={handleSubmit}
							disabled={isSaving}
						>
							{isSaving ? (
								"Saving..."
							) : (
								editingId ? "Save Changes" : "Add Supplier"
							)}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* ── Delete Confirm Modal ───────────────────────────────────────────── */}
			<Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
				<DialogContent className="max-w-sm">
					<DialogHeader>
						<DialogTitle>Delete Supplier</DialogTitle>
						<DialogDescription>
							Are you sure you want to remove this supplier from the directory? This action cannot
							be undone.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<DialogClose
							render={
								<Button variant="outline" size="sm">
									Cancel
								</Button>
							}
						/>
						<Button
							size="sm"
							variant="destructive"
							onClick={handleDelete}
							disabled={deleteMutation.isPending}
						>
							{deleteMutation.isPending ? "Deleting…" : "Delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
