"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	SearchList01Icon,
	Task01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useCreateInspectionPurchaseOrderMutation,
	useDeleteInspectionPurchaseOrderMutation,
	useInspectionPurchaseOrdersQuery,
	useSetInspectionPurchaseOrderStatusMutation,
	useUpdateInspectionPurchaseOrderMutation,
} from "@/features/gam/inspection-purchase-orders/api/use-inspection-purchase-orders"
import { useSupplyPurchaseOrdersQuery } from "@/features/gam/supply-purchase-orders/api/use-supply-purchase-orders"

type InspectionPurchaseOrderStatus = "Pending Inspection" | "Under Review" | "Accepted" | "Rejected"

type InspectionPurchaseOrderRow = {
	id: string
	inspectionPoNo: string
	supplyPoNo: string
	supplierName: string
	inspectorName: string
	inspectionDate: string
	findings: string
	status: InspectionPurchaseOrderStatus
	createdAt: string
	updatedAt: string
}

type InspectionPurchaseOrderForm = {
	supplyPoNo: string
	inspectorName: string
	inspectionDate: string
	findings: string
	status: InspectionPurchaseOrderStatus
}

type SupplyPurchaseOrderLookup = {
	poNo: string
	supplierName: string
	totalAmount: string
	expectedDeliveryDate: string
	status: string
}

const INSPECTION_PURCHASE_ORDER_STATUSES: InspectionPurchaseOrderStatus[] = [
	"Pending Inspection",
	"Under Review",
	"Accepted",
	"Rejected",
]

const EMPTY_FORM: InspectionPurchaseOrderForm = {
	supplyPoNo: "",
	inspectorName: "",
	inspectionDate: new Date().toISOString().slice(0, 10),
	findings: "",
	status: "Pending Inspection",
}

function formatCurrency(value: string) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
		Number(value || 0)
	)
}

function InspectionPurchaseOrderFormPanel({
	form,
	setForm,
	supplyPurchaseOrders,
}: {
	form: InspectionPurchaseOrderForm
	setForm: React.Dispatch<React.SetStateAction<InspectionPurchaseOrderForm>>
	supplyPurchaseOrders: SupplyPurchaseOrderLookup[]
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
				<p className="text-muted-foreground text-xs font-medium">Inspection PO Number</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<select
					value={form.supplyPoNo}
					onChange={event => setForm(prev => ({ ...prev, supplyPoNo: event.target.value }))}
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
					value={form.inspectorName}
					onChange={event => setForm(prev => ({ ...prev, inspectorName: event.target.value }))}
					placeholder="Inspector name *"
				/>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<Input
					type="date"
					value={form.inspectionDate}
					onChange={event => setForm(prev => ({ ...prev, inspectionDate: event.target.value }))}
				/>
				<select
					value={form.status}
					onChange={event =>
						setForm(prev => ({
							...prev,
							status: event.target.value as InspectionPurchaseOrderStatus,
						}))
					}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					{INSPECTION_PURCHASE_ORDER_STATUSES.map(status => (
						<option key={status} value={status}>
							{status}
						</option>
					))}
				</select>
			</div>

			<Textarea
				value={form.findings}
				onChange={event => setForm(prev => ({ ...prev, findings: event.target.value }))}
				rows={7}
				placeholder="Inspection findings, observed issues, or acceptance notes"
			/>
		</div>
	)
}

function InspectionPurchaseOrderPreview({
	referenceNumber,
	form,
	supplyOrder,
}: {
	referenceNumber?: string
	form: InspectionPurchaseOrderForm
	supplyOrder?: SupplyPurchaseOrderLookup
}) {
	return (
		<div className="bg-background rounded-md border p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">
				INSPECTION PURCHASE ORDER
			</h4>
			<p className="text-muted-foreground mb-4 text-center text-[11px]">
				Inspection work order tied to a supply purchase order and receiving outcome
			</p>

			<div className="grid gap-1 md:grid-cols-2">
				<p>
					<span className="font-semibold">INSPECTION PO NO.:</span>{" "}
					{referenceNumber || "Auto-generated on save"}
				</p>
				<p>
					<span className="font-semibold">SUPPLY PO NO.:</span> {form.supplyPoNo || "___"}
				</p>
				<p>
					<span className="font-semibold">SUPPLIER:</span> {supplyOrder?.supplierName || "___"}
				</p>
				<p>
					<span className="font-semibold">PO VALUE:</span>{" "}
					{supplyOrder ? formatCurrency(supplyOrder.totalAmount) : "___"}
				</p>
				<p>
					<span className="font-semibold">INSPECTOR:</span> {form.inspectorName || "___"}
				</p>
				<p>
					<span className="font-semibold">INSPECTION DATE:</span> {form.inspectionDate || "___"}
				</p>
				<p>
					<span className="font-semibold">STATUS:</span> {form.status}
				</p>
			</div>

			<div className="bg-muted mt-4 rounded-md border p-3">
				<p className="mb-2 font-semibold">Findings</p>
				<p className="text-[11px] leading-5 whitespace-pre-wrap text-slate-700">
					{form.findings || "No findings entered."}
				</p>
			</div>
		</div>
	)
}

export default function Page() {
	const query = useInspectionPurchaseOrdersQuery()
	const supplyPurchaseOrdersQuery = useSupplyPurchaseOrdersQuery()
	const createMutation = useCreateInspectionPurchaseOrderMutation()
	const updateMutation = useUpdateInspectionPurchaseOrderMutation()
	const deleteMutation = useDeleteInspectionPurchaseOrderMutation()
	const statusMutation = useSetInspectionPurchaseOrderStatusMutation()

	const rows = (query.data ?? []) as InspectionPurchaseOrderRow[]
	const supplyPurchaseOrders = (supplyPurchaseOrdersQuery.data ?? []) as SupplyPurchaseOrderLookup[]
	const supplyPurchaseOrderByNo = useMemo(
		() => new Map(supplyPurchaseOrders.map(order => [order.poNo, order])),
		[supplyPurchaseOrders]
	)

	const [form, setForm] = useState<InspectionPurchaseOrderForm>(EMPTY_FORM)
	const [editForm, setEditForm] = useState<InspectionPurchaseOrderForm>(EMPTY_FORM)
	const [editingRecord, setEditingRecord] = useState<InspectionPurchaseOrderRow | null>(null)
	const [viewRecord, setViewRecord] = useState<InspectionPurchaseOrderRow | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<InspectionPurchaseOrderStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			if (statusFilter !== "All" && row.status !== statusFilter) return false
			if (!search.trim()) return true
			const needle = search.toLowerCase()
			const haystack =
				`${row.inspectionPoNo} ${row.supplyPoNo} ${row.supplierName} ${row.inspectorName}`.toLowerCase()
			return haystack.includes(needle)
		})
	}, [rows, search, statusFilter])

	const metrics = useMemo(
		() => ({
			total: rows.length,
			pending: rows.filter(row => row.status === "Pending Inspection").length,
			underReview: rows.filter(row => row.status === "Under Review").length,
			accepted: rows.filter(row => row.status === "Accepted").length,
			rejected: rows.filter(row => row.status === "Rejected").length,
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

	function validate(current: InspectionPurchaseOrderForm) {
		if (!current.supplyPoNo.trim()) return "Supply purchase order is required."
		if (!current.inspectorName.trim()) return "Inspector name is required."
		if (!current.inspectionDate.trim()) return "Inspection date is required."
		return null
	}

	function resetCreateForm() {
		setForm(EMPTY_FORM)
		setFormError(null)
	}

	async function handleCreate() {
		const validationError = validate(form)
		if (validationError) {
			setFormError(validationError)
			return
		}

		try {
			await createMutation.mutateAsync({
				supplyPoNo: form.supplyPoNo,
				inspectorName: form.inspectorName.trim(),
				inspectionDate: form.inspectionDate,
				findings: form.findings.trim() || undefined,
				status: form.status,
			})
			toast.success("Inspection purchase order created.")
			resetCreateForm()
			setIsCreateOpen(false)
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Failed to create inspection purchase order."
			)
		}
	}

	function openEdit(record: InspectionPurchaseOrderRow) {
		setEditingRecord(record)
		setEditForm({
			supplyPoNo: record.supplyPoNo,
			inspectorName: record.inspectorName,
			inspectionDate: record.inspectionDate,
			findings: record.findings,
			status: record.status,
		})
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

		try {
			await updateMutation.mutateAsync({
				id: editingRecord.inspectionPoNo,
				supplyPoNo: editForm.supplyPoNo,
				inspectorName: editForm.inspectorName.trim(),
				inspectionDate: editForm.inspectionDate,
				findings: editForm.findings.trim() || undefined,
				status: editForm.status,
			})
			toast.success("Inspection purchase order updated.")
			setEditingRecord(null)
			setIsEditOpen(false)
			setFormError(null)
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Failed to update inspection purchase order."
			)
		}
	}

	async function handleDelete(record: InspectionPurchaseOrderRow) {
		if (!window.confirm(`Delete ${record.inspectionPoNo}?`)) return
		try {
			await deleteMutation.mutateAsync({ id: record.inspectionPoNo })
			toast.success(`${record.inspectionPoNo} deleted.`)
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to delete inspection purchase order."
			)
		}
	}

	async function updateStatus(
		record: InspectionPurchaseOrderRow,
		status: InspectionPurchaseOrderStatus
	) {
		try {
			await statusMutation.mutateAsync({ id: record.inspectionPoNo, status })
			toast.success(`${record.inspectionPoNo} moved to ${status}.`)
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Failed to update inspection purchase order status."
			)
		}
	}

	const isLoading = query.isLoading || supplyPurchaseOrdersQuery.isLoading

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Inspection PO"
			onCreate={() => {
				resetCreateForm()
				setIsCreateOpen(true)
			}}
			storyTitle="Inspection PO User Stories"
			story="As an Inspection Officer, I want to evaluate delivered purchase orders and record findings against the exact supply PO being reviewed."
			regulatoryBasis="Procurement Ops T3 requirement for inspection purchase orders linked to supply POs."
			schemaReference="inspection_purchase_orders"
			schemaColumns={[
				"inspection_po_no",
				"supply_po_id",
				"inspector_name",
				"inspection_date",
				"findings",
				"status",
			]}
			acceptanceChecks={[
				"Inspection POs load from the new ORPC-backed procurement module.",
				"Inspection lifecycle uses Pending Inspection, Under Review, Accepted, and Rejected.",
				"Each inspection remains linked to an existing supply purchase order.",
			]}
		/>
	)

	if (isLoading && rows.length === 0) {
		return (
			<PsmsModulePage
				title="Inspection Purchase Orders"
				description="Track inspections and disposition findings for supply purchase orders."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Inspection Purchase Orders"
			description="Track inspections and disposition findings for supply purchase orders."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Inspection POs"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending"
						value={metrics.pending}
						icon={<HugeiconsIcon icon={SearchList01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Under Review"
						value={metrics.underReview}
						icon={<HugeiconsIcon icon={Task01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Accepted"
						value={metrics.accepted}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as InspectionPurchaseOrderStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Pending Inspection", label: "Pending", count: metrics.pending },
								{ value: "Under Review", label: "Under Review", count: metrics.underReview },
								{ value: "Accepted", label: "Accepted", count: metrics.accepted },
								{ value: "Rejected", label: "Rejected", count: metrics.rejected },
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search inspection number, supply PO, supplier, or inspector"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Inspection PO No.</th>
									<th className="px-3 py-2 text-left">Supply PO / Supplier</th>
									<th className="px-3 py-2 text-left">Inspector</th>
									<th className="px-3 py-2 text-left">Inspection Date</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={6} className="text-muted-foreground px-3 py-6 text-center">
											No inspection purchase orders found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.inspectionPoNo}</td>
											<td className="px-3 py-2">
												<div>{row.supplyPoNo || "—"}</div>
												<div className="text-muted-foreground text-xs">
													{row.supplierName || "—"}
												</div>
											</td>
											<td className="px-3 py-2">{row.inspectorName || "—"}</td>
											<td className="px-3 py-2">{row.inspectionDate || "—"}</td>
											<td className="px-3 py-2">
												<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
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
														...(row.status === "Pending Inspection"
															? [
																	{
																		label: "Start Review",
																		onClick: (target: InspectionPurchaseOrderRow) =>
																			void updateStatus(target, "Under Review"),
																	},
																]
															: []),
														...(row.status === "Under Review"
															? [
																	{
																		label: "Accept",
																		onClick: (target: InspectionPurchaseOrderRow) =>
																			void updateStatus(target, "Accepted"),
																	},
																	{
																		label: "Reject",
																		onClick: (target: InspectionPurchaseOrderRow) =>
																			void updateStatus(target, "Rejected"),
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
						Failed to load inspection purchase orders.
					</p>
				) : null}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Inspection Purchase Order"
				description="Record an inspection work order tied to a supply purchase order."
				createLabel="Create Inspection PO"
				form={
					<InspectionPurchaseOrderFormPanel
						form={form}
						setForm={setForm}
						supplyPurchaseOrders={supplyPurchaseOrders}
					/>
				}
				preview={
					<InspectionPurchaseOrderPreview
						form={form}
						supplyOrder={supplyPurchaseOrderByNo.get(form.supplyPoNo)}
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
				title="Edit Inspection Purchase Order"
				description="Update the inspection schedule, findings, and disposition."
				createLabel="Save Changes"
				form={
					<InspectionPurchaseOrderFormPanel
						form={editForm}
						setForm={setEditForm}
						supplyPurchaseOrders={supplyPurchaseOrders}
					/>
				}
				preview={
					<InspectionPurchaseOrderPreview
						referenceNumber={editingRecord?.inspectionPoNo}
						form={editForm}
						supplyOrder={supplyPurchaseOrderByNo.get(editForm.supplyPoNo)}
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
					title={viewRecord.inspectionPoNo}
					description="Read-only view of the selected inspection purchase order."
					createLabel="Close"
					form={null}
					preview={
						<InspectionPurchaseOrderPreview
							referenceNumber={viewRecord.inspectionPoNo}
							form={{
								supplyPoNo: viewRecord.supplyPoNo,
								inspectorName: viewRecord.inspectorName,
								inspectionDate: viewRecord.inspectionDate,
								findings: viewRecord.findings,
								status: viewRecord.status,
							}}
							supplyOrder={supplyPurchaseOrderByNo.get(viewRecord.supplyPoNo)}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
