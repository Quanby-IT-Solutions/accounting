"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
	ModuleSection,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

import {
	WastematerialReportWmrCreateForm,
	WastematerialReportWmrDocumentPreview,
} from "./components/waste-material-report-wmr-create-form"
import type { WmrBasicForm, WmrRecord, WmrStatus } from "./components/waste-material-report-wmr-types"
import {
	EMPTY_BASIC_FORM,
	formatCurrency,
	formatDate,
	formatDateTime,
	generateWmrNo,
} from "./components/waste-material-report-wmr-utils"

// ─── Status badge colors ───────────────────────────────────────────────────────
function statusClassName(status: WmrStatus) {
	if (status === "Approved")
		return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
	if (status === "Submitted")
		return "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
	if (status === "Closed")
		return "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
	if (status === "Returned")
		return "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
	if (status === "Cancelled")
		return "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
	return "bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-300"
}

// ─── Shared input class for search/filter ────────────────────────────────────
const inputCls =
	"w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 " +
	"placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 " +
	"dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500"

// ─── Schema reference for user story modal ────────────────────────────────────
const WMR_SCHEMA_TABLES = [
	{
		name: "waste_material_reports",
		columns: [
			"wmrNo",
			"schoolStorageName",
			"reportDate",
			"item",
			"quantity",
			"description",
			"recordOfSales",
			"officialReceiptNo",
			"saleDate",
			"amount",
			"sourceProcess",
			"wasteType",
			"assessedValue",
			"disposition",
			"referenceDoc",
			"status",
			"createdAt",
			"updatedAt",
		],
	},
]

const WMR_ACCEPTANCE_CHECKS = [
	"Captures source process, waste type, quantity, and assessed value.",
	"Tracks disposition and completion status.",
	"Links entries to supporting references and approvals.",
	"Supports Draft → Submitted → Approved → Closed workflow.",
	"Records sale details including OR number, sale date, and amount.",
]

export default function Page() {
	// ── Persisted state ──────────────────────────────────────────────────────
	const {
		value: records,
		setValue: setRecords,
		isHydrating,
	} = useGamCollectionState<WmrRecord[]>({
		moduleKey: "reports-wmr",
		collectionKey: "records",
		initialValue: [],
	})

	// ── Local UI state ───────────────────────────────────────────────────────
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<WmrStatus | "All">("All")
	const [actionReason, setActionReason] = useState("")
	const [actionError, setActionError] = useState<string | null>(null)
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	// ── Modal state ──────────────────────────────────────────────────────────
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [wmrNo, setWmrNo] = useState(generateWmrNo(1))
	const [form, setForm] = useState<WmrBasicForm>({ ...EMPTY_BASIC_FORM })
	const [formError, setFormError] = useState<string | null>(null)

	// ── Derived / filtered data ───────────────────────────────────────────────
	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = statusFilter === "All" || record.status === statusFilter
			const text =
				`${record.wmrNo} ${record.schoolStorageName} ${record.item} ${record.wasteType} ${record.disposition}`.toLowerCase()
			const matchedSearch =
				search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const metrics = useMemo(() => ({
		total: records.length,
		draft: records.filter(r => r.status === "Draft").length,
		submitted: records.filter(r => r.status === "Submitted").length,
		approved: records.filter(r => r.status === "Approved").length,
		closed: records.filter(r => r.status === "Closed").length,
	}), [records])

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	// ── Modal helpers ─────────────────────────────────────────────────────────
	function openCreateModal() {
		setEditingId(null)
		setWmrNo(generateWmrNo(records.length + 1))
		setForm({ ...EMPTY_BASIC_FORM })
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(record: WmrRecord) {
		setEditingId(record.id)
		setWmrNo(record.wmrNo)
		setForm({
			schoolStorageName: record.schoolStorageName,
			reportDate: record.reportDate,
			item: record.item,
			quantity: String(record.quantity),
			description: record.description,
			recordOfSales: record.recordOfSales,
			officialReceiptNo: record.officialReceiptNo,
			saleDate: record.saleDate,
			amount: String(record.amount),
			sourceProcess: record.sourceProcess,
			wasteType: record.wasteType,
			assessedValue: String(record.assessedValue),
			disposition: record.disposition,
			referenceDoc: record.referenceDoc,
		})
		setFormError(null)
		setIsCreateOpen(true)
	}

	function resetForm() {
		setForm({ ...EMPTY_BASIC_FORM })
		setEditingId(null)
		setFormError(null)
	}

	function handleFieldChange<K extends keyof WmrBasicForm>(field: K, value: WmrBasicForm[K]) {
		setForm(prev => ({ ...prev, [field]: value }))
	}

	// ── Validation ─────────────────────────────────────────────────────────────
	function validateForm(): boolean {
		const required: (keyof WmrBasicForm)[] = [
			"schoolStorageName",
			"reportDate",
			"item",
			"quantity",
			"sourceProcess",
			"wasteType",
			"assessedValue",
			"disposition",
		]
		for (const key of required) {
			if (!form[key]?.trim()) {
				setFormError(
					`"${key.replace(/([A-Z])/g, " $1").replace(/^./, s => s.toUpperCase())}" is required.`,
				)
				return false
			}
		}
		if (isNaN(Number(form.quantity)) || Number(form.quantity) <= 0) {
			setFormError("Quantity must be a valid number greater than zero.")
			return false
		}
		if (isNaN(Number(form.assessedValue)) || Number(form.assessedValue) < 0) {
			setFormError("Assessed Value must be a valid non-negative number.")
			return false
		}
		return true
	}

	// ── Save ───────────────────────────────────────────────────────────────────
	function saveRecord(nextStatus: WmrStatus = "Draft"): boolean {
		setFormError(null)
		if (!validateForm()) return false

		const now = new Date().toISOString()

		if (editingId) {
			setRecords(prev =>
				prev.map(r =>
					r.id === editingId
						? {
								...r,
								schoolStorageName: form.schoolStorageName,
								reportDate: form.reportDate,
								item: form.item,
								quantity: Number(form.quantity),
								description: form.description,
								recordOfSales: form.recordOfSales,
								officialReceiptNo: form.officialReceiptNo,
								saleDate: form.saleDate,
								amount: Number(form.amount) || 0,
								sourceProcess: form.sourceProcess,
								wasteType: form.wasteType,
								assessedValue: Number(form.assessedValue),
								disposition: form.disposition,
								referenceDoc: form.referenceDoc,
								status: nextStatus,
								updatedAt: now,
								updatedBy: "reports.preparer",
						  }
						: r,
				),
			)
		} else {
			setRecords(prev => [
				{
					id: String(prev.length + 1),
					wmrNo,
					schoolStorageName: form.schoolStorageName,
					reportDate: form.reportDate,
					item: form.item,
					quantity: Number(form.quantity),
					description: form.description,
					recordOfSales: form.recordOfSales,
					officialReceiptNo: form.officialReceiptNo,
					saleDate: form.saleDate,
					amount: Number(form.amount) || 0,
					sourceProcess: form.sourceProcess,
					wasteType: form.wasteType,
					assessedValue: Number(form.assessedValue),
					disposition: form.disposition,
					referenceDoc: form.referenceDoc,
					status: nextStatus,
					updatedAt: now,
					updatedBy: "reports.preparer",
				},
				...prev,
			])
		}

		resetForm()
		return true
	}

	// ── Status transitions ─────────────────────────────────────────────────────
	function updateStatus(id: string, nextStatus: WmrStatus) {
		setActionError(null)
		if (
			(nextStatus === "Returned" || nextStatus === "Cancelled") &&
			actionReason.trim().length < 5
		) {
			setActionError("A reason (min 5 characters) is required for Returned / Cancelled.")
			return
		}
		setRecords(prev =>
			prev.map(r =>
				r.id === id
					? {
							...r,
							status: nextStatus,
							note: actionReason.trim() || r.note,
							updatedAt: new Date().toISOString(),
							updatedBy: "reports.approver",
					  }
					: r,
			),
		)
	}

	// ── Loading skeleton ───────────────────────────────────────────────────────
	if (isHydrating) {
		return (
			<PsmsModulePage
				title="Waste Material Report (WMR)"
				description="Waste Material Report (WMR) for disposal and salvage documentation."
				headerChildren={
					<ModuleHeaderActions
						createLabel="Create WMR"
						onCreate={openCreateModal}
						storyTitle="Waste Material Report (WMR) User Stories"
						story="As a Property Officer, I want WMR entries so waste and salvage handling is auditable."
						regulatoryBasis="GAM Volume II prescribed Waste Material Report (WMR)."
						schemaTables={WMR_SCHEMA_TABLES}
						acceptanceChecks={WMR_ACCEPTANCE_CHECKS}
					/>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	// ── Main render ────────────────────────────────────────────────────────────
	return (
		<PsmsModulePage
			title="Waste Material Report (WMR)"
			description="Waste Material Report (WMR) for disposal and salvage documentation."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create WMR"
					onCreate={openCreateModal}
					storyTitle="Waste Material Report (WMR) User Stories"
					story="As a Property Officer, I want WMR entries so waste and salvage handling is auditable."
					regulatoryBasis="GAM Volume II prescribed Waste Material Report (WMR)."
					schemaTables={WMR_SCHEMA_TABLES}
					acceptanceChecks={WMR_ACCEPTANCE_CHECKS}
				/>
			}
		>
			<div className="space-y-4">
				{/* ── Metric cards ── */}
				<ModuleSection>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
						<ModuleMetricCard
							label="Total"
							value={metrics.total}
							icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
							onClick={() => { setStatusFilter("All"); setPage(1) }}
							tooltipText="Click to filter All Statuses"
							active={statusFilter === "All"}
						/>
						<ModuleMetricCard
							label="Draft"
							value={metrics.draft}
							icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
							onClick={() => { setStatusFilter("Draft"); setPage(1) }}
							tooltipText="Click to filter Draft"
							active={statusFilter === "Draft"}
						/>
						<ModuleMetricCard
							label="Submitted"
							value={metrics.submitted}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
							onClick={() => { setStatusFilter("Submitted"); setPage(1) }}
							tooltipText="Click to filter Submitted"
							active={statusFilter === "Submitted"}
						/>
						<ModuleMetricCard
							label="Approved"
							value={metrics.approved}
							icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
							onClick={() => { setStatusFilter("Approved"); setPage(1) }}
							tooltipText="Click to filter Approved"
							active={statusFilter === "Approved"}
						/>
						<ModuleMetricCard
							label="Closed"
							value={metrics.closed}
							icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
							onClick={() => { setStatusFilter("Closed"); setPage(1) }}
							tooltipText="Click to filter Closed"
							active={statusFilter === "Closed"}
						/>
					</div>
				</ModuleSection>

				{/* ── Table section ── */}
				<ModuleSection>
					<ModuleSearchFilterRow>
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search records"
							className={`${inputCls} md:col-span-2`}
						/>
						<Select
							value={statusFilter}
							onValueChange={val => setStatusFilter(val as WmrStatus | "All")}
						>
							<SelectTrigger className="w-full text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100">
								<SelectValue />
							</SelectTrigger>
							<SelectContent className="dark:border-gray-700 dark:bg-gray-900">
								<SelectItem value="All" className="dark:text-gray-100 dark:focus:bg-gray-800">All Statuses</SelectItem>
								<SelectItem value="Draft" className="dark:text-gray-100 dark:focus:bg-gray-800">Draft</SelectItem>
								<SelectItem value="Submitted" className="dark:text-gray-100 dark:focus:bg-gray-800">Submitted</SelectItem>
								<SelectItem value="Approved" className="dark:text-gray-100 dark:focus:bg-gray-800">Approved</SelectItem>
								<SelectItem value="Closed" className="dark:text-gray-100 dark:focus:bg-gray-800">Closed</SelectItem>
								<SelectItem value="Returned" className="dark:text-gray-100 dark:focus:bg-gray-800">Returned</SelectItem>
								<SelectItem value="Cancelled" className="dark:text-gray-100 dark:focus:bg-gray-800">Cancelled</SelectItem>
							</SelectContent>
						</Select>
						<input
							value={actionReason}
							onChange={e => setActionReason(e.target.value)}
							placeholder="Action reason (for return/cancel)"
							className={inputCls}
						/>
					</ModuleSearchFilterRow>

					{actionError && (
						<p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{actionError}</p>
					)}

					<ModuleTableShell>
						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
								<thead className="bg-gray-50 dark:bg-gray-800/60">
									<tr>
										{[
											"WMR No.",
											"Name of School Storage",
											"Date",
											"Item",
											"Quantity",
											"Description",
											"Record of Sales",
											"Official Receipt No.",
											"Date",
											"Amount",
											"Status",
											"Trail",
											"Actions",
										].map(h => (
											<th
												key={h}
												className="whitespace-nowrap px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300"
											>
												{h}
											</th>
										))}
									</tr>
								</thead>
								<tbody className="divide-y divide-gray-100 dark:divide-gray-800">
									{paginatedRecords.length === 0 && (
										<tr>
											<td
												colSpan={13}
												className="px-3 py-8 text-center text-sm text-muted-foreground dark:text-gray-500"
											>
												No records found.
											</td>
										</tr>
									)}
									{paginatedRecords.map(record => (
										<tr
											key={record.id}
											className="align-top transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/40"
										>
											<td className="whitespace-nowrap px-3 py-2 font-medium text-gray-900 dark:text-gray-100">
												{record.wmrNo}
											</td>
											<td className="px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{record.schoolStorageName || "-"}
											</td>
											<td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{formatDate(record.reportDate) || "-"}
											</td>
											<td className="px-3 py-2 text-xs dark:text-gray-300">
												{record.item || "-"}
											</td>
											<td className="px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{record.quantity || "-"}
											</td>
											<td className="max-w-[160px] truncate px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{record.description || "-"}
											</td>
											<td className="px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{record.recordOfSales || "-"}
											</td>
											<td className="px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{record.officialReceiptNo || "-"}
											</td>
											<td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{formatDate(record.saleDate) || "-"}
											</td>
											<td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												{record.amount ? formatCurrency(record.amount) : "-"}
											</td>
											<td className="px-3 py-2">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusClassName(record.status)}`}
												>
													{record.status}
												</span>
											</td>
											<td className="px-3 py-2 text-xs text-muted-foreground dark:text-gray-400">
												<p>{formatDateTime(record.updatedAt)}</p>
												<p>{record.updatedBy}</p>
												{record.note && (
													<p className="mt-0.5 text-amber-600 dark:text-amber-400">
														Note: {record.note}
													</p>
												)}
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={record}
													onView={target => openEditModal(target)}
													onEdit={target => openEditModal(target)}
													onDelete={target =>
														setRecords(prev => prev.filter(r => r.id !== target.id))
													}
													customActions={[
														...(record.status === "Draft"
															? [
																	{
																		label: "Submit",
																		onClick: (target: WmrRecord) =>
																			updateStatus(target.id, "Submitted"),
																	},
																]
															: []),
														{
															label: "Approve",
															onClick: (target: WmrRecord) =>
																updateStatus(target.id, "Approved"),
														},
														{
															label: "Close",
															onClick: (target: WmrRecord) =>
																updateStatus(target.id, "Closed"),
														},
														{
															label: "Return",
															onClick: (target: WmrRecord) =>
																updateStatus(target.id, "Returned"),
														},
														{
															label: "Cancel",
															onClick: (target: WmrRecord) =>
																updateStatus(target.id, "Cancelled"),
														},
													]}
												/>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</ModuleTableShell>

					<ModulePagination
						page={page}
						totalPages={totalPages}
						onPageChange={setPage}
						pageSize={pageSize}
						onPageSizeChange={size => { setPageSize(size); setPage(1) }}
					/>
				</ModuleSection>
			</div>

			{/* ── Create / Edit modal ── */}
			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title={editingId ? "Edit Waste Material Report" : "Add Waste Material Report (WMR)"}
				description="Left side is form entry, right side is live document preview."
				createLabel={editingId ? "Save and Submit" : "Create and Submit WMR"}
				onReset={resetForm}
				error={formError}
				onSaveDraft={() => {
					if (saveRecord("Draft")) setIsCreateOpen(false)
				}}
				onCreate={() => {
					if (saveRecord("Submitted")) setIsCreateOpen(false)
				}}
				form={
					<WastematerialReportWmrCreateForm
						wmrNo={wmrNo}
						onRefreshWmrNo={() => {
							const rand = Math.floor(Math.random() * 9000) + 1000
							setWmrNo(`REPORTS-WMR-${rand}`)
						}}
						form={form}
						onFieldChange={handleFieldChange}
					/>
				}
				preview={
					<div>
						<div className="mb-3 flex items-center justify-end">
							<Button type="button" variant="outline" size="sm">
								PDF Preview
							</Button>
						</div>
						<WastematerialReportWmrDocumentPreview wmrNo={wmrNo} form={form} />
					</div>
				}
			/>
		</PsmsModulePage>
	)
}