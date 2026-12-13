"use client"

import { useEffect, useMemo, useState } from "react"
import {
	AlertCircleIcon,
	CheckmarkCircle02Icon,
	Eye,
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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { getApiErrorMessage as getErrorMessage } from "@/core/lib/api-error"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useBillingCollectionsQuery,
	useBillingRecordsQuery,
	useCreateBillingCollectionMutation,
	useCreateBillingRecordMutation,
	useSetBillingRecordStatusMutation,
	useUpdateBillingRecordMutation,
	type BillingCollection,
	type BillingCollectionPaymentMethod,
	type BillingRecord,
	type BillingRecordStatus,
} from "@/features/billing-collections/api/use-billing-collections"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
} from "@/features/gam/components/module-primitives"

import { BillingInvoiceDialog } from "./components/billing-invoice-dialog"
import { RecordModal } from "./components/record-modal"

type BillingTab = "bills" | "collections" | "overdue"

type BillFormLineState = {
	localId: string
	description: string
	amount: string
}

type BillFormState = {
	payeeName: string
	fundCode: string
	dueDate: string
	fiscalYear: string
	lineItems: BillFormLineState[]
}

type CollectionFormState = {
	collectionDate: string
	amountCollected: string
	paymentMethod: BillingCollectionPaymentMethod | ""
	receiptNo: string
}

const STATUS_TABS: Array<{ value: BillingRecordStatus | "All"; label: string }> = [
	{ value: "All", label: "All" },
	{ value: "Draft", label: "Draft" },
	{ value: "Sent", label: "Sent" },
	{ value: "Partially Paid", label: "Partial" },
	{ value: "Paid", label: "Paid" },
	{ value: "Overdue", label: "Overdue" },
]

const PAYMENT_METHODS: BillingCollectionPaymentMethod[] = [
	"Cash",
	"Check",
	"Bank Transfer",
	"ADA",
	"Electronic",
]

// Billing & Collections is restricted to the Super Administrator role: only roles
// holding this capability may view the page or create bills/collections. In the
// current role model the super_administrator is the only role granted capabilities.
const BILLING_COLLECTIONS_CAPABILITY = "module.accounting.billing-and-collections" as const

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

function getStatusBadgeClass(status: string) {
	const normalized = status.toLowerCase()
	if (["paid"].includes(normalized))
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (["sent"].includes(normalized))
		return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
	if (["partially paid"].includes(normalized))
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (["overdue"].includes(normalized))
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function buildEmptyLine(): BillFormLineState {
	return {
		localId: crypto.randomUUID(),
		description: "",
		amount: "0.00",
	}
}

function buildEmptyBillForm(): BillFormState {
	return {
		payeeName: "",
		fundCode: "GF",
		dueDate: new Date().toISOString().slice(0, 10),
		fiscalYear: String(new Date().getFullYear()),
		lineItems: [buildEmptyLine()],
	}
}

function mapBillToForm(bill: BillingRecord): BillFormState {
	return {
		payeeName: bill.payeeName,
		fundCode: bill.fundCode,
		dueDate: bill.dueDate ?? "",
		fiscalYear: bill.fiscalYear ?? bill.dueDate?.slice(0, 4) ?? String(new Date().getFullYear()),
		lineItems:
			bill.lineItems.length > 0
				? bill.lineItems.map(line => ({
						localId: crypto.randomUUID(),
						description: line.description,
						amount: line.amount,
					}))
				: [buildEmptyLine()],
	}
}

function buildEmptyCollectionForm(bill?: BillingRecord | null): CollectionFormState {
	return {
		collectionDate: new Date().toISOString().slice(0, 10),
		amountCollected: bill?.outstandingBalance ?? "0.00",
		paymentMethod: "Cash",
		receiptNo: "",
	}
}

function computeGrandTotal(lines: BillFormLineState[]) {
	return lines.reduce((sum, line) => sum + Number(line.amount || 0), 0).toFixed(2)
}

function BillFormPanel({
	form,
	setForm,
}: {
	form: BillFormState
	setForm: React.Dispatch<React.SetStateAction<BillFormState>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
				Bills start in <strong>Draft</strong>, generate a payment reference number immediately on
				save, and move to <strong>Sent</strong> from the row actions menu.
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Payee</Label>
					<Input
						value={form.payeeName}
						onChange={event => setForm(prev => ({ ...prev, payeeName: event.target.value }))}
						placeholder="Member, customer, or agency name"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Fund Code</Label>
					<Input
						value={form.fundCode}
						onChange={event => setForm(prev => ({ ...prev, fundCode: event.target.value }))}
						placeholder="GF / TRUST / SEF"
					/>
				</div>
			</div>

			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Due Date</Label>
					<Input
						type="date"
						value={form.dueDate}
						onChange={event =>
							setForm(prev => ({
								...prev,
								dueDate: event.target.value,
								fiscalYear: event.target.value ? event.target.value.slice(0, 4) : prev.fiscalYear,
							}))
						}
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
						<Label>Bill Line Items</Label>
						<p className="text-muted-foreground mt-1 text-xs">
							Add one or more billable line items. The header total is computed automatically.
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
						<div key={line.localId} className="bg-background space-y-3 rounded-lg border p-3">
							<div className="flex items-center justify-between gap-3">
								<p className="text-sm font-semibold">Line {index + 1}</p>
								{form.lineItems.length > 1 ? (
									<Button
										type="button"
										variant="ghost"
										className="text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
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
									placeholder="Description of the billed item or service"
								/>
							</div>
							<div className="space-y-1.5">
								<Label>Amount</Label>
								<Input
									type="number"
									step="0.01"
									value={line.amount}
									onChange={event =>
										setForm(prev => ({
											...prev,
											lineItems: prev.lineItems.map((currentLine, currentIndex) =>
												currentIndex === index
													? { ...currentLine, amount: event.target.value }
													: currentLine
											),
										}))
									}
									placeholder="0.00"
								/>
							</div>
						</div>
					))}
				</div>
			</div>
		</div>
	)
}

function BillPreview({
	form,
	billNo,
	paymentReferenceNo,
	status,
	amountCollected,
}: {
	form: BillFormState
	billNo?: string
	paymentReferenceNo?: string | null
	status: BillingRecordStatus
	amountCollected: string
}) {
	const totalAmount = computeGrandTotal(form.lineItems)
	const outstandingBalance = Math.max(
		Number(totalAmount) - Number(amountCollected || 0),
		0
	).toFixed(2)

	return (
		<div className="space-y-4 p-6">
			<div className="space-y-1">
				<h3 className="text-lg font-semibold tracking-tight">Billing Document Preview</h3>
				<p className="text-muted-foreground text-xs">
					Review the generated bill metadata, payment reference, and running balance before saving.
				</p>
			</div>
			<div className="bg-muted dark:border-border space-y-2 rounded-lg border border-dashed border-slate-300 p-4 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">Bill No.</span>
					<span className="font-mono text-xs">{billNo ?? "Auto-generated on save"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">
						Payment Reference
					</span>
					<span className="font-mono text-xs">
						{paymentReferenceNo ?? "Generated from fund code and fiscal year"}
					</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">Payee</span>
					<span>{form.payeeName || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">Fund Code</span>
					<span>{form.fundCode || "—"}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">Due Date</span>
					<span>{formatDate(form.dueDate)}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">Status</span>
					<span
						className={`rounded-full px-2 py-0.5 text-xs font-semibold ${getStatusBadgeClass(status)}`}
					>
						{status}
					</span>
				</div>
			</div>

			<div className="overflow-hidden rounded-lg border">
				<table data-app-table="" className="w-full border-collapse text-sm">
					<thead>
						<tr className="bg-muted/40 text-muted-foreground text-left text-xs tracking-wide uppercase">
							<th className="px-3 py-2">Description</th>
							<th className="px-3 py-2 text-right">Amount</th>
						</tr>
					</thead>
					<tbody>
						{form.lineItems.map(line => (
							<tr key={line.localId} className="border-t">
								<td className="px-3 py-2">{line.description || "—"}</td>
								<td className="px-3 py-2 text-right font-semibold">
									{formatCurrency(line.amount || "0")}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<div className="bg-muted/20 space-y-2 rounded-lg border px-4 py-3 text-sm">
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">Bill Total</span>
					<span className="text-primary text-base font-bold">{formatCurrency(totalAmount)}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">Amount Collected</span>
					<span>{formatCurrency(amountCollected || "0")}</span>
				</div>
				<div className="flex items-center justify-between gap-3">
					<span className="font-semibold text-slate-700 dark:text-slate-300">
						Outstanding Balance
					</span>
					<span>{formatCurrency(outstandingBalance)}</span>
				</div>
			</div>
		</div>
	)
}

function CollectionFormPanel({
	bill,
	form,
	setForm,
}: {
	bill: BillingRecord
	form: CollectionFormState
	setForm: React.Dispatch<React.SetStateAction<CollectionFormState>>
}) {
	return (
		<div className="space-y-4">
			<div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
				Collections roll into the bill balance automatically. Partial collections keep the bill open
				until it is fully paid.
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Bill</Label>
					<Input value={bill.billNo} readOnly />
				</div>
				<div className="space-y-1.5">
					<Label>Payment Reference</Label>
					<Input value={bill.paymentReferenceNo ?? "Pending"} readOnly />
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Outstanding Balance</Label>
					<Input value={formatCurrency(bill.outstandingBalance)} readOnly />
				</div>
				<div className="space-y-1.5">
					<Label>Collection Date</Label>
					<Input
						type="date"
						value={form.collectionDate}
						onChange={event => setForm(prev => ({ ...prev, collectionDate: event.target.value }))}
					/>
				</div>
			</div>
			<div className="grid gap-3 md:grid-cols-2">
				<div className="space-y-1.5">
					<Label>Amount Collected</Label>
					<Input
						type="number"
						step="0.01"
						value={form.amountCollected}
						onChange={event => setForm(prev => ({ ...prev, amountCollected: event.target.value }))}
						placeholder="0.00"
					/>
				</div>
				<div className="space-y-1.5">
					<Label>Payment Method</Label>
					<Select
						value={form.paymentMethod}
						onValueChange={value =>
							setForm(prev => ({
								...prev,
								paymentMethod: (value ?? "") as CollectionFormState["paymentMethod"],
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
				<Label>Receipt No. (optional)</Label>
				<Input
					value={form.receiptNo}
					onChange={event => setForm(prev => ({ ...prev, receiptNo: event.target.value }))}
					placeholder="Auto-generated if left blank"
				/>
			</div>
		</div>
	)
}

export default function BillingCollectionsPage() {
	const { data: session, isPending: isSessionPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canAccess = canAccessAnyCapability(currentRole, [BILLING_COLLECTIONS_CAPABILITY])

	const recordsQuery = useBillingRecordsQuery()
	const collectionsQuery = useBillingCollectionsQuery()
	const createRecordMutation = useCreateBillingRecordMutation()
	const updateRecordMutation = useUpdateBillingRecordMutation()
	const setStatusMutation = useSetBillingRecordStatusMutation()
	const createCollectionMutation = useCreateBillingCollectionMutation()

	const records = recordsQuery.data ?? []
	const collections = collectionsQuery.data ?? []

	const [activeTab, setActiveTab] = useState<BillingTab>("bills")
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<BillingRecordStatus | "All">("All")
	const [collectionsSearch, setCollectionsSearch] = useState("")
	const [overdueSearch, setOverdueSearch] = useState("")

	const [billsPage, setBillsPage] = useState(1)
	const [collectionsPage, setCollectionsPage] = useState(1)
	const [overduePage, setOverduePage] = useState(1)
	const [billsPageSize, setBillsPageSize] = useState(10)
	const [collectionsPageSize, setCollectionsPageSize] = useState(10)
	const [overduePageSize, setOverduePageSize] = useState(10)

	const [viewingBillId, setViewingBillId] = useState<number | null>(null)
	const [editingBill, setEditingBill] = useState<BillingRecord | null>(null)
	const [billForm, setBillForm] = useState<BillFormState>(buildEmptyBillForm())
	const [billError, setBillError] = useState<string | null>(null)
	const [isBillModalOpen, setIsBillModalOpen] = useState(false)

	const [collectionTarget, setCollectionTarget] = useState<BillingRecord | null>(null)
	const [collectionForm, setCollectionForm] = useState<CollectionFormState>(
		buildEmptyCollectionForm()
	)
	const [collectionError, setCollectionError] = useState<string | null>(null)

	const filteredBills = useMemo(() => {
		return records.filter(record => {
			if (statusFilter !== "All" && record.status !== statusFilter) return false
			if (!search.trim()) return true

			const needle = search.toLowerCase()
			const haystack = [
				record.billNo,
				record.payeeName,
				record.fundCode,
				record.paymentReferenceNo ?? "",
				record.status,
			]
				.join(" ")
				.toLowerCase()
			return haystack.includes(needle)
		})
	}, [records, search, statusFilter])

	const filteredCollections = useMemo(() => {
		if (!collectionsSearch.trim()) return collections
		const needle = collectionsSearch.toLowerCase()
		return collections.filter(collection => {
			const haystack = [
				collection.billNo,
				collection.payeeName,
				collection.fundCode,
				collection.paymentReferenceNo ?? "",
				collection.receiptNo ?? "",
				collection.paymentMethod ?? "",
			]
				.join(" ")
				.toLowerCase()
			return haystack.includes(needle)
		})
	}, [collections, collectionsSearch])

	const overdueBills = useMemo(() => {
		const overdueRecords = records.filter(
			record => record.status === "Overdue" && Number(record.outstandingBalance) > 0.009
		)
		if (!overdueSearch.trim()) return overdueRecords
		const needle = overdueSearch.toLowerCase()
		return overdueRecords.filter(record => {
			const haystack = [
				record.billNo,
				record.payeeName,
				record.fundCode,
				record.paymentReferenceNo ?? "",
			]
				.join(" ")
				.toLowerCase()
			return haystack.includes(needle)
		})
	}, [overdueSearch, records])

	const metrics = useMemo(
		() => ({
			total: records.length,
			partial: records.filter(record => record.status === "Partially Paid").length,
			overdue: records.filter(record => record.status === "Overdue").length,
			outstandingAmount: records
				.reduce((sum, record) => sum + Number(record.outstandingBalance), 0)
				.toFixed(2),
			collectedAmount: collections
				.reduce((sum, collection) => sum + Number(collection.amountCollected), 0)
				.toFixed(2),
		}),
		[collections, records]
	)

	const billsTotalPages = Math.max(1, Math.ceil(filteredBills.length / billsPageSize))
	const collectionsTotalPages = Math.max(
		1,
		Math.ceil(filteredCollections.length / collectionsPageSize)
	)
	const overdueTotalPages = Math.max(1, Math.ceil(overdueBills.length / overduePageSize))

	useEffect(() => {
		if (billsPage > billsTotalPages) setBillsPage(billsTotalPages)
	}, [billsPage, billsTotalPages])

	useEffect(() => {
		if (collectionsPage > collectionsTotalPages) setCollectionsPage(collectionsTotalPages)
	}, [collectionsPage, collectionsTotalPages])

	useEffect(() => {
		if (overduePage > overdueTotalPages) setOverduePage(overdueTotalPages)
	}, [overduePage, overdueTotalPages])

	const paginatedBills = useMemo(() => {
		const start = (billsPage - 1) * billsPageSize
		return filteredBills.slice(start, start + billsPageSize)
	}, [billsPage, billsPageSize, filteredBills])

	const paginatedCollections = useMemo(() => {
		const start = (collectionsPage - 1) * collectionsPageSize
		return filteredCollections.slice(start, start + collectionsPageSize)
	}, [collectionsPage, collectionsPageSize, filteredCollections])

	const paginatedOverdueBills = useMemo(() => {
		const start = (overduePage - 1) * overduePageSize
		return overdueBills.slice(start, start + overduePageSize)
	}, [overdueBills, overduePage, overduePageSize])

	function openCreateBill() {
		setEditingBill(null)
		setBillForm(buildEmptyBillForm())
		setBillError(null)
		setIsBillModalOpen(true)
	}

	const viewInvoiceAction = {
		label: "View Billing Invoice",
		icon: <HugeiconsIcon icon={Eye} className="size-4" />,
		onClick: (bill: BillingRecord) => setViewingBillId(bill.id),
	}

	function openEditBill(bill: BillingRecord) {
		if (bill.status === "Paid") {
			toast.error("Paid bills can no longer be edited.")
			return
		}
		setEditingBill(bill)
		setBillForm(mapBillToForm(bill))
		setBillError(null)
		setIsBillModalOpen(true)
	}

	function validateBillForm(form: BillFormState) {
		if (!form.payeeName.trim()) return "Payee is required."
		if (!form.fundCode.trim()) return "Fund code is required."
		if (!form.dueDate) return "Due date is required."
		if (form.lineItems.length === 0) return "At least one line item is required."
		if (form.lineItems.some(line => !line.description.trim() || Number(line.amount || 0) <= 0)) {
			return "Each line item needs a description and an amount greater than zero."
		}
		return null
	}

	async function handleSaveBill() {
		const validationError = validateBillForm(billForm)
		if (validationError) {
			setBillError(validationError)
			return
		}

		const payload = {
			payeeName: billForm.payeeName.trim(),
			fundCode: billForm.fundCode.trim(),
			dueDate: billForm.dueDate,
			fiscalYear: billForm.fiscalYear.trim() || undefined,
			lineItems: billForm.lineItems.map(line => ({
				description: line.description.trim(),
				amount: Number(line.amount).toFixed(2),
			})),
		}

		try {
			if (editingBill) {
				const updated = await updateRecordMutation.mutateAsync({ id: editingBill.id, ...payload })
				toast.success(`${updated.billNo} updated.`)
			} else {
				const created = await createRecordMutation.mutateAsync(payload)
				toast.success(
					`${created.billNo} created. ${created.paymentReferenceNo ? `PRN ${created.paymentReferenceNo} is ready.` : "Payment reference generated."}`
				)
			}
			setIsBillModalOpen(false)
			setEditingBill(null)
			setBillError(null)
		} catch (error) {
			setBillError(getErrorMessage(error, "Failed to save the bill."))
		}
	}

	async function handleSendBill(bill: BillingRecord) {
		if (!window.confirm(`Send ${bill.billNo}?`)) return
		try {
			await setStatusMutation.mutateAsync({ id: bill.id, status: "Sent" })
			toast.success(`${bill.billNo} sent.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to send the bill."))
		}
	}

	async function handleMarkOverdue(bill: BillingRecord) {
		if (!window.confirm(`Mark ${bill.billNo} as overdue?`)) return
		try {
			await setStatusMutation.mutateAsync({ id: bill.id, status: "Overdue" })
			toast.success(`${bill.billNo} marked overdue.`)
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to mark the bill overdue."))
		}
	}

	function openCollectionModal(bill: BillingRecord) {
		setCollectionTarget(bill)
		setCollectionForm(buildEmptyCollectionForm(bill))
		setCollectionError(null)
	}

	async function handleRecordCollection() {
		if (!collectionTarget) return
		if (!collectionForm.collectionDate) {
			setCollectionError("Collection date is required.")
			return
		}
		if (!collectionForm.paymentMethod) {
			setCollectionError("Payment method is required.")
			return
		}
		if (Number(collectionForm.amountCollected || 0) <= 0) {
			setCollectionError("Collection amount must be greater than zero.")
			return
		}
		if (
			Number(collectionForm.amountCollected) - Number(collectionTarget.outstandingBalance) >
			0.009
		) {
			setCollectionError("Collection amount cannot exceed the outstanding balance.")
			return
		}

		try {
			const collection = await createCollectionMutation.mutateAsync({
				billingRecordId: collectionTarget.id,
				collectionDate: collectionForm.collectionDate,
				amountCollected: Number(collectionForm.amountCollected).toFixed(2),
				paymentMethod: collectionForm.paymentMethod,
				receiptNo: collectionForm.receiptNo.trim() || undefined,
			})
			toast.success(`Collection recorded for ${collection.billNo}.`)
			setCollectionTarget(null)
			setCollectionError(null)
		} catch (error) {
			setCollectionError(getErrorMessage(error, "Failed to record the collection."))
		}
	}

	const isLoading = recordsQuery.isLoading || collectionsQuery.isLoading
	const pageError = recordsQuery.error ?? collectionsQuery.error

	if (isSessionPending || (isLoading && records.length === 0 && collections.length === 0)) {
		return (
			<PsmsModulePage
				title="Billing & Collections"
				description="Create bills, record collections, and manage overdue accounts from one accounting workspace."
				headerChildren={
					canAccess ? (
						<Button type="button" onClick={openCreateBill}>
							+ Create Bill
						</Button>
					) : null
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	// Restrict Billing & Collections to the Super Administrator role. Only roles that
	// hold the billing-and-collections capability may view the page or create bills
	// and record collections.
	if (!canAccess) {
		return (
			<PsmsModulePage
				title="Billing & Collections"
				description="Create bills, record collections, and keep overdue accounts visible for follow-up."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Billing & Collections"
			description="Create bills with payment references, record collections, and keep overdue accounts visible for follow-up."
			headerChildren={
				<Button type="button" onClick={openCreateBill}>
					+ Create Bill
				</Button>
			}
		>
			<div className="space-y-4">
				{pageError ? (
					<div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
						{getErrorMessage(pageError, "Failed to load Billing & Collections data.")}
					</div>
				) : null}

				<div className="psms-stats-grid grid gap-3 md:grid-cols-4 xl:grid-cols-5">
					<ModuleMetricCard
						label="Bills"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Outstanding Balance"
						value={formatCurrency(metrics.outstandingAmount)}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Collections Recorded"
						value={collections.length}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Collected Amount"
						value={formatCurrency(metrics.collectedAmount)}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Overdue"
						value={metrics.overdue}
						icon={<HugeiconsIcon icon={AlertCircleIcon} className="size-5" />}
					/>
				</div>

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as BillingTab)}>
					<TabsList className="border-border/70 bg-muted/30 mb-2 flex h-auto flex-wrap gap-1 rounded-xl border p-1.5">
						<TabsTrigger
							value="bills"
							className="data-[state=active]:bg-primary rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:text-white"
						>
							Bills
						</TabsTrigger>
						<TabsTrigger
							value="collections"
							className="data-[state=active]:bg-primary rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:text-white"
						>
							Collections
						</TabsTrigger>
						<TabsTrigger
							value="overdue"
							className="data-[state=active]:bg-primary rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:text-white"
						>
							Overdue
						</TabsTrigger>
					</TabsList>

					<TabsContent value="bills" className="space-y-4">
						<div className="bg-background rounded-lg border p-4">
							<div className="space-y-3">
								<StepperTabs
									value={statusFilter}
									onValueChange={value => {
										setStatusFilter(value as BillingRecordStatus | "All")
										setBillsPage(1)
									}}
									items={STATUS_TABS.map(tab => ({
										...tab,
										count:
											tab.value === "All"
												? metrics.total
												: records.filter(record => record.status === tab.value).length,
									}))}
								/>
								<Input
									value={search}
									onChange={event => {
										setSearch(event.target.value)
										setBillsPage(1)
									}}
									placeholder="Search bill number, payee, fund code, or payment reference"
								/>
							</div>

							<RecordTableViewport appearance="source-document" sizing="natural">
								<table className="w-full min-w-220 border-collapse text-sm">
									<thead>
										<tr className="border-border bg-muted/40 text-muted-foreground border-b text-left text-xs font-semibold tracking-wide uppercase">
											<th className="px-3 py-2.5">Bill No.</th>
											<th className="px-3 py-2.5">Payee / Fund</th>
											<th className="px-3 py-2.5">Due Date</th>
											<th className="px-3 py-2.5">Payment Reference</th>
											<th className="px-3 py-2.5 text-right">Total</th>
											<th className="px-3 py-2.5 text-right">Collected</th>
											<th className="px-3 py-2.5 text-right">Outstanding</th>
											<th className="px-3 py-2.5">Status</th>
											<th className="px-3 py-2.5 text-right">Actions</th>
										</tr>
									</thead>
									<tbody>
										{paginatedBills.length === 0 ? (
											<tr>
												<td
													colSpan={9}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No billing records found.
												</td>
											</tr>
										) : (
											paginatedBills.map(record => (
												<tr
													key={record.id}
													className="border-border/50 hover:bg-muted/20 border-b align-top transition-colors"
												>
													<td className="px-3 py-2.5 font-mono text-xs font-semibold text-sky-700 dark:text-sky-300">
														{record.billNo}
													</td>
													<td className="px-3 py-2.5">
														<div className="font-medium">{record.payeeName}</div>
														<div className="text-muted-foreground mt-1 text-xs">
															Fund: {record.fundCode}
														</div>
														{record.lastCollectionDate ? (
															<div className="text-muted-foreground mt-1 text-xs">
																Last collection: {formatDate(record.lastCollectionDate)}
															</div>
														) : null}
													</td>
													<td className="text-muted-foreground px-3 py-2.5">
														{formatDate(record.dueDate)}
													</td>
													<td className="px-3 py-2.5 font-mono text-xs">
														{record.paymentReferenceNo ?? "Pending"}
													</td>
													<td className="px-3 py-2.5 text-right font-semibold">
														{formatCurrency(record.totalAmount)}
													</td>
													<td className="px-3 py-2.5 text-right">
														{formatCurrency(record.amountCollected)}
													</td>
													<td className="px-3 py-2.5 text-right font-semibold">
														{formatCurrency(record.outstandingBalance)}
													</td>
													<td className="px-3 py-2.5">
														<div>
															<span
																className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(record.status)}`}
															>
																{record.status}
															</span>
														</div>
														{record.daysOverdue > 0 ? (
															<div className="mt-1 text-xs text-rose-700 dark:text-rose-300">
																{record.daysOverdue} day(s) overdue
															</div>
														) : null}
													</td>
													<td className="px-3 py-2.5 text-right">
														<DataTableRowActions
															row={record}
															onEdit={openEditBill}
															customActions={[
																viewInvoiceAction,
																...(record.status === "Draft"
																	? [
																			{
																				label: "Send Bill",
																				onClick: (target: BillingRecord) =>
																					void handleSendBill(target),
																			},
																		]
																	: []),
																...(record.status !== "Draft" && record.status !== "Paid"
																	? [
																			{
																				label: "Record Collection",
																				onClick: (target: BillingRecord) =>
																					openCollectionModal(target),
																			},
																		]
																	: []),
																...(["Sent", "Partially Paid"].includes(record.status)
																	? [
																			{
																				label: "Mark Overdue",
																				onClick: (target: BillingRecord) =>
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
							</RecordTableViewport>

							<ModulePagination
								page={billsPage}
								totalPages={billsTotalPages}
								onPageChange={setBillsPage}
								pageSize={billsPageSize}
								onPageSizeChange={size => {
									setBillsPageSize(size)
									setBillsPage(1)
								}}
							/>
						</div>
					</TabsContent>

					<TabsContent value="collections" className="space-y-4">
						<div className="rounded-md border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
							This ledger shows every recorded collection with its linked bill and current billing
							status.
						</div>
						<div className="bg-background rounded-lg border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={collectionsSearch}
									onChange={event => {
										setCollectionsSearch(event.target.value)
										setCollectionsPage(1)
									}}
									placeholder="Search bill number, payee, payment reference, or receipt"
									className="md:col-span-4"
								/>
							</ModuleSearchFilterRow>

							<RecordTableViewport appearance="source-document" sizing="natural">
								<table className="w-full min-w-230 border-collapse text-sm">
									<thead>
										<tr className="border-border bg-muted/40 text-muted-foreground border-b text-left text-xs font-semibold tracking-wide uppercase">
											<th className="px-3 py-2.5">Collection Date</th>
											<th className="px-3 py-2.5">Bill No.</th>
											<th className="px-3 py-2.5">Payee / Fund</th>
											<th className="px-3 py-2.5">Payment Reference</th>
											<th className="px-3 py-2.5 text-right">Amount</th>
											<th className="px-3 py-2.5">Method</th>
											<th className="px-3 py-2.5">Receipt</th>
											<th className="px-3 py-2.5">Bill Status</th>
										</tr>
									</thead>
									<tbody>
										{paginatedCollections.length === 0 ? (
											<tr>
												<td
													colSpan={8}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No collections found.
												</td>
											</tr>
										) : (
											paginatedCollections.map(collection => (
												<tr
													key={collection.id}
													className="border-border/50 border-b transition-colors"
												>
													<td className="px-3 py-2.5">{formatDate(collection.collectionDate)}</td>
													<td className="px-3 py-2.5 font-mono text-xs font-semibold text-sky-700 dark:text-sky-300">
														{collection.billNo}
													</td>
													<td className="px-3 py-2.5">
														<div className="font-medium">{collection.payeeName}</div>
														<div className="text-muted-foreground mt-1 text-xs">
															Fund: {collection.fundCode}
														</div>
													</td>
													<td className="px-3 py-2.5 font-mono text-xs">
														{collection.paymentReferenceNo ?? "Pending"}
													</td>
													<td className="px-3 py-2.5 text-right font-semibold">
														{formatCurrency(collection.amountCollected)}
													</td>
													<td className="px-3 py-2.5">{collection.paymentMethod ?? "—"}</td>
													<td className="px-3 py-2.5 font-mono text-xs">
														{collection.receiptNo ?? "Auto-generated"}
													</td>
													<td className="px-3 py-2.5">
														<span
															className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(collection.billingStatus)}`}
														>
															{collection.billingStatus}
														</span>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</RecordTableViewport>

							<ModulePagination
								page={collectionsPage}
								totalPages={collectionsTotalPages}
								onPageChange={setCollectionsPage}
								pageSize={collectionsPageSize}
								onPageSizeChange={size => {
									setCollectionsPageSize(size)
									setCollectionsPage(1)
								}}
							/>
						</div>
					</TabsContent>

					<TabsContent value="overdue" className="space-y-4">
						<div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
							These bills are past due and still have an outstanding balance. Record new collections
							here to move them toward settlement.
						</div>
						<div className="grid gap-3 md:grid-cols-3">
							<ModuleMetricCard label="Overdue Bills" value={overdueBills.length} />
							<ModuleMetricCard
								label="Overdue Outstanding"
								value={formatCurrency(
									overdueBills
										.reduce((sum, record) => sum + Number(record.outstandingBalance), 0)
										.toFixed(2)
								)}
							/>
							<ModuleMetricCard
								label="Average Days Overdue"
								value={
									overdueBills.length > 0
										? Math.round(
												overdueBills.reduce((sum, record) => sum + record.daysOverdue, 0) /
													overdueBills.length
											)
										: 0
								}
							/>
						</div>
						<div className="bg-background rounded-lg border p-4">
							<ModuleSearchFilterRow>
								<Input
									value={overdueSearch}
									onChange={event => {
										setOverdueSearch(event.target.value)
										setOverduePage(1)
									}}
									placeholder="Search overdue bills"
									className="md:col-span-4"
								/>
							</ModuleSearchFilterRow>

							<RecordTableViewport appearance="source-document" sizing="natural">
								<table className="w-full min-w-220 border-collapse text-sm">
									<thead>
										<tr className="border-border bg-muted/40 text-muted-foreground border-b text-left text-xs font-semibold tracking-wide uppercase">
											<th className="px-3 py-2.5">Bill No.</th>
											<th className="px-3 py-2.5">Payee / Fund</th>
											<th className="px-3 py-2.5">Due Date</th>
											<th className="px-3 py-2.5">Days Overdue</th>
											<th className="px-3 py-2.5">Last Collection</th>
											<th className="px-3 py-2.5 text-right">Outstanding</th>
											<th className="px-3 py-2.5">Payment Reference</th>
											<th className="px-3 py-2.5 text-right">Actions</th>
										</tr>
									</thead>
									<tbody>
										{paginatedOverdueBills.length === 0 ? (
											<tr>
												<td
													colSpan={8}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No overdue bills found.
												</td>
											</tr>
										) : (
											paginatedOverdueBills.map(record => (
												<tr key={record.id} className="border-border/50 border-b transition-colors">
													<td className="px-3 py-2.5 font-mono text-xs font-semibold text-sky-700 dark:text-sky-300">
														{record.billNo}
													</td>
													<td className="px-3 py-2.5">
														<div className="font-medium">{record.payeeName}</div>
														<div className="text-muted-foreground mt-1 text-xs">
															Fund: {record.fundCode}
														</div>
													</td>
													<td className="px-3 py-2.5">{formatDate(record.dueDate)}</td>
													<td className="px-3 py-2.5 text-rose-700 dark:text-rose-300">
														{record.daysOverdue} day(s)
													</td>
													<td className="px-3 py-2.5">{formatDate(record.lastCollectionDate)}</td>
													<td className="px-3 py-2.5 text-right font-semibold">
														{formatCurrency(record.outstandingBalance)}
													</td>
													<td className="px-3 py-2.5 font-mono text-xs">
														{record.paymentReferenceNo ?? "Pending"}
													</td>
													<td className="px-3 py-2.5 text-right">
														<DataTableRowActions
															row={record}
															customActions={[
																viewInvoiceAction,
																{
																	label: "Record Collection",
																	onClick: (target: BillingRecord) => openCollectionModal(target),
																},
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
								page={overduePage}
								totalPages={overdueTotalPages}
								onPageChange={setOverduePage}
								pageSize={overduePageSize}
								onPageSizeChange={size => {
									setOverduePageSize(size)
									setOverduePage(1)
								}}
							/>
						</div>
					</TabsContent>
				</Tabs>
			</div>

			{viewingBillId !== null && (
				<BillingInvoiceDialog id={viewingBillId} onClose={() => setViewingBillId(null)} />
			)}

			<RecordModal
				open={isBillModalOpen}
				onOpenChange={setIsBillModalOpen}
				title={editingBill ? `Edit ${editingBill.billNo}` : "Create Bill"}
				description={
					editingBill
						? "Update the payee, fund code, due date, and bill line items before the next billing action."
						: "Create a draft bill with a fund-specific payment reference number and one or more bill line items."
				}
				saveLabel={editingBill ? "Save Changes" : "Create Bill"}
				form={<BillFormPanel form={billForm} setForm={setBillForm} />}
				preview={
					<BillPreview
						form={billForm}
						billNo={editingBill?.billNo}
						paymentReferenceNo={editingBill?.paymentReferenceNo}
						status={editingBill?.status ?? "Draft"}
						amountCollected={editingBill?.amountCollected ?? "0.00"}
					/>
				}
				onSave={handleSaveBill}
				error={billError}
			/>

			<RecordModal
				open={Boolean(collectionTarget)}
				onOpenChange={open => {
					if (!open) {
						setCollectionTarget(null)
						setCollectionError(null)
					}
				}}
				title={
					collectionTarget ? `Record Collection — ${collectionTarget.billNo}` : "Record Collection"
				}
				description="Capture the collection amount, payment method, and receipt reference to update the bill balance."
				saveLabel="Record Collection"
				form={
					collectionTarget ? (
						<CollectionFormPanel
							bill={collectionTarget}
							form={collectionForm}
							setForm={setCollectionForm}
						/>
					) : null
				}
				onSave={handleRecordCollection}
				error={collectionError}
			/>
		</PsmsModulePage>
	)
}
