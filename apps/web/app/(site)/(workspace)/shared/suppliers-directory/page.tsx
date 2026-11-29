"use client"

import { useMemo, useRef, useState } from "react"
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

import { EXPANDED_WITHHOLDING_TAX } from "@repo/contracts/expanding-withholding-tax"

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
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { getApiErrorMessage } from "@/core/lib/api-error"
import {
	useCreateSupplierMutation,
	useDeleteSupplierMutation,
	useSuppliersQuery,
	useUpdateSupplierMutation,
	useUploadSupplierBir2303Mutation,
	type SupplierBirDocument,
} from "@/features/gam/suppliers/api/use-suppliers"
import { validateSupplierDocument } from "@/features/gam/suppliers/lib/supplier-document"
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
	taxpayerClassification: string
	vatRegistration: string
	atc: string[]
	taxTypeCode: string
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
	taxpayerClassification: "",
	vatRegistration: "",
	atc: [],
	taxTypeCode: "",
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

/** BIR expanding-withholding ATCs, de-duplicated by code for the picker. */
const ATC_OPTIONS = (() => {
	const seen = new Set<string>()
	const options: {
		atc: string
		natureOfPayment: string
		payeeClassification: "individual" | "corporate"
	}[] = []
	for (const row of EXPANDED_WITHHOLDING_TAX) {
		if (seen.has(row.atc)) continue
		seen.add(row.atc)
		options.push({
			atc: row.atc,
			natureOfPayment: row.natureOfPayment,
			payeeClassification: row.payeeClassification,
		})
	}
	return options.sort((a, b) => a.atc.localeCompare(b.atc))
})()

function AtcPicker({
	value,
	onChange,
	disabled,
	classification,
}: {
	value: string[]
	onChange: (next: string[]) => void
	disabled: boolean
	classification: string
}) {
	const [open, setOpen] = useState(false)
	const [query, setQuery] = useState("")
	const needle = query.trim().toLowerCase()
	// Individuals use WI codes and corporations use WC codes, so the list follows the
	// taxpayer classification. With no classification chosen, every ATC stays available.
	const payeeClassification =
		classification === "individual"
			? "individual"
			: classification === "corporation"
				? "corporate"
				: null
	const scoped = payeeClassification
		? ATC_OPTIONS.filter(option => option.payeeClassification === payeeClassification)
		: ATC_OPTIONS
	const options = needle
		? scoped.filter(
				option =>
					option.atc.toLowerCase().includes(needle) ||
					option.natureOfPayment.toLowerCase().includes(needle)
			)
		: scoped
	// Saved codes stay visible even when they no longer match the classification.
	const mismatched = payeeClassification
		? value.filter(code => {
				const option = ATC_OPTIONS.find(item => item.atc === code)
				return option ? option.payeeClassification !== payeeClassification : false
			})
		: []

	function toggle(atc: string) {
		if (disabled) return
		onChange(value.includes(atc) ? value.filter(code => code !== atc) : [...value, atc])
	}

	return (
		<div className="space-y-2">
			<Button
				type="button"
				variant="outline"
				disabled={disabled}
				aria-expanded={open}
				aria-controls="supplier-atc-options"
				aria-label="Select ATC codes"
				onClick={() => setOpen(current => !current)}
				className="border-border bg-background h-11 w-full justify-between rounded-xl px-3.5 text-sm font-normal shadow-sm"
			>
				<span className={value.length ? "text-foreground" : "text-muted-foreground"}>
					{value.length
						? `${value.length} ATC${value.length === 1 ? "" : "s"} selected`
						: "Select ATC codes..."}
				</span>
				<span aria-hidden="true" className="text-muted-foreground text-xs">
					{open ? "Close" : "Search"}
				</span>
			</Button>

			{open && (
				<div
					id="supplier-atc-options"
					className="border-border bg-background rounded-xl border p-2 shadow-sm"
				>
					<Input
						value={query}
						onChange={event => setQuery(event.target.value)}
						placeholder="Search ATC code or nature of payment..."
						aria-label="Search ATC codes"
						className="border-border bg-background h-9 w-full rounded-lg px-2.5 text-sm"
					/>
					<ul
						role="listbox"
						aria-multiselectable="true"
						aria-label="ATC codes"
						className="mt-2 max-h-56 space-y-0.5 overflow-y-auto overscroll-contain"
					>
						{options.map(option => {
							const selected = value.includes(option.atc)
							return (
								<li key={option.atc}>
									<button
										type="button"
										role="option"
										aria-selected={selected}
										disabled={disabled}
										onClick={() => toggle(option.atc)}
										className="hover:bg-muted/60 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors"
									>
										<span aria-hidden="true" className="text-primary w-3 shrink-0 text-xs">
											{selected ? "✓" : ""}
										</span>
										<span className="font-mono text-xs font-semibold">{option.atc}</span>
										<span
											className="text-muted-foreground min-w-0 flex-1 truncate text-xs"
											title={option.natureOfPayment}
										>
											{option.natureOfPayment}
										</span>
									</button>
								</li>
							)
						})}
						{options.length === 0 && (
							<li className="text-muted-foreground px-2 py-3 text-center text-xs">
								{payeeClassification
									? "No matching ATC for the selected taxpayer classification."
									: "No matching ATC in the BIR expanding-withholding table."}
							</li>
						)}
					</ul>
				</div>
			)}

			{value.length > 0 && (
				<ul aria-label="Selected ATC codes" className="flex flex-wrap gap-1.5">
					{value.map(atc => (
						<li
							key={atc}
							className={`${
								mismatched.includes(atc)
									? "border-amber-500/60 bg-amber-500/10"
									: "border-border bg-muted/40"
							} flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs`}
						>
							<span className="font-mono font-medium">{atc}</span>
							<button
								type="button"
								disabled={disabled}
								onClick={() => toggle(atc)}
								aria-label={`Remove ATC ${atc}`}
								className="text-muted-foreground hover:text-foreground leading-none"
							>
								×
							</button>
						</li>
					))}
				</ul>
			)}

			{mismatched.length > 0 && (
				<p className="text-[11px] text-amber-600 dark:text-amber-400">
					Not valid for the selected taxpayer classification: {mismatched.join(", ")}. Remove them
					or change the classification.
				</p>
			)}
		</div>
	)
}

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
	const [pendingDocument, setPendingDocument] = useState<File | null>(null)
	const [savedDocument, setSavedDocument] = useState<SupplierBirDocument | null>(null)
	const [savePending, setSavePending] = useState(false)
	const savePendingRef = useRef(false)
	const savedSupplierId = useRef<number | null>(null)

	const { data: suppliers = [], isLoading, isError, error, refetch } = useSuppliersQuery()
	const createMutation = useCreateSupplierMutation()
	const updateMutation = useUpdateSupplierMutation()
	const deleteMutation = useDeleteSupplierMutation()
	const uploadMutation = useUploadSupplierBir2303Mutation()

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
		if (savePendingRef.current) return
		savedSupplierId.current = null
		setEditingId(null)
		setForm(EMPTY_FORM)
		setFormError("")
		setPendingDocument(null)
		setSavedDocument(null)
		setFormOpen(true)
	}

	function openEdit(supplier: (typeof suppliers)[number]) {
		if (savePendingRef.current) return
		savedSupplierId.current = supplier.id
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
			taxpayerClassification: supplier.taxpayerClassification ?? "",
			vatRegistration: supplier.vatRegistration ?? "",
			atc: supplier.atc ?? [],
			taxTypeCode: supplier.taxTypeCode ?? "",
		})
		setPendingDocument(null)
		setSavedDocument(supplier)
		setFormError("")
		setFormOpen(true)
	}

	function openDelete(id: number) {
		setDeletingId(id)
		setDeleteOpen(true)
	}

	function setField<K extends keyof SupplierFormData>(key: K, value: SupplierFormData[K]) {
		if (savePendingRef.current) return
		setForm(prev => ({ ...prev, [key]: value }))
	}

	function selectDocument(file?: File) {
		if (!file || savePendingRef.current) return
		const issue = validateSupplierDocument(file)
		if (issue) {
			setFormError(issue)
			return
		}
		setPendingDocument(file)
		setFormError("")
	}

	async function handleSubmit() {
		if (savePendingRef.current) return
		if (!form.name.trim()) {
			setFormError("Supplier name is required.")
			return
		}
		setFormError("")
		savePendingRef.current = true
		setSavePending(true)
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
			taxpayerClassification: form.taxpayerClassification.trim(),
			vatRegistration: form.vatRegistration.trim(),
			atc: form.atc,
			taxTypeCode: form.taxTypeCode.trim(),
		}
		let detailsSaved = false
		let uploadingDocument = false
		try {
			let id = savedSupplierId.current
			if (id !== null) {
				await updateMutation.mutateAsync({ id, ...payload })
			} else {
				const saved = await createMutation.mutateAsync(payload)
				id = saved.id
				savedSupplierId.current = id
				setEditingId(id)
			}
			detailsSaved = true
			if (pendingDocument) {
				uploadingDocument = true
				const uploaded = await uploadMutation.mutateAsync({ id, file: pendingDocument })
				uploadingDocument = false
				setSavedDocument(uploaded)
				setPendingDocument(null)
			}
			await refetch()
			setFormOpen(false)
		} catch (error) {
			const reason = getApiErrorMessage(error, "Unable to save this supplier.")
			setFormError(
				detailsSaved && uploadingDocument
					? `Supplier details were saved, but the document upload failed: ${reason} Your selected file is still ready to retry.`
					: reason
			)
		} finally {
			savePendingRef.current = false
			setSavePending(false)
		}
	}

	async function handleDelete() {
		if (deletingId === null) return
		await deleteMutation.mutateAsync({ id: deletingId })
		setDeleteOpen(false)
	}

	const isSaving =
		savePending || createMutation.isPending || updateMutation.isPending || uploadMutation.isPending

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
													<RowActionsMenu label={`Actions for ${s.name}`}>
														<div className="flex items-center justify-center gap-1">
															<button
																onClick={() => openEdit(s)}
																className="dark:hover:bg-muted/65 inline-flex items-center gap-2 rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:text-slate-300"
																title="Edit"
															>
																<HugeiconsIcon icon={Edit02Icon} className="size-4" />
																<span>Edit</span>
															</button>
															<button
																onClick={() => openDelete(s.id)}
																className="inline-flex items-center gap-2 rounded p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
																title="Delete"
															>
																<HugeiconsIcon icon={Delete02Icon} className="size-4" />
																<span>Delete</span>
															</button>
														</div>
													</RowActionsMenu>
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
			<Dialog
				open={formOpen}
				disablePointerDismissal={isSaving}
				onOpenChange={(open, details) => {
					if (savePendingRef.current) {
						details.cancel()
						return
					}
					setFormOpen(open)
				}}
			>
				<DialogContent
					showCloseButton={!isSaving}
					aria-busy={isSaving}
					className="border-border bg-background flex h-[min(92dvh,900px)] max-h-[min(92dvh,900px)] w-[calc(100%-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-2xl border p-0 shadow-2xl sm:w-[calc(100%-3rem)] sm:max-w-6xl"
				>
					{/* HEADER */}
					<DialogHeader className="border-border bg-muted/30 shrink-0 border-b px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
						<div className="flex items-start gap-3">
							<div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl sm:size-11">
								<span className="text-lg font-bold">S</span>
							</div>

							<div className="min-w-0 flex-1 space-y-1">
								<DialogTitle className="text-base font-semibold tracking-tight sm:text-lg">
									{editingId ? "Edit Supplier" : "Add New Supplier"}
								</DialogTitle>

								<DialogDescription className="text-muted-foreground text-xs leading-relaxed sm:text-sm">
									{editingId
										? "Update the supplier's business, contact, and registration information."
										: "Register a new supplier by providing their business, contact, and registration information."}
								</DialogDescription>
							</div>
						</div>
					</DialogHeader>

					{/* FORM CONTENT */}
					<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-6 lg:overflow-hidden lg:px-8">
						<fieldset
							disabled={isSaving}
							aria-label="Supplier registration"
							className="grid min-h-0 w-full min-w-0 gap-5 lg:h-full lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
						>
							<div className="border-border min-w-0 space-y-7 rounded-xl border p-4 sm:space-y-8 sm:p-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
								{/* ========================================= */}
								{/* 01 - BUSINESS INFORMATION */}
								{/* ========================================= */}
								<section className="space-y-4">
									<div className="flex items-center gap-3">
										<span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
											01
										</span>

										<div className="min-w-0">
											<h3 className="text-foreground text-sm font-semibold">
												Business Information
											</h3>
											<p className="text-muted-foreground text-xs">
												Business identification and registration details
											</p>
										</div>
									</div>

									<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
										{/* Supplier Name */}
										<div className="space-y-1.5 sm:col-span-2">
											<label className="text-foreground text-sm font-medium">
												Registered Business Name <span className="text-destructive">*</span>
											</label>

											<Input
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="e.g. ABC Trading Corporation"
												value={form.name}
												onChange={e => setField("name", e.target.value)}
											/>
										</div>

										{/* TIN */}
										<div className="space-y-1.5">
											<label className="text-foreground text-sm font-medium">TIN</label>

											<Input
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="e.g. 123-456-789-000"
												value={form.tin}
												onChange={e => setField("tin", e.target.value)}
											/>

											<p className="text-muted-foreground text-[11px]">Tax Identification Number</p>
										</div>

										{/* PhilGEPS */}
										<div className="space-y-1.5">
											<label className="text-foreground text-sm font-medium">
												PhilGEPS Registration No.
											</label>

											<Input
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="e.g. 1234567"
												value={form.philgepsNo}
												onChange={e => setField("philgepsNo", e.target.value)}
											/>
										</div>

										{/* Business Address */}
										<div className="space-y-1.5 sm:col-span-2">
											<label className="text-foreground text-sm font-medium">
												Registered Business Address
											</label>

											<Input
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="e.g. 123 Quezon Ave., Quezon City"
												value={form.address}
												onChange={e => setField("address", e.target.value)}
											/>
										</div>
									</div>
								</section>

								<div className="border-border border-t" />

								{/* ========================================= */}
								{/* 02 - CONTACT INFORMATION */}
								{/* ========================================= */}
								<section className="space-y-4">
									<div className="flex items-center gap-3">
										<span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
											02
										</span>

										<div className="min-w-0">
											<h3 className="text-foreground text-sm font-semibold">Contact Information</h3>
											<p className="text-muted-foreground text-xs">
												Contact details for supplier communication
											</p>
										</div>
									</div>

									<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
										{/* Contact Person */}
										<div className="space-y-1.5">
											<label className="text-foreground text-sm font-medium">Contact Person</label>

											<Input
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="e.g. Juan dela Cruz"
												value={form.contactPerson}
												onChange={e => setField("contactPerson", e.target.value)}
											/>
										</div>

										{/* Contact Number */}
										<div className="space-y-1.5">
											<label className="text-foreground text-sm font-medium">Contact Number</label>

											<Input
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="e.g. 09XX-XXX-XXXX"
												value={form.contactNo}
												onChange={e => setField("contactNo", e.target.value)}
											/>
										</div>

										{/* Email */}
										<div className="space-y-1.5 sm:col-span-2">
											<label className="text-foreground text-sm font-medium">Email Address</label>

											<Input
												type="email"
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="e.g. supplier@company.com"
												value={form.email}
												onChange={e => setField("email", e.target.value)}
											/>
										</div>
									</div>
								</section>

								<div className="border-border border-t" />

								{/* ========================================= */}
								{/* 03 - CLASSIFICATION & NOTES */}
								{/* ========================================= */}
								<section className="space-y-4">
									<div className="flex items-center gap-3">
										<span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
											03
										</span>

										<div className="min-w-0">
											<h3 className="text-foreground text-sm font-semibold">
												Classification & Notes
											</h3>
											<p className="text-muted-foreground text-xs">
												Categorize and manage supplier records
											</p>
										</div>
									</div>

									<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
										{/* Category */}
										<div className="space-y-1.5">
											<label className="text-foreground text-sm font-medium">
												Supplier Category
											</label>

											<select
												className="border-border bg-background text-foreground focus-visible:ring-primary/20 h-11 w-full rounded-xl border px-3.5 text-sm shadow-sm transition-colors outline-none focus-visible:ring-2"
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
											<label className="text-foreground text-sm font-medium">Status</label>

											<select
												className="border-border bg-background text-foreground focus-visible:ring-primary/20 h-11 w-full rounded-xl border px-3.5 text-sm shadow-sm transition-colors outline-none focus-visible:ring-2"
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
											<label className="text-foreground text-sm font-medium">
												Notes{" "}
												<span className="text-muted-foreground text-xs font-normal">
													(Optional)
												</span>
											</label>

											<textarea
												rows={4}
												placeholder="Add any additional remarks or notes about this supplier..."
												value={form.notes}
												onChange={e => setField("notes", e.target.value)}
												className="border-border bg-background text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-primary/20 min-h-24 w-full resize-y rounded-xl border px-3.5 py-3 text-sm shadow-sm transition-colors outline-none focus-visible:ring-2"
											/>
										</div>
									</div>
								</section>

								<div className="border-border border-t" />

								{/* ========================================= */}
								{/* 04 - TAX INFORMATION */}
								{/* ========================================= */}
								<section className="space-y-4">
									<div className="flex items-center gap-3">
										<span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
											04
										</span>

										<div className="min-w-0">
											<h3 className="text-foreground text-sm font-semibold">Tax Information</h3>
											<p className="text-muted-foreground text-xs">
												Supplier tax classification and registration details
											</p>
										</div>
									</div>

									<div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
										{/* Taxpayer Classification */}
										<div className="space-y-1.5 sm:col-span-2">
											<label className="text-foreground text-sm font-medium">
												Taxpayer Classification
											</label>

											<select
												value={form.taxpayerClassification}
												onChange={e => setField("taxpayerClassification", e.target.value)}
												aria-label="Taxpayer Classification"
												className="border-border bg-background text-foreground focus-visible:ring-primary/20 h-11 w-full rounded-xl border px-3.5 text-sm shadow-sm transition-colors outline-none focus-visible:ring-2"
											>
												<option value="">Not specified</option>
												<option value="individual">Individual / Sole Proprietor</option>
												<option value="corporation">Corporation / Partnership</option>
											</select>
										</div>

										{/* VAT Registration */}
										<div className="space-y-2 sm:col-span-2">
											<label className="text-foreground text-sm font-medium">
												VAT Registration
											</label>

											<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
												<label className="border-border bg-background hover:bg-muted/50 flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition-colors">
													<input
														type="radio"
														name="vatRegistration"
														value="vat"
														checked={form.vatRegistration === "vat"}
														onChange={() => setField("vatRegistration", "vat")}
														className="accent-primary size-4 shrink-0"
													/>

													<div className="min-w-0">
														<p className="text-foreground text-sm font-medium">VAT Registered</p>
														<p className="text-muted-foreground text-xs">
															Registered as a VAT taxpayer
														</p>
													</div>
												</label>

												<label className="border-border bg-background hover:bg-muted/50 flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition-colors">
													<input
														type="radio"
														name="vatRegistration"
														value="non-vat"
														checked={form.vatRegistration === "non-vat"}
														onChange={() => setField("vatRegistration", "non-vat")}
														className="accent-primary size-4 shrink-0"
													/>

													<div className="min-w-0">
														<p className="text-foreground text-sm font-medium">
															Non-VAT Registered
														</p>
														<p className="text-muted-foreground text-xs">
															Not registered as a VAT taxpayer
														</p>
													</div>
												</label>
											</div>
										</div>

										{form.vatRegistration && (
											<button
												type="button"
												className="text-primary text-left text-xs underline sm:col-span-2"
												onClick={() => setField("vatRegistration", "")}
											>
												Clear VAT selection
											</button>
										)}

										{/* ATC */}
										<div className="space-y-1.5 sm:col-span-2">
											<label className="text-foreground text-sm font-medium">ATC</label>

											<AtcPicker
												value={form.atc}
												onChange={next => setField("atc", next)}
												disabled={isSaving}
												classification={form.taxpayerClassification}
											/>

											<p className="text-muted-foreground text-[11px]">
												Alphanumeric Tax Code - select one or more. Options follow the taxpayer
												classification (WI for individuals, WC for corporations).
											</p>
										</div>

										{/* Tax Type Code */}
										<div className="space-y-1.5">
											<label className="text-foreground text-sm font-medium">Tax Type Code</label>

											<Input
												className="border-border bg-background focus-visible:ring-primary/20 h-11 w-full rounded-xl px-3.5 text-sm shadow-sm transition-colors"
												placeholder="Enter tax type code"
												value={form.taxTypeCode}
												onChange={e => setField("taxTypeCode", e.target.value)}
												aria-label="Tax Type Code"
												maxLength={50}
											/>

											<p className="text-muted-foreground text-[11px]">
												Registered tax type classification
											</p>
										</div>
									</div>
								</section>
							</div>

							<aside
								aria-label="BIR registration document"
								className="border-border bg-muted/10 min-w-0 rounded-xl border p-4 sm:p-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain"
							>
								{/* ========================================= */}
								{/* 05 - BIR REGISTRATION DOCUMENT */}
								{/* ========================================= */}
								<section className="space-y-4">
									<div className="flex items-center gap-3">
										<span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
											05
										</span>

										<div className="min-w-0">
											<h3 className="text-foreground text-sm font-semibold">
												BIR Registration Document
											</h3>
											<p className="text-muted-foreground text-xs">
												Manage the supplier&apos;s Certificate of Registration
											</p>
										</div>
									</div>

									<div className="border-border bg-muted/20 space-y-4 rounded-2xl border p-3.5 sm:p-5">
										{/* Document Header */}
										<div className="flex flex-wrap items-center gap-3">
											<div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
												<span className="text-lg font-bold">PDF</span>
											</div>

											<div className="min-w-0 flex-1">
												<p className="text-foreground text-sm font-semibold">
													BIR Certificate of Registration
												</p>
												<p className="text-muted-foreground text-xs">BIR Form 2303</p>
											</div>

											<span className="border-border bg-background text-muted-foreground rounded-full border px-2.5 py-1 text-[10px] font-medium">
												{pendingDocument
													? "Ready to upload"
													: savedDocument?.bir2303Key
														? "Uploaded"
														: "Optional document"}
											</span>
										</div>

										<label
											className="border-border bg-background hover:border-primary/50 hover:bg-primary/5 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors sm:py-10"
											onDragOver={event => event.preventDefault()}
											onDrop={event => {
												event.preventDefault()
												if (savePendingRef.current) return
												if (event.dataTransfer.files.length !== 1) {
													setFormError("Choose one BIR registration document at a time.")
													return
												}
												selectDocument(event.dataTransfer.files[0])
											}}
										>
											<div className="bg-primary/10 text-primary flex size-12 items-center justify-center rounded-xl">
												<span className="text-2xl">↑</span>
											</div>

											<div className="space-y-1">
												<p className="text-foreground text-sm font-semibold">
													Upload BIR Form 2303
												</p>

												<p className="text-muted-foreground text-xs">
													Click to browse or drag and drop your document
												</p>
											</div>

											<span className="bg-muted text-muted-foreground rounded-lg px-3 py-1.5 text-xs font-medium">
												Browse Files
											</span>

											<p className="text-muted-foreground text-[10px]">
												PDF, JPG or PNG · Maximum file size 5 MB
											</p>

											<input
												type="file"
												accept=".pdf,.jpg,.jpeg,.png"
												className="sr-only"
												aria-label="Upload BIR Form 2303"
												disabled={isSaving}
												onChange={event => {
													selectDocument(event.target.files?.[0])
													event.target.value = ""
												}}
											/>
										</label>

										{/* Empty Document State */}
										<div className="border-border bg-background flex items-start gap-3 rounded-xl border p-3.5">
											<div className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
												<span className="text-lg">📄</span>
											</div>

											<div className="min-w-0 flex-1">
												<p className="text-foreground text-xs font-medium break-all">
													{pendingDocument?.name ||
														savedDocument?.bir2303FileName ||
														"No document uploaded"}
												</p>

												<p
													role="status"
													className="text-muted-foreground mt-0.5 text-xs leading-relaxed"
												>
													{uploadMutation.isPending
														? "Uploading document…"
														: pendingDocument
															? `${(pendingDocument.size / 1024).toFixed(1)} KB · Uploads when you save the supplier.`
															: savedDocument?.bir2303Key
																? "Saved BIR registration document."
																: "Choose a document to save with this supplier."}
												</p>
												{pendingDocument && (
													<Button
														type="button"
														size="sm"
														variant="outline"
														disabled={isSaving}
														className="mt-3"
														onClick={() => {
															if (!savePendingRef.current) {
																setPendingDocument(null)
																setFormError("")
															}
														}}
													>
														Remove selected file
													</Button>
												)}
												{savedDocument?.bir2303Url && (
													<a
														href={savedDocument.bir2303Url}
														target="_blank"
														rel="noopener noreferrer"
														className="text-primary mt-3 block text-xs font-medium underline"
													>
														View / download saved document
													</a>
												)}
											</div>
										</div>
									</div>
								</section>
							</aside>
						</fieldset>
					</div>
					{formError && (
						<div
							role="alert"
							className="border-destructive/20 bg-destructive/5 text-destructive mx-4 mb-3 max-h-28 shrink-0 overflow-y-auto rounded-xl border px-4 py-3 text-sm sm:mx-6 lg:mx-8"
						>
							{formError}
						</div>
					)}

					{/* FOOTER */}
					<DialogFooter className="border-border bg-muted/20 shrink-0 flex-col-reverse gap-2 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-6 sm:py-4 lg:px-8">
						<DialogClose
							render={
								<Button
									variant="outline"
									size="default"
									className="h-11 w-full rounded-xl px-6 sm:w-auto"
									disabled={isSaving}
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
							{isSaving ? "Saving..." : editingId ? "Save Changes" : "Add Supplier"}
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
