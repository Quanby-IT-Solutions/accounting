"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Input } from "@/core/components/ui/input"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type InspectionPOStatus = "Queued" | "Inspected" | "Returned" | "Accepted"

type InspectionPORow = {
	id: string
	inspectionNo: string
	poNo: string
	supplier: string
	receiptNo: string
	inspector: string
	status: InspectionPOStatus
	remarks: string
}

const INITIAL_ROWS: InspectionPORow[] = []

function buildEmptyRow(): InspectionPORow {
	return {
		id: crypto.randomUUID(),
		inspectionNo: `IPO-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
		poNo: "",
		supplier: "",
		receiptNo: "",
		inspector: "",
		status: "Queued",
		remarks: "",
	}
}

function InspectionPurchaseOrderForm({
	form,
	setForm,
}: {
	form: InspectionPORow
	setForm: React.Dispatch<React.SetStateAction<InspectionPORow>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
				<p className="text-xs font-medium text-muted-foreground">Inspection Number</p>
				<p className="text-sm font-semibold text-slate-700">{form.inspectionNo}</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.poNo}
					onChange={event => setForm(prev => ({ ...prev, poNo: event.target.value }))}
					placeholder="PO No."
				/>
				<Input
					value={form.receiptNo}
					onChange={event => setForm(prev => ({ ...prev, receiptNo: event.target.value }))}
					placeholder="Delivery Receipt No."
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.supplier}
					onChange={event => setForm(prev => ({ ...prev, supplier: event.target.value }))}
					placeholder="Supplier"
				/>
				<Input
					value={form.inspector}
					onChange={event => setForm(prev => ({ ...prev, inspector: event.target.value }))}
					placeholder="Inspector"
				/>
			</div>

			<select
				value={form.status}
				onChange={event => setForm(prev => ({ ...prev, status: event.target.value as InspectionPOStatus }))}
				className="h-10 w-full rounded-md border bg-background px-3 text-sm"
			>
				<option value="Queued">Queued</option>
				<option value="Inspected">Inspected</option>
				<option value="Returned">Returned</option>
				<option value="Accepted">Accepted</option>
			</select>

			<Textarea
				value={form.remarks}
				onChange={event => setForm(prev => ({ ...prev, remarks: event.target.value }))}
				rows={5}
				placeholder="Inspection remarks"
			/>
		</div>
	)
}

function InspectionPurchaseOrderPreview({ form }: { form: InspectionPORow }) {
	return (
		<div className="rounded-md border bg-white p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">INSPECTION PURCHASE ORDER REVIEW</h4>
			<p className="mb-4 text-center text-[11px] text-muted-foreground">
				Inspection-side validation of PO and delivery receipt alignment
			</p>

			<div className="space-y-1">
				<p>
					<span className="font-semibold">INSPECTION NO.:</span> {form.inspectionNo}
				</p>
				<p>
					<span className="font-semibold">PO NO.:</span> {form.poNo || "___"}
				</p>
				<p>
					<span className="font-semibold">RECEIPT NO.:</span> {form.receiptNo || "___"}
				</p>
				<p>
					<span className="font-semibold">SUPPLIER:</span> {form.supplier || "___"}
				</p>
				<p>
					<span className="font-semibold">INSPECTOR:</span> {form.inspector || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {form.status}
				</p>
			</div>

			<div className="mt-4 rounded-md border bg-slate-50 p-3">
				<p className="mb-2 font-semibold">Remarks</p>
				<p className="text-[11px] leading-5 text-slate-700">{form.remarks || "No remarks provided."}</p>
			</div>
		</div>
	)
}

export default function Page() {
	const { value: rows, setValue: setRows, isHydrating, error } = useGamCollectionState({
		moduleKey: "inspection-purchase-order",
		collectionKey: "rows",
		initialValue: INITIAL_ROWS,
	})
	const [form, setForm] = useState<InspectionPORow>(buildEmptyRow())
	const [editForm, setEditForm] = useState<InspectionPORow>(buildEmptyRow())
	const [editingId, setEditingId] = useState<string | null>(null)
	const [viewRecord, setViewRecord] = useState<InspectionPORow | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<InspectionPOStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			const needle =
				`${row.inspectionNo} ${row.poNo} ${row.receiptNo} ${row.supplier} ${row.inspector}`.toLowerCase()
			const matchesSearch = !search.trim() || needle.includes(search.toLowerCase())
			return matchesStatus && matchesSearch
		})
	}, [rows, search, statusFilter])

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function validate(current: InspectionPORow) {
		if (!current.poNo.trim()) return "PO number is required."
		if (!current.supplier.trim()) return "Supplier is required."
		return null
	}

	function handleCreate() {
		const validationError = validate(form)
		if (validationError) {
			setFormError(validationError)
			return
		}

		setRows(prev => [form, ...prev])
		setForm(buildEmptyRow())
		setFormError(null)
		setIsCreateOpen(false)
	}

	function handleEdit() {
		if (!editingId) return
		const validationError = validate(editForm)
		if (validationError) {
			setFormError(validationError)
			return
		}

		setRows(prev => prev.map(row => (row.id === editingId ? editForm : row)))
		setEditingId(null)
		setEditForm(buildEmptyRow())
		setFormError(null)
		setIsEditOpen(false)
	}

	function openEdit(row: InspectionPORow) {
		setEditingId(row.id)
		setEditForm(row)
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleDelete(row: InspectionPORow) {
		if (!window.confirm(`Delete ${row.inspectionNo}?`)) return
		setRows(prev => prev.filter(existing => existing.id !== row.id))
	}

	function updateStatus(row: InspectionPORow, status: InspectionPOStatus) {
		setRows(prev => prev.map(existing => (existing.id === row.id ? { ...existing, status } : existing)))
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Inspection Record"
			onCreate={() => {
				setForm(buildEmptyRow())
				setFormError(null)
				setIsCreateOpen(true)
			}}
			storyTitle="Inspection Purchase Order User Stories"
			story="As an Inspection Officer, I want to review purchase orders with their delivery references so accepted or returned items are documented in the same queue."
			regulatoryBasis="TOR inspection and receiving control for procurement validation."
			schemaReference="gam_page_collections (inspection-purchase-order / rows)"
			schemaColumns={[
				"id",
				"inspectionNo",
				"poNo",
				"receiptNo",
				"supplier",
				"inspector",
				"status",
				"remarks",
			]}
			acceptanceChecks={[
				"Inspection metrics and filter tabs sit above the table.",
				"Create and edit actions open a document-style modal with preview.",
				"Records can move from queued to inspected to accepted from the actions menu.",
			]}
		/>
	)

	return (
		<PsmsModulePage
			title="Inspection Purchase Orders"
			description="Persist inspection-side review of purchase orders and their linked delivery receipts."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Inspection Queue"
						value={rows.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Queued"
						value={rows.filter(row => row.status === "Queued").length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Inspected"
						value={rows.filter(row => row.status === "Inspected").length}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Accepted"
						value={rows.filter(row => row.status === "Accepted").length}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as InspectionPOStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: rows.length },
								{ value: "Queued", label: "Queued", count: rows.filter(row => row.status === "Queued").length },
								{
									value: "Inspected",
									label: "Inspected",
									count: rows.filter(row => row.status === "Inspected").length,
								},
								{
									value: "Returned",
									label: "Returned",
									count: rows.filter(row => row.status === "Returned").length,
								},
								{
									value: "Accepted",
									label: "Accepted",
									count: rows.filter(row => row.status === "Accepted").length,
								},
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search inspection number, PO, receipt number, supplier, or inspector"
						/>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Inspection No.</th>
									<th className="px-3 py-2 text-left">PO / Receipt</th>
									<th className="px-3 py-2 text-left">Supplier / Inspector</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Remarks</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isHydrating && rows.length === 0 ? (
									<tr>
										<td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
											Loading inspection records...
										</td>
									</tr>
								) : paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
											No inspection purchase-order records found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.inspectionNo}</td>
											<td className="px-3 py-2">
												<div>{row.poNo}</div>
												<div className="text-xs text-muted-foreground">{row.receiptNo || "—"}</div>
											</td>
											<td className="px-3 py-2">
												<div>{row.supplier}</div>
												<div className="text-xs text-muted-foreground">{row.inspector || "—"}</div>
											</td>
											<td className="px-3 py-2">
												<span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
													{row.status}
												</span>
											</td>
											<td className="px-3 py-2 text-xs text-muted-foreground">{row.remarks || "—"}</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={row}
													onView={setViewRecord}
													onEdit={openEdit}
													onDelete={handleDelete}
													customActions={[
														...(row.status === "Queued"
															? [
																	{
																		label: "Inspect",
																		onClick: (target: InspectionPORow) =>
																			updateStatus(target, "Inspected"),
																	},
															  ]
															: []),
														...(row.status === "Inspected"
															? [
																	{
																		label: "Accept",
																		onClick: (target: InspectionPORow) =>
																			updateStatus(target, "Accepted"),
																	},
																	{
																		label: "Return",
																		onClick: (target: InspectionPORow) =>
																			updateStatus(target, "Returned"),
																	},
															  ]
															: []),
													]}
												/>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</div>

					<ModulePagination
						page={page}
						totalPages={totalPages}
						onPageChange={setPage}
						pageSize={pageSize}
						onPageSizeChange={size => {
							setPageSize(size)
							setPage(1)
						}}
					/>
				</div>

				{error ? <p className="text-sm text-rose-600">{error}</p> : null}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Inspection Record"
				description="Left is the inspection form, right is the live document preview."
				createLabel="Create Inspection Record"
				form={<InspectionPurchaseOrderForm form={form} setForm={setForm} />}
				preview={<InspectionPurchaseOrderPreview form={form} />}
				onCreate={handleCreate}
				onSaveDraft={handleCreate}
				onReset={() => {
					setForm(buildEmptyRow())
					setFormError(null)
				}}
				error={formError}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={open => {
					setIsEditOpen(open)
					if (!open) {
						setEditingId(null)
						setFormError(null)
					}
				}}
				title="Edit Inspection Record"
				description="Update inspection details while keeping the preview in sync."
				createLabel="Save Changes"
				form={<InspectionPurchaseOrderForm form={editForm} setForm={setEditForm} />}
				preview={<InspectionPurchaseOrderPreview form={editForm} />}
				onCreate={handleEdit}
				error={formError}
			/>

			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={viewRecord.inspectionNo}
					description="Read-only view of the selected inspection record."
					createLabel="Close"
					form={null}
					preview={<InspectionPurchaseOrderPreview form={viewRecord} />}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
