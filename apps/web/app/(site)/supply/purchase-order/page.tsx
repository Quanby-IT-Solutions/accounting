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
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type PurchaseOrderStatus = "Pending" | "In Delivery" | "Completed" | "Cancelled"

type PurchaseOrderRow = {
	id: string
	poNo: string
	prNo: string
	obligationNo: string
	supplier: string
	totalAmount: string
	expectedDelivery: string
	status: PurchaseOrderStatus
}

const INITIAL_ROWS: PurchaseOrderRow[] = []

function buildEmptyRow(): PurchaseOrderRow {
	return {
		id: crypto.randomUUID(),
		poNo: `PO-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
		prNo: "",
		obligationNo: "",
		supplier: "",
		totalAmount: "0.00",
		expectedDelivery: new Date().toISOString().slice(0, 10),
		status: "Pending",
	}
}

function formatCurrency(value: string) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0))
}

function PurchaseOrderForm({
	form,
	setForm,
}: {
	form: PurchaseOrderRow
	setForm: React.Dispatch<React.SetStateAction<PurchaseOrderRow>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
				<p className="text-xs font-medium text-muted-foreground">Purchase Order Number</p>
				<p className="text-sm font-semibold text-slate-700">{form.poNo}</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.prNo}
					onChange={event => setForm(prev => ({ ...prev, prNo: event.target.value }))}
					placeholder="PR No."
				/>
				<Input
					value={form.obligationNo}
					onChange={event => setForm(prev => ({ ...prev, obligationNo: event.target.value }))}
					placeholder="Obligation No."
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.supplier}
					onChange={event => setForm(prev => ({ ...prev, supplier: event.target.value }))}
					placeholder="Supplier"
				/>
				<Input
					value={form.totalAmount}
					onChange={event => setForm(prev => ({ ...prev, totalAmount: event.target.value }))}
					placeholder="Total Amount"
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					type="date"
					value={form.expectedDelivery}
					onChange={event => setForm(prev => ({ ...prev, expectedDelivery: event.target.value }))}
				/>
				<select
					value={form.status}
					onChange={event => setForm(prev => ({ ...prev, status: event.target.value as PurchaseOrderStatus }))}
					className="h-10 w-full rounded-md border bg-background px-3 text-sm"
				>
					<option value="Pending">Pending</option>
					<option value="In Delivery">In Delivery</option>
					<option value="Completed">Completed</option>
					<option value="Cancelled">Cancelled</option>
				</select>
			</div>
		</div>
	)
}

function PurchaseOrderPreview({ form }: { form: PurchaseOrderRow }) {
	return (
		<div className="rounded-md border bg-white p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">PURCHASE ORDER</h4>
			<p className="mb-4 text-center text-[11px] text-muted-foreground">
				Supply procurement document linked to PR and obligation references
			</p>

			<div className="space-y-1">
				<p>
					<span className="font-semibold">PO NO.:</span> {form.poNo}
				</p>
				<p>
					<span className="font-semibold">PR NO.:</span> {form.prNo || "___"}
				</p>
				<p>
					<span className="font-semibold">OBLIGATION NO.:</span> {form.obligationNo || "___"}
				</p>
				<p>
					<span className="font-semibold">SUPPLIER:</span> {form.supplier || "___"}
				</p>
				<p>
					<span className="font-semibold">EXPECTED DELIVERY:</span> {form.expectedDelivery || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {form.status}
				</p>
			</div>

			<div className="mt-4 rounded-md border bg-slate-50 p-3">
				<p className="mb-2 font-semibold">Total Amount</p>
				<p className="text-sm font-semibold text-slate-800">{formatCurrency(form.totalAmount)}</p>
			</div>
		</div>
	)
}

export default function Page() {
	const { value: rows, setValue: setRows, isHydrating, error } = useGamCollectionState({
		moduleKey: "supply-purchase-order",
		collectionKey: "rows",
		initialValue: INITIAL_ROWS,
	})
	const [form, setForm] = useState<PurchaseOrderRow>(buildEmptyRow())
	const [editForm, setEditForm] = useState<PurchaseOrderRow>(buildEmptyRow())
	const [editingId, setEditingId] = useState<string | null>(null)
	const [viewRecord, setViewRecord] = useState<PurchaseOrderRow | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<PurchaseOrderStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			const needle = `${row.poNo} ${row.prNo} ${row.obligationNo} ${row.supplier}`.toLowerCase()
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

	function validate(current: PurchaseOrderRow) {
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

	function openEdit(row: PurchaseOrderRow) {
		setEditingId(row.id)
		setEditForm(row)
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleDelete(row: PurchaseOrderRow) {
		if (!window.confirm(`Delete ${row.poNo}?`)) return
		setRows(prev => prev.filter(existing => existing.id !== row.id))
	}

	function updateStatus(row: PurchaseOrderRow, status: PurchaseOrderStatus) {
		setRows(prev => prev.map(existing => (existing.id === row.id ? { ...existing, status } : existing)))
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Purchase Order"
			onCreate={() => {
				setForm(buildEmptyRow())
				setFormError(null)
				setIsCreateOpen(true)
			}}
			storyTitle="Supply Purchase Order User Stories"
			story="As a Supply Officer, I want to create and monitor purchase orders so delivery and inspection can proceed against approved procurement references."
			regulatoryBasis="TOR procurement workflow and supply-side purchase order control."
			schemaReference="gam_page_collections (supply-purchase-order / rows)"
			schemaColumns={[
				"id",
				"poNo",
				"prNo",
				"obligationNo",
				"supplier",
				"totalAmount",
				"expectedDelivery",
				"status",
			]}
			acceptanceChecks={[
				"Purchase order metrics and filters sit above the table.",
				"Create and edit actions open a preview-driven modal.",
				"Rows can move from pending to delivery to completed from the actions menu.",
			]}
		/>
	)

	return (
		<PsmsModulePage
			title="Supply Purchase Orders"
			description="Persist and manage purchase orders linked to PRs and obligation requests."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Purchase Orders"
						value={rows.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending"
						value={rows.filter(row => row.status === "Pending").length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="In Delivery"
						value={rows.filter(row => row.status === "In Delivery").length}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Completed"
						value={rows.filter(row => row.status === "Completed").length}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as PurchaseOrderStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: rows.length },
								{ value: "Pending", label: "Pending", count: rows.filter(row => row.status === "Pending").length },
								{
									value: "In Delivery",
									label: "In Delivery",
									count: rows.filter(row => row.status === "In Delivery").length,
								},
								{
									value: "Completed",
									label: "Completed",
									count: rows.filter(row => row.status === "Completed").length,
								},
								{
									value: "Cancelled",
									label: "Cancelled",
									count: rows.filter(row => row.status === "Cancelled").length,
								},
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search PO number, PR, obligation reference, or supplier"
						/>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">PO No.</th>
									<th className="px-3 py-2 text-left">PR / OBR</th>
									<th className="px-3 py-2 text-left">Supplier</th>
									<th className="px-3 py-2 text-right">Amount</th>
									<th className="px-3 py-2 text-left">Expected Delivery</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isHydrating && rows.length === 0 ? (
									<tr>
										<td colSpan={7} className="px-3 py-6 text-center text-sm text-muted-foreground">
											Loading purchase orders...
										</td>
									</tr>
								) : paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={7} className="px-3 py-6 text-center text-sm text-muted-foreground">
											No purchase orders found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.poNo}</td>
											<td className="px-3 py-2">
												<div>{row.prNo || "—"}</div>
												<div className="text-xs text-muted-foreground">{row.obligationNo || "—"}</div>
											</td>
											<td className="px-3 py-2">{row.supplier}</td>
											<td className="px-3 py-2 text-right">{formatCurrency(row.totalAmount)}</td>
											<td className="px-3 py-2">{row.expectedDelivery}</td>
											<td className="px-3 py-2">
												<span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
													{row.status}
												</span>
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={row}
													onView={setViewRecord}
													onEdit={openEdit}
													onDelete={handleDelete}
													customActions={[
														...(row.status === "Pending"
															? [
																	{
																		label: "Start Delivery",
																		onClick: (target: PurchaseOrderRow) =>
																			updateStatus(target, "In Delivery"),
																	},
															  ]
															: []),
														...(row.status === "In Delivery"
															? [
																	{
																		label: "Complete",
																		onClick: (target: PurchaseOrderRow) =>
																			updateStatus(target, "Completed"),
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
				title="Create Purchase Order"
				description="Left is the purchase order form, right is the live document preview."
				createLabel="Create Purchase Order"
				form={<PurchaseOrderForm form={form} setForm={setForm} />}
				preview={<PurchaseOrderPreview form={form} />}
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
				title="Edit Purchase Order"
				description="Update purchase-order details while keeping the preview in sync."
				createLabel="Save Changes"
				form={<PurchaseOrderForm form={editForm} setForm={setEditForm} />}
				preview={<PurchaseOrderPreview form={editForm} />}
				onCreate={handleEdit}
				error={formError}
			/>

			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={viewRecord.poNo}
					description="Read-only view of the selected purchase order."
					createLabel="Close"
					form={null}
					preview={<PurchaseOrderPreview form={viewRecord} />}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
