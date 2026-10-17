"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	DeliveryBox02Icon,
	File01Icon,
	PackageReceiveIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useCreateDeliveryReceiptMutation,
	useDeleteDeliveryReceiptMutation,
	useDeliveryReceiptsQuery,
	useSetDeliveryReceiptStatusMutation,
	useUpdateDeliveryReceiptMutation,
} from "@/features/gam/delivery-receipts/api/use-delivery-receipts"
import { useSupplyPurchaseOrdersQuery } from "@/features/gam/supply-purchase-orders/api/use-supply-purchase-orders"

type DeliveryReceiptStatus = "Draft" | "Confirmed" | "Inspected"

type DeliveryReceiptLineDraft = {
	itemDescription: string
	quantityReceived: string
	condition: string
	remarks: string
}

type DeliveryReceiptForm = {
	poNo: string
	deliveryDate: string
	status: DeliveryReceiptStatus
	lineItems: DeliveryReceiptLineDraft[]
}

type DeliveryReceiptRow = {
	id: string
	drNo: string
	poNo: string
	supplierId: number | null
	supplierName: string
	deliveryDate: string
	status: DeliveryReceiptStatus
	lineItems: Array<{
		id: number
		lineNo: number
		itemDescription: string
		quantityReceived: string
		condition: string
		remarks: string
	}>
	createdAt: string
	updatedAt: string
}

type SupplyPurchaseOrderLookup = {
	poNo: string
	supplierId: number | null
	supplierName: string
	expectedDeliveryDate: string
	status: string
	lineItems: Array<{
		itemDescription: string
		quantity: string
		unitPrice: string
	}>
}

const DELIVERY_RECEIPT_STATUSES: DeliveryReceiptStatus[] = ["Draft", "Confirmed", "Inspected"]

const EMPTY_LINE: DeliveryReceiptLineDraft = {
	itemDescription: "",
	quantityReceived: "1",
	condition: "Good",
	remarks: "",
}

const EMPTY_FORM: DeliveryReceiptForm = {
	poNo: "",
	deliveryDate: new Date().toISOString().slice(0, 10),
	status: "Draft",
	lineItems: [],
}

function mapSupplyPurchaseOrderItemsToReceiptLines(order?: SupplyPurchaseOrderLookup) {
	if (!order) return []
	return order.lineItems.map(line => ({
		itemDescription: line.itemDescription,
		quantityReceived: line.quantity,
		condition: "Good",
		remarks: "",
	}))
}

function DeliveryReceiptFormPanel({
	form,
	setForm,
	supplyPurchaseOrders,
	lineDraft,
	setLineDraft,
	onAddLine,
	onRemoveLine,
	onSelectPurchaseOrder,
}: {
	form: DeliveryReceiptForm
	setForm: React.Dispatch<React.SetStateAction<DeliveryReceiptForm>>
	supplyPurchaseOrders: SupplyPurchaseOrderLookup[]
	lineDraft: DeliveryReceiptLineDraft
	setLineDraft: React.Dispatch<React.SetStateAction<DeliveryReceiptLineDraft>>
	onAddLine: () => void
	onRemoveLine: (index: number) => void
	onSelectPurchaseOrder: (poNo: string) => void
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
				<p className="text-muted-foreground text-xs font-medium">Delivery Receipt Number</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<select
					value={form.poNo}
					onChange={event => onSelectPurchaseOrder(event.target.value)}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					<option value="">Select supply purchase order *</option>
					{supplyPurchaseOrders.map(order => (
						<option key={order.poNo} value={order.poNo}>
							{order.poNo} — {order.supplierName}
						</option>
					))}
				</select>
				<Input
					type="date"
					value={form.deliveryDate}
					onChange={event => setForm(prev => ({ ...prev, deliveryDate: event.target.value }))}
				/>
			</div>

			<select
				value={form.status}
				onChange={event =>
					setForm(prev => ({ ...prev, status: event.target.value as DeliveryReceiptStatus }))
				}
				className="bg-background h-10 w-full rounded-md border px-3 text-sm"
			>
				{DELIVERY_RECEIPT_STATUSES.map(status => (
					<option key={status} value={status}>
						{status}
					</option>
				))}
			</select>

			<div className="bg-muted rounded-lg border p-4">
				<div className="mb-3 flex items-center justify-between gap-2">
					<div>
						<p className="text-sm font-semibold">Received Line Items</p>
						<p className="text-muted-foreground text-xs">
							Start from the purchase order lines, then adjust received quantities or conditions.
						</p>
					</div>
					<p className="text-muted-foreground text-xs">{form.lineItems.length} line(s)</p>
				</div>

				<div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_120px_140px_minmax(0,1fr)_auto]">
					<Input
						value={lineDraft.itemDescription}
						onChange={event =>
							setLineDraft(prev => ({ ...prev, itemDescription: event.target.value }))
						}
						placeholder="Item description"
					/>
					<Input
						type="number"
						step="0.01"
						value={lineDraft.quantityReceived}
						onChange={event =>
							setLineDraft(prev => ({ ...prev, quantityReceived: event.target.value }))
						}
						placeholder="Qty received"
					/>
					<Input
						value={lineDraft.condition}
						onChange={event => setLineDraft(prev => ({ ...prev, condition: event.target.value }))}
						placeholder="Condition"
					/>
					<Input
						value={lineDraft.remarks}
						onChange={event => setLineDraft(prev => ({ ...prev, remarks: event.target.value }))}
						placeholder="Remarks"
					/>
					<button
						type="button"
						onClick={onAddLine}
						className="rounded-md border px-3 py-2 text-sm font-medium"
					>
						Add Line
					</button>
				</div>

				<div className="mt-3 overflow-x-auto">
					<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
						<thead className="bg-background">
							<tr>
								<th className="px-3 py-2 text-left">Description</th>
								<th className="px-3 py-2 text-right">Qty Received</th>
								<th className="px-3 py-2 text-left">Condition</th>
								<th className="px-3 py-2 text-left">Remarks</th>
								<th className="px-3 py-2 text-right">Action</th>
							</tr>
						</thead>
						<tbody>
							{form.lineItems.length === 0 ? (
								<tr>
									<td colSpan={5} className="text-muted-foreground px-3 py-4 text-center">
										No receipt lines added yet.
									</td>
								</tr>
							) : (
								form.lineItems.map((line, index) => (
									<tr key={`${line.itemDescription}-${index}`} className="border-b">
										<td className="px-3 py-2">{line.itemDescription}</td>
										<td className="px-3 py-2 text-right">{line.quantityReceived}</td>
										<td className="px-3 py-2">{line.condition || "—"}</td>
										<td className="px-3 py-2">{line.remarks || "—"}</td>
										<td className="px-3 py-2 text-right">
											<button
												type="button"
												onClick={() => onRemoveLine(index)}
												className="text-sm text-rose-600 dark:text-rose-400"
											>
												Remove
											</button>
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			</div>
		</div>
	)
}

function DeliveryReceiptPreview({
	referenceNumber,
	form,
	supplyOrder,
}: {
	referenceNumber?: string
	form: DeliveryReceiptForm
	supplyOrder?: SupplyPurchaseOrderLookup
}) {
	return (
		<div className="bg-background rounded-md border p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">DELIVERY RECEIPT</h4>
			<p className="text-muted-foreground mb-4 text-center text-[11px]">
				Receiving document tied to a supply purchase order and inspected quantities
			</p>

			<div className="grid gap-1 md:grid-cols-2">
				<p>
					<span className="font-semibold">DR NO.:</span>{" "}
					{referenceNumber || "Auto-generated on save"}
				</p>
				<p>
					<span className="font-semibold">SUPPLY PO NO.:</span> {form.poNo || "___"}
				</p>
				<p>
					<span className="font-semibold">SUPPLIER:</span> {supplyOrder?.supplierName || "___"}
				</p>
				<p>
					<span className="font-semibold">EXPECTED DELIVERY:</span>{" "}
					{supplyOrder?.expectedDeliveryDate || "___"}
				</p>
				<p>
					<span className="font-semibold">DELIVERY DATE:</span> {form.deliveryDate || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {form.status}
				</p>
			</div>

			<div className="mt-4 overflow-hidden rounded-md border">
				<table className="min-w-full divide-y divide-gray-200 text-xs">
					<thead className="bg-muted">
						<tr>
							<th className="px-3 py-2 text-left">Description</th>
							<th className="px-3 py-2 text-right">Qty Received</th>
							<th className="px-3 py-2 text-left">Condition</th>
							<th className="px-3 py-2 text-left">Remarks</th>
						</tr>
					</thead>
					<tbody>
						{form.lineItems.length === 0 ? (
							<tr>
								<td colSpan={4} className="text-muted-foreground px-3 py-4 text-center">
									No receipt lines yet.
								</td>
							</tr>
						) : (
							form.lineItems.map((line, index) => (
								<tr key={`${line.itemDescription}-${index}`} className="border-b">
									<td className="px-3 py-2">{line.itemDescription}</td>
									<td className="px-3 py-2 text-right">{line.quantityReceived}</td>
									<td className="px-3 py-2">{line.condition || "—"}</td>
									<td className="px-3 py-2">{line.remarks || "—"}</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>
		</div>
	)
}

export default function Page() {
	const query = useDeliveryReceiptsQuery()
	const supplyPurchaseOrdersQuery = useSupplyPurchaseOrdersQuery()
	const createMutation = useCreateDeliveryReceiptMutation()
	const updateMutation = useUpdateDeliveryReceiptMutation()
	const deleteMutation = useDeleteDeliveryReceiptMutation()
	const statusMutation = useSetDeliveryReceiptStatusMutation()

	const rows = (query.data ?? []) as DeliveryReceiptRow[]
	const supplyPurchaseOrders = (supplyPurchaseOrdersQuery.data ?? []) as SupplyPurchaseOrderLookup[]
	const supplyPurchaseOrderByNo = useMemo(
		() => new Map(supplyPurchaseOrders.map(order => [order.poNo, order])),
		[supplyPurchaseOrders]
	)

	const [form, setForm] = useState<DeliveryReceiptForm>(EMPTY_FORM)
	const [editForm, setEditForm] = useState<DeliveryReceiptForm>(EMPTY_FORM)
	const [lineDraft, setLineDraft] = useState<DeliveryReceiptLineDraft>(EMPTY_LINE)
	const [editLineDraft, setEditLineDraft] = useState<DeliveryReceiptLineDraft>(EMPTY_LINE)
	const [editingRecord, setEditingRecord] = useState<DeliveryReceiptRow | null>(null)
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
			if (statusFilter !== "All" && row.status !== statusFilter) return false
			if (!search.trim()) return true
			const needle = search.toLowerCase()
			const haystack = `${row.drNo} ${row.poNo} ${row.supplierName}`.toLowerCase()
			return haystack.includes(needle)
		})
	}, [rows, search, statusFilter])

	const metrics = useMemo(
		() => ({
			total: rows.length,
			draft: rows.filter(row => row.status === "Draft").length,
			confirmed: rows.filter(row => row.status === "Confirmed").length,
			inspected: rows.filter(row => row.status === "Inspected").length,
		}),
		[rows]
	)

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function validate(current: DeliveryReceiptForm) {
		if (!current.poNo.trim()) return "Supply purchase order is required."
		if (!current.deliveryDate.trim()) return "Delivery date is required."
		if (current.lineItems.length === 0) return "At least one receipt line is required."
		if (
			current.lineItems.some(
				line => !line.itemDescription.trim() || Number(line.quantityReceived) <= 0
			)
		) {
			return "Each receipt line must have an item description and a positive received quantity."
		}
		return null
	}

	function resetCreateForm() {
		setForm(EMPTY_FORM)
		setLineDraft(EMPTY_LINE)
		setFormError(null)
	}

	function applyPurchaseOrderSelection(
		poNo: string,
		setTarget: React.Dispatch<React.SetStateAction<DeliveryReceiptForm>>
	) {
		const selectedOrder = supplyPurchaseOrderByNo.get(poNo)
		setTarget(prev => ({
			...prev,
			poNo,
			lineItems: mapSupplyPurchaseOrderItemsToReceiptLines(selectedOrder),
		}))
	}

	function addLine(
		draft: DeliveryReceiptLineDraft,
		setTarget: React.Dispatch<React.SetStateAction<DeliveryReceiptForm>>,
		setDraft: React.Dispatch<React.SetStateAction<DeliveryReceiptLineDraft>>
	) {
		if (!draft.itemDescription.trim()) {
			setFormError("Line item description is required.")
			return
		}
		if (Number(draft.quantityReceived) <= 0) {
			setFormError("Received quantity must be greater than zero.")
			return
		}

		setTarget(prev => ({ ...prev, lineItems: [...prev.lineItems, draft] }))
		setDraft(EMPTY_LINE)
		setFormError(null)
	}

	function removeLine(
		index: number,
		setTarget: React.Dispatch<React.SetStateAction<DeliveryReceiptForm>>
	) {
		setTarget(prev => ({
			...prev,
			lineItems: prev.lineItems.filter((_, currentIndex) => currentIndex !== index),
		}))
	}

	async function handleCreate() {
		const validationError = validate(form)
		if (validationError) {
			setFormError(validationError)
			return
		}

		const supplyOrder = supplyPurchaseOrderByNo.get(form.poNo)

		try {
			await createMutation.mutateAsync({
				poNo: form.poNo,
				supplierId: supplyOrder?.supplierId ?? undefined,
				deliveryDate: form.deliveryDate,
				status: form.status,
				lineItems: form.lineItems.map(line => ({
					itemDescription: line.itemDescription.trim(),
					quantityReceived: Number(line.quantityReceived).toFixed(2),
					condition: line.condition.trim() || undefined,
					remarks: line.remarks.trim() || undefined,
				})),
			})
			toast.success("Delivery receipt created.")
			resetCreateForm()
			setIsCreateOpen(false)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to create delivery receipt.")
		}
	}

	function openEdit(record: DeliveryReceiptRow) {
		setEditingRecord(record)
		setEditForm({
			poNo: record.poNo,
			deliveryDate: record.deliveryDate,
			status: record.status,
			lineItems: record.lineItems.map(line => ({
				itemDescription: line.itemDescription,
				quantityReceived: line.quantityReceived,
				condition: line.condition,
				remarks: line.remarks,
			})),
		})
		setEditLineDraft(EMPTY_LINE)
		setFormError(null)
		setIsEditOpen(true)
	}

	async function handleEdit() {
		if (!editingRecord) return
		const validationError = validate(editForm)
		if (validationError) {
			setFormError(validationError)
			return
		}

		const supplyOrder = supplyPurchaseOrderByNo.get(editForm.poNo)

		try {
			await updateMutation.mutateAsync({
				id: editingRecord.drNo,
				poNo: editForm.poNo,
				supplierId: supplyOrder?.supplierId ?? undefined,
				deliveryDate: editForm.deliveryDate,
				status: editForm.status,
				lineItems: editForm.lineItems.map(line => ({
					itemDescription: line.itemDescription.trim(),
					quantityReceived: Number(line.quantityReceived).toFixed(2),
					condition: line.condition.trim() || undefined,
					remarks: line.remarks.trim() || undefined,
				})),
			})
			toast.success("Delivery receipt updated.")
			setEditingRecord(null)
			setIsEditOpen(false)
			setFormError(null)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to update delivery receipt.")
		}
	}

	async function handleDelete(record: DeliveryReceiptRow) {
		if (!window.confirm(`Delete ${record.drNo}?`)) return
		try {
			await deleteMutation.mutateAsync({ id: record.drNo })
			toast.success(`${record.drNo} deleted.`)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to delete delivery receipt.")
		}
	}

	async function updateStatus(record: DeliveryReceiptRow, status: DeliveryReceiptStatus) {
		try {
			await statusMutation.mutateAsync({ id: record.drNo, status })
			toast.success(`${record.drNo} moved to ${status}.`)
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to update delivery receipt status."
			)
		}
	}

	const isLoading = query.isLoading || supplyPurchaseOrdersQuery.isLoading

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Delivery Receipt"
			onCreate={() => {
				resetCreateForm()
				setIsCreateOpen(true)
			}}
			storyTitle="Delivery Receipt User Stories"
			story="As a Supply Officer, I want to receive delivered goods against the purchase order so quantities, conditions, and receipt status are recorded end-to-end."
			regulatoryBasis="Procurement Ops T3 requirement for delivery receipts linked to supply purchase orders."
			schemaReference="delivery_receipts"
			schemaColumns={["dr_no", "po_id", "supplier_id", "delivery_date", "status"]}
			acceptanceChecks={[
				"Delivery receipts are backed by ORPC hooks and normalized receipt tables.",
				"Receipt lines can be created, edited, and viewed with persisted quantities and remarks.",
				"Receipt lifecycle uses Draft, Confirmed, and Inspected statuses.",
			]}
		/>
	)

	if (isLoading && rows.length === 0) {
		return (
			<PsmsModulePage
				title="Delivery Receipts"
				description="Receive delivered goods against supply purchase orders and track inspection readiness."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Delivery Receipts"
			description="Receive delivered goods against supply purchase orders and track inspection readiness."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Delivery Receipts"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={DeliveryBox02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Confirmed"
						value={metrics.confirmed}
						icon={<HugeiconsIcon icon={PackageReceiveIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Inspected"
						value={metrics.inspected}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as DeliveryReceiptStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "Confirmed", label: "Confirmed", count: metrics.confirmed },
								{ value: "Inspected", label: "Inspected", count: metrics.inspected },
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search delivery receipt number, PO number, or supplier"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">DR No.</th>
									<th className="px-3 py-2 text-left">PO / Supplier</th>
									<th className="px-3 py-2 text-left">Delivery Date</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Lines</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={6} className="text-muted-foreground px-3 py-6 text-center">
											No delivery receipts found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.drNo}</td>
											<td className="px-3 py-2">
												<div>{row.poNo || "—"}</div>
												<div className="text-muted-foreground text-xs">
													{row.supplierName || "—"}
												</div>
											</td>
											<td className="px-3 py-2">{row.deliveryDate || "—"}</td>
											<td className="px-3 py-2">
												<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
													{row.status}
												</span>
											</td>
											<td className="px-3 py-2">{row.lineItems.length}</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={row}
													onView={setViewRecord}
													onEdit={openEdit}
													onDelete={handleDelete}
													customActions={[
														...(row.status === "Draft"
															? [
																	{
																		label: "Confirm",
																		onClick: (target: DeliveryReceiptRow) =>
																			void updateStatus(target, "Confirmed"),
																	},
																]
															: []),
														...(row.status === "Confirmed"
															? [
																	{
																		label: "Mark Inspected",
																		onClick: (target: DeliveryReceiptRow) =>
																			void updateStatus(target, "Inspected"),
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
					</RecordTableViewport>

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

				{query.error ? (
					<p className="text-sm text-rose-600 dark:text-rose-400">
						Failed to load delivery receipts.
					</p>
				) : null}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Delivery Receipt"
				description="Receive goods against a supply purchase order and record delivered quantities."
				createLabel="Create Delivery Receipt"
				form={
					<DeliveryReceiptFormPanel
						form={form}
						setForm={setForm}
						supplyPurchaseOrders={supplyPurchaseOrders}
						lineDraft={lineDraft}
						setLineDraft={setLineDraft}
						onAddLine={() => addLine(lineDraft, setForm, setLineDraft)}
						onRemoveLine={index => removeLine(index, setForm)}
						onSelectPurchaseOrder={poNo => applyPurchaseOrderSelection(poNo, setForm)}
					/>
				}
				preview={
					<DeliveryReceiptPreview
						form={form}
						supplyOrder={supplyPurchaseOrderByNo.get(form.poNo)}
					/>
				}
				onCreate={handleCreate}
				onReset={resetCreateForm}
				error={formError}
				isLoading={createMutation.isPending}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={open => {
					setIsEditOpen(open)
					if (!open) {
						setEditingRecord(null)
						setFormError(null)
					}
				}}
				title="Edit Delivery Receipt"
				description="Update received quantities, remarks, and receipt status."
				createLabel="Save Changes"
				form={
					<DeliveryReceiptFormPanel
						form={editForm}
						setForm={setEditForm}
						supplyPurchaseOrders={supplyPurchaseOrders}
						lineDraft={editLineDraft}
						setLineDraft={setEditLineDraft}
						onAddLine={() => addLine(editLineDraft, setEditForm, setEditLineDraft)}
						onRemoveLine={index => removeLine(index, setEditForm)}
						onSelectPurchaseOrder={poNo => applyPurchaseOrderSelection(poNo, setEditForm)}
					/>
				}
				preview={
					<DeliveryReceiptPreview
						referenceNumber={editingRecord?.drNo}
						form={editForm}
						supplyOrder={supplyPurchaseOrderByNo.get(editForm.poNo)}
					/>
				}
				onCreate={handleEdit}
				error={formError}
				isLoading={updateMutation.isPending}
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
					preview={
						<DeliveryReceiptPreview
							referenceNumber={viewRecord.drNo}
							form={{
								poNo: viewRecord.poNo,
								deliveryDate: viewRecord.deliveryDate,
								status: viewRecord.status,
								lineItems: viewRecord.lineItems.map(line => ({
									itemDescription: line.itemDescription,
									quantityReceived: line.quantityReceived,
									condition: line.condition,
									remarks: line.remarks,
								})),
							}}
							supplyOrder={supplyPurchaseOrderByNo.get(viewRecord.poNo)}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
