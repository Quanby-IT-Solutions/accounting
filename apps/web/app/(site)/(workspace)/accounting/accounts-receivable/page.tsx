"use client"

import { useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useArAgingSummaryQuery,
	useArCreditMemosQuery,
	useArInvoicesQuery,
	useCreateArCreditMemoMutation,
	useCreateArInvoiceMutation,
	useRecordArPaymentMutation,
	useSetArInvoiceStatusMutation,
	useUpdateArInvoiceMutation,
	type ArInvoice,
	type ArInvoiceStatus,
} from "@/features/accounts-receivable/api/use-accounts-receivable"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"

const STATUSES: Array<"All" | ArInvoiceStatus> = [
	"All",
	"Draft",
	"Sent",
	"Partially Paid",
	"Paid",
	"Overdue",
]

function parseMoney(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function formatPhp(value: string | number | undefined) {
	return `PHP ${parseMoney(value).toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

function toDateOnly(value: string) {
	if (!value) return ""
	return value.slice(0, 10)
}

type InvoiceFormState = {
	id: number | null
	customerId: string
	customerName: string
	invoiceDate: string
	dueDate: string
	paymentTerms: string
	notes: string
	description: string
	quantity: string
	unitPrice: string
}

const EMPTY_INVOICE_FORM: InvoiceFormState = {
	id: null,
	customerId: "1",
	customerName: "",
	invoiceDate: new Date().toISOString().slice(0, 10),
	dueDate: new Date().toISOString().slice(0, 10),
	paymentTerms: "30 Days",
	notes: "",
	description: "",
	quantity: "1",
	unitPrice: "0.00",
}

type PaymentFormState = {
	invoiceId: string
	paymentDate: string
	amountPaid: string
	paymentMethod: "Cash" | "Check" | "Bank Transfer" | "ADA" | "Electronic"
	receiptNo: string
}

const EMPTY_PAYMENT_FORM: PaymentFormState = {
	invoiceId: "",
	paymentDate: new Date().toISOString().slice(0, 10),
	amountPaid: "0.00",
	paymentMethod: "Cash",
	receiptNo: "",
}

type CreditMemoFormState = {
	invoiceId: string
	memoDate: string
	amount: string
	reason: string
	notes: string
}

const EMPTY_CREDIT_MEMO_FORM: CreditMemoFormState = {
	invoiceId: "",
	memoDate: new Date().toISOString().slice(0, 10),
	amount: "0.00",
	reason: "",
	notes: "",
}

export default function AccountsReceivablePage() {
	const { isPending } = authClient.useSession()
	const [activeStatus, setActiveStatus] = useState<(typeof STATUSES)[number]>("All")
	const [search, setSearch] = useState("")
	const [invoiceError, setInvoiceError] = useState<string | null>(null)
	const [paymentError, setPaymentError] = useState<string | null>(null)
	const [creditMemoError, setCreditMemoError] = useState<string | null>(null)
	const [invoiceForm, setInvoiceForm] = useState<InvoiceFormState>(EMPTY_INVOICE_FORM)
	const [paymentForm, setPaymentForm] = useState<PaymentFormState>(EMPTY_PAYMENT_FORM)
	const [creditMemoForm, setCreditMemoForm] = useState<CreditMemoFormState>(EMPTY_CREDIT_MEMO_FORM)

	const invoiceListQuery = useArInvoicesQuery({
		search: search.trim() || undefined,
		status: activeStatus === "All" ? undefined : activeStatus,
	})
	const creditMemoListQuery = useArCreditMemosQuery({ search: search.trim() || undefined })
	const agingSummaryQuery = useArAgingSummaryQuery()

	const createInvoice = useCreateArInvoiceMutation()
	const updateInvoice = useUpdateArInvoiceMutation()
	const setInvoiceStatus = useSetArInvoiceStatusMutation()
	const recordPayment = useRecordArPaymentMutation()
	const createCreditMemo = useCreateArCreditMemoMutation()

	const invoices = invoiceListQuery.data ?? []
	const creditMemos = creditMemoListQuery.data ?? []
	const agingSummary = agingSummaryQuery.data ?? []

	const paymentRows = useMemo(() => {
		const rows = invoices.flatMap(invoice =>
			invoice.payments.map(payment => ({
				invoiceNo: invoice.invoiceNo,
				customer: invoice.memberCustomerName,
				payment,
			}))
		)
		return rows.sort((a, b) => b.payment.createdAt.localeCompare(a.payment.createdAt))
	}, [invoices])
	const invoicePagination = useRecordPagination(invoices, `${search}|${activeStatus}|invoices`)
	const paymentPagination = useRecordPagination(paymentRows, `${search}|${activeStatus}|payments`)
	const creditMemoPagination = useRecordPagination(
		creditMemos,
		`${search}|${activeStatus}|credit-memos`
	)

	const metrics = useMemo(() => {
		return {
			totalInvoices: invoices.length,
			totalReceivable: invoices.reduce((sum, invoice) => sum + parseMoney(invoice.balance), 0),
			totalCollected: invoices.reduce((sum, invoice) => sum + parseMoney(invoice.amountPaid), 0),
			totalCredited: invoices.reduce(
				(sum, invoice) => sum + parseMoney(invoice.creditMemoAmount),
				0
			),
			overdueCount: invoices.filter(invoice => invoice.status === "Overdue").length,
		}
	}, [invoices])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{ label: "Finance", href: "/accounting?category=finance" },
		{ label: "Accounts Receivable" },
	]

	function prepareEditInvoice(invoice: ArInvoice) {
		setInvoiceError(null)
		setInvoiceForm({
			id: invoice.id,
			customerId: String(invoice.customerId ?? ""),
			customerName: invoice.memberCustomerName,
			invoiceDate: invoice.invoiceDate ?? new Date().toISOString().slice(0, 10),
			dueDate: invoice.dueDate ?? new Date().toISOString().slice(0, 10),
			paymentTerms: invoice.paymentTerms ?? "30 Days",
			notes: invoice.notes ?? "",
			description: invoice.lineItems[0]?.description ?? "",
			quantity: invoice.lineItems[0]?.quantity ?? "1",
			unitPrice: invoice.lineItems[0]?.unitPrice ?? "0.00",
		})
	}

	async function saveInvoice() {
		setInvoiceError(null)
		if (!invoiceForm.customerId.trim()) {
			setInvoiceError("Customer is required.")
			return
		}
		if (!invoiceForm.customerName.trim()) {
			setInvoiceError("Customer name is required.")
			return
		}
		if (!invoiceForm.invoiceDate || !invoiceForm.dueDate) {
			setInvoiceError("Invoice date and due date are required.")
			return
		}
		if (!invoiceForm.description.trim()) {
			setInvoiceError("At least one invoice line is required.")
			return
		}

		const payload = {
			customerId: Number(invoiceForm.customerId),
			memberCustomerName: invoiceForm.customerName.trim(),
			invoiceDate: invoiceForm.invoiceDate,
			dueDate: invoiceForm.dueDate,
			paymentTerms: invoiceForm.paymentTerms.trim() || "30 Days",
			notes: invoiceForm.notes.trim() || undefined,
			lineItems: [
				{
					description: invoiceForm.description.trim(),
					quantity: invoiceForm.quantity.trim() || "1",
					unitPrice: invoiceForm.unitPrice.trim() || "0.00",
				},
			],
		}

		try {
			if (invoiceForm.id !== null) {
				await updateInvoice.mutateAsync({ id: invoiceForm.id, ...payload })
			} else {
				await createInvoice.mutateAsync(payload)
			}
			setInvoiceForm(EMPTY_INVOICE_FORM)
		} catch (error) {
			setInvoiceError(error instanceof Error ? error.message : "Failed to save AR invoice.")
		}
	}

	async function submitPayment() {
		setPaymentError(null)
		if (!paymentForm.invoiceId.trim()) {
			setPaymentError("Invoice is required.")
			return
		}
		if (parseMoney(paymentForm.amountPaid) <= 0) {
			setPaymentError("Collection amount must be greater than zero.")
			return
		}

		try {
			await recordPayment.mutateAsync({
				id: Number(paymentForm.invoiceId),
				paymentDate: paymentForm.paymentDate,
				amountPaid: paymentForm.amountPaid,
				paymentMethod: paymentForm.paymentMethod,
				receiptNo: paymentForm.receiptNo.trim() || undefined,
			})
			setPaymentForm(EMPTY_PAYMENT_FORM)
		} catch (error) {
			setPaymentError(error instanceof Error ? error.message : "Failed to record payment.")
		}
	}

	async function submitCreditMemo() {
		setCreditMemoError(null)
		if (!creditMemoForm.invoiceId.trim()) {
			setCreditMemoError("Invoice is required.")
			return
		}
		if (!creditMemoForm.reason.trim()) {
			setCreditMemoError("Reason is required.")
			return
		}
		if (parseMoney(creditMemoForm.amount) <= 0) {
			setCreditMemoError("Credit memo amount must be greater than zero.")
			return
		}

		try {
			await createCreditMemo.mutateAsync({
				invoiceId: Number(creditMemoForm.invoiceId),
				memoDate: creditMemoForm.memoDate,
				amount: creditMemoForm.amount,
				reason: creditMemoForm.reason.trim(),
				notes: creditMemoForm.notes.trim() || undefined,
			})
			setCreditMemoForm(EMPTY_CREDIT_MEMO_FORM)
		} catch (error) {
			setCreditMemoError(error instanceof Error ? error.message : "Failed to create credit memo.")
		}
	}

	if (isPending) {
		return (
			<PsmsModulePage
				title="Accounts Receivable"
				description="Track credit invoices, collections, credit memos, and overdue balances."
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Accounts Receivable"
			description="Issue AR invoices, record full/partial collections, apply credit memos, and monitor aging buckets."
			breadcrumbs={breadcrumbs}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-5">
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">AR Invoices</div>
						<div className="mt-1 text-lg font-semibold">{metrics.totalInvoices}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Open Balance</div>
						<div className="mt-1 text-lg font-semibold">{formatPhp(metrics.totalReceivable)}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Collected</div>
						<div className="mt-1 text-lg font-semibold">{formatPhp(metrics.totalCollected)}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Credit Memos</div>
						<div className="mt-1 text-lg font-semibold">{formatPhp(metrics.totalCredited)}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Overdue Accounts</div>
						<div className="mt-1 text-lg font-semibold">{metrics.overdueCount}</div>
					</div>
				</div>

				<div className="bg-background space-y-3 rounded-lg border p-4">
					<div className="flex flex-wrap gap-2">
						{STATUSES.map(status => (
							<Button
								key={status}
								size="sm"
								variant={activeStatus === status ? "default" : "outline"}
								onClick={() => setActiveStatus(status)}
							>
								{status}
							</Button>
						))}
					</div>
					<Input
						placeholder="Search invoice no, customer, terms, or status"
						value={search}
						onChange={event => setSearch(event.target.value)}
					/>
				</div>

				<div className="grid gap-4 lg:grid-cols-3">
					<div className="bg-background space-y-2 rounded-lg border p-4">
						<div className="font-semibold">Create / Edit AR Invoice</div>
						<Input
							placeholder="Customer ID"
							value={invoiceForm.customerId}
							onChange={event =>
								setInvoiceForm(prev => ({ ...prev, customerId: event.target.value }))
							}
						/>
						<Input
							placeholder="Customer name"
							value={invoiceForm.customerName}
							onChange={event =>
								setInvoiceForm(prev => ({ ...prev, customerName: event.target.value }))
							}
						/>
						<div className="grid gap-2 md:grid-cols-2">
							<Input
								type="date"
								value={invoiceForm.invoiceDate}
								onChange={event =>
									setInvoiceForm(prev => ({ ...prev, invoiceDate: event.target.value }))
								}
							/>
							<Input
								type="date"
								value={invoiceForm.dueDate}
								onChange={event =>
									setInvoiceForm(prev => ({ ...prev, dueDate: event.target.value }))
								}
							/>
						</div>
						<Input
							placeholder="Payment terms"
							value={invoiceForm.paymentTerms}
							onChange={event =>
								setInvoiceForm(prev => ({ ...prev, paymentTerms: event.target.value }))
							}
						/>
						<Input
							placeholder="Line description"
							value={invoiceForm.description}
							onChange={event =>
								setInvoiceForm(prev => ({ ...prev, description: event.target.value }))
							}
						/>
						<div className="grid gap-2 md:grid-cols-2">
							<Input
								placeholder="Quantity"
								value={invoiceForm.quantity}
								onChange={event =>
									setInvoiceForm(prev => ({ ...prev, quantity: event.target.value }))
								}
							/>
							<Input
								placeholder="Unit price"
								value={invoiceForm.unitPrice}
								onChange={event =>
									setInvoiceForm(prev => ({ ...prev, unitPrice: event.target.value }))
								}
							/>
						</div>
						<Input
							placeholder="Notes"
							value={invoiceForm.notes}
							onChange={event => setInvoiceForm(prev => ({ ...prev, notes: event.target.value }))}
						/>
						{invoiceError ? (
							<p className="text-sm text-rose-600 dark:text-rose-400">{invoiceError}</p>
						) : null}
						<div className="flex gap-2">
							<Button
								type="button"
								onClick={saveInvoice}
								disabled={createInvoice.isPending || updateInvoice.isPending}
							>
								{invoiceForm.id !== null ? "Update Invoice" : "Create Invoice"}
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={() => setInvoiceForm(EMPTY_INVOICE_FORM)}
							>
								Reset
							</Button>
						</div>
					</div>

					<div className="bg-background space-y-2 rounded-lg border p-4">
						<div className="font-semibold">Record Collection</div>
						<Input
							placeholder="Invoice ID"
							value={paymentForm.invoiceId}
							onChange={event =>
								setPaymentForm(prev => ({ ...prev, invoiceId: event.target.value }))
							}
						/>
						<Input
							type="date"
							value={paymentForm.paymentDate}
							onChange={event =>
								setPaymentForm(prev => ({ ...prev, paymentDate: event.target.value }))
							}
						/>
						<Input
							placeholder="Amount"
							value={paymentForm.amountPaid}
							onChange={event =>
								setPaymentForm(prev => ({ ...prev, amountPaid: event.target.value }))
							}
						/>
						<Input
							placeholder="Payment method (Cash, Check, Bank Transfer, ADA, Electronic)"
							value={paymentForm.paymentMethod}
							onChange={event =>
								setPaymentForm(prev => ({
									...prev,
									paymentMethod: event.target.value as PaymentFormState["paymentMethod"],
								}))
							}
						/>
						<Input
							placeholder="Receipt no (optional)"
							value={paymentForm.receiptNo}
							onChange={event =>
								setPaymentForm(prev => ({ ...prev, receiptNo: event.target.value }))
							}
						/>
						{paymentError ? (
							<p className="text-sm text-rose-600 dark:text-rose-400">{paymentError}</p>
						) : null}
						<Button type="button" onClick={submitPayment} disabled={recordPayment.isPending}>
							Record Collection
						</Button>
					</div>

					<div className="bg-background space-y-2 rounded-lg border p-4">
						<div className="font-semibold">Create Credit Memo</div>
						<Input
							placeholder="Invoice ID"
							value={creditMemoForm.invoiceId}
							onChange={event =>
								setCreditMemoForm(prev => ({ ...prev, invoiceId: event.target.value }))
							}
						/>
						<Input
							type="date"
							value={creditMemoForm.memoDate}
							onChange={event =>
								setCreditMemoForm(prev => ({ ...prev, memoDate: event.target.value }))
							}
						/>
						<Input
							placeholder="Amount"
							value={creditMemoForm.amount}
							onChange={event =>
								setCreditMemoForm(prev => ({ ...prev, amount: event.target.value }))
							}
						/>
						<Input
							placeholder="Reason"
							value={creditMemoForm.reason}
							onChange={event =>
								setCreditMemoForm(prev => ({ ...prev, reason: event.target.value }))
							}
						/>
						<Input
							placeholder="Notes"
							value={creditMemoForm.notes}
							onChange={event =>
								setCreditMemoForm(prev => ({ ...prev, notes: event.target.value }))
							}
						/>
						{creditMemoError ? (
							<p className="text-sm text-rose-600 dark:text-rose-400">{creditMemoError}</p>
						) : null}
						<Button type="button" onClick={submitCreditMemo} disabled={createCreditMemo.isPending}>
							Apply Credit Memo
						</Button>
					</div>
				</div>

				<div className="bg-background min-w-0 rounded-lg border p-4">
					<div className="mb-2 font-semibold">AR Invoices</div>
					<RecordTableViewport>
						<table className="w-full min-w-7xl text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Invoice</th>
									<th className="px-3 py-2 font-semibold">Customer</th>
									<th className="px-3 py-2 font-semibold">Invoice / Due</th>
									<th className="px-3 py-2 font-semibold">Terms</th>
									<th className="px-3 py-2 font-semibold">Amount Due</th>
									<th className="px-3 py-2 font-semibold">Collected</th>
									<th className="px-3 py-2 font-semibold">Credit Memo</th>
									<th className="px-3 py-2 font-semibold">Balance</th>
									<th className="px-3 py-2 font-semibold">Aging</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{invoicePagination.pageItems.map(invoice => (
									<tr key={invoice.id} className="border-b last:border-0">
										<td className="px-3 py-3 align-top">
											<div className="font-medium">{invoice.invoiceNo}</div>
											<div className="text-muted-foreground text-xs">ID #{invoice.id}</div>
										</td>
										<td className="px-3 py-3 align-top">
											<div>{invoice.memberCustomerName}</div>
											<div className="text-muted-foreground text-xs">
												Customer #{invoice.customerId ?? "-"}
											</div>
										</td>
										<td className="px-3 py-3 align-top">
											{toDateOnly(invoice.invoiceDate ?? "")} / {toDateOnly(invoice.dueDate ?? "")}
										</td>
										<td className="px-3 py-3 align-top">{invoice.paymentTerms ?? "-"}</td>
										<td className="px-3 py-3 align-top">{formatPhp(invoice.totalAmount)}</td>
										<td className="px-3 py-3 align-top">{formatPhp(invoice.amountPaid)}</td>
										<td className="px-3 py-3 align-top">{formatPhp(invoice.creditMemoAmount)}</td>
										<td className="px-3 py-3 align-top">{formatPhp(invoice.balance)}</td>
										<td className="px-3 py-3 align-top">{invoice.agingBucket}</td>
										<td className="px-3 py-3 align-top">
											<Badge variant="outline">{invoice.status}</Badge>
										</td>
										<td className="px-3 py-3 align-top">
											<div className="flex flex-wrap gap-1">
												<Button
													size="sm"
													variant="outline"
													onClick={() => prepareEditInvoice(invoice)}
												>
													Edit
												</Button>
												{invoice.status === "Draft" ? (
													<Button
														size="sm"
														variant="outline"
														onClick={() =>
															setInvoiceStatus.mutate({ id: invoice.id, status: "Sent" })
														}
													>
														Send
													</Button>
												) : null}
											</div>
										</td>
									</tr>
								))}
								{invoices.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={11}>
											No AR invoices found.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
					<RecordPagination {...invoicePagination} itemLabel="invoices" />
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="bg-background min-w-0 rounded-lg border p-4">
						<div className="mb-2 font-semibold">Collections</div>
						<RecordTableViewport>
							<table className="w-full min-w-3xl text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-3 py-2 font-semibold">Receipt</th>
										<th className="px-3 py-2 font-semibold">Invoice</th>
										<th className="px-3 py-2 font-semibold">Customer</th>
										<th className="px-3 py-2 font-semibold">Date</th>
										<th className="px-3 py-2 font-semibold">Method</th>
										<th className="px-3 py-2 font-semibold">Amount</th>
									</tr>
								</thead>
								<tbody>
									{paymentPagination.pageItems.map(row => (
										<tr key={row.payment.id} className="border-b last:border-0">
											<td className="px-3 py-3">{row.payment.receiptNo ?? "-"}</td>
											<td className="px-3 py-3">{row.invoiceNo}</td>
											<td className="px-3 py-3">{row.customer}</td>
											<td className="px-3 py-3">{toDateOnly(row.payment.paymentDate ?? "")}</td>
											<td className="px-3 py-3">{row.payment.paymentMethod ?? "-"}</td>
											<td className="px-3 py-3">{formatPhp(row.payment.amountPaid)}</td>
										</tr>
									))}
									{paymentRows.length === 0 ? (
										<tr>
											<td className="text-muted-foreground px-3 py-8 text-center" colSpan={6}>
												No collections recorded yet.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</RecordTableViewport>
						<RecordPagination {...paymentPagination} itemLabel="collections" />
					</div>

					<div className="bg-background min-w-0 rounded-lg border p-4">
						<div className="mb-2 font-semibold">Credit Memos</div>
						<RecordTableViewport>
							<table className="w-full min-w-3xl text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-3 py-2 font-semibold">Memo No.</th>
										<th className="px-3 py-2 font-semibold">Invoice ID</th>
										<th className="px-3 py-2 font-semibold">Date</th>
										<th className="px-3 py-2 font-semibold">Amount</th>
										<th className="px-3 py-2 font-semibold">Status</th>
										<th className="px-3 py-2 font-semibold">Reason</th>
									</tr>
								</thead>
								<tbody>
									{creditMemoPagination.pageItems.map(memo => (
										<tr key={memo.id} className="border-b last:border-0">
											<td className="px-3 py-3">{memo.memoNo}</td>
											<td className="px-3 py-3">{memo.invoiceId}</td>
											<td className="px-3 py-3">{toDateOnly(memo.memoDate ?? "")}</td>
											<td className="px-3 py-3">{formatPhp(memo.amount)}</td>
											<td className="px-3 py-3">
												<Badge variant="outline">{memo.status}</Badge>
											</td>
											<td className="px-3 py-3">{memo.reason}</td>
										</tr>
									))}
									{creditMemos.length === 0 ? (
										<tr>
											<td className="text-muted-foreground px-3 py-8 text-center" colSpan={6}>
												No credit memos yet.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</RecordTableViewport>
						<RecordPagination {...creditMemoPagination} itemLabel="credit memos" />
					</div>
				</div>

				<div className="bg-background min-w-0 rounded-lg border p-4">
					<div className="mb-2 font-semibold">Aging Summary</div>
					<RecordTableViewport>
						<table className="w-full min-w-2xl text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Bucket</th>
									<th className="px-3 py-2 font-semibold">Invoices</th>
									<th className="px-3 py-2 font-semibold">Outstanding</th>
								</tr>
							</thead>
							<tbody>
								{agingSummary.map(row => (
									<tr key={row.bucket} className="border-b last:border-0">
										<td className="px-3 py-3">{row.bucket}</td>
										<td className="px-3 py-3">{row.count}</td>
										<td className="px-3 py-3">{formatPhp(row.totalOutstanding)}</td>
									</tr>
								))}
								{agingSummary.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={3}>
											No aging data available.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>
		</PsmsModulePage>
	)
}
