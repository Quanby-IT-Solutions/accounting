"use client"

import { useState } from "react"
import Link from "next/link"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { Label } from "@/core/components/ui/label"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import {
	downloadAccountingCsv,
	downloadAccountingPdf,
} from "@/features/accounting-fmis/lib/accounting-report-download"
import { useApSupplierInvoicesQuery } from "@/features/accounts-payable/api/use-accounts-payable-ap"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"

const agingBuckets = [
	"Current",
	"1–30 days",
	"31–60 days",
	"61–90 days",
	"91+ days",
	"No due date",
] as const
type AgingBucket = (typeof agingBuckets)[number]

const columns = ["Invoice", "Supplier", "Invoice date", "Due date", "Aging bucket", "Balance due"]
const title = "Payables Aging"
const manilaDateKey = new Intl.DateTimeFormat("sv-SE", {
	timeZone: "Asia/Manila",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
})
const manilaDisplayDate = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	year: "numeric",
	month: "short",
	day: "2-digit",
})
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const dayMillis = 86_400_000

function bucketFor(daysPastDue: number | null): AgingBucket {
	if (daysPastDue === null) return "No due date"
	if (daysPastDue <= 0) return "Current"
	if (daysPastDue <= 30) return "1–30 days"
	if (daysPastDue <= 60) return "31–60 days"
	if (daysPastDue <= 90) return "61–90 days"
	return "91+ days"
}

function agingBucketTone(bucket: AgingBucket) {
	if (bucket === "Current") return "outline"
	if (bucket === "No due date") return "secondary"
	return "destructive"
}

export function ApAgingWorkspace() {
	const invoicesQuery = useApSupplierInvoicesQuery()
	useRealtimeRefresh(() => invoicesQuery.refetch())
	const [search, setSearch] = useState("")
	const [selectedBucket, setSelectedBucket] = useState("")
	const now = new Date()
	const reportDate = manilaDateKey.format(now)
	const reportDay = Date.parse(reportDate)
	const asOf = `Open supplier invoice balances as of ${manilaDisplayDate.format(now)} (Asia/Manila).`
	const fileName = `payables-aging-${reportDate}`
	const term = search.trim().toLowerCase()

	const openInvoices = (invoicesQuery.data ?? [])
		.filter(invoice => invoice.postingStatus === "posted" && invoice.approvalStatus !== "cancelled")
		.map(invoice => {
			const dueKey = invoice.dueDate ? manilaDateKey.format(new Date(invoice.dueDate)) : null
			const daysPastDue = dueKey ? (reportDay - Date.parse(dueKey)) / dayMillis : null
			return {
				invoice,
				balanceCents: Math.round(Number(invoice.balanceDue) * 100),
				daysPastDue,
				bucket: bucketFor(daysPastDue),
			}
		})
		.filter(row => Number.isFinite(row.balanceCents) && row.balanceCents > 0)
		.sort(
			(a, b) =>
				(b.daysPastDue ?? -Infinity) - (a.daysPastDue ?? -Infinity) || b.invoice.id - a.invoice.id
		)

	const searchedInvoices = openInvoices.filter(({ invoice }) =>
		[invoice.invoiceNo, invoice.supplierName, invoice.purchaseOrderNo]
			.join(" ")
			.toLowerCase()
			.includes(term)
	)
	const filteredInvoices = selectedBucket
		? searchedInvoices.filter(row => row.bucket === selectedBucket)
		: searchedInvoices
	const pagination = useRecordPagination(filteredInvoices, `${search}|${selectedBucket}`)
	const balance = openInvoices.reduce((sum, row) => sum + row.balanceCents, 0)
	const overdue = openInvoices
		.filter(row => row.daysPastDue !== null && row.daysPastDue > 0)
		.reduce((sum, row) => sum + row.balanceCents, 0)
	const bucketSummary = agingBuckets.map(bucket => {
		const rows = searchedInvoices.filter(row => row.bucket === bucket)
		return {
			bucket,
			count: rows.length,
			balanceCents: rows.reduce((sum, row) => sum + row.balanceCents, 0),
		}
	})

	function exportRows() {
		return filteredInvoices.map(({ invoice, bucket, balanceCents }) => [
			invoice.invoiceNo,
			invoice.supplierName ?? "",
			manilaDateKey.format(new Date(invoice.invoiceDate)),
			invoice.dueDate ? manilaDateKey.format(new Date(invoice.dueDate)) : "",
			bucket,
			(balanceCents / 100).toFixed(2),
		])
	}

	return (
		<PsmsModulePage
			title={title}
			description={asOf}
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby Computerized Accounting System", href: "/accounting" },
				{ label: "Finance", href: "/accounting?category=finance" },
				{ label: "Purchase Invoices", href: "/accounting/accounts-payable" },
				{ label: title },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Link
						href="/accounting/accounts-payable"
						data-slot="button"
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						Purchase Invoices
					</Link>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={!filteredInvoices.length}
						onClick={() => downloadAccountingCsv(fileName, columns, exportRows())}
					>
						Export CSV
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={!filteredInvoices.length}
						onClick={() => {
							void downloadAccountingPdf({
								fileName,
								title,
								subtitle: asOf,
								columns,
								rows: exportRows(),
							}).catch(() => toast.error("The payables aging PDF could not be generated."))
						}}
					>
						Export PDF
					</Button>
				</div>
			}
		>
			<div className="min-w-0 space-y-4">
				{invoicesQuery.isPending ? <ModuleLoadingSkeleton /> : null}
				{invoicesQuery.isError ? (
					<Alert
						variant="destructive"
						className="flex flex-wrap items-center justify-between gap-3 p-4"
					>
						<p>
							{invoicesQuery.data
								? "Payables could not be refreshed. Showing the last loaded balances."
								: "Payables could not be loaded."}
						</p>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={invoicesQuery.isFetching}
							onClick={() => void invoicesQuery.refetch()}
						>
							Retry
						</Button>
					</Alert>
				) : null}
				{invoicesQuery.data ? (
					<>
						<FinanceSummaryStrip
							items={[
								{ label: "Open invoices", value: openInvoices.length },
								{ label: "Outstanding payables", value: peso.format(balance / 100) },
								{ label: "Overdue payables", value: peso.format(overdue / 100) },
							]}
						/>
						<SourceDocumentToolbar
							id="payables-aging-search"
							search={search}
							onSearchChange={setSearch}
							placeholder="Invoice number, supplier, or purchase order"
							countLabel={`${filteredInvoices.length} of ${openInvoices.length} open invoices`}
							filterGridClassName="xl:grid-cols-[minmax(0,1fr)_180px]"
							onReset={
								search || selectedBucket
									? () => {
											setSearch("")
											setSelectedBucket("")
										}
									: undefined
							}
						>
							<div className="min-w-0 space-y-1.5">
								<Label htmlFor="payables-aging-bucket" className="text-muted-foreground text-xs">
									Aging bucket
								</Label>
								<select
									id="payables-aging-bucket"
									className="border-input bg-background focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-2"
									value={selectedBucket}
									onChange={event => setSelectedBucket(event.target.value)}
								>
									<option value="">All aging buckets</option>
									{agingBuckets.map(bucket => (
										<option key={bucket}>{bucket}</option>
									))}
								</select>
							</div>
						</SourceDocumentToolbar>
						<Table appearance="source-document" sizing="natural" aria-label="Payables by aging bucket">
							<TableHeader>
								<TableRow>
									{bucketSummary.map(({ bucket }) => (
										<TableHead key={bucket} className="min-w-28 px-3 text-right font-semibold">
											{bucket}
										</TableHead>
									))}
								</TableRow>
							</TableHeader>
							<TableBody>
								<TableRow>
									{bucketSummary.map(({ bucket, count, balanceCents }) => (
										<TableCell key={bucket} className="px-3 text-right tabular-nums">
											<div className="font-medium">{peso.format(balanceCents / 100)}</div>
											<div className="text-muted-foreground text-xs">
												{count} {count === 1 ? "invoice" : "invoices"}
											</div>
										</TableCell>
									))}
								</TableRow>
							</TableBody>
						</Table>
						<Table appearance="source-document" sizing="natural" className="min-w-3xl" aria-label="Outstanding supplier invoices">
							<TableHeader>
								<TableRow>
									{columns.map(column => (
										<TableHead
											key={column}
											className={`px-3 font-semibold ${column === "Balance due" ? "text-right" : ""}`}
										>
											{column}
										</TableHead>
									))}
									<TableHead className="px-3 text-right font-semibold">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{pagination.pageItems.map(({ invoice, bucket, balanceCents }) => (
									<TableRow key={invoice.id}>
										<TableCell className="px-3 font-medium">{invoice.invoiceNo}</TableCell>
										<TableCell className="px-3">
											{invoice.supplierName || "Unknown supplier"}
										</TableCell>
										<TableCell className="px-3 whitespace-nowrap">
											{manilaDisplayDate.format(new Date(invoice.invoiceDate))}
										</TableCell>
										<TableCell className="px-3 whitespace-nowrap">
											{invoice.dueDate ? manilaDisplayDate.format(new Date(invoice.dueDate)) : "—"}
										</TableCell>
										<TableCell className="px-3">
											<Badge variant={agingBucketTone(bucket)}>{bucket}</Badge>
										</TableCell>
										<TableCell className="px-3 text-right tabular-nums">
											{peso.format(balanceCents / 100)}
										</TableCell>
										<TableCell className="px-3 text-right">
											<RowActionsMenu label={`Actions for ${invoice.invoiceNo}`}>
												<Link
													href={`/accounting/accounts-payable?search=${encodeURIComponent(invoice.invoiceNo)}`}
													data-slot="button"
													className={buttonVariants({ variant: "ghost", size: "sm" })}
												>
													Find purchase invoice
												</Link>
											</RowActionsMenu>
										</TableCell>
									</TableRow>
								))}
								{pagination.totalItems === 0 ? (
									<TableRow>
										<TableCell colSpan={7} className="text-muted-foreground px-3 py-8 text-center">
											No outstanding invoices match the filters.
										</TableCell>
									</TableRow>
								) : null}
							</TableBody>
						</Table>
						<RecordPagination {...pagination} itemLabel="invoices" />
					</>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
