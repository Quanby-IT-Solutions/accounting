"use client"

import { useEffect, useMemo, useState } from "react"
import {
	AlertCircleIcon,
	CheckmarkCircle02Icon,
	File01Icon,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import {
	useArInvoicesQuery,
	useCreateArInvoiceMutation,
	useDeleteArInvoiceMutation,
	useRecordArPaymentMutation,
	useSetArInvoiceStatusMutation,
	useUpdateArInvoiceMutation,
	type ArAgingBucket,
	type ArInvoice,
	type ArInvoiceStatus,
	type ArPaymentMethod,
} from "@/features/accounts-receivable/api/use-accounts-receivable"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import {
	useGlChartAccountsQuery,
	type GlChartAccount,
} from "@/features/general-ledger/api/use-general-ledger"
import {
	useTaxTypesQuery,
	type TaxType as TaxDefinition,
} from "@/features/tax-management/api/use-tax-management"

import { RecordModal } from "./record-modal"

type ChartAccountOption = GlChartAccount
type TaxTypeOption = TaxDefinition

type InvoiceFormLineState = {
	localId: string
	description: string
	accountCode: string
	taxTypeId: string
	quantity: string
	unitPrice: string
}

type InvoiceFormState = {
	memberCustomerName: string
	creditLimit: string
	invoiceDate: string
	dueDate: string
	paymentTerms: string
	fiscalYear: string
	lineItems: InvoiceFormLineState[]
}

type PaymentFormState = {
	paymentDate: string
	amountPaid: string
	paymentMethod: ArPaymentMethod | ""
	receiptNo: string
}

const STATUS_TABS: Array<{ value: ArInvoiceStatus | "All"; label: string }> = [
	{ value: "All", label: "All" },
	{ value: "Draft", label: "Draft" },
	{ value: "Sent", label: "Sent" },
	{ value: "Partially Paid", label: "Partial" },
	{ value: "Paid", label: "Paid" },
	{ value: "Overdue", label: "Overdue" },
]

const PAYMENT_METHODS: ArPaymentMethod[] = ["Cash", "Check", "Bank Transfer", "ADA", "Electronic"]
const AGING_BUCKETS: ArAgingBucket[] = [
	"Current",
	"1-30 Days",
	"31-60 Days",
	"61-90 Days",
	"90+ Days",
]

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
	if (["paid"].includes(normalized)) return "bg-emerald-100 text-emerald-700"
	if (["sent"].includes(normalized)) return "bg-sky-100 text-sky-700"
	if (["partially paid"].includes(normalized)) return "bg-amber-100 text-amber-700"
	if (["overdue"].includes(normalized)) return "bg-rose-100 text-rose-700"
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
	}
}

function buildEmptyInvoiceForm(): InvoiceFormState {
	return {
		memberCustomerName: "",
		creditLimit: "0.00",
		invoiceDate: new Date().toISOString().slice(0, 10),
		dueDate: "",
		paymentTerms: "Net 30",
		fiscalYear: String(new Date().getFullYear()),
		lineItems: [buildEmptyLine()],
	}
}

function mapInvoiceToForm(invoice: ArInvoice): InvoiceFormState {
	return {
		memberCustomerName: invoice.memberCustomerName,
		creditLimit: invoice.creditLimit,
		invoiceDate: invoice.invoiceDate ?? "",
		dueDate: invoice.dueDate ?? "",
		paymentTerms: invoice.paymentTerms ?? "Net 30",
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
					}))
				: [buildEmptyLine()],
	}
}

function buildEmptyPaymentForm(invoice?: ArInvoice | null): PaymentFormState {
	return {
		paymentDate: new Date().toISOString().slice(0, 10),
		amountPaid: invoice?.outstandingBalance ?? "0.00",
		paymentMethod: "Bank Transfer",
		receiptNo: "",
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

function getCreditLimitWarning(creditLimit: string, totalAmount: string) {
	const limit = Number(creditLimit || 0)
	const total = Number(totalAmount || 0)
	if (!Number.isFinite(limit) || !Number.isFinite(total) || limit <= 0 || total <= limit)
		return null
	return `Invoice total exceeds the credit limit by ${formatCurrency((total - limit).toFixed(2))}. This is a warning only and will not block saving.`
}

function InvoiceFormPanel({
	form,
	setForm,
	creditLimitWarning,
	chartAccounts,
	taxTypes,
}: {
	form: InvoiceFormState
	setForm: React.Dispatch<React.SetStateAction<InvoiceFormState>>
	creditLimitWarning: string | null
	chartAccounts: ChartAccountOption[]
	taxTypes: TaxTypeOption[]
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
				Invoices open in <strong>Draft</strong> and are sent explicitly from the row actions menu.
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Member / Customer</Label>
					<Input
						value={form.memberCustomerName}
						onChange={event =>
							setForm(prev => ({ ...prev, memberCustomerName: event.target.value }))
						}
						placeholder="Member or customer name"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Credit Limit</Label>
					<Input
						type="number"
						step="0.01"
						value={form.creditLimit}
						onChange={event => setForm(prev => ({ ...prev, creditLimit: event.target.value }))}
						placeholder="0.00"
					/>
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

			<div className="space-y-1.5">
				<Label>Payment Terms</Label>
				<Input
					value={form.paymentTerms}
					onChange={event => setForm(prev => ({ ...prev, paymentTerms: event.target.value }))}
					placeholder="Net 30"
				/>
			</div>

			{creditLimitWarning ? (
				<div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
					{creditLimitWarning}
				</div>
			) : null}

			<div className="space-y-3">
				<div className="flex items-center justify-between gap-3">
					<div>
						<Label>Line Items</Label>
						<p className="text-muted-foreground mt-1 text-xs">
							Line totals and the invoice grand total are computed automatically.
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
									placeholder="Description of billed item or service"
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
						</div>
					))}
				</div>
			</div>
		</div>
	)
}

function InvoicePreview({
	form,
	invoiceNo,
	status,
	amountPaid,
	creditLimitWarning,
	taxTypes,
}: {
	form: InvoiceFormState
	invoiceNo?: string
	status: ArInvoiceStatus
	amountPaid: string
	creditLimitWarning: string | null
	taxTypes: TaxTypeOption[]
}) {
	const totalAmount = computeGrandTotal(form.lineItems)
	const outstandingBalance = Math.max(Number(totalAmount) - Number(amountPaid || 0), 0).toFixed(2)

	return (
		<div className="space-y-4 p-6">
			<div className="space-y-1">
				<h3 className="text-lg font-semibold tracking-tight">AR Invoice Preview</h3>
				<p className="text-muted-foreground text-xs">
					Review the receivable header, line items, and remaining balance before saving.
				</p>
			</div>
			<div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Invoice No.</span>
					<span className="font-mono text-xs">{invoiceNo ?? "Auto-generated on save"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Member / Customer</span>
					<span>{form.memberCustomerName || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Credit Limit</span>
					<span>{formatCurrency(form.creditLimit || "0")}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Terms</span>
					<span>{form.paymentTerms || "—"}</span>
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

			<div className="bg-muted/20 space-y-2 rounded-lg border px-4 py-3 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Invoice Total</span>
					<span className="text-primary text-base font-bold">{formatCurrency(totalAmount)}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Amount Paid</span>
					<span>{formatCurrency(amountPaid || "0")}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700">Outstanding Balance</span>
					<span>{formatCurrency(outstandingBalance)}</span>
				</div>
			</div>

			{creditLimitWarning ? (
				<div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
					{creditLimitWarning}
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
	invoice: ArInvoice
	form: PaymentFormState
	setForm: React.Dispatch<React.SetStateAction<PaymentFormState>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
				Record a partial or full payment. The invoice will move to <strong>Partially Paid</strong>{" "}
				or <strong>Paid</strong> automatically.
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Invoice</Label>
					<Input value={invoice.invoiceNo} readOnly />
				</div>
				<div className="space-y-1.5">
					<Label>Outstanding Balance</Label>
					<Input value={formatCurrency(invoice.outstandingBalance)} readOnly />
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
					<Label>Payment Amount</Label>
					<Input
						type="number"
						step="0.01"
						value={form.amountPaid}
						onChange={event => setForm(prev => ({ ...prev, amountPaid: event.target.value }))}
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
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
				<div className="space-y-1.5">
					<Label>Receipt No. (optional)</Label>
					<Input
						value={form.receiptNo}
						onChange={event => setForm(prev => ({ ...prev, receiptNo: event.target.value }))}
						placeholder="Auto-generated if left blank"
					/>
				</div>
			</div>
		</div>
	)
}

function AgingSection({ bucket, invoices }: { bucket: ArAgingBucket; invoices: ArInvoice[] }) {
	const totalOutstanding = invoices
		.reduce((sum, invoice) => sum + Number(invoice.outstandingBalance), 0)
		.toFixed(2)

	return (
		<div className="space-y-3 rounded-lg border bg-white p-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h3 className="text-base font-semibold">{bucket}</h3>
					<p className="text-muted-foreground text-xs">
						{invoices.length} receivable{invoices.length === 1 ? "" : "s"} in this bucket
					</p>
				</div>
				<div className="text-sm font-semibold text-slate-700">
					Outstanding: {formatCurrency(totalOutstanding)}
				</div>
			</div>

			<ModuleTableShell>
				<table className="min-w-175 w-full border-collapse text-sm">
					<thead>
						<tr className="border-border bg-muted/40 text-muted-foreground border-b text-left text-xs font-semibold uppercase tracking-wide">
							<th className="px-3 py-2.5">Invoice No.</th>
							<th className="px-3 py-2.5">Member / Customer</th>
							<th className="px-3 py-2.5">Due Date</th>
							<th className="px-3 py-2.5">Days Overdue</th>
							<th className="px-3 py-2.5 text-right">Outstanding</th>
						</tr>
					</thead>
					<tbody>
						{invoices.length === 0 ? (
							<tr>
								<td colSpan={5} className="text-muted-foreground px-3 py-6 text-center text-sm">
									No receivables in this bucket.
								</td>
							</tr>
						) : (
							invoices.map(invoice => (
								<tr
									key={invoice.id}
									className="border-border/50 hover:bg-muted/20 border-b transition-colors"
								>
									<td className="px-3 py-2.5 font-mono text-xs font-semibold text-sky-700">
										{invoice.invoiceNo}
									</td>
									<td className="px-3 py-2.5 font-medium">{invoice.memberCustomerName}</td>
									<td className="text-muted-foreground px-3 py-2.5">
										{formatDate(invoice.dueDate)}
									</td>
									<td className="px-3 py-2.5">
										{invoice.daysOverdue > 0
											? `${invoice.daysOverdue} day${invoice.daysOverdue === 1 ? "" : "s"}`
											: "Current"}
									</td>
									<td className="px-3 py-2.5 text-right font-semibold">
										{formatCurrency(invoice.outstandingBalance)}
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</ModuleTableShell>
		</div>
	)
}

export function AccountsReceivableWorkbench() {
	const invoicesQuery = useArInvoicesQuery()
	const chartAccountsQuery = useGlChartAccountsQuery({ isActive: true })
	const taxTypesQuery = useTaxTypesQuery({ isActive: true })
	const createMutation = useCreateArInvoiceMutation()
	const updateMutation = useUpdateArInvoiceMutation()
	const setStatusMutation = useSetArInvoiceStatusMutation()
	const recordPaymentMutation = useRecordArPaymentMutation()
	const deleteMutation = useDeleteArInvoiceMutation()

	const invoices = invoicesQuery.data ?? []
	const chartAccounts = chartAccountsQuery.data ?? []
	const taxTypes = useMemo(
		() =>
			(taxTypesQuery.data ?? []).filter(taxType => ["AR", "All"].includes(taxType.applicability)),
		[taxTypesQuery.data]
	)

	const [activeTab, setActiveTab] = useState("invoices")
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<ArInvoiceStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [editingInvoice, setEditingInvoice] = useState<ArInvoice | null>(null)
	const [invoiceForm, setInvoiceForm] = useState<InvoiceFormState>(buildEmptyInvoiceForm())
	const [invoiceError, setInvoiceError] = useState<string | null>(null)
	const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false)

	const [paymentTarget, setPaymentTarget] = useState<ArInvoice | null>(null)
	const [paymentForm, setPaymentForm] = useState<PaymentFormState>(buildEmptyPaymentForm())
	const [paymentError, setPaymentError] = useState<string | null>(null)

	const filteredInvoices = useMemo(() => {
		return invoices.filter(invoice => {
			if (statusFilter !== "All" && invoice.status !== statusFilter) return false
			if (!search.trim()) return true
			const needle = search.toLowerCase()
			const haystack = [
				invoice.invoiceNo,
				invoice.memberCustomerName,
				invoice.paymentTerms ?? "",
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
			sent: invoices.filter(invoice => invoice.status === "Sent").length,
			partial: invoices.filter(invoice => invoice.status === "Partially Paid").length,
			overdue: invoices.filter(invoice => invoice.status === "Overdue").length,
			outstandingAmount: invoices
				.reduce((sum, invoice) => sum + Number(invoice.outstandingBalance), 0)
				.toFixed(2),
		}),
		[invoices]
	)

	const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize))
	const paginatedInvoices = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredInvoices.slice(start, start + pageSize)
	}, [filteredInvoices, page, pageSize])

	const creditLimitWarning = useMemo(
		() => getCreditLimitWarning(invoiceForm.creditLimit, computeGrandTotal(invoiceForm.lineItems)),
		[invoiceForm.creditLimit, invoiceForm.lineItems]
	)

	const openAgingInvoices = useMemo(
		() =>
			invoices.filter(
				invoice => invoice.status !== "Draft" && Number(invoice.outstandingBalance) > 0.009
			),
		[invoices]
	)

	const agingSections = useMemo(
		() =>
			AGING_BUCKETS.map(bucket => ({
				bucket,
				invoices: openAgingInvoices.filter(invoice => invoice.agingBucket === bucket),
			})),
		[openAgingInvoices]
	)

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function openCreateInvoice() {
		setEditingInvoice(null)
		setInvoiceForm(buildEmptyInvoiceForm())
		setInvoiceError(null)
		setIsInvoiceModalOpen(true)
	}

	function openEditInvoice(invoice: ArInvoice) {
		if (invoice.status === "Paid") {
			toast.error("Paid invoices can no longer be edited.")
			return
		}
		setEditingInvoice(invoice)
		setInvoiceForm(mapInvoiceToForm(invoice))
		setInvoiceError(null)
		setIsInvoiceModalOpen(true)
	}

	function validateInvoiceForm(form: InvoiceFormState) {
		if (!form.memberCustomerName.trim()) return "Member or customer name is required."
		if (!form.invoiceDate) return "Invoice date is required."
		if (!form.dueDate) return "Due date is required."
		if (!form.paymentTerms.trim()) return "Payment terms are required."
		if (Number(form.creditLimit || 0) < 0) return "Credit limit cannot be negative."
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
			memberCustomerName: invoiceForm.memberCustomerName.trim(),
			creditLimit: Number(invoiceForm.creditLimit || 0).toFixed(2),
			invoiceDate: invoiceForm.invoiceDate,
			dueDate: invoiceForm.dueDate,
			paymentTerms: invoiceForm.paymentTerms.trim(),
			fiscalYear: invoiceForm.fiscalYear.trim() || undefined,
			lineItems: invoiceForm.lineItems.map(line => ({
				description: line.description.trim(),
				accountCode: line.accountCode.trim() || undefined,
				taxTypeId: line.taxTypeId ? Number(line.taxTypeId) : undefined,
				quantity: Number(line.quantity).toFixed(2),
				unitPrice: Number(line.unitPrice).toFixed(2),
			})),
		}

		try {
			if (editingInvoice) {
				await updateMutation.mutateAsync({ id: editingInvoice.id, ...payload })
				toast.success(`${editingInvoice.invoiceNo} updated.`)
			} else {
				await createMutation.mutateAsync(payload)
				toast.success("AR invoice created.")
			}
			setIsInvoiceModalOpen(false)
			setEditingInvoice(null)
			setInvoiceError(null)
		} catch (error) {
			setInvoiceError(getErrorMessage(error, "Failed to save AR invoice."))
		}
	}

	async function handleDeleteInvoice(invoice: ArInvoice) {
		if (!window.confirm(`Delete ${invoice.invoiceNo}?`)) return
		try {
			await deleteMutation.mutateAsync({ id: invoice.id })
			toast.success(`${invoice.invoiceNo} deleted.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Failed to delete AR invoice."))
		}
	}

	async function handleSendInvoice(invoice: ArInvoice) {
		if (!window.confirm(`Send ${invoice.invoiceNo}?`)) return
		try {
			await setStatusMutation.mutateAsync({ id: invoice.id, status: "Sent" })
			toast.success(`${invoice.invoiceNo} sent.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to send invoice."))
		}
	}

	async function handleMarkOverdue(invoice: ArInvoice) {
		if (!window.confirm(`Mark ${invoice.invoiceNo} as overdue?`)) return
		try {
			await setStatusMutation.mutateAsync({ id: invoice.id, status: "Overdue" })
			toast.success(`${invoice.invoiceNo} marked overdue.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to mark invoice overdue."))
		}
	}

	function openPaymentModal(invoice: ArInvoice) {
		setPaymentTarget(invoice)
		setPaymentForm(buildEmptyPaymentForm(invoice))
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
		if (Number(paymentForm.amountPaid || 0) <= 0) {
			setPaymentError("Payment amount must be greater than zero.")
			return
		}
		if (Number(paymentForm.amountPaid) - Number(paymentTarget.outstandingBalance) > 0.009) {
			setPaymentError("Payment amount cannot exceed the outstanding balance.")
			return
		}

		try {
			await recordPaymentMutation.mutateAsync({
				id: paymentTarget.id,
				paymentDate: paymentForm.paymentDate,
				amountPaid: Number(paymentForm.amountPaid).toFixed(2),
				paymentMethod: paymentForm.paymentMethod,
				receiptNo: paymentForm.receiptNo.trim() || undefined,
			})
			toast.success(`${paymentTarget.invoiceNo} payment recorded.`)
			setPaymentTarget(null)
			setPaymentError(null)
		} catch (error) {
			setPaymentError(getErrorMessage(error, "Failed to record payment."))
		}
	}

	const isLoading =
		invoicesQuery.isLoading || chartAccountsQuery.isLoading || taxTypesQuery.isLoading

	if (isLoading && invoices.length === 0) {
		return (
			<PsmsModulePage
				title="Accounts Receivable"
				description="Issue invoices, record collections, monitor overdue balances, and review aging buckets."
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
			title="Accounts Receivable"
			description="Issue invoices, record collections, monitor overdue balances, and review aging buckets."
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
						label="Outstanding Balance"
						value={formatCurrency(metrics.outstandingAmount)}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Partially Paid"
						value={metrics.partial}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Overdue"
						value={metrics.overdue}
						icon={<HugeiconsIcon icon={AlertCircleIcon} className="size-5" />}
					/>
				</div>

				<Tabs value={activeTab} onValueChange={setActiveTab}>
					<TabsList className="border-border/70 bg-muted/30 mb-2 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						<TabsTrigger
							value="invoices"
							className="data-[state=active]:bg-primary rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:text-white"
						>
							Invoices
						</TabsTrigger>
						<TabsTrigger
							value="aging"
							className="data-[state=active]:bg-primary rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:text-white"
						>
							Aging Report
						</TabsTrigger>
					</TabsList>

					<TabsContent value="invoices" className="space-y-4">
						<div className="rounded-lg border bg-white p-4">
							<div className="space-y-3">
								<StepperTabs
									value={statusFilter}
									onValueChange={value => {
										setStatusFilter(value as ArInvoiceStatus | "All")
										setPage(1)
									}}
									items={STATUS_TABS.map(tab => ({
										...tab,
										count:
											tab.value === "All"
												? metrics.total
												: tab.value === "Sent"
													? metrics.sent
													: tab.value === "Partially Paid"
														? metrics.partial
														: tab.value === "Overdue"
															? metrics.overdue
															: invoices.filter(invoice => invoice.status === tab.value).length,
									}))}
								/>
								<Input
									value={search}
									onChange={event => {
										setSearch(event.target.value)
										setPage(1)
									}}
									placeholder="Search invoice number, member, customer, or payment terms"
								/>
							</div>

							<ModuleTableShell>
								<table className="min-w-200 w-full border-collapse text-sm">
									<thead>
										<tr className="border-border bg-muted/40 text-muted-foreground border-b text-left text-xs font-semibold uppercase tracking-wide">
											<th className="px-3 py-2.5">Invoice No.</th>
											<th className="px-3 py-2.5">Member / Customer</th>
											<th className="px-3 py-2.5">Credit Limit</th>
											<th className="px-3 py-2.5">Invoice Date</th>
											<th className="px-3 py-2.5">Due Date</th>
											<th className="px-3 py-2.5 text-right">Total</th>
											<th className="px-3 py-2.5 text-right">Paid</th>
											<th className="px-3 py-2.5 text-right">Outstanding</th>
											<th className="px-3 py-2.5">Status</th>
											<th className="px-3 py-2.5 text-right">Actions</th>
										</tr>
									</thead>
									<tbody>
										{paginatedInvoices.length === 0 ? (
											<tr>
												<td
													colSpan={10}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No AR invoices found.
												</td>
											</tr>
										) : (
											paginatedInvoices.map(invoice => (
												<tr
													key={invoice.id}
													className="border-border/50 hover:bg-muted/20 border-b align-top transition-colors"
												>
													<td className="px-3 py-2.5 font-mono text-xs font-semibold text-sky-700">
														{invoice.invoiceNo}
													</td>
													<td className="px-3 py-2.5">
														<div className="font-medium">{invoice.memberCustomerName}</div>
														<div className="text-muted-foreground mt-1 text-xs">
															{invoice.paymentTerms || "—"}
														</div>
														{invoice.creditLimitExceeded ? (
															<div className="mt-1 max-w-64 text-xs text-amber-700">
																{invoice.creditLimitWarning}
															</div>
														) : null}
													</td>
													<td className="text-muted-foreground px-3 py-2.5">
														{formatCurrency(invoice.creditLimit)}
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
													<td className="px-3 py-2.5 text-right">
														{formatCurrency(invoice.amountPaid)}
													</td>
													<td className="px-3 py-2.5 text-right font-semibold">
														{formatCurrency(invoice.outstandingBalance)}
													</td>
													<td className="px-3 py-2.5">
														<div>
															<span
																className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(invoice.status)}`}
															>
																{invoice.status}
															</span>
														</div>
														{invoice.daysOverdue > 0 ? (
															<div className="mt-1 text-xs text-rose-700">
																{invoice.daysOverdue} day(s) overdue
															</div>
														) : null}
													</td>
													<td className="px-3 py-2.5 text-right">
														<DataTableRowActions
															row={invoice}
															onEdit={openEditInvoice}
															onDelete={handleDeleteInvoice}
															customActions={[
																...(invoice.status === "Draft"
																	? [
																			{
																				label: "Send Invoice",
																				onClick: (target: ArInvoice) =>
																					void handleSendInvoice(target),
																			},
																		]
																	: []),
																...(invoice.status !== "Draft" && invoice.status !== "Paid"
																	? [
																			{
																				label: "Record Payment",
																				onClick: (target: ArInvoice) => openPaymentModal(target),
																			},
																		]
																	: []),
																...(["Sent", "Partially Paid"].includes(invoice.status)
																	? [
																			{
																				label: "Mark Overdue",
																				onClick: (target: ArInvoice) =>
																					void handleMarkOverdue(target),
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
					</TabsContent>

					<TabsContent value="aging" className="space-y-4">
						<div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
							The aging view groups all open receivables by the computed days overdue bucket.
						</div>
						<div className="grid gap-3 md:grid-cols-5">
							{agingSections.map(section => {
								const totalOutstanding = section.invoices
									.reduce((sum, invoice) => sum + Number(invoice.outstandingBalance), 0)
									.toFixed(2)
								return (
									<ModuleMetricCard
										key={section.bucket}
										label={section.bucket}
										value={formatCurrency(totalOutstanding)}
										icon={<HugeiconsIcon icon={AlertCircleIcon} className="size-5" />}
									/>
								)
							})}
						</div>
						<div className="space-y-4">
							{agingSections.map(section => (
								<AgingSection
									key={section.bucket}
									bucket={section.bucket}
									invoices={section.invoices}
								/>
							))}
						</div>
					</TabsContent>
				</Tabs>

				{invoicesQuery.error ? (
					<p className="text-sm text-rose-600">Failed to load AR invoices.</p>
				) : null}
			</div>

			<RecordModal
				open={isInvoiceModalOpen}
				onOpenChange={setIsInvoiceModalOpen}
				title={editingInvoice ? `Edit ${editingInvoice.invoiceNo}` : "Create AR Invoice"}
				description={
					editingInvoice
						? "Update the receivable header and line items before further lifecycle actions."
						: "Create a draft receivable invoice with line items, payment terms, and a credit limit warning check."
				}
				saveLabel={editingInvoice ? "Save Changes" : "Create Invoice"}
				form={
					<InvoiceFormPanel
						form={invoiceForm}
						setForm={setInvoiceForm}
						creditLimitWarning={creditLimitWarning}
						chartAccounts={chartAccounts}
						taxTypes={taxTypes}
					/>
				}
				preview={
					<InvoicePreview
						form={invoiceForm}
						invoiceNo={editingInvoice?.invoiceNo}
						status={editingInvoice?.status ?? "Draft"}
						amountPaid={editingInvoice?.amountPaid ?? "0.00"}
						creditLimitWarning={creditLimitWarning}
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
				description="Capture the payment amount, date, and method to update the receivable balance."
				saveLabel="Record Payment"
				form={
					paymentTarget ? (
						<PaymentFormPanel invoice={paymentTarget} form={paymentForm} setForm={setPaymentForm} />
					) : null
				}
				onSave={handleRecordPayment}
				error={paymentError}
			/>
		</PsmsModulePage>
	)
}
