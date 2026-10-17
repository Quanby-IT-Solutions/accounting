"use client"

import { useEffect, useMemo, useState } from "react"
import {
	DeliveryTruck02Icon,
	File01Icon,
	Package02Icon,
	Store04Icon,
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
import { useObligationRequestsQuery } from "@/features/gam/obligation-requests/api/use-obligation-requests"
import { usePurchaseRequestsQuery } from "@/features/gam/purchase-request/api/use-purchase-request"
import { useSuppliersQuery } from "@/features/gam/suppliers/api/use-suppliers"
import {
	useCreateSupplyPurchaseOrderMutation,
	useDeleteSupplyPurchaseOrderMutation,
	useSetSupplyPurchaseOrderStatusMutation,
	useSupplyPurchaseOrdersQuery,
	useUpdateSupplyPurchaseOrderMutation,
} from "@/features/gam/supply-purchase-orders/api/use-supply-purchase-orders"

type SupplyPurchaseOrderStatus = "Pending" | "In Delivery" | "Completed" | "Cancelled"

type PurchaseRequestLookup = {
	prNo: string
	projectTitle: string
	purpose: string
	items: Array<{
		itemDescription: string
		quantity: string
		unitCost: string
	}>
}

type ObligationRequestLookup = {
	obrNo: string
	prReference: string
	status: string
}

type SupplierLookup = {
	id: number
	name: string
}

type SupplyPurchaseOrderLineDraft = {
	itemDescription: string
	quantity: string
	unitPrice: string
}

type SupplyPurchaseOrderForm = {
	prReference: string
	obrReference: string
	supplierId: string
	expectedDeliveryDate: string
	status: SupplyPurchaseOrderStatus
	fiscalYear: string
	lineItems: SupplyPurchaseOrderLineDraft[]
}

type SupplyPurchaseOrderRow = {
	id: string
	poNo: string
	prReference: string
	obrReference: string
	supplierId: number | null
	supplierName: string
	totalAmount: string
	expectedDeliveryDate: string
	status: SupplyPurchaseOrderStatus
	fiscalYear: string
	lineItems: Array<{
		id: number
		lineNo: number
		itemDescription: string
		quantity: string
		unitPrice: string
		lineTotal: string
	}>
	createdAt: string
	updatedAt: string
}

const SUPPLY_PURCHASE_ORDER_STATUSES: SupplyPurchaseOrderStatus[] = [
	"Pending",
	"In Delivery",
	"Completed",
	"Cancelled",
]

const EMPTY_LINE: SupplyPurchaseOrderLineDraft = {
	itemDescription: "",
	quantity: "1",
	unitPrice: "0.00",
}

const EMPTY_FORM: SupplyPurchaseOrderForm = {
	prReference: "",
	obrReference: "",
	supplierId: "",
	expectedDeliveryDate: new Date().toISOString().slice(0, 10),
	status: "Pending",
	fiscalYear: String(new Date().getFullYear()),
	lineItems: [],
}

function formatCurrency(value: string | number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
		Number(value || 0)
	)
}

function computeLineTotal(line: SupplyPurchaseOrderLineDraft) {
	return Number(line.quantity || 0) * Number(line.unitPrice || 0)
}

function computeGrandTotal(lines: SupplyPurchaseOrderLineDraft[]) {
	return lines.reduce((sum, line) => sum + computeLineTotal(line), 0)
}

function mapPurchaseRequestItemsToLines(items: PurchaseRequestLookup["items"]) {
	return items.map(item => ({
		itemDescription: item.itemDescription,
		quantity: item.quantity,
		unitPrice: item.unitCost,
	}))
}

function normalizePurchaseRequests(
	requests: Awaited<ReturnType<typeof usePurchaseRequestsQuery>>["data"] | undefined
): PurchaseRequestLookup[] {
	return (requests ?? []).map(request => ({
		prNo: request.prNo,
		projectTitle: request.projectTitle,
		purpose: request.purpose,
		items: request.items.map(item => ({
			itemDescription: item.description,
			quantity: item.quantity,
			unitCost: item.unitCost,
		})),
	}))
}

function SupplyPurchaseOrderFormPanel({
	form,
	setForm,
	purchaseRequests,
	obligationRequests,
	suppliers,
	lineDraft,
	setLineDraft,
	onAddLine,
	onRemoveLine,
	onSelectPurchaseRequest,
	onSelectObligationRequest,
}: {
	form: SupplyPurchaseOrderForm
	setForm: React.Dispatch<React.SetStateAction<SupplyPurchaseOrderForm>>
	purchaseRequests: PurchaseRequestLookup[]
	obligationRequests: ObligationRequestLookup[]
	suppliers: SupplierLookup[]
	lineDraft: SupplyPurchaseOrderLineDraft
	setLineDraft: React.Dispatch<React.SetStateAction<SupplyPurchaseOrderLineDraft>>
	onAddLine: () => void
	onRemoveLine: (index: number) => void
	onSelectPurchaseRequest: (prNo: string) => void
	onSelectObligationRequest: (obrNo: string) => void
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
				<p className="text-muted-foreground text-xs font-medium">Supply PO Number</p>
				<p className="text-sm text-slate-600 italic dark:text-slate-300">Auto-generated on save</p>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<select
					value={form.obrReference}
					onChange={event => onSelectObligationRequest(event.target.value)}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					<option value="">Select obligation request *</option>
					{obligationRequests.map(request => (
						<option key={request.obrNo} value={request.obrNo}>
							{request.obrNo} — {request.prReference}
						</option>
					))}
				</select>
				<select
					value={form.prReference}
					onChange={event => onSelectPurchaseRequest(event.target.value)}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					<option value="">Select purchase request *</option>
					{purchaseRequests.map(request => (
						<option key={request.prNo} value={request.prNo}>
							{request.prNo} — {request.projectTitle}
						</option>
					))}
				</select>
			</div>

			<div className="grid gap-3 md:grid-cols-3">
				<select
					value={form.supplierId}
					onChange={event => setForm(prev => ({ ...prev, supplierId: event.target.value }))}
					className="bg-background h-10 w-full rounded-md border px-3 text-sm"
				>
					<option value="">Select supplier *</option>
					{suppliers.map(supplier => (
						<option key={supplier.id} value={String(supplier.id)}>
							{supplier.name}
						</option>
					))}
				</select>
				<Input
					type="date"
					value={form.expectedDeliveryDate}
					onChange={event =>
						setForm(prev => ({ ...prev, expectedDeliveryDate: event.target.value }))
					}
				/>
				<Input
					value={form.fiscalYear}
					onChange={event => setForm(prev => ({ ...prev, fiscalYear: event.target.value }))}
					placeholder="Fiscal Year"
				/>
			</div>

			<select
				value={form.status}
				onChange={event =>
					setForm(prev => ({ ...prev, status: event.target.value as SupplyPurchaseOrderStatus }))
				}
				className="bg-background h-10 w-full rounded-md border px-3 text-sm"
			>
				{SUPPLY_PURCHASE_ORDER_STATUSES.map(status => (
					<option key={status} value={status}>
						{status}
					</option>
				))}
			</select>

			<div className="bg-muted rounded-lg border p-4">
				<div className="mb-3 flex items-center justify-between gap-2">
					<div>
						<p className="text-sm font-semibold">Line Items</p>
						<p className="text-muted-foreground text-xs">
							Import from the purchase request or add manual supply lines.
						</p>
					</div>
					<p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
						{formatCurrency(computeGrandTotal(form.lineItems))}
					</p>
				</div>

				<div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_110px_130px_auto]">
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
						value={lineDraft.quantity}
						onChange={event => setLineDraft(prev => ({ ...prev, quantity: event.target.value }))}
						placeholder="Qty"
					/>
					<Input
						type="number"
						step="0.01"
						value={lineDraft.unitPrice}
						onChange={event => setLineDraft(prev => ({ ...prev, unitPrice: event.target.value }))}
						placeholder="Unit price"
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
								<th className="px-3 py-2 text-right">Qty</th>
								<th className="px-3 py-2 text-right">Unit Price</th>
								<th className="px-3 py-2 text-right">Line Total</th>
								<th className="px-3 py-2 text-right">Action</th>
							</tr>
						</thead>
						<tbody>
							{form.lineItems.length === 0 ? (
								<tr>
									<td colSpan={5} className="text-muted-foreground px-3 py-4 text-center">
										No line items added yet.
									</td>
								</tr>
							) : (
								form.lineItems.map((line, index) => (
									<tr key={`${line.itemDescription}-${index}`} className="border-b">
										<td className="px-3 py-2">{line.itemDescription}</td>
										<td className="px-3 py-2 text-right">{line.quantity}</td>
										<td className="px-3 py-2 text-right">{formatCurrency(line.unitPrice)}</td>
										<td className="px-3 py-2 text-right">
											{formatCurrency(computeLineTotal(line))}
										</td>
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

function SupplyPurchaseOrderPreview({
	referenceNumber,
	form,
	supplierName,
}: {
	referenceNumber?: string
	form: SupplyPurchaseOrderForm
	supplierName: string
}) {
	return (
		<div className="bg-background rounded-md border p-6 text-xs">
			<h4 className="mb-1 text-center text-lg font-bold tracking-wide">SUPPLY PURCHASE ORDER</h4>
			<p className="text-muted-foreground mb-4 text-center text-[11px]">
				Supply order linked to funding approval and vendor allocation
			</p>

			<div className="grid gap-1 md:grid-cols-2">
				<p>
					<span className="font-semibold">PO NO.:</span>{" "}
					{referenceNumber || "Auto-generated on save"}
				</p>
				<p>
					<span className="font-semibold">SUPPLIER:</span> {supplierName || "___"}
				</p>
				<p>
					<span className="font-semibold">PR NO.:</span> {form.prReference || "___"}
				</p>
				<p>
					<span className="font-semibold">OBR NO.:</span> {form.obrReference || "___"}
				</p>
				<p>
					<span className="font-semibold">EXPECTED DELIVERY:</span>{" "}
					{form.expectedDeliveryDate || "___"}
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
							<th className="px-3 py-2 text-right">Qty</th>
							<th className="px-3 py-2 text-right">Unit Price</th>
							<th className="px-3 py-2 text-right">Line Total</th>
						</tr>
					</thead>
					<tbody>
						{form.lineItems.length === 0 ? (
							<tr>
								<td colSpan={4} className="text-muted-foreground px-3 py-4 text-center">
									No line items yet.
								</td>
							</tr>
						) : (
							form.lineItems.map((line, index) => (
								<tr key={`${line.itemDescription}-${index}`} className="border-b">
									<td className="px-3 py-2">{line.itemDescription}</td>
									<td className="px-3 py-2 text-right">{line.quantity}</td>
									<td className="px-3 py-2 text-right">{formatCurrency(line.unitPrice)}</td>
									<td className="px-3 py-2 text-right">{formatCurrency(computeLineTotal(line))}</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>

			<div className="bg-muted mt-4 rounded-md border p-3">
				<p className="text-sm font-semibold">Grand Total</p>
				<p className="text-base font-bold text-slate-800">
					{formatCurrency(computeGrandTotal(form.lineItems))}
				</p>
			</div>
		</div>
	)
}

export default function Page() {
	const query = useSupplyPurchaseOrdersQuery()
	const obligationRequestsQuery = useObligationRequestsQuery()
	const purchaseRequestsQuery = usePurchaseRequestsQuery()
	const suppliersQuery = useSuppliersQuery()
	const createMutation = useCreateSupplyPurchaseOrderMutation()
	const updateMutation = useUpdateSupplyPurchaseOrderMutation()
	const deleteMutation = useDeleteSupplyPurchaseOrderMutation()
	const statusMutation = useSetSupplyPurchaseOrderStatusMutation()

	const rows = (query.data ?? []) as SupplyPurchaseOrderRow[]
	const obligationRequests = (obligationRequestsQuery.data ?? []) as ObligationRequestLookup[]
	const purchaseRequests = useMemo(
		() => normalizePurchaseRequests(purchaseRequestsQuery.data),
		[purchaseRequestsQuery.data]
	)
	const suppliers = (suppliersQuery.data ?? []) as SupplierLookup[]

	const obligationByNo = useMemo(
		() => new Map(obligationRequests.map(request => [request.obrNo, request])),
		[obligationRequests]
	)
	const purchaseRequestByNo = useMemo(
		() => new Map(purchaseRequests.map(request => [request.prNo, request])),
		[purchaseRequests]
	)
	const supplierById = useMemo(
		() => new Map(suppliers.map(supplier => [String(supplier.id), supplier.name])),
		[suppliers]
	)

	const [form, setForm] = useState<SupplyPurchaseOrderForm>(EMPTY_FORM)
	const [editForm, setEditForm] = useState<SupplyPurchaseOrderForm>(EMPTY_FORM)
	const [lineDraft, setLineDraft] = useState<SupplyPurchaseOrderLineDraft>(EMPTY_LINE)
	const [editLineDraft, setEditLineDraft] = useState<SupplyPurchaseOrderLineDraft>(EMPTY_LINE)
	const [editingRecord, setEditingRecord] = useState<SupplyPurchaseOrderRow | null>(null)
	const [viewRecord, setViewRecord] = useState<SupplyPurchaseOrderRow | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<SupplyPurchaseOrderStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			if (statusFilter !== "All" && row.status !== statusFilter) return false
			if (!search.trim()) return true
			const needle = search.toLowerCase()
			const haystack =
				`${row.poNo} ${row.prReference} ${row.obrReference} ${row.supplierName}`.toLowerCase()
			return haystack.includes(needle)
		})
	}, [rows, search, statusFilter])

	const metrics = useMemo(
		() => ({
			total: rows.length,
			pending: rows.filter(row => row.status === "Pending").length,
			inDelivery: rows.filter(row => row.status === "In Delivery").length,
			completed: rows.filter(row => row.status === "Completed").length,
			cancelled: rows.filter(row => row.status === "Cancelled").length,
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

	function validate(current: SupplyPurchaseOrderForm) {
		if (!current.obrReference.trim()) return "Obligation request reference is required."
		if (!current.prReference.trim()) return "Purchase request reference is required."
		if (!current.supplierId.trim()) return "Supplier is required."
		if (current.lineItems.length === 0) return "At least one line item is required."
		if (
			current.lineItems.some(
				line =>
					!line.itemDescription.trim() || Number(line.quantity) <= 0 || Number(line.unitPrice) < 0
			)
		) {
			return "Each line item needs a description, positive quantity, and valid unit price."
		}
		return null
	}

	function resetCreateForm() {
		setForm(EMPTY_FORM)
		setLineDraft(EMPTY_LINE)
		setFormError(null)
	}

	function applyPurchaseRequestSelection(
		prNo: string,
		setTarget: React.Dispatch<React.SetStateAction<SupplyPurchaseOrderForm>>
	) {
		const selected = purchaseRequestByNo.get(prNo)
		setTarget(prev => ({
			...prev,
			prReference: prNo,
			lineItems: selected ? mapPurchaseRequestItemsToLines(selected.items) : prev.lineItems,
		}))
	}

	function applyObligationSelection(
		obrNo: string,
		setTarget: React.Dispatch<React.SetStateAction<SupplyPurchaseOrderForm>>
	) {
		const selectedObligation = obligationByNo.get(obrNo)
		const linkedPurchaseRequest = selectedObligation
			? purchaseRequestByNo.get(selectedObligation.prReference)
			: null
		setTarget(prev => ({
			...prev,
			obrReference: obrNo,
			prReference: selectedObligation?.prReference ?? prev.prReference,
			lineItems: linkedPurchaseRequest
				? mapPurchaseRequestItemsToLines(linkedPurchaseRequest.items)
				: prev.lineItems,
		}))
	}

	function addLine(
		draft: SupplyPurchaseOrderLineDraft,
		setTarget: React.Dispatch<React.SetStateAction<SupplyPurchaseOrderForm>>,
		setDraft: React.Dispatch<React.SetStateAction<SupplyPurchaseOrderLineDraft>>
	) {
		if (!draft.itemDescription.trim()) {
			setFormError("Line item description is required.")
			return
		}
		if (Number(draft.quantity) <= 0) {
			setFormError("Line item quantity must be greater than zero.")
			return
		}

		setTarget(prev => ({ ...prev, lineItems: [...prev.lineItems, draft] }))
		setDraft(EMPTY_LINE)
		setFormError(null)
	}

	function removeLine(
		index: number,
		setTarget: React.Dispatch<React.SetStateAction<SupplyPurchaseOrderForm>>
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

		try {
			await createMutation.mutateAsync({
				prReference: form.prReference,
				obrReference: form.obrReference,
				supplierId: Number(form.supplierId),
				expectedDeliveryDate: form.expectedDeliveryDate || undefined,
				status: form.status,
				fiscalYear: form.fiscalYear.trim() || undefined,
				lineItems: form.lineItems.map(line => ({
					itemDescription: line.itemDescription.trim(),
					quantity: Number(line.quantity).toFixed(2),
					unitPrice: Number(line.unitPrice).toFixed(2),
				})),
			})
			toast.success("Supply purchase order created.")
			resetCreateForm()
			setIsCreateOpen(false)
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Failed to create supply purchase order."
			)
		}
	}

	function openEdit(record: SupplyPurchaseOrderRow) {
		setEditingRecord(record)
		setEditForm({
			prReference: record.prReference,
			obrReference: record.obrReference,
			supplierId: record.supplierId ? String(record.supplierId) : "",
			expectedDeliveryDate: record.expectedDeliveryDate,
			status: record.status,
			fiscalYear: record.fiscalYear,
			lineItems: record.lineItems.map(line => ({
				itemDescription: line.itemDescription,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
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

		try {
			await updateMutation.mutateAsync({
				id: editingRecord.poNo,
				prReference: editForm.prReference,
				obrReference: editForm.obrReference,
				supplierId: Number(editForm.supplierId),
				expectedDeliveryDate: editForm.expectedDeliveryDate || undefined,
				status: editForm.status,
				fiscalYear: editForm.fiscalYear.trim() || undefined,
				lineItems: editForm.lineItems.map(line => ({
					itemDescription: line.itemDescription.trim(),
					quantity: Number(line.quantity).toFixed(2),
					unitPrice: Number(line.unitPrice).toFixed(2),
				})),
			})
			toast.success("Supply purchase order updated.")
			setEditingRecord(null)
			setIsEditOpen(false)
			setFormError(null)
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Failed to update supply purchase order."
			)
		}
	}

	async function handleDelete(record: SupplyPurchaseOrderRow) {
		if (!window.confirm(`Delete ${record.poNo}?`)) return
		try {
			await deleteMutation.mutateAsync({ id: record.poNo })
			toast.success(`${record.poNo} deleted.`)
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Failed to delete supply purchase order."
			)
		}
	}

	async function updateStatus(record: SupplyPurchaseOrderRow, status: SupplyPurchaseOrderStatus) {
		try {
			await statusMutation.mutateAsync({ id: record.poNo, status })
			toast.success(`${record.poNo} moved to ${status}.`)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to update supply PO status.")
		}
	}

	const isLoading =
		query.isLoading ||
		obligationRequestsQuery.isLoading ||
		purchaseRequestsQuery.isLoading ||
		suppliersQuery.isLoading

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Supply PO"
			onCreate={() => {
				resetCreateForm()
				setIsCreateOpen(true)
			}}
			storyTitle="Supply PO User Stories"
			story="As a Supply Officer, I want to prepare purchase orders tied to approved obligation requests so supplier commitments stay aligned with funding approvals."
			regulatoryBasis="Procurement Ops T3 requirement for supply purchase orders and supplier linkage."
			schemaReference="supply_purchase_orders"
			schemaColumns={[
				"po_no",
				"pr_reference",
				"obr_reference",
				"supplier_id",
				"total_amount",
				"expected_delivery_date",
				"status",
			]}
			acceptanceChecks={[
				"Supply POs are persisted through ORPC-backed CRUD mutations.",
				"Suppliers, PR references, and OBR references come from shared modules.",
				"Line items and totals remain synchronized between form and preview.",
			]}
		/>
	)

	if (isLoading && rows.length === 0) {
		return (
			<PsmsModulePage
				title="Supply Purchase Orders"
				description="Manage supplier-facing purchase orders backed by obligation requests and line items."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Supply Purchase Orders"
			description="Manage supplier-facing purchase orders backed by obligation requests and line items."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Purchase Orders"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending"
						value={metrics.pending}
						icon={<HugeiconsIcon icon={Package02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="In Delivery"
						value={metrics.inDelivery}
						icon={<HugeiconsIcon icon={DeliveryTruck02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Suppliers"
						value={new Set(rows.map(row => row.supplierName).filter(Boolean)).size}
						icon={<HugeiconsIcon icon={Store04Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as SupplyPurchaseOrderStatus | "All")
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Pending", label: "Pending", count: metrics.pending },
								{ value: "In Delivery", label: "In Delivery", count: metrics.inDelivery },
								{ value: "Completed", label: "Completed", count: metrics.completed },
								{ value: "Cancelled", label: "Cancelled", count: metrics.cancelled },
							]}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search PO number, PR, OBR, or supplier"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">PO No.</th>
									<th className="px-3 py-2 text-left">PR / OBR</th>
									<th className="px-3 py-2 text-left">Supplier</th>
									<th className="px-3 py-2 text-right">Total</th>
									<th className="px-3 py-2 text-left">Expected Delivery</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 ? (
									<tr>
										<td colSpan={7} className="text-muted-foreground px-3 py-6 text-center">
											No supply purchase orders found.
										</td>
									</tr>
								) : (
									paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">{row.poNo}</td>
											<td className="px-3 py-2">
												<div>{row.prReference || "—"}</div>
												<div className="text-muted-foreground text-xs">
													{row.obrReference || "—"}
												</div>
											</td>
											<td className="px-3 py-2">{row.supplierName || "—"}</td>
											<td className="px-3 py-2 text-right">{formatCurrency(row.totalAmount)}</td>
											<td className="px-3 py-2">{row.expectedDeliveryDate || "—"}</td>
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
														...(row.status === "Pending"
															? [
																	{
																		label: "Mark In Delivery",
																		onClick: (target: SupplyPurchaseOrderRow) =>
																			void updateStatus(target, "In Delivery"),
																	},
																]
															: []),
														...(row.status === "In Delivery"
															? [
																	{
																		label: "Complete",
																		onClick: (target: SupplyPurchaseOrderRow) =>
																			void updateStatus(target, "Completed"),
																	},
																]
															: []),
														...(["Pending", "In Delivery"].includes(row.status)
															? [
																	{
																		label: "Cancel",
																		onClick: (target: SupplyPurchaseOrderRow) =>
																			void updateStatus(target, "Cancelled"),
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
						Failed to load supply purchase orders.
					</p>
				) : null}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Supply Purchase Order"
				description="Prepare a supplier-facing purchase order linked to a PR and OBR."
				createLabel="Create Supply PO"
				form={
					<SupplyPurchaseOrderFormPanel
						form={form}
						setForm={setForm}
						purchaseRequests={purchaseRequests}
						obligationRequests={obligationRequests}
						suppliers={suppliers}
						lineDraft={lineDraft}
						setLineDraft={setLineDraft}
						onAddLine={() => addLine(lineDraft, setForm, setLineDraft)}
						onRemoveLine={index => removeLine(index, setForm)}
						onSelectPurchaseRequest={prNo => applyPurchaseRequestSelection(prNo, setForm)}
						onSelectObligationRequest={obrNo => applyObligationSelection(obrNo, setForm)}
					/>
				}
				preview={
					<SupplyPurchaseOrderPreview
						form={form}
						supplierName={supplierById.get(form.supplierId) ?? ""}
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
				title="Edit Supply Purchase Order"
				description="Update supplier allocation, linked references, and line items."
				createLabel="Save Changes"
				form={
					<SupplyPurchaseOrderFormPanel
						form={editForm}
						setForm={setEditForm}
						purchaseRequests={purchaseRequests}
						obligationRequests={obligationRequests}
						suppliers={suppliers}
						lineDraft={editLineDraft}
						setLineDraft={setEditLineDraft}
						onAddLine={() => addLine(editLineDraft, setEditForm, setEditLineDraft)}
						onRemoveLine={index => removeLine(index, setEditForm)}
						onSelectPurchaseRequest={prNo => applyPurchaseRequestSelection(prNo, setEditForm)}
						onSelectObligationRequest={obrNo => applyObligationSelection(obrNo, setEditForm)}
					/>
				}
				preview={
					<SupplyPurchaseOrderPreview
						referenceNumber={editingRecord?.poNo}
						form={editForm}
						supplierName={supplierById.get(editForm.supplierId) ?? ""}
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
					title={viewRecord.poNo}
					description="Read-only view of the selected supply purchase order."
					createLabel="Close"
					form={null}
					preview={
						<SupplyPurchaseOrderPreview
							referenceNumber={viewRecord.poNo}
							form={{
								prReference: viewRecord.prReference,
								obrReference: viewRecord.obrReference,
								supplierId: viewRecord.supplierId ? String(viewRecord.supplierId) : "",
								expectedDeliveryDate: viewRecord.expectedDeliveryDate,
								status: viewRecord.status,
								fiscalYear: viewRecord.fiscalYear,
								lineItems: viewRecord.lineItems.map(line => ({
									itemDescription: line.itemDescription,
									quantity: line.quantity,
									unitPrice: line.unitPrice,
								})),
							}}
							supplierName={viewRecord.supplierName}
						/>
					}
					onCreate={() => setViewRecord(null)}
					viewMode
				/>
			) : null}
		</PsmsModulePage>
	)
}
