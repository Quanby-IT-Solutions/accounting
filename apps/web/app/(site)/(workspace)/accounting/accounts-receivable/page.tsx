"use client"

import { useEffect, useMemo, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useSearchParams } from "next/navigation"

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

function money(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function formatPhp(value: string | number | null | undefined) {
	return `PHP ${money(value).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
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
	const [selectedId, setSelectedId] = useState<number | null>(null)
	useEffect(() => setSearch(sourceSearch), [sourceSearch])
	const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo)
	const input = useMemo(
		() => ({
			search: search.trim() || undefined,
			receivableStatus: activeStatus === "All" ? undefined : activeStatus,
			agingBucket: agingBucket === "All" ? undefined : agingBucket,
			dateFrom: dateFrom || undefined,
			dateTo: dateTo || undefined,
		}),
		[search, activeStatus, agingBucket, dateFrom, dateTo]
	)
	const listQuery = useArInvoicesQuery(input, !isPending && !invalidRange)
	const agingQuery = useArAgingSummaryQuery(input, !orderMode && !isPending && !invalidRange)
	const detailQuery = useArInvoiceQuery(selectedId, !isPending)
	useRealtimeRefresh(
		async () => {
			if (invalidRange) return
			await Promise.all([
				listQuery.refetch(),
				...(orderMode ? [] : [agingQuery.refetch()]),
				...(selectedId ? [detailQuery.refetch()] : []),
			])
		},
		{ enabled: !isPending }
	)
	const invoices = (listQuery.data ?? []).filter(
		invoice =>
			(!companyId || invoice.companyId === companyId) &&
			(!orderMode || (invoice.salesType === "credit" && money(invoice.balanceDue) > 0))
	)
	const selectedInvoice =
		selectedId === null
			? null
			: detailQuery.data?.id === selectedId &&
				  (!companyId || detailQuery.data.companyId === companyId)
				? detailQuery.data
				: (invoices.find(invoice => invoice.id === selectedId) ?? null)
	const unavailable = listQuery.isError && listQuery.data === undefined
	const agingUnavailable = agingQuery.isError && agingQuery.data === undefined
	const initialLoading = listQuery.isLoading && listQuery.data === undefined
	const pagination = useRecordPagination(invoices, JSON.stringify({ input, orderMode }))
	const metrics = {
		count: invoices.length,
		balance: invoices.reduce((total, invoice) => total + money(invoice.balanceDue), 0),
		collected: invoices.reduce((total, invoice) => total + money(invoice.amountPaid), 0),
		adjustments: invoices.reduce((total, invoice) => total + money(invoice.adjustmentAmount), 0),
		overdue: invoices.filter(invoice => invoice.daysOverdue > 0 && money(invoice.balanceDue) > 0)
			.length,
	}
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
						? "Review outstanding balances by aging bucket."
						: "Review balances and aging from issued sales invoices. Record collections and adjustments through their source workflows."
			}
			breadcrumbs={breadcrumbs}
			headerChildren={
				orderMode || agingMode ? (
					<Button
						variant="outline"
						nativeButton={false}
						size="sm"
						render={<Link href="/accounting/accounts-receivable" />}
					>
						Accounts Receivable
					</Button>
				) : undefined
			}
		>
			<div className="space-y-4">
				{listQuery.isError ? (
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
					<div className="grid gap-3 md:grid-cols-5" data-testid="receivable-summary">
						{[
							["Sales Invoices", metrics.count],
							["Open Balance", formatPhp(metrics.balance)],
							["Collected", formatPhp(metrics.collected)],
							["Posted Adjustments", formatPhp(metrics.adjustments)],
							["Overdue Invoices", metrics.overdue],
						].map(([label, value]) => (
							<div key={label} className="bg-background rounded-lg border p-4">
								<div className="text-muted-foreground text-xs">{label}</div>
								<div className="mt-1 text-lg font-semibold">{value}</div>
							</div>
						))}
					</div>
				) : null}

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
					<div className="grid gap-3 md:grid-cols-4">
						<div className="space-y-1">
							<Label htmlFor="receivable-search">Search</Label>
							<Input
								id="receivable-search"
								placeholder="Invoice, customer or reference"
								value={search}
								onChange={event => setSearch(event.target.value)}
							/>
						</div>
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
					</div>
					{invalidRange ? (
						<p role="alert" className="text-destructive text-sm">
							The start date must be on or before the end date.
						</p>
					) : null}
				</div>

				{!agingMode ? (
					<div className="bg-background min-w-0 rounded-lg border p-4">
						<h2 className="mb-2 font-semibold">
							{orderMode ? "Outstanding Charge Invoices" : "Sales Invoice Balances"}
						</h2>
						{initialLoading ? (
							<ModuleLoadingSkeleton />
						) : !invalidRange ? (
							<>
								<RecordTableViewport>
									<table className="w-full min-w-7xl text-sm">
										<thead>
											<tr className="bg-muted/60 border-b text-left">
												{[
													"Invoice",
													"Customer",
													"Invoice / Due",
													"Original Amount",
													"Adjustments",
													"Collected",
													"Balance",
													"Aging",
													"Status",
													"Actions",
												].map(label => (
													<th key={label} className="px-3 py-2 font-semibold">
														{label}
													</th>
												))}
											</tr>
										</thead>
										<tbody>
											{pagination.pageItems.map(invoice => (
												<tr
													key={invoice.id}
													className="border-b last:border-0"
													data-testid={`receivable-${invoice.id}`}
												>
													<td className="px-3 py-3 align-top">
														<div className="font-medium">{invoiceNumber(invoice)}</div>
														<div className="text-muted-foreground text-xs">
															{invoice.transactionNo}
														</div>
													</td>
													<td className="px-3 py-3 align-top">
														{invoice.customerName || "Customer not supplied"}
													</td>
													<td className="px-3 py-3 align-top">
														{invoice.transactionDate || "—"} / {invoice.dueDate || "Not supplied"}
													</td>
													<td className="px-3 py-3 align-top">{formatPhp(invoice.netAmount)}</td>
													<td className="px-3 py-3 align-top">
														{formatPhp(invoice.adjustmentAmount)}
													</td>
													<td className="px-3 py-3 align-top">{formatPhp(invoice.amountPaid)}</td>
													<td className="px-3 py-3 align-top font-semibold">
														{formatPhp(invoice.balanceDue)}
													</td>
													<td className="px-3 py-3 align-top">
														{invoice.agingBucket}
														{invoice.daysOverdue > 0 ? (
															<div className="text-muted-foreground text-xs">
																{invoice.daysOverdue} days overdue
															</div>
														) : null}
													</td>
													<td className="px-3 py-3 align-top">
														<Badge variant="outline" className="h-auto whitespace-normal">
															{invoice.receivableStatus}
														</Badge>
													</td>
													<td className="px-3 py-3 align-top">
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
													<td colSpan={10} className="text-muted-foreground px-3 py-8 text-center">
														Receivable records are unavailable.
													</td>
												</tr>
											) : invoices.length === 0 ? (
												<tr>
													<td colSpan={10} className="text-muted-foreground px-3 py-8 text-center">
														No issued sales invoices match these filters.
													</td>
												</tr>
											) : null}
										</tbody>
									</table>
								</RecordTableViewport>
								{!unavailable ? <RecordPagination {...pagination} itemLabel="invoices" /> : null}
							</>
						) : null}
					</div>
				) : null}

				{!orderMode ? (
					<div className="bg-background min-w-0 rounded-lg border p-4">
						<h2 className="mb-2 font-semibold">Aging Summary</h2>
						<p className="text-muted-foreground mb-3 text-xs">
							Outstanding balances for the selected invoice filters. Paid invoices have no aging
							exposure.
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
											{(agingQuery.data ?? []).map(row => (
												<tr key={row.bucket} className="border-b last:border-0">
													<td className="px-3 py-3">{row.bucket}</td>
													<td className="px-3 py-3">{row.count}</td>
													<td className="px-3 py-3">{formatPhp(row.totalOutstanding)}</td>
												</tr>
											))}
										</tbody>
									</table>
								</RecordTableViewport>
							)
						) : null}
					</div>
				) : null}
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
										<span>{formatPhp(payment.amount)}</span>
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
