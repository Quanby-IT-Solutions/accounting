"use client"

import { useEffect, useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { toast } from "sonner"

import { AccountingPdfButton } from "@/core/components/accounting/accounting-pdf-button"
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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import {
	downloadAccountingCsv,
	downloadAccountingPdf,
} from "@/features/accounting-fmis/lib/accounting-report-download"
import {
	useArAgingSummaryQuery,
	useArInvoiceQuery,
	useArInvoicesQuery,
	type ArAgingBucket,
	type ArInvoice,
	type ArReceivableStatus,
} from "@/features/accounts-receivable/api/use-accounts-receivable"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { RecordPagination, useRecordPagination } from "../components/record-pagination"
import { TableSkeletonRows } from "../components/table-skeleton-rows"

const STATUSES: Array<"All" | ArReceivableStatus> = [
	"All",
	"Open",
	"Partially Paid",
	"Paid",
	"Overdue",
]
const AGING_BUCKETS: Array<"All" | ArAgingBucket> = [
	"All",
	"Current",
	"1-30 Days",
	"31-60 Days",
	"61-90 Days",
	"90+ Days",
]

const receivableColumns = [
	{ label: "Invoice", width: 12 },
	{ label: "Customer", width: 15 },
	{ label: "Invoice / Due", width: 11 },
	{ label: "Original Amount", width: 10, numeric: true },
	{ label: "Adjustments", width: 9, numeric: true },
	{ label: "Collected", width: 9, numeric: true },
	{ label: "Balance", width: 9, numeric: true },
	{ label: "Aging", width: 9 },
	{ label: "Status", width: 9 },
	{ label: "Actions", width: 7, numeric: true },
]
const phpCurrency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const manilaDateKey = new Intl.DateTimeFormat("sv-SE", {
	timeZone: "Asia/Manila",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
})
const agingExportColumns = ["As of", "Bucket", "Open invoices", "Outstanding (PHP)"]
const statusBadge = {
	"Open": "outline",
	"Partially Paid": "secondary",
	"Paid": "default",
	"Overdue": "destructive",
} as const satisfies Record<ArReceivableStatus, string>

function money(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function formatPhp(value: string | number | null | undefined) {
	return `PHP ${money(value).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatTableAmount(value: string | number | null | undefined) {
	return phpCurrency.format(money(value))
}

function invoiceNumber(invoice: ArInvoice) {
	return invoice.invoiceNo || invoice.primaryDocumentNo || invoice.transactionNo
}

function receivedDate(value: string) {
	const date = new Date(value)
	return Number.isFinite(date.getTime())
		? date.toLocaleDateString("en-PH", {
				timeZone: "Asia/Manila",
				year: "numeric",
				month: "short",
				day: "2-digit",
			})
		: "Not supplied"
}

function sourceLink(invoice: ArInvoice, page: "sales-invoice" | "receipts"): Route {
	return `/accounting/${page}?search=${encodeURIComponent(invoice.transactionNo)}` as Route
}

function invoiceActions(invoice: ArInvoice) {
	return (
		<>
			<Button
				size="sm"
				variant="outline"
				nativeButton={false}
				render={<Link href={sourceLink(invoice, "sales-invoice")} />}
			>
				View invoice
			</Button>
			<Button
				size="sm"
				variant="outline"
				nativeButton={false}
				render={<Link href={sourceLink(invoice, "receipts")} />}
			>
				Collections
			</Button>
			{invoice.salesType === "credit" && money(invoice.balanceDue) > 0 ? (
				<AccountingPdfButton
					path={`/accounts-receivable/invoices/${invoice.id}/order-of-payment.pdf`}
					filename={`order-of-payment-${invoice.id}.pdf`}
				>
					Download Order of Payment
				</AccountingPdfButton>
			) : null}
			{invoice.status === "paid" && money(invoice.netAmount) > 0 ? (
				<Button
					size="sm"
					variant="outline"
					nativeButton={false}
					render={<Link href={`/accounting/sales-return?invoiceId=${invoice.id}` as Route} />}
				>
					Sales return
				</Button>
			) : null}
		</>
	)
}

export default function AccountsReceivablePage() {
	const searchParams = useSearchParams()
	const orderMode = searchParams.get("view") === "orders-of-payment"
	const agingMode = searchParams.get("view") === "aging"
	const sourceSearch = searchParams.get("search") || ""
	const linkedInvoiceId = Number(searchParams.get("invoiceId"))
	const initialInvoiceId =
		Number.isSafeInteger(linkedInvoiceId) && linkedInvoiceId > 0 ? linkedInvoiceId : null
	const title = orderMode
		? "Orders of Payment"
		: agingMode
			? "Receivables Aging"
			: "Accounts Receivable"
	const { data: session, isPending } = authClient.useSession()
	const companyId = session?.user && "companyId" in session.user ? session.user.companyId : null
	const [activeStatus, setActiveStatus] = useState<(typeof STATUSES)[number]>("All")
	const [agingBucket, setAgingBucket] = useState<(typeof AGING_BUCKETS)[number]>("All")
	const [search, setSearch] = useState(sourceSearch)
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const [selectedId, setSelectedId] = useState<number | null>(initialInvoiceId)
	useEffect(() => setSearch(sourceSearch), [sourceSearch])
	useEffect(() => setSelectedId(initialInvoiceId), [initialInvoiceId])
	const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo)
	const effectiveStatus = agingMode && activeStatus === "Paid" ? "All" : activeStatus
	const input = useMemo(
		() => ({
			search: search.trim() || undefined,
			receivableStatus: effectiveStatus === "All" ? undefined : effectiveStatus,
			agingBucket: agingBucket === "All" ? undefined : agingBucket,
			dateFrom: dateFrom || undefined,
			dateTo: dateTo || undefined,
		}),
		[search, effectiveStatus, agingBucket, dateFrom, dateTo]
	)
	const listQuery = useArInvoicesQuery(input, !agingMode && !isPending && !invalidRange)
	const agingQuery = useArAgingSummaryQuery(input, !orderMode && !isPending && !invalidRange)
	const detailQuery = useArInvoiceQuery(selectedId, !isPending)
	useRealtimeRefresh(
		async () => {
			if (invalidRange) return
			await Promise.all([
				...(agingMode ? [] : [listQuery.refetch()]),
				...(orderMode ? [] : [agingQuery.refetch()]),
				...(selectedId ? [detailQuery.refetch()] : []),
			])
		},
		{ enabled: !isPending }
	)
	const agingRows = agingQuery.data?.filter(
		row =>
			!agingMode || !companyId || row.invoices.every(invoice => invoice.companyId === companyId)
	)
	const summaryDate = agingMode
		? manilaDateKey.format(new Date(agingQuery.dataUpdatedAt || Date.now()))
		: ""
	const agingAsOf = agingMode
		? `Open customer balances as of ${receivedDate(summaryDate)} (Asia/Manila).`
		: ""
	const agingExportName = `receivables-aging-${summaryDate}`
	const agingExportRows = () =>
		(agingRows ?? []).map(row => [summaryDate, row.bucket, row.count, row.totalOutstanding])
	const invoiceQuery = agingMode ? agingQuery : listQuery
	const reportInvoices = agingMode
		? (agingRows ?? []).flatMap(row => row.invoices)
		: (listQuery.data ?? [])
	const invoices = reportInvoices.filter(
		invoice =>
			(!companyId || invoice.companyId === companyId) &&
			(!agingMode || (invoice.receivableStatus !== "Paid" && money(invoice.balanceDue) > 0)) &&
			(!orderMode || (invoice.salesType === "credit" && money(invoice.balanceDue) > 0))
	)
	if (agingMode) invoices.sort((a, b) => b.daysOverdue - a.daysOverdue || b.id - a.id)
	const selectedInvoice =
		selectedId === null
			? null
			: detailQuery.data?.id === selectedId &&
				  (!companyId || detailQuery.data.companyId === companyId)
				? detailQuery.data
				: (invoices.find(invoice => invoice.id === selectedId) ?? null)
	const unavailable = invoiceQuery.isError && invoiceQuery.data === undefined
	const agingUnavailable = agingQuery.isError && agingQuery.data === undefined
	const initialLoading = invoiceQuery.isLoading && invoiceQuery.data === undefined
	const pagination = useRecordPagination(invoices, JSON.stringify({ input, orderMode, agingMode }))
	const hasFilters = Boolean(
		search || dateFrom || dateTo || effectiveStatus !== "All" || agingBucket !== "All"
	)
	function clearFilters() {
		setSearch("")
		setDateFrom("")
		setDateTo("")
		setActiveStatus("All")
		setAgingBucket("All")
	}
	const metrics = {
		count: invoices.length,
		balance: invoices.reduce((total, invoice) => total + money(invoice.balanceDue), 0),
		collected: invoices.reduce((total, invoice) => total + money(invoice.amountPaid), 0),
		adjustments: invoices.reduce((total, invoice) => total + money(invoice.adjustmentAmount), 0),
		overdue: invoices.filter(invoice => invoice.daysOverdue > 0 && money(invoice.balanceDue) > 0)
			.length,
	}
	const agingSummary = !orderMode ? (
		<div className="min-w-0">
			<h2 className="mb-2 font-semibold">Aging Summary</h2>
			<p className="text-muted-foreground mb-3 text-xs">
				Outstanding balances for the selected invoice filters. Paid invoices have no aging exposure.
			</p>
			{agingQuery.isError ? (
				<div role="alert" className="mb-3 flex items-center justify-between gap-3 text-sm">
					<p>
						{agingUnavailable
							? "Aging could not be loaded."
							: "Aging could not be refreshed. Showing the last loaded summary."}
					</p>
					<Button
						size="sm"
						variant="outline"
						onClick={() => void agingQuery.refetch()}
						disabled={agingQuery.isFetching}
					>
						Retry aging
					</Button>
				</div>
			) : null}
			{!invalidRange && !agingUnavailable ? (
				agingQuery.isLoading && agingQuery.data === undefined ? (
					<ModuleLoadingSkeleton />
				) : (
					<RecordTableViewport
						appearance="source-document"
						sizing="natural"
						label="Receivables aging summary"
					>
						<table className="w-full text-sm">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									<th className="px-3 py-2 font-semibold">Bucket</th>
									<th scope="col" className="text-right">
										Invoices
									</th>
									<th scope="col" className="text-right">
										Outstanding
									</th>
								</tr>
							</thead>
							<tbody>
								{(agingRows ?? []).map(row => (
									<tr key={row.bucket} className="border-b last:border-0">
										<td className="px-3 py-3">{row.bucket}</td>
										<td className="text-right tabular-nums">{row.count}</td>
										<td className="text-right tabular-nums">
											{formatTableAmount(row.totalOutstanding)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</RecordTableViewport>
				)
			) : null}
		</div>
	) : null
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{ label: "Finance", href: "/accounting?category=finance" },
		{ label: title },
	]

	if (isPending)
		return (
			<PsmsModulePage
				title={title}
				description="Review invoice balances, collections and aging."
				breadcrumbs={breadcrumbs}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)

	return (
		<PsmsModulePage
			title={title}
			description={
				orderMode
					? "Open an outstanding charge invoice to download its Order of Payment."
					: agingMode
						? agingAsOf
						: "Review balances and aging from issued sales invoices. Record collections and adjustments through their source workflows."
			}
			breadcrumbs={breadcrumbs}
			headerChildren={
				orderMode || agingMode ? (
					<div className="flex flex-wrap items-center gap-2">
						<Button
							variant="outline"
							nativeButton={false}
							size="sm"
							render={<Link href="/accounting/accounts-receivable" />}
						>
							Accounts Receivable
						</Button>
						{agingMode ? (
							<>
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={invalidRange || !agingRows?.length}
									onClick={() =>
										downloadAccountingCsv(agingExportName, agingExportColumns, agingExportRows())
									}
								>
									Export CSV
								</Button>
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={invalidRange || !agingRows?.length}
									onClick={() => {
										void downloadAccountingPdf({
											fileName: agingExportName,
											title,
											subtitle: agingAsOf,
											columns: agingExportColumns,
											rows: agingExportRows(),
										}).catch(() => toast.error("The receivables aging PDF could not be generated."))
									}}
								>
									Export PDF
								</Button>
							</>
						) : null}
					</div>
				) : undefined
			}
		>
			<div className="space-y-4">
				{!agingMode && listQuery.isError ? (
					<div
						role="alert"
						className="border-destructive/30 bg-background flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm"
					>
						<p>
							{unavailable
								? "Receivables could not be loaded."
								: "Receivables could not be refreshed. Showing the last loaded records."}
						</p>
						<Button
							size="sm"
							variant="outline"
							disabled={listQuery.isFetching}
							onClick={() => void listQuery.refetch()}
						>
							Retry receivables
						</Button>
					</div>
				) : null}
				{!unavailable && !invalidRange && !initialLoading ? (
					<div data-testid="receivable-summary">
						<FinanceSummaryStrip
							className="xl:grid-cols-5"
							items={[
								{ label: agingMode ? "Open Invoices" : "Sales Invoices", value: metrics.count },
								{ label: "Open Balance", value: formatTableAmount(metrics.balance) },
								{ label: "Collected", value: formatTableAmount(metrics.collected) },
								{ label: "Posted Adjustments", value: formatTableAmount(metrics.adjustments) },
								{ label: "Overdue Invoices", value: metrics.overdue },
							]}
						/>
					</div>
				) : null}

				<div className="space-y-3">
					<div className="flex flex-wrap gap-2">
						{STATUSES.filter(status => !agingMode || status !== "Paid").map(status => (
							<Button
								key={status}
								size="sm"
								variant={effectiveStatus === status ? "default" : "outline"}
								aria-pressed={effectiveStatus === status}
								onClick={() => setActiveStatus(status)}
							>
								{status}
							</Button>
						))}
					</div>
					<SourceDocumentToolbar
						id="receivable-search"
						search={search}
						onSearchChange={setSearch}
						placeholder="Invoice, customer or reference"
						countLabel={
							initialLoading || unavailable || invalidRange
								? undefined
								: `${metrics.count} ${agingMode ? "open " : ""}${metrics.count === 1 ? "invoice" : "invoices"}`
						}
						onReset={hasFilters ? clearFilters : undefined}
					>
						<div className="space-y-1">
							<Label htmlFor="receivable-aging">Aging bucket</Label>
							<select
								id="receivable-aging"
								value={agingBucket}
								onChange={event => setAgingBucket(event.target.value as typeof agingBucket)}
								className="bg-background h-9 w-full rounded-md border px-3 text-sm"
							>
								{AGING_BUCKETS.map(bucket => (
									<option key={bucket} value={bucket}>
										{bucket}
									</option>
								))}
							</select>
						</div>
						<div className="space-y-1">
							<Label htmlFor="receivable-from">Invoice date from</Label>
							<Input
								id="receivable-from"
								type="date"
								value={dateFrom}
								onChange={event => setDateFrom(event.target.value)}
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor="receivable-to">Invoice date to</Label>
							<Input
								id="receivable-to"
								type="date"
								value={dateTo}
								onChange={event => setDateTo(event.target.value)}
							/>
						</div>
					</SourceDocumentToolbar>
					{invalidRange ? (
						<p role="alert" className="text-destructive text-sm">
							The start date must be on or before the end date.
						</p>
					) : null}
				</div>

				{agingMode ? agingSummary : null}
				<div className="min-w-0">
					<h2 className="mb-2 font-semibold">
						{orderMode
							? "Outstanding Charge Invoices"
							: agingMode
								? "Outstanding Sales Invoices"
								: "Sales Invoice Balances"}
					</h2>
					{!invalidRange ? (
						<>
							<RecordTableViewport
								appearance="source-document"
								sizing="natural"
								stackOnSmallScreens
								label={agingMode ? "Outstanding receivable invoices" : "Receivable invoices"}
								className="[--record-table-desktop-width:64rem] [--source-document-table-inset:0.625rem]"
							>
								<table className="w-full text-sm">
									<colgroup>
										{receivableColumns.map(column => (
											<col key={column.label} style={{ width: `${column.width}%` }} />
										))}
									</colgroup>
									<thead>
										<tr>
											{receivableColumns.map(({ label, numeric }) => (
												<th
													key={label}
													scope="col"
													className={numeric ? "text-right" : "text-left"}
												>
													{label}
												</th>
											))}
										</tr>
									</thead>
									<tbody aria-busy={invoiceQuery.isFetching}>
										{initialLoading ? (
											<TableSkeletonRows
												columnCount={receivableColumns.length}
												rowCount={pagination.pageSize}
											/>
										) : null}
										{pagination.pageItems.map(invoice => (
											<tr
												key={invoice.id}
												className="hover:bg-muted/50 border-b transition-colors last:border-0"
												data-testid={`receivable-${invoice.id}`}
											>
												<td data-label="Invoice" className="align-top">
													<div>
														<div className="font-medium">{invoiceNumber(invoice)}</div>
														<div className="text-muted-foreground text-xs">
															{invoice.transactionNo}
														</div>
													</div>
												</td>
												<td data-label="Customer" className="align-top">
													{invoice.customerName || "Customer not supplied"}
												</td>
												<td data-label="Invoice / Due" className="align-top">
													<div>
														<div>{invoice.transactionDate || "—"}</div>
														<div className="text-muted-foreground text-xs">
															{invoice.dueDate || "Due date not supplied"}
														</div>
													</div>
												</td>
												<td
													data-label="Original Amount"
													className="text-right align-top tabular-nums"
												>
													{formatTableAmount(invoice.netAmount)}
												</td>
												<td data-label="Adjustments" className="text-right align-top tabular-nums">
													{formatTableAmount(invoice.adjustmentAmount)}
												</td>
												<td data-label="Collected" className="text-right align-top tabular-nums">
													{formatTableAmount(invoice.amountPaid)}
												</td>
												<td
													data-label="Balance"
													className="text-right align-top font-semibold tabular-nums"
												>
													{formatTableAmount(invoice.balanceDue)}
												</td>
												<td data-label="Aging" className="align-top">
													<div>
														{invoice.agingBucket}
														{invoice.daysOverdue > 0 ? (
															<div className="text-muted-foreground text-xs">
																{invoice.daysOverdue} days overdue
															</div>
														) : null}
													</div>
												</td>
												<td data-label="Status" className="align-top">
													<Badge variant={statusBadge[invoice.receivableStatus]} className="h-auto">
														{invoice.receivableStatus}
													</Badge>
												</td>
												<td data-label="Actions" className="text-right align-top">
													<RowActionsMenu label={`Actions for ${invoice.transactionNo}`}>
														<Button
															size="sm"
															variant="outline"
															onClick={() => setSelectedId(invoice.id)}
														>
															Details
														</Button>
														{invoiceActions(invoice)}
													</RowActionsMenu>
												</td>
											</tr>
										))}
										{unavailable ? (
											<tr>
												<td
													colSpan={receivableColumns.length}
													className="text-muted-foreground px-3 py-8 text-center"
												>
													Receivable records are unavailable.
												</td>
											</tr>
										) : !initialLoading && invoices.length === 0 ? (
											<tr>
												<td
													colSpan={receivableColumns.length}
													className="text-muted-foreground px-3 py-8 text-center"
												>
													{agingMode
														? "No outstanding invoices match these filters."
														: "No issued sales invoices match these filters."}
												</td>
											</tr>
										) : null}
									</tbody>
								</table>
							</RecordTableViewport>
							{!initialLoading && !unavailable ? (
								<RecordPagination {...pagination} itemLabel="invoices" />
							) : null}
						</>
					) : null}
				</div>

				{!agingMode ? agingSummary : null}
			</div>

			<Dialog open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
				<DialogContent className="max-h-[calc(100dvh-2rem)] sm:max-w-4xl">
					<DialogHeader>
						<DialogTitle>Receivable Details</DialogTitle>
						<DialogDescription>
							Amounts and source details from the selected sales invoice.
						</DialogDescription>
					</DialogHeader>
					{detailQuery.isError ? (
						<div
							role="alert"
							className="text-destructive flex items-center justify-between gap-3 text-sm"
						>
							<p>
								{selectedInvoice
									? "Details could not be refreshed. Showing the last loaded invoice."
									: "Receivable details could not be loaded."}
							</p>
							<Button
								size="sm"
								variant="outline"
								disabled={detailQuery.isFetching}
								onClick={() => void detailQuery.refetch()}
							>
								Retry details
							</Button>
						</div>
					) : null}
					{selectedInvoice ? (
						<div className="space-y-4" data-testid="receivable-detail">
							<dl className="grid gap-3 sm:grid-cols-2">
								{[
									["Invoice", invoiceNumber(selectedInvoice)],
									["Customer", selectedInvoice.customerName],
									["Customer TIN", selectedInvoice.customerTin || "Not supplied"],
									["Customer address", selectedInvoice.customerAddress || "Not supplied"],
									["Invoice date", selectedInvoice.transactionDate || "Not supplied"],
									["Due date", selectedInvoice.dueDate || "Not supplied"],
									["Original invoice amount", formatPhp(selectedInvoice.netAmount)],
									["Posted adjustments", formatPhp(selectedInvoice.adjustmentAmount)],
									["Effective invoice amount", formatPhp(selectedInvoice.effectiveAmount)],
									["Collected", formatPhp(selectedInvoice.amountPaid)],
									["Outstanding balance", formatPhp(selectedInvoice.balanceDue)],
									["Customer credit", formatPhp(selectedInvoice.customerCreditAmount)],
								].map(([label, value]) => (
									<div key={label}>
										<dt className="text-muted-foreground text-xs">{label}</dt>
										<dd className="mt-1 text-sm font-medium break-words">{value}</dd>
									</div>
								))}
							</dl>
							{selectedInvoice.recordOrigin === "historical" ? (
								<p className="bg-muted/30 rounded-lg border p-3 text-sm">
									Historical source: {selectedInvoice.sourceReference || "Not supplied"}
								</p>
							) : null}
							<div className="space-y-2">
								<h3 className="font-semibold">Invoice lines</h3>
								{selectedInvoice.lineItems.map(line => (
									<div key={line.id} className="flex justify-between gap-3 border-b py-2 text-sm">
										<span>{line.description}</span>
										<span className="whitespace-nowrap">{formatPhp(line.netAmount)}</span>
									</div>
								))}
							</div>
							<div className="space-y-2">
								<h3 className="font-semibold">Recorded payments</h3>
								{selectedInvoice.payments.map(payment => (
									<div
										key={payment.id}
										className="flex flex-wrap items-center justify-between gap-3 border-b py-2 text-sm"
										data-testid={`receivable-payment-${payment.id}`}
									>
										<div>
											<div>{payment.referenceNo || `Payment #${payment.id}`}</div>
											<div className="text-muted-foreground text-xs">
												{receivedDate(payment.receivedAt)} ·{" "}
												{payment.paymentMethod.replaceAll("_", " ")} ·{" "}
												{payment.status === "refund" ? "Refund" : "Collection"}
											</div>
										</div>
										<div className="flex flex-wrap items-center gap-3">
											<span>{formatPhp(payment.amount)}</span>
											<Link
												href={{
													pathname: "/accounting/receipts",
													query: { search: selectedInvoice.transactionNo, paymentId: payment.id },
												}}
												className="text-primary font-medium underline-offset-4 hover:underline"
											>
												View receipt
											</Link>
										</div>
									</div>
								))}
								{selectedInvoice.payments.length === 0 ? (
									<p className="text-muted-foreground text-sm">No payment records.</p>
								) : null}
							</div>
							{selectedInvoice.notes ? (
								<p className="text-muted-foreground text-sm whitespace-pre-wrap">
									{selectedInvoice.notes}
								</p>
							) : null}
							<div className="flex flex-wrap gap-2">{invoiceActions(selectedInvoice)}</div>
						</div>
					) : detailQuery.isLoading ? (
						<ModuleLoadingSkeleton />
					) : null}
					<DialogFooter>
						<Button variant="outline" onClick={() => setSelectedId(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
