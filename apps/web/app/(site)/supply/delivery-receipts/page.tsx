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

type DeliveryReceiptStatus = "Received" | "For Inspection" | "Approved" | "Returned"

type DeliveryReceiptRow = {
	id: string
	drNo: string
	poNo: string
	supplier: string
	receivedBy: string
	receiptDate: string
	status: DeliveryReceiptStatus
}

const INITIAL_ROWS: DeliveryReceiptRow[] = []

function buildEmptyRow(): DeliveryReceiptRow {
	return {
		id: crypto.randomUUID(),
		drNo: `DR-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
		poNo: "",
		supplier: "",
		receivedBy: "",
		receiptDate: new Date().toISOString().slice(0, 10),
		status: "Received",
	}
}

function DeliveryReceiptForm({
	form,
	setForm,
}: {
	form: DeliveryReceiptRow
	setForm: React.Dispatch<React.SetStateAction<DeliveryReceiptRow>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
				<p className="text-xs font-medium text-muted-foreground">Delivery Receipt Number</p>
				<p className="text-sm font-semibold text-slate-700">{form.drNo}</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.poNo}
					onChange={event => setForm(prev => ({ ...prev, poNo: event.target.value }))}
					placeholder="PO No."
				/>
				<Input
					value={form.supplier}
					onChange={event => setForm(prev => ({ ...prev, supplier: event.target.value }))}
					placeholder="Supplier"
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					value={form.receivedBy}
					onChange={event => setForm(prev => ({ ...prev, receivedBy: event.target.value }))}
					placeholder="Received By"
				/>
				<Input
					type="date"
					value={form.receiptDate}
					onChange={event => setForm(prev => ({ ...prev, receiptDate: event.target.value }))}
				/>
			</div>

			<select
				value={form.status}
				onChange={event => setForm(prev => ({ ...prev, status: event.target.value as DeliveryReceiptStatus }))}
				className="h-10 w-full rounded-md border bg-background px-3 text-sm"
			>
				<option value="Received">Received</option>
				<option value="For Inspection">For Inspection</option>
				<option value="Approved">Approved</option>
				<option value="Returned">Returned</option>
			</select>
		</div>
	)
}

function DeliveryReceiptPreview({ form }: { form: DeliveryReceiptRow }) {
	return (
		<div className="rounded-md border bg-white p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">DELIVERY RECEIPT</h4>
			<p className="mb-4 text-center text-[11px] text-muted-foreground">
				Supply receiving confirmation linked to procurement and inspection workflow
			</p>

			<div className="space-y-1">
				<p>
					<span className="font-semibold">DR NO.:</span> {form.drNo}
				</p>
				<p>
					<span className="font-semibold">PO NO.:</span> {form.poNo || "___"}
				</p>
				<p>
					<span className="font-semibold">SUPPLIER:</span> {form.supplier || "___"}
				</p>
				<p>
					<span className="font-semibold">RECEIVED BY:</span> {form.receivedBy || "___"}
				</p>
				<p>
					<span className="font-semibold">RECEIPT DATE:</span> {form.receiptDate || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {form.status}
				</p>
			</div>
		</div>
	)
}

export default function Page() {
	const { value: rows, setValue: setRows, isHydrating, error } = useGamCollectionState({
		moduleKey: "supply-delivery-receipts",
		collectionKey: "rows",
		initialValue: INITIAL_ROWS,
	})
	const [form, setForm] = useState<DeliveryReceiptRow>(buildEmptyRow())
	const [editForm, setEditForm] = useState<DeliveryReceiptRow>(buildEmptyRow())
	const [editingId, setEditingId] = useState<string | null>(null)
	const [viewRecord, setViewRecord] = useState<DeliveryReceiptRow | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<DeliveryReceiptStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			const needle = `${row.drNo} ${row.poNo} ${row.supplier} ${row.receivedBy}`.toLowerCase()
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

	function validate(current: DeliveryReceiptRow) {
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

	function openEdit(row: DeliveryReceiptRow) {
		setEditingId(row.id)
		setEditForm(row)
		setFormError(null)
		setIsEditOpen(true)
	}

	function handleDelete(row: DeliveryReceiptRow) {
		if (!window.confirm(`Delete ${row.drNo}?`)) return
		setRows(prev => prev.filter(existing => existing.id !== row.id))
	}

	function updateStatus(row: DeliveryReceiptRow, status: DeliveryReceiptStatus) {
		setRows(prev => prev.map(existing => (existing.id === row.id ? { ...existing, status } : existing)))
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Delivery Receipt"
			onCreate={() => {
				setForm(buildEmptyRow())
				setFormError(null)
				setIsCreateOpen(true)
			}}
			storyTitle="Delivery Receipt User Stories"
			story="As a Supply Officer, I want to record delivery receipts so receiving, inspection, and accounting can trace the same delivery document."
			regulatoryBasis="TOR delivery and receiving control for procurement completion."
			schemaReference="gam_page_collections (supply-delivery-receipts / rows)"
			schemaColumns={[
				"id",
				"drNo",
				"poNo",
				"supplier",
				"receivedBy",
				"receiptDate",
				"status",
			]}
			acceptanceChecks={[
				"Delivery-receipt metrics and filter tabs sit above the table.",
				"Create and edit actions open a document-style modal with preview.",
				"Rows can move from received to inspection to approved from the actions menu.",
			]}
		/>
	)

	return (
		<PsmsModulePage
			title="Delivery Receipts"
			description="Persist delivery-receipt confirmations linked to purchase orders and inspection workflows."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Receipts"
						value={rows.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Received"
						value={rows.filter(row => row.status === "Received").length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="For Inspection"
						value={rows.filter(row => row.status === "For Inspection").length}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={rows.filter(row => row.status === "Approved").length}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as DeliveryReceiptStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: rows.length },
								{
									value: "Received",
									label: "Received",
									count: rows.filter(row => row.status === "Received").length,
								},
								{
									value: "For Inspection",
									label: "For Inspection",
									count: rows.filter(row => row.status === "For Inspection").length,
								},
								{
									value: "Approved",
									label: "Approved",
									count: rows.filter(row => row.status === "Approved").length,
								},
								{
									value: "Returned",
									label: "Returned",
									count: rows.filter(row => row.status === "Returned").length,
								},
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search delivery receipt number, PO, supplier, or receiver"
						/>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">DR No.</th>
									<th className="px-3 py-2 text-left">PO No.</th>
									<th className="px-3 py-2 text-left">Supplier / Receiver</th>
									<th className="px-3 py-2 text-left">Receipt Date</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{isHydrating && rows.length === 0 ? (
									<tr>
										<td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
											Loading delivery receipts...
										</td>
									</tr>
								) : paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
											No delivery receipts found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.drNo}</td>
											<td className="px-3 py-2">{row.poNo}</td>
											<td className="px-3 py-2">
												<div>{row.supplier}</div>
												<div className="text-xs text-muted-foreground">{row.receivedBy || "—"}</div>
											</td>
											<td className="px-3 py-2">{row.receiptDate}</td>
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
														...(row.status === "Received"
															? [
																	{
																		label: "Send for Inspection",
																		onClick: (target: DeliveryReceiptRow) =>
																			updateStatus(target, "For Inspection"),
																	},
															  ]
															: []),
														...(row.status === "For Inspection"
															? [
																	{
																		label: "Approve",
																		onClick: (target: DeliveryReceiptRow) =>
																			updateStatus(target, "Approved"),
																	},
																	{
																		label: "Return",
																		onClick: (target: DeliveryReceiptRow) =>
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
				title="Create Delivery Receipt"
				description="Left is the delivery receipt form, right is the live document preview."
				createLabel="Create Delivery Receipt"
				form={<DeliveryReceiptForm form={form} setForm={setForm} />}
				preview={<DeliveryReceiptPreview form={form} />}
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
				title="Edit Delivery Receipt"
				description="Update delivery receipt details while keeping the preview in sync."
				createLabel="Save Changes"
				form={<DeliveryReceiptForm form={editForm} setForm={setEditForm} />}
				preview={<DeliveryReceiptPreview form={editForm} />}
				onCreate={handleEdit}
				error={formError}
			/>

			{viewRecord ? (
				<CreateRecordModal
					open={!!viewRecord}
					onOpenChange={open => {
						if (!open) setViewRecord(null)
					}}
					title={viewRecord.drNo}
					description="Read-only view of the selected delivery receipt."
					createLabel="Close"
					form={null}
					preview={<DeliveryReceiptPreview form={viewRecord} />}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
