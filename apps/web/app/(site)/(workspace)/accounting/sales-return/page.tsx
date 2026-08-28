"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { AdjustmentDocumentActions } from "@/features/adjustment-documents/components/adjustment-document-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useSalesInvoicesQuery,
	type SalesInvoice,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import {
	useApproveSalesReturnMutation,
	usePostSalesReturnMutation,
	useRejectSalesReturnMutation,
	useRequestSalesReturnMutation,
	useSalesReturnQuery,
	useSalesReturnsQuery,
} from "@/features/sales-returns/api/use-sales-returns"

import {
	ComplianceCallout,
	ComplianceDialogContent,
	ComplianceError,
	ComplianceSection,
} from "../components/compliance-dialog"
import { RecordPagination, useRecordPagination } from "../components/record-pagination"
import { TableSkeletonRows } from "../components/table-skeleton-rows"

const moduleSlug = "sales-return"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!
const conditionOptions = ["good", "damaged", "defective", "expired"] as const

type FormState = {
	salesInvoiceId: string
	salesInvoiceLineId: string
	returnReason: string
	itemCondition: string
	quantityReturned: string
	returnAmount: string
	creditMemoRef: string
	notes: string
}

const EMPTY_FORM: FormState = {
	salesInvoiceId: "",
	salesInvoiceLineId: "",
	returnReason: "",
	itemCondition: "good",
	quantityReturned: "1",
	returnAmount: "",
	creditMemoRef: "",
	notes: "",
}

function parseNumeric(value: string | number | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return `PHP ${amount.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

function formatDateTime(value: string | null) {
	if (!value) return "-"
	const date = new Date(value)
	if (date.getTime() <= 0) return "-"
	return date.toLocaleString("en-PH")
}

function invoiceDisplayNo(invoice: SalesInvoice) {
	return (
		invoice.primaryDocumentNo || invoice.invoiceNo || invoice.receiptNo || invoice.transactionNo
	)
}

function getStatusChipClass(status: string) {
	if (status === "posted") return "bg-emerald-100 text-emerald-700"
	if (status === "approved") return "bg-sky-100 text-sky-700"
	if (status === "pending") return "bg-amber-100 text-amber-700"
	if (status === "rejected") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
}

export default function SalesReturnPage() {
	const { data: session, isPending } = authClient.useSession()
	const searchParams = useSearchParams()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [search, setSearch] = useState("")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [formState, setFormState] = useState<FormState>(EMPTY_FORM)

	const listInput = { search: search.trim() || undefined }

	const returnsQuery = useSalesReturnsQuery(listInput)
	const salesInvoicesQuery = useSalesInvoicesQuery(undefined, !isPending)
	const detailQuery = useSalesReturnQuery(selectedId, typeof selectedId === "number")
	const requestMutation = useRequestSalesReturnMutation()
	const approveMutation = useApproveSalesReturnMutation()
	const rejectMutation = useRejectSalesReturnMutation()
	const postMutation = usePostSalesReturnMutation()

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{
			label: accountingModule.category,
			href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
		},
		{ label: accountingModule.shortTitle },
	]

	const liveReturns = returnsQuery.data ?? []
	const fallbackRows = accountingModule.defaultRows.map((row, index) => ({
		id: -(index + 1),
		returnNo: row.returnNo ?? `RET-SAMPLE-${String(index + 1).padStart(3, "0")}`,
		salesInvoiceId: 1,
		salesInvoiceLineId: null as number | null,
		originalReceiptNo: row.originalOrSi ?? "OR-SAMPLE-000001",
		originalSaleReference: row.originalOrSi ?? "TXN-SAMPLE-000001",
		customerName: null as string | null,
		terminalId: 1,
		branchId: 1,
		itemName: row.item ?? "Returned item",
		quantitySold: row.quantity ?? "1",
		quantityReturned: row.quantity ?? "1",
		eligibleQuantity: "0",
		itemCondition: "good" as const,
		restock: true,
		returnReason: row.reason ?? "Sample seeded row",
		returnAmount: String(row.adjustmentAmount ?? "0"),
		outputVatAmount: "0.00",
		linkedRefundId: null as number | null,
		linkedRefundRef: null as string | null,
		creditMemoRef: row.refundLink ?? null,
		requestedById: null as string | null,
		approvedById: null as string | null,
		approvalStatus: String(row.status || "pending").toLowerCase() as
			| "pending"
			| "approved"
			| "rejected"
			| "posted",
		postingStatus: (String(row.status || "").toLowerCase() === "posted" ? "posted" : "unposted") as
			| "posted"
			| "unposted",
		reversalJournalEntryId: null as number | null,
		reversalJournalRef: null as string | null,
		adjustmentDocumentId: null as number | null,
		adjustmentDocumentNo: null as string | null,
		originalNetAmount: String(row.adjustmentAmount ?? "0"),
		returnableAmount: "0.00",
		notes: row.notes ?? "Sample seeded record",
		createdAt: new Date().toISOString(),
		returnedAt: new Date(0).toISOString(),
	}))

	const rows = liveReturns.length > 0 ? liveReturns : fallbackRows
	const rowPagination = useRecordPagination(rows, search)
	const requestedInvoiceId = searchParams.get("invoiceId")
	const paidInvoiceOptions = (salesInvoicesQuery.data ?? []).filter(
		invoice =>
			invoice.status === "paid" &&
			parseNumeric(invoice.netAmount) > 0 &&
			parseNumeric(returnableAmountForInvoice(invoice)) > 0
	)
	const selectedInvoice =
		paidInvoiceOptions.find(invoice => String(invoice.id) === formState.salesInvoiceId) ?? null
	const selectedLine =
		selectedInvoice?.lineItems.find(line => String(line.id) === formState.salesInvoiceLineId) ??
		selectedInvoice?.lineItems[0] ??
		null

	useEffect(() => {
		if (!requestedInvoiceId || salesInvoicesQuery.isLoading) return
		const invoice = paidInvoiceOptions.find(row => String(row.id) === requestedInvoiceId)
		if (!invoice) return
		const line = invoice.lineItems[0]
		setFormError(null)
		setFormState({
			...EMPTY_FORM,
			salesInvoiceId: String(invoice.id),
			salesInvoiceLineId: line ? String(line.id) : "",
			returnAmount: returnableAmountForInvoice(invoice),
			quantityReturned: line?.quantity ?? "1",
		})
		setIsCreateOpen(true)
	}, [requestedInvoiceId, salesInvoicesQuery.isLoading, salesInvoicesQuery.data, liveReturns])

	if (isPending) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const selectedReturn = selectedId !== null ? rows.find(item => item.id === selectedId) : null
	const detail = detailQuery.data ?? selectedReturn
	const pendingCount = rows.filter(item => item.approvalStatus === "pending").length
	const approvedCount = rows.filter(item => item.approvalStatus === "approved").length
	const rejectedCount = rows.filter(item => item.approvalStatus === "rejected").length
	const postedCount = rows.filter(item => item.approvalStatus === "posted").length

	function returnableAmountForInvoice(invoice: SalesInvoice) {
		const existingReturns = liveReturns
			.filter(item => item.salesInvoiceId === invoice.id && item.approvalStatus !== "rejected")
			.reduce((sum, item) => sum + parseNumeric(item.returnAmount), 0)
		return Math.max(parseNumeric(invoice.netAmount) - existingReturns, 0).toFixed(2)
	}

	function openCreateDialog() {
		const firstInvoice = paidInvoiceOptions[0]
		const firstLine = firstInvoice?.lineItems[0]
		setFormError(null)
		setFormState({
			...EMPTY_FORM,
			salesInvoiceId: firstInvoice ? String(firstInvoice.id) : "",
			salesInvoiceLineId: firstLine ? String(firstLine.id) : "",
			returnAmount: firstInvoice ? returnableAmountForInvoice(firstInvoice) : "",
			quantityReturned: firstLine?.quantity ?? "1",
		})
		setIsCreateOpen(true)
	}

	function selectInvoice(invoiceId: string | null) {
		if (!invoiceId) return
		const invoice = paidInvoiceOptions.find(row => String(row.id) === invoiceId)
		const line = invoice?.lineItems[0]
		setFormState(prev => ({
			...prev,
			salesInvoiceId: invoiceId,
			salesInvoiceLineId: line ? String(line.id) : "",
			returnAmount: invoice ? returnableAmountForInvoice(invoice) : prev.returnAmount,
			quantityReturned: line?.quantity ?? prev.quantityReturned,
		}))
	}

	function selectInvoiceLine(lineId: string | null) {
		if (!lineId) return
		const line = selectedInvoice?.lineItems.find(item => String(item.id) === lineId)
		setFormState(prev => ({
			...prev,
			salesInvoiceLineId: lineId,
			quantityReturned: line?.quantity ?? prev.quantityReturned,
		}))
	}

	async function handleRequest() {
		setFormError(null)
		if (!formState.salesInvoiceId.trim()) {
			setFormError("Select a paid sales invoice reference.")
			return
		}
		if (!formState.returnReason.trim()) {
			setFormError("Return reason is required.")
			return
		}
		if (parseNumeric(formState.quantityReturned) <= 0) {
			setFormError("Returned quantity must be positive.")
			return
		}
		if (parseNumeric(formState.returnAmount) <= 0) {
			setFormError("Return amount must be positive.")
			return
		}

		try {
			await requestMutation.mutateAsync({
				salesInvoiceId: Number(formState.salesInvoiceId),
				salesInvoiceLineId: formState.salesInvoiceLineId
					? Number(formState.salesInvoiceLineId)
					: undefined,
				returnReason: formState.returnReason.trim(),
				itemCondition: formState.itemCondition as (typeof conditionOptions)[number],
				quantityReturned: parseNumeric(formState.quantityReturned),
				returnAmount: parseNumeric(formState.returnAmount),
				creditMemoRef: formState.creditMemoRef.trim() || undefined,
				notes: formState.notes.trim() || undefined,
			})
			setIsCreateOpen(false)
			setFormState(EMPTY_FORM)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to request sales return.")
		}
	}

	async function handleApprove(id: number) {
		setActionError(null)
		try {
			await approveMutation.mutateAsync({ id })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to approve sales return.")
		}
	}

	async function handleReject(id: number) {
		setActionError(null)
		try {
			await rejectMutation.mutateAsync({ id, reason: "Rejected from UI" })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to reject sales return.")
		}
	}

	async function handlePost(id: number) {
		setActionError(null)
		try {
			await postMutation.mutateAsync({ id })
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Failed to post sales return.")
		}
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">Live API</Badge>
					<Badge variant="outline">{rows.length} records</Badge>
					<Button type="button" onClick={openCreateDialog}>
						Add {accountingModule.shortTitle}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{actionError ? (
					<p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
						{actionError}
					</p>
				) : null}
				<div className="grid gap-3 md:grid-cols-4">
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Pending</div>
						<div className="mt-1 text-lg font-semibold">{pendingCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Approved</div>
						<div className="mt-1 text-lg font-semibold">{approvedCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Rejected</div>
						<div className="mt-1 text-lg font-semibold">{rejectedCount}</div>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<div className="text-muted-foreground text-xs">Posted</div>
						<div className="mt-1 text-lg font-semibold">{postedCount}</div>
					</div>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
						<div className="flex w-full gap-2 md:max-w-xl">
							<Input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder={`Search ${accountingModule.shortTitle.toLowerCase()} records`}
							/>
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-7xl w-full text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Return Ref</th>
									<th className="px-3 py-2 font-semibold">Original Sale</th>
									<th className="px-3 py-2 font-semibold">Item</th>
									<th className="px-3 py-2 font-semibold">Qty Sold / Returned</th>
									<th className="px-3 py-2 font-semibold">Condition</th>
									<th className="px-3 py-2 font-semibold">Restock</th>
									<th className="px-3 py-2 font-semibold">Reason</th>
									<th className="px-3 py-2 font-semibold">Adjustment</th>
									<th className="px-3 py-2 font-semibold">Refund / Credit</th>
									<th className="px-3 py-2 font-semibold">Status</th>
									<th className="px-3 py-2 font-semibold">Reversal Journal</th>
									<th className="px-3 py-2 font-semibold">Adjustment Document</th>
									<th className="px-3 py-2 font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{returnsQuery.isLoading ? (
									<TableSkeletonRows columnCount={13} rowCount={rowPagination.pageSize} />
								) : (
									rowPagination.pageItems.map(item => {
										const isLive = item.id > 0
										return (
											<tr key={item.id} className="border-b last:border-0">
												<td className="px-3 py-3 align-top">
													<div className="font-medium">{item.returnNo}</div>
													<div className="text-muted-foreground text-xs">
														Invoice #{item.salesInvoiceId}
													</div>
												</td>
												<td className="px-3 py-3 align-top">
													<div>{item.originalReceiptNo}</div>
													<div className="text-muted-foreground text-xs">
														{item.originalSaleReference}
													</div>
												</td>
												<td className="px-3 py-3 align-top">{item.itemName}</td>
												<td className="px-3 py-3 align-top">
													{Number(item.quantitySold).toString()} /{" "}
													{Number(item.quantityReturned).toString()}
												</td>
												<td className="px-3 py-3 align-top capitalize">{item.itemCondition}</td>
												<td className="px-3 py-3 align-top">{item.restock ? "Yes" : "No"}</td>
												<td className="px-3 py-3 align-top">{item.returnReason}</td>
												<td className="px-3 py-3 align-top">{formatCurrency(item.returnAmount)}</td>
												<td className="px-3 py-3 align-top">
													{item.linkedRefundRef ?? item.creditMemoRef ?? "-"}
												</td>
												<td className="px-3 py-3 align-top">
													<span
														className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(item.approvalStatus)}`}
													>
														{item.approvalStatus}
													</span>
												</td>
												<td className="px-3 py-3 align-top">{item.reversalJournalRef ?? "-"}</td>
												<td className="px-3 py-3 align-top font-medium">
													{item.adjustmentDocumentNo ?? "After posting"}
												</td>
												<td className="px-3 py-3 text-right align-top">
													<DataTableRowActions
														row={item}
														onView={row => setSelectedId(row.id)}
														customActions={[
															...(isLive && item.approvalStatus === "pending"
																? [
																		{
																			label: "Approve",
																			onClick: (row: typeof item) => handleApprove(row.id),
																		},
																		{
																			label: "Reject",
																			onClick: (row: typeof item) => handleReject(row.id),
																		},
																	]
																: []),
															...(isLive && item.approvalStatus === "approved"
																? [
																		{
																			label: "Post",
																			onClick: (row: typeof item) => handlePost(row.id),
																		},
																	]
																: []),
														]}
													/>
												</td>
											</tr>
										)
									})
								)}
								{!returnsQuery.isLoading && rows.length === 0 ? (
									<tr>
										<td className="text-muted-foreground px-3 py-8 text-center" colSpan={13}>
											No sales return records match current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
					<RecordPagination {...rowPagination} itemLabel="sales returns" />
				</div>

				<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
					<ComplianceDialogContent
						code="RET / CREDIT"
						title="Request Sales Return"
						description="Record returned goods against a paid invoice, validate the refundable balance, and document the inventory and credit effect."
						tone="caution"
						steps={["Choose paid sale", "Inspect return", "Approve & post"]}
						footer={
							<>
								<Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
									Cancel
								</Button>
								<Button type="button" onClick={handleRequest} disabled={requestMutation.isPending}>
									Create Sales Return
								</Button>
							</>
						}
					>
						<ComplianceCallout tone="caution">
							Select the exact invoice line. Restockable goods restore inventory and reverse cost of
							sales when the return is posted.
						</ComplianceCallout>
						<ComplianceSection
							title="Return and credit details"
							description="Identify the paid sale, returned line, inventory condition, and credit amount."
							className="mt-4"
						>
							<div className="grid gap-4 md:grid-cols-2">
								<div className="space-y-2 md:col-span-2">
									<Label htmlFor="return-sales-invoice">Paid Sales Invoice Reference</Label>
									<Select value={formState.salesInvoiceId} onValueChange={selectInvoice}>
										<SelectTrigger id="return-sales-invoice" className="h-9 w-full">
											<SelectValue placeholder="Select paid sales invoice">
												{() =>
													selectedInvoice
														? `${invoiceDisplayNo(selectedInvoice)} - ${formatCurrency(
																returnableAmountForInvoice(selectedInvoice)
															)} returnable`
														: "Select paid sales invoice"
												}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{paidInvoiceOptions.map(invoice => (
												<SelectItem key={invoice.id} value={String(invoice.id)}>
													{invoiceDisplayNo(invoice)} -{" "}
													{formatCurrency(returnableAmountForInvoice(invoice))} returnable
												</SelectItem>
											))}
										</SelectContent>
									</Select>
									{salesInvoicesQuery.isLoading ? (
										<div className="text-muted-foreground text-xs">Loading paid invoices...</div>
									) : null}
									{!salesInvoicesQuery.isLoading && paidInvoiceOptions.length === 0 ? (
										<div className="text-muted-foreground text-xs">
											No paid sales invoices available for return.
										</div>
									) : null}
								</div>
								{selectedInvoice ? (
									<div className="bg-muted/40 rounded-md border p-3 text-sm md:col-span-2">
										<div className="grid gap-2 md:grid-cols-3">
											<div>
												<div className="text-muted-foreground text-xs">Invoice</div>
												<div className="font-medium">{invoiceDisplayNo(selectedInvoice)}</div>
											</div>
											<div>
												<div className="text-muted-foreground text-xs">Original Net</div>
												<div>{formatCurrency(selectedInvoice.netAmount)}</div>
											</div>
											<div>
												<div className="text-muted-foreground text-xs">Returnable</div>
												<div className="font-medium">
													{formatCurrency(returnableAmountForInvoice(selectedInvoice))}
												</div>
											</div>
										</div>
									</div>
								) : null}
								<div className="space-y-2">
									<Label htmlFor="return-line">Invoice Line</Label>
									<Select value={formState.salesInvoiceLineId} onValueChange={selectInvoiceLine}>
										<SelectTrigger id="return-line" className="h-9 w-full">
											<SelectValue placeholder="Select invoice line">
												{() => selectedLine?.description || "Select invoice line"}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{selectedInvoice?.lineItems.map(line => (
												<SelectItem key={line.id} value={String(line.id)}>
													{line.description} - {formatCurrency(line.netAmount)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-2">
									<Label htmlFor="return-condition">Item Condition</Label>
									<Select
										value={formState.itemCondition}
										onValueChange={value =>
											setFormState(prev => ({ ...prev, itemCondition: value ?? "good" }))
										}
									>
										<SelectTrigger id="return-condition" className="h-9 w-full">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{conditionOptions.map(condition => (
												<SelectItem key={condition} value={condition}>
													{condition}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-2 md:col-span-2">
									<Label htmlFor="return-reason">Return Reason</Label>
									<Input
										id="return-reason"
										value={formState.returnReason}
										onChange={event =>
											setFormState(prev => ({ ...prev, returnReason: event.target.value }))
										}
										placeholder="Return reason"
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="return-quantity">Quantity Returned</Label>
									<Input
										id="return-quantity"
										value={formState.quantityReturned}
										onChange={event =>
											setFormState(prev => ({ ...prev, quantityReturned: event.target.value }))
										}
										placeholder="Quantity returned"
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="return-amount">Return Amount</Label>
									<Input
										id="return-amount"
										value={formState.returnAmount}
										onChange={event =>
											setFormState(prev => ({ ...prev, returnAmount: event.target.value }))
										}
										placeholder="Return amount"
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="return-credit-memo">Credit Memo Reference</Label>
									<Input
										id="return-credit-memo"
										value={formState.creditMemoRef}
										onChange={event =>
											setFormState(prev => ({ ...prev, creditMemoRef: event.target.value }))
										}
										placeholder="Optional"
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="return-notes">Notes</Label>
									<Input
										id="return-notes"
										value={formState.notes}
										onChange={event =>
											setFormState(prev => ({ ...prev, notes: event.target.value }))
										}
										placeholder="Notes"
									/>
								</div>
							</div>
						</ComplianceSection>
						<ComplianceError message={formError} />
					</ComplianceDialogContent>
				</Dialog>

				<Dialog open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
						<DialogHeader>
							<DialogTitle>Sales Return Detail</DialogTitle>
							<DialogDescription>View the selected sales return record.</DialogDescription>
						</DialogHeader>
						{detailQuery.isLoading && !detail ? (
							<p className="text-muted-foreground mt-2 text-sm">Loading detail...</p>
						) : null}
						{detail ? (
							<div className="mt-3 grid gap-3 md:grid-cols-3">
								<div>
									<div className="text-muted-foreground text-xs">Return Reference</div>
									<div className="font-medium">{detail.returnNo}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Original Receipt</div>
									<div className="font-medium">{detail.originalReceiptNo}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Item</div>
									<div className="font-medium">{detail.itemName}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Qty Sold / Returned</div>
									<div className="font-medium">
										{Number(detail.quantitySold).toString()} /{" "}
										{Number(detail.quantityReturned).toString()}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Condition / Restock</div>
									<div className="font-medium capitalize">
										{detail.itemCondition} · {detail.restock ? "Restocked" : "No restock"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Refund / Credit</div>
									<div className="font-medium">
										{detail.linkedRefundRef ?? detail.creditMemoRef ?? "-"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Reversal Journal Ref</div>
									<div className="font-medium">{detail.reversalJournalRef ?? "-"}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Adjustment Document</div>
									<div className="font-medium">
										{detail.adjustmentDocumentNo ?? "Created after posting"}
									</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Status</div>
									<div className="font-medium">{detail.approvalStatus}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Posted At</div>
									<div className="font-medium">{formatDateTime(detail.returnedAt)}</div>
								</div>
								<div>
									<div className="text-muted-foreground text-xs">Adjustment</div>
									<div className="font-medium">{formatCurrency(detail.returnAmount)}</div>
								</div>
							</div>
						) : null}
						<DialogFooter>
							<AdjustmentDocumentActions documentId={detail?.adjustmentDocumentId} />
							<Button type="button" variant="outline" onClick={() => setSelectedId(null)}>
								Close
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</div>
		</PsmsModulePage>
	)
}
