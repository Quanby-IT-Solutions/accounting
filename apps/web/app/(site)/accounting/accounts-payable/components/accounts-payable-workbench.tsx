"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Textarea } from "@/core/components/ui/textarea"
import {
	useApInvoicesQuery,
	useCreateApInvoiceMutation,
	useDeleteApInvoiceMutation,
	useRecordApPaymentMutation,
	useSetApInvoiceStatusMutation,
	useUpdateApInvoiceMutation,
	type ApInvoice,
	type ApInvoiceStatus,
	type ApPaymentMethod,
} from "@/features/accounts-payable/api/use-accounts-payable"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import { useSuppliersQuery } from "@/features/gam/suppliers/api/use-suppliers"
import { useSupplyPurchaseOrdersQuery } from "@/features/gam/supply-purchase-orders/api/use-supply-purchase-orders"
import {
	useGlChartAccountsQuery,
	type GlChartAccount,
} from "@/features/general-ledger/api/use-general-ledger"
import {
	useTaxTypesQuery,
	type TaxType as TaxDefinition,
} from "@/features/tax-management/api/use-tax-management"

import { RecordModal } from "./record-modal"

type SupplierOption = NonNullable<ReturnType<typeof useSuppliersQuery>["data"]>[number]
type PurchaseOrderOption = NonNullable<
	ReturnType<typeof useSupplyPurchaseOrdersQuery>["data"]
>[number]
type ChartAccountOption = GlChartAccount
type TaxTypeOption = TaxDefinition

type InvoiceFormLineState = {
	localId: string
	description: string
	accountCode: string
	taxTypeId: string
	quantity: string
	unitPrice: string
	remarks: string
}

type InvoiceFormState = {
	supplierId: string
	poReference: string
	invoiceDate: string
	dueDate: string
	fiscalYear: string
	lineItems: InvoiceFormLineState[]
}

type PaymentFormState = {
	paymentDate: string
	paymentMethod: ApPaymentMethod | ""
	bankReference: string
}

const STATUS_TABS: Array<{ value: ApInvoiceStatus | "All"; label: string }> = [
	{ value: "All", label: "All" },
	{ value: "Pending", label: "Pending" },
	{ value: "Matched", label: "Matched" },
	{ value: "For Payment", label: "For Payment" },
	{ value: "Paid", label: "Paid" },
	{ value: "Disputed", label: "Disputed" },
]

const PAYMENT_METHODS: ApPaymentMethod[] = ["Electronic", "Manual Disbursement Voucher"]

function formatCurrency(value: string | number) {
	const parsed = typeof value === "number" ? value : Number(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
}

function formatDate(value: string | null | undefined) {
	if (!value) return "—"
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return fallback
}

function getStatusBadgeClass(status: string) {
	const normalized = status.toLowerCase()
	if (["paid", "matched"].includes(normalized)) return "bg-emerald-100 text-emerald-700"
	if (["for payment"].includes(normalized)) return "bg-sky-100 text-sky-700"
	if (["pending"].includes(normalized)) return "bg-amber-100 text-amber-700"
	if (["disputed"].includes(normalized)) return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

function buildEmptyLine(): InvoiceFormLineState {
	return {
		localId: crypto.randomUUID(),
		description: "",
		accountCode: "",
		taxTypeId: "",
		quantity: "1.00",
		unitPrice: "0.00",
		remarks: "",
	}
}

function buildEmptyInvoiceForm(): InvoiceFormState {
	return {
		supplierId: "",
		poReference: "",
		invoiceDate: new Date().toISOString().slice(0, 10),
		dueDate: "",
		fiscalYear: String(new Date().getFullYear()),
		lineItems: [buildEmptyLine()],
	}
}

function mapInvoiceToForm(invoice: ApInvoice): InvoiceFormState {
	return {
		supplierId: invoice.supplierId ? String(invoice.supplierId) : "",
		poReference: invoice.poReference ?? "",
		invoiceDate: invoice.invoiceDate ?? "",
		dueDate: invoice.dueDate ?? "",
		fiscalYear: invoice.fiscalYear ?? invoice.invoiceDate?.slice(0, 4) ?? "",
		lineItems:
			invoice.lineItems.length > 0
				? invoice.lineItems.map(line => ({
						localId: crypto.randomUUID(),
						description: line.description,
						accountCode: line.accountCode ?? "",
						taxTypeId: line.taxTypeId ? String(line.taxTypeId) : "",
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						remarks: line.remarks ?? "",
					}))
				: [buildEmptyLine()],
	}
}

function buildEmptyPaymentForm(): PaymentFormState {
	return {
		paymentDate: new Date().toISOString().slice(0, 10),
		paymentMethod: "Electronic",
		bankReference: "",
	}
}

function computeLineTotal(quantity: string, unitPrice: string) {
	const total = Number(quantity || 0) * Number(unitPrice || 0)
	return Number.isFinite(total) ? total.toFixed(2) : "0.00"
}

function computeGrandTotal(lines: InvoiceFormLineState[]) {
	return lines
		.reduce((sum, line) => sum + Number(computeLineTotal(line.quantity, line.unitPrice)), 0)
		.toFixed(2)
}

function mapPurchaseOrderToLines(purchaseOrder: PurchaseOrderOption) {
	return purchaseOrder.lineItems.length > 0
		? purchaseOrder.lineItems.map(line => ({
				localId: crypto.randomUUID(),
				description: line.itemDescription,
				accountCode: "",
				taxTypeId: "",
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				remarks: "",
			}))
		: [buildEmptyLine()]
}

function applyPurchaseOrderSelection(
	purchaseOrder: PurchaseOrderOption | undefined,
	previous: InvoiceFormState
): InvoiceFormState {
	if (!purchaseOrder) {
		return {
			...previous,
			poReference: "",
		}
	}

	return {
		...previous,
		poReference: purchaseOrder.poNo,
		supplierId: purchaseOrder.supplierId ? String(purchaseOrder.supplierId) : previous.supplierId,
		fiscalYear: purchaseOrder.fiscalYear || previous.fiscalYear,
		lineItems: mapPurchaseOrderToLines(purchaseOrder),
	}
}

function InvoiceFormPanel({
	form,
	setForm,
	suppliers,
	purchaseOrders,
	chartAccounts,
	taxTypes,
}: {
	form: InvoiceFormState
	setForm: React.Dispatch<React.SetStateAction<InvoiceFormState>>
	suppliers: SupplierOption[]
	purchaseOrders: PurchaseOrderOption[]
	chartAccounts: ChartAccountOption[]
	taxTypes: TaxTypeOption[]
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
				Invoices are matched against the linked supply PO. Selecting a PO will preload the supplier
				and line items for a quick accounting handoff.
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Supplier</Label>
					<Select
						value={form.supplierId}
						onValueChange={value => setForm(prev => ({ ...prev, supplierId: value ?? "" }))}
					>
						<SelectTrigger className="w-full">
							<SelectValue>
								<span>
									{suppliers.find(supplier => String(supplier.id) === form.supplierId)?.name ||
										"Select supplier"}
								</span>
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{suppliers.map(supplier => (
								<SelectItem key={supplier.id} value={String(supplier.id)}>
									{supplier.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="space-y-1.5">
					<Label>PO Reference</Label>
					<Select
						value={form.poReference}
						onValueChange={value =>
							setForm(prev =>
								applyPurchaseOrderSelection(
									purchaseOrders.find(order => order.poNo === value),
									prev
								)
							)
						}
					>
						<SelectTrigger className="w-full">
							<SelectValue>
								<span>{form.poReference || "Select linked purchase order"}</span>
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{purchaseOrders.map(order => (
								<SelectItem key={order.poNo} value={order.poNo}>
									{order.poNo} — {order.supplierName || "Unassigned supplier"}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-3">
				<div className="space-y-1.5">
					<Label>Invoice Date</Label>
					<Input
						type="date"
						value={form.invoiceDate}
						onChange={event =>
							setForm(prev => ({
								...prev,
								invoiceDate: event.target.value,
								fiscalYear: event.target.value ? event.target.value.slice(0, 4) : prev.fiscalYear,
							}))
						}
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Due Date</Label>
					<Input
						type="date"
						value={form.dueDate}
						onChange={event => setForm(prev => ({ ...prev, dueDate: event.target.value }))}
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Fiscal Year</Label>
					<Input
						value={form.fiscalYear}
						onChange={event => setForm(prev => ({ ...prev, fiscalYear: event.target.value }))}
						placeholder="2026"
					/>
				</div>
			</div>

			<div className="space-y-3">
				<div className="flex items-center justify-between gap-3">
					<div>
						<Label>Line Items</Label>
						<p className="text-muted-foreground mt-1 text-xs">
							Invoice total is computed automatically from the line details below.
						</p>
					</div>
					<Button
						type="button"
						variant="outline"
						onClick={() =>
							setForm(prev => ({ ...prev, lineItems: [...prev.lineItems, buildEmptyLine()] }))
						}
					>
						Add Line
					</Button>
				</div>

				<div className="border-border/80 bg-muted/10 space-y-3 rounded-lg border p-3">
					{form.lineItems.map((line, index) => (
						<div key={line.localId} className="space-y-3 rounded-lg border bg-white p-3">
							<div className="flex items-center justify-between gap-3">
								<p className="text-sm font-semibold">Line {index + 1}</p>
								{form.lineItems.length > 1 ? (
									<Button
										type="button"
										variant="ghost"
										className="text-rose-600 hover:text-rose-700"
										onClick={() =>
											setForm(prev => ({
												...prev,
												lineItems: prev.lineItems.filter(
													(_, currentIndex) => currentIndex !== index
												),
											}))
										}
									>
										Remove
									</Button>
								) : null}
							</div>
							<div className="space-y-1.5">
								<Label>Description</Label>
								<Input
									value={line.description}
									onChange={event =>
										setForm(prev => ({
											...prev,
											lineItems: prev.lineItems.map((currentLine, currentIndex) =>
												currentIndex === index
													? { ...currentLine, description: event.target.value }
													: currentLine
											),
										}))
									}
									placeholder="Goods or services description"
								/>
							</div>
							<div className="grid gap-3 md:grid-cols-2">
								<div className="space-y-1.5">
									<Label>Chart Account</Label>
									<Select
										value={line.accountCode}
										onValueChange={value =>
											setForm(prev => ({
												...prev,
												lineItems: prev.lineItems.map((currentLine, currentIndex) =>
													currentIndex === index
														? { ...currentLine, accountCode: value ?? "" }
														: currentLine
												),
											}))
										}
									>
										<SelectTrigger className="w-full">
											<SelectValue>
												<span>{line.accountCode || "Select chart account"}</span>
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{chartAccounts.map(account => (
												<SelectItem key={account.id} value={account.accountCode}>
													{account.accountCode} — {account.title}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-1.5">
									<Label>Tax Type</Label>
									<Select
										value={line.taxTypeId}
										onValueChange={value =>
											setForm(prev => ({
												...prev,
												lineItems: prev.lineItems.map((currentLine, currentIndex) =>
													currentIndex === index
														? { ...currentLine, taxTypeId: value ?? "" }
														: currentLine
												),
											}))
										}
									>
										<SelectTrigger className="w-full">
											<SelectValue>
												<span>
													{taxTypes.find(taxType => String(taxType.id) === line.taxTypeId)?.code ||
														"No tax type"}
												</span>
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="">No tax type</SelectItem>
											{taxTypes.map(taxType => (
												<SelectItem key={taxType.id} value={String(taxType.id)}>
													{taxType.code} — {taxType.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							</div>
							<div className="grid gap-3 md:grid-cols-3">
								<div className="space-y-1.5">
									<Label>Quantity</Label>
									<Input
										type="number"
										step="0.01"
										value={line.quantity}
										onChange={event =>
											setForm(prev => ({
												...prev,
												lineItems: prev.lineItems.map((currentLine, currentIndex) =>
													currentIndex === index
														? { ...currentLine, quantity: event.target.value }
														: currentLine
												),
											}))
										}
									/>
								</div>
								<div className="space-y-1.5">
									<Label>Unit Price</Label>
									<Input
										type="number"
										step="0.01"
										value={line.unitPrice}
										onChange={event =>
											setForm(prev => ({
												...prev,
												lineItems: prev.lineItems.map((currentLine, currentIndex) =>
													currentIndex === index
														? { ...currentLine, unitPrice: event.target.value }
														: currentLine
												),
											}))
										}
									/>
								</div>
								<div className="space-y-1.5">
									<Label>Line Total</Label>
									<Input
										value={formatCurrency(computeLineTotal(line.quantity, line.unitPrice))}
										readOnly
									/>
								</div>
							</div>
							<div className="space-y-1.5">
								<Label>Remarks</Label>
								<Textarea
									value={line.remarks}
									onChange={event =>
										setForm(prev => ({
											...prev,
											lineItems: prev.lineItems.map((currentLine, currentIndex) =>
												currentIndex === index
													? { ...currentLine, remarks: event.target.value }
													: currentLine
											),
										}))
									}
									rows={2}
									placeholder="Optional per-line note"
								/>
							</div>
						</div>
					))}
				</div>
			</div>
		</div>
	)
}

function InvoicePreview({
	form,
	supplierName,
	invoiceNo,
	status,
	discrepancyNotes,
	taxTypes,
}: {
	form: InvoiceFormState
	supplierName: string
	invoiceNo?: string
	status: ApInvoiceStatus
	discrepancyNotes?: string | null
	taxTypes: TaxTypeOption[]
}) {
	const totalAmount = computeGrandTotal(form.lineItems)

	return (
		<div className="space-y-4 p-6">
			<div className="space-y-1">
				<h3 className="text-lg font-semibold tracking-tight">Supplier Invoice Preview</h3>
				<p className="text-muted-foreground text-xs">
					Right-size preview of the AP header, line items, and payment readiness.
				</p>
			</div>
			<div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Invoice No.</span>
					<span className="font-mono text-xs">{invoiceNo ?? "Auto-generated on save"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Supplier</span>
					<span>{supplierName || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">PO Reference</span>
					<span>{form.poReference || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Invoice Date</span>
					<span>{formatDate(form.invoiceDate)}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Due Date</span>
					<span>{formatDate(form.dueDate)}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Status</span>
					<span
						className={`rounded-full px-2 py-0.5 text-xs font-semibold ${getStatusBadgeClass(status)}`}
					>
						{status}
					</span>
				</div>
			</div>

			<div className="overflow-hidden rounded-lg border">
				<table className="w-full border-collapse text-sm">
					<thead>
						<tr className="bg-muted/40 text-muted-foreground text-left text-xs uppercase tracking-wide">
							<th className="px-3 py-2">Description</th>
							<th className="px-3 py-2 text-right">Qty</th>
							<th className="px-3 py-2 text-right">Unit Price</th>
							<th className="px-3 py-2 text-right">Line Total</th>
						</tr>
					</thead>
					<tbody>
						{form.lineItems.map(line => (
							<tr key={line.localId} className="border-t">
								<td className="px-3 py-2">
									<div className="font-medium">{line.description || "—"}</div>
									{line.accountCode || line.taxTypeId ? (
										<div className="text-muted-foreground mt-1 text-xs">
											{line.accountCode || "No account"}
											{line.taxTypeId
												? ` · ${taxTypes.find(taxType => String(taxType.id) === line.taxTypeId)?.code ?? `Tax #${line.taxTypeId}`}`
												: ""}
										</div>
									) : null}
									{line.remarks ? (
										<div className="text-muted-foreground mt-1 text-xs">{line.remarks}</div>
									) : null}
								</td>
								<td className="px-3 py-2 text-right">{line.quantity || "0.00"}</td>
								<td className="px-3 py-2 text-right">{formatCurrency(line.unitPrice || "0")}</td>
								<td className="px-3 py-2 text-right font-semibold">
									{formatCurrency(computeLineTotal(line.quantity, line.unitPrice))}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<div className="bg-muted/20 flex items-center justify-between rounded-lg border px-4 py-3 text-sm">
				<span className="font-semibold text-slate-700">Computed Total</span>
				<span className="text-primary text-base font-bold">{formatCurrency(totalAmount)}</span>
			</div>

			{discrepancyNotes ? (
				<div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
					<strong>Discrepancy Notes:</strong> {discrepancyNotes}
				</div>
			) : null}
		</div>
	)
}

function PaymentFormPanel({
	invoice,
	form,
	setForm,
}: {
	invoice: ApInvoice
	form: PaymentFormState
	setForm: React.Dispatch<React.SetStateAction<PaymentFormState>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
				Payment amount is derived automatically from the invoice total for this T5 pass.
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Invoice</Label>
					<Input value={invoice.invoiceNo} readOnly />
				</div>
				<div className="space-y-1.5">
					<Label>Amount to Record</Label>
					<Input value={formatCurrency(invoice.totalAmount)} readOnly />
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Payment Date</Label>
					<Input
						type="date"
						value={form.paymentDate}
						onChange={event => setForm(prev => ({ ...prev, paymentDate: event.target.value }))}
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Payment Method</Label>
					<Select
						value={form.paymentMethod}
						onValueChange={value =>
							setForm(prev => ({
								...prev,
								paymentMethod: (value ?? "") as PaymentFormState["paymentMethod"],
							}))
						}
					>
						<SelectTrigger className="w-full">
							<SelectValue>
								<span>{form.paymentMethod || "Select payment method"}</span>
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{PAYMENT_METHODS.map(method => (
								<SelectItem key={method} value={method}>
									{method}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>
			<div className="space-y-1.5">
				<Label>Bank Reference</Label>
				<Input
					value={form.bankReference}
					onChange={event => setForm(prev => ({ ...prev, bankReference: event.target.value }))}
					placeholder="Optional advice / check / transfer reference"
				/>
			</div>
		</div>
	)
}

export function AccountsPayableWorkbench() {
	const invoicesQuery = useApInvoicesQuery()
	const suppliersQuery = useSuppliersQuery({ status: "Active" })
	const purchaseOrdersQuery = useSupplyPurchaseOrdersQuery()
	const chartAccountsQuery = useGlChartAccountsQuery({ isActive: true })
	const taxTypesQuery = useTaxTypesQuery({ isActive: true })
	const createMutation = useCreateApInvoiceMutation()
	const updateMutation = useUpdateApInvoiceMutation()
	const setStatusMutation = useSetApInvoiceStatusMutation()
	const recordPaymentMutation = useRecordApPaymentMutation()
	const deleteMutation = useDeleteApInvoiceMutation()

	const invoices = invoicesQuery.data ?? []
	const suppliers = suppliersQuery.data ?? []
	const purchaseOrders = useMemo(
		() => (purchaseOrdersQuery.data ?? []).filter(order => order.status !== "Cancelled"),
		[purchaseOrdersQuery.data]
	)
	const chartAccounts = chartAccountsQuery.data ?? []
	const taxTypes = useMemo(
		() =>
			(taxTypesQuery.data ?? []).filter(taxType => ["AP", "All"].includes(taxType.applicability)),
		[taxTypesQuery.data]
	)
	const supplierById = useMemo(
		() => new Map(suppliers.map(supplier => [String(supplier.id), supplier.name])),
		[suppliers]
	)

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<ApInvoiceStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [editingInvoice, setEditingInvoice] = useState<ApInvoice | null>(null)
	const [invoiceForm, setInvoiceForm] = useState<InvoiceFormState>(buildEmptyInvoiceForm())
	const [invoiceError, setInvoiceError] = useState<string | null>(null)
	const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false)

	const [paymentTarget, setPaymentTarget] = useState<ApInvoice | null>(null)
	const [paymentForm, setPaymentForm] = useState<PaymentFormState>(buildEmptyPaymentForm())
	const [paymentError, setPaymentError] = useState<string | null>(null)

	const [disputeTarget, setDisputeTarget] = useState<ApInvoice | null>(null)
	const [disputeNotes, setDisputeNotes] = useState("")
	const [disputeError, setDisputeError] = useState<string | null>(null)

	const filteredInvoices = useMemo(() => {
		return invoices.filter(invoice => {
			if (statusFilter !== "All" && invoice.status !== statusFilter) return false
			if (!search.trim()) return true
			const needle = search.toLowerCase()
			const haystack = [
				invoice.invoiceNo,
				invoice.supplierName,
				invoice.poReference ?? "",
				invoice.discrepancyNotes ?? "",
				invoice.status,
			]
				.join(" ")
				.toLowerCase()
			return haystack.includes(needle)
		})
	}, [invoices, search, statusFilter])

	const metrics = useMemo(
		() => ({
			total: invoices.length,
			pending: invoices.filter(invoice => invoice.status === "Pending").length,
			matched: invoices.filter(invoice => invoice.status === "Matched").length,
			forPayment: invoices.filter(invoice => invoice.status === "For Payment").length,
			paid: invoices.filter(invoice => invoice.status === "Paid").length,
			disputed: invoices.filter(invoice => invoice.status === "Disputed").length,
		}),
		[invoices]
	)

	const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize))
	const paginatedInvoices = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredInvoices.slice(start, start + pageSize)
	}, [filteredInvoices, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function openCreateInvoice() {
		setEditingInvoice(null)
		setInvoiceForm(buildEmptyInvoiceForm())
		setInvoiceError(null)
		setIsInvoiceModalOpen(true)
	}

	function openEditInvoice(invoice: ApInvoice) {
		setEditingInvoice(invoice)
		setInvoiceForm(mapInvoiceToForm(invoice))
		setInvoiceError(null)
		setIsInvoiceModalOpen(true)
	}

	function validateInvoiceForm(form: InvoiceFormState) {
		if (!form.supplierId) return "Supplier is required."
		if (!form.poReference.trim()) return "Linked purchase order is required."
		if (!form.invoiceDate) return "Invoice date is required."
		if (!form.dueDate) return "Due date is required."
		if (form.lineItems.length === 0) return "At least one line item is required."
		if (
			form.lineItems.some(
				line =>
					!line.description.trim() ||
					Number(line.quantity) <= 0 ||
					Number(line.unitPrice) < 0 ||
					(Boolean(line.taxTypeId) && !line.accountCode)
			)
		) {
			return "Each line item needs a description, positive quantity, valid unit price, and an account code when a tax type is assigned."
		}
		return null
	}

	async function handleSaveInvoice() {
		const validationError = validateInvoiceForm(invoiceForm)
		if (validationError) {
			setInvoiceError(validationError)
			return
		}

		const payload = {
			supplierId: Number(invoiceForm.supplierId),
			poReference: invoiceForm.poReference.trim(),
			invoiceDate: invoiceForm.invoiceDate,
			dueDate: invoiceForm.dueDate,
			fiscalYear: invoiceForm.fiscalYear.trim() || undefined,
			lineItems: invoiceForm.lineItems.map(line => ({
				description: line.description.trim(),
				accountCode: line.accountCode.trim() || undefined,
				taxTypeId: line.taxTypeId ? Number(line.taxTypeId) : undefined,
				quantity: Number(line.quantity).toFixed(2),
				unitPrice: Number(line.unitPrice).toFixed(2),
				remarks: line.remarks.trim() || undefined,
			})),
		}

		try {
			if (editingInvoice) {
				await updateMutation.mutateAsync({ id: editingInvoice.id, ...payload })
				toast.success(`${editingInvoice.invoiceNo} updated.`)
			} else {
				await createMutation.mutateAsync(payload)
				toast.success("AP invoice created.")
			}
			setIsInvoiceModalOpen(false)
			setEditingInvoice(null)
			setInvoiceError(null)
		} catch (error) {
			setInvoiceError(getErrorMessage(error, "Failed to save AP invoice."))
		}
	}

	async function handleDeleteInvoice(invoice: ApInvoice) {
		if (!window.confirm(`Delete ${invoice.invoiceNo}?`)) return
		try {
			await deleteMutation.mutateAsync({ id: invoice.id })
			toast.success(`${invoice.invoiceNo} deleted.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete AP invoice."))
		}
	}

	async function handleMatchToPo(invoice: ApInvoice) {
		if (!window.confirm(`Run PO match validation for ${invoice.invoiceNo}?`)) return
		try {
			await setStatusMutation.mutateAsync({ id: invoice.id, status: "Matched" })
			toast.success(`${invoice.invoiceNo} matched to ${invoice.poReference}.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to match invoice to PO."))
		}
	}

	async function handleApproveForPayment(invoice: ApInvoice) {
		try {
			await setStatusMutation.mutateAsync({ id: invoice.id, status: "For Payment" })
			toast.success(`${invoice.invoiceNo} moved to For Payment.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to approve invoice for payment."))
		}
	}

	function openPaymentModal(invoice: ApInvoice) {
		setPaymentTarget(invoice)
		setPaymentForm(buildEmptyPaymentForm())
		setPaymentError(null)
	}

	async function handleRecordPayment() {
		if (!paymentTarget) return
		if (!paymentForm.paymentDate) {
			setPaymentError("Payment date is required.")
			return
		}
		if (!paymentForm.paymentMethod) {
			setPaymentError("Payment method is required.")
			return
		}

		try {
			await recordPaymentMutation.mutateAsync({
				id: paymentTarget.id,
				paymentDate: paymentForm.paymentDate,
				paymentMethod: paymentForm.paymentMethod,
				bankReference: paymentForm.bankReference.trim() || undefined,
			})
			toast.success(`${paymentTarget.invoiceNo} marked paid.`)
			setPaymentTarget(null)
			setPaymentError(null)
		} catch (error) {
			setPaymentError(getErrorMessage(error, "Failed to record invoice payment."))
		}
	}

	function openDisputeModal(invoice: ApInvoice) {
		setDisputeTarget(invoice)
		setDisputeNotes(invoice.discrepancyNotes ?? "")
		setDisputeError(null)
	}

	async function handleMarkDisputed() {
		if (!disputeTarget) return
		if (!disputeNotes.trim()) {
			setDisputeError("Discrepancy notes are required.")
			return
		}

		try {
			await setStatusMutation.mutateAsync({
				id: disputeTarget.id,
				status: "Disputed",
				discrepancyNotes: disputeNotes.trim(),
			})
			toast.success(`${disputeTarget.invoiceNo} marked disputed.`)
			setDisputeTarget(null)
			setDisputeNotes("")
			setDisputeError(null)
		} catch (error) {
			setDisputeError(getErrorMessage(error, "Failed to mark invoice disputed."))
		}
	}

	const isLoading =
		invoicesQuery.isLoading ||
		suppliersQuery.isLoading ||
		purchaseOrdersQuery.isLoading ||
		chartAccountsQuery.isLoading ||
		taxTypesQuery.isLoading

	if (isLoading && invoices.length === 0) {
		return (
			<PsmsModulePage
				title="Accounts Payable"
				description="Manage invoice matching, payment approval, dispute handling, and payment recording."
				headerChildren={
					<Button type="button" onClick={openCreateInvoice}>
						+ Create Invoice
					</Button>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Accounts Payable"
			description="Manage invoice matching, payment approval, dispute handling, and payment recording."
			headerChildren={
				<Button type="button" onClick={openCreateInvoice}>
					+ Create Invoice
				</Button>
			}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Invoices"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Pending"
						value={metrics.pending}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="For Payment"
						value={metrics.forPayment}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Disputed"
						value={metrics.disputed}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="space-y-3">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => {
								setStatusFilter(value as ApInvoiceStatus | "All")
								setPage(1)
							}}
							items={STATUS_TABS.map(tab => ({
								...tab,
								count:
									tab.value === "All"
										? metrics.total
										: tab.value === "Pending"
											? metrics.pending
											: tab.value === "Matched"
												? metrics.matched
												: tab.value === "For Payment"
													? metrics.forPayment
													: tab.value === "Paid"
														? metrics.paid
														: metrics.disputed,
							}))}
						/>
						<Input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search invoice number, supplier, PO, or discrepancy notes"
						/>
					</div>

					<ModuleTableShell>
						<table className="min-w-200 w-full border-collapse text-sm">
							<thead>
								<tr className="border-border bg-muted/40 text-muted-foreground border-b text-left text-xs font-semibold uppercase tracking-wide">
									<th className="px-3 py-2.5">Invoice No.</th>
									<th className="px-3 py-2.5">Supplier</th>
									<th className="px-3 py-2.5">PO Reference</th>
									<th className="px-3 py-2.5">Invoice Date</th>
									<th className="px-3 py-2.5">Due Date</th>
									<th className="px-3 py-2.5 text-right">Amount</th>
									<th className="px-3 py-2.5">Status</th>
									<th className="px-3 py-2.5 text-right">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedInvoices.length === 0 ? (
									<tr>
										<td colSpan={8} className="text-muted-foreground px-3 py-8 text-center">
											No AP invoices found.
										</td>
									</tr>
								) : (
									paginatedInvoices.map(invoice => (
										<tr
											key={invoice.id}
											className="border-border/50 hover:bg-muted/20 border-b align-top"
										>
											<td className="text-primary px-3 py-2.5 font-mono text-xs font-semibold">
												{invoice.invoiceNo}
											</td>
											<td className="px-3 py-2.5">
												<div className="font-medium">{invoice.supplierName || "—"}</div>
												{invoice.payments.length > 0 ? (
													<div className="text-muted-foreground mt-1 text-xs">
														Last payment: {formatDate(invoice.payments[0]?.paymentDate)}
													</div>
												) : null}
											</td>
											<td className="px-3 py-2.5 font-mono text-xs">
												{invoice.poReference || "—"}
											</td>
											<td className="text-muted-foreground px-3 py-2.5">
												{formatDate(invoice.invoiceDate)}
											</td>
											<td className="text-muted-foreground px-3 py-2.5">
												{formatDate(invoice.dueDate)}
											</td>
											<td className="px-3 py-2.5 text-right font-semibold">
												{formatCurrency(invoice.totalAmount)}
											</td>
											<td className="px-3 py-2.5">
												<div>
													<span
														className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(invoice.status)}`}
													>
														{invoice.status}
													</span>
												</div>
												{invoice.status === "Disputed" && invoice.discrepancyNotes ? (
													<div className="mt-1 max-w-56 text-xs text-rose-700">
														{invoice.discrepancyNotes}
													</div>
												) : null}
											</td>
											<td className="px-3 py-2.5 text-right">
												<DataTableRowActions
													row={invoice}
													onEdit={openEditInvoice}
													onDelete={handleDeleteInvoice}
													customActions={[
														...(invoice.status !== "Paid"
															? [
																	{
																		label: "Match to PO",
																		onClick: (target: ApInvoice) => void handleMatchToPo(target),
																	},
																]
															: []),
														...(invoice.status === "Matched"
															? [
																	{
																		label: "Approve for Payment",
																		onClick: (target: ApInvoice) =>
																			void handleApproveForPayment(target),
																	},
																]
															: []),
														...(invoice.status === "For Payment"
															? [
																	{
																		label: "Record Payment",
																		onClick: (target: ApInvoice) => openPaymentModal(target),
																	},
																]
															: []),
														...(invoice.status !== "Paid"
															? [
																	{
																		label: "Mark Disputed",
																		onClick: (target: ApInvoice) => openDisputeModal(target),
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
					</ModuleTableShell>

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

				{invoicesQuery.error ? (
					<p className="text-sm text-rose-600">Failed to load AP invoices.</p>
				) : null}
			</div>

			<RecordModal
				open={isInvoiceModalOpen}
				onOpenChange={setIsInvoiceModalOpen}
				title={editingInvoice ? `Edit ${editingInvoice.invoiceNo}` : "Create AP Invoice"}
				description={
					editingInvoice
						? "Update the invoice header and line items before payment approval."
						: "Create a supplier invoice and link it to the matching supply purchase order."
				}
				saveLabel={editingInvoice ? "Save Changes" : "Create Invoice"}
				form={
					<InvoiceFormPanel
						form={invoiceForm}
						setForm={setInvoiceForm}
						suppliers={suppliers}
						purchaseOrders={purchaseOrders}
						chartAccounts={chartAccounts}
						taxTypes={taxTypes}
					/>
				}
				preview={
					<InvoicePreview
						form={invoiceForm}
						supplierName={supplierById.get(invoiceForm.supplierId) ?? ""}
						invoiceNo={editingInvoice?.invoiceNo}
						status={editingInvoice?.status ?? "Pending"}
						discrepancyNotes={editingInvoice?.discrepancyNotes}
						taxTypes={taxTypes}
					/>
				}
				onSave={handleSaveInvoice}
				error={invoiceError}
			/>

			<RecordModal
				open={Boolean(paymentTarget)}
				onOpenChange={open => {
					if (!open) {
						setPaymentTarget(null)
						setPaymentError(null)
					}
				}}
				title={paymentTarget ? `Record Payment — ${paymentTarget.invoiceNo}` : "Record Payment"}
				description="Capture payment details and mark the invoice as paid."
				saveLabel="Record Payment"
				form={
					paymentTarget ? (
						<PaymentFormPanel invoice={paymentTarget} form={paymentForm} setForm={setPaymentForm} />
					) : null
				}
				onSave={handleRecordPayment}
				error={paymentError}
			/>

			<RecordModal
				open={Boolean(disputeTarget)}
				onOpenChange={open => {
					if (!open) {
						setDisputeTarget(null)
						setDisputeError(null)
					}
				}}
				title={disputeTarget ? `Mark Disputed — ${disputeTarget.invoiceNo}` : "Mark Disputed"}
				description="Capture the discrepancy notes that explain why payment should be held."
				saveLabel="Save Dispute"
				form={
					<div className="space-y-4">
						<div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
							Disputed invoices remain visible on the workbench and surface the discrepancy note
							directly in the list for follow-up.
						</div>
						<div className="space-y-1.5">
							<Label>Discrepancy Notes</Label>
							<Textarea
								value={disputeNotes}
								onChange={event => setDisputeNotes(event.target.value)}
								rows={6}
								placeholder="Describe the variance, missing document, or approval blocker"
							/>
						</div>
					</div>
				}
				onSave={handleMarkDisputed}
				error={disputeError}
			/>
		</PsmsModulePage>
	)
}
