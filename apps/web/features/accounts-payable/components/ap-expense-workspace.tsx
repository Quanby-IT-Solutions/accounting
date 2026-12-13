"use client"

import { useState } from "react"
import Link from "next/link"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert } from "@/core/components/ui/alert"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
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
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"

import { useApExpensesQuery } from "../api/use-accounts-payable-ap"

const title = "Expense Tracking"
const columns = [
	"Posting date",
	"Supplier invoice",
	"Supplier",
	"Expense account",
	"Journal",
	"Debit",
	"Credit",
]
const pesoWhole = new Intl.NumberFormat("en-PH", {
	style: "currency",
	currency: "PHP",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
})

function cents(amount: string) {
	const [whole, fraction = ""] = amount.split(".")
	const minor = BigInt(fraction.padEnd(2, "0").slice(0, 2))
	return BigInt(whole ?? "0") * 100n + (amount.startsWith("-") ? -minor : minor)
}

function formatAmount(amount: bigint) {
	const absolute = amount < 0n ? -amount : amount
	return `${amount < 0n ? "-" : ""}${pesoWhole.format(absolute / 100n)}.${String(absolute % 100n).padStart(2, "0")}`
}

export function ApExpenseWorkspace() {
	const [search, setSearch] = useState("")
	const [accountCode, setAccountCode] = useState("")
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo)
	const expenses = useApExpensesQuery(
		{ dateFrom: dateFrom || undefined, dateTo: dateTo || undefined },
		!invalidRange
	)
	useRealtimeRefresh(() => expenses.refetch(), { enabled: !invalidRange })
	const rows = invalidRange ? [] : (expenses.data ?? [])
	const accounts = new Map(rows.map(row => [row.accountCode, row.accountName]))
	const term = search.trim().toLowerCase()
	const filtered = rows.filter(
		row =>
			(!accountCode || row.accountCode === accountCode) &&
			[
				row.invoiceNo,
				row.supplierName,
				row.journalReference,
				row.accountCode,
				row.accountName,
				row.description,
			]
				.join(" ")
				.toLowerCase()
				.includes(term)
	)
	const pagination = useRecordPagination(
		filtered,
		JSON.stringify([term, accountCode, dateFrom, dateTo])
	)
	const totals = filtered.reduce(
		(sum, row) => ({
			debit: sum.debit + cents(row.debitAmount),
			credit: sum.credit + cents(row.creditAmount),
		}),
		{ debit: 0n, credit: 0n }
	)
	const exportRows = () =>
		filtered.map(row => [
			row.postingDate,
			row.invoiceNo,
			row.supplierName,
			`${row.accountCode} ${row.accountName}`,
			row.journalReference,
			row.debitAmount,
			row.creditAmount,
		])
	function resetFilters() {
		setSearch("")
		setAccountCode("")
		setDateFrom("")
		setDateTo("")
	}

	return (
		<PsmsModulePage
			title={title}
			description="Review expense postings and reversals linked to supplier invoices."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Link
						href="/accounting/accounts-payable"
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						Purchase Invoices
					</Link>
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={!filtered.length}
						onClick={() => downloadAccountingCsv("ap-expense-tracking", columns, exportRows())}
					>
						Export CSV
					</Button>
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={!filtered.length}
						onClick={() => {
							void downloadAccountingPdf({
								fileName: "ap-expense-tracking",
								title,
								columns,
								rows: exportRows(),
							}).catch(() => toast.error("The expense tracking PDF could not be generated."))
						}}
					>
						Export PDF
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<SourceDocumentToolbar
					id="ap-expense-search"
					search={search}
					onSearchChange={setSearch}
					placeholder="Supplier, invoice, journal, or account"
					countLabel={
						expenses.data && !invalidRange
							? `${filtered.length} of ${rows.length} postings`
							: undefined
					}
					onReset={search || accountCode || dateFrom || dateTo ? resetFilters : undefined}
				>
					<div className="min-w-0 space-y-1.5">
						<Label htmlFor="ap-expense-account" className="text-muted-foreground text-xs">
							Expense account
						</Label>
						<select
							id="ap-expense-account"
							className="border-input bg-background focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2"
							value={accountCode}
							onChange={event => setAccountCode(event.target.value)}
						>
							<option value="">All expense accounts</option>
							{accountCode && !accounts.has(accountCode) ? (
								<option value={accountCode}>{accountCode}</option>
							) : null}
							{Array.from(accounts)
								.sort(([a], [b]) => a.localeCompare(b))
								.map(([code, name]) => (
									<option key={code} value={code}>
										{code} · {name}
									</option>
								))}
						</select>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="ap-expense-from" className="text-muted-foreground text-xs">
							Posting date from
						</Label>
						<Input
							id="ap-expense-from"
							type="date"
							className="h-9"
							value={dateFrom}
							max={dateTo || undefined}
							onChange={event => setDateFrom(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="ap-expense-to" className="text-muted-foreground text-xs">
							Posting date to
						</Label>
						<Input
							id="ap-expense-to"
							type="date"
							className="h-9"
							value={dateTo}
							min={dateFrom || undefined}
							onChange={event => setDateTo(event.target.value)}
						/>
					</div>
				</SourceDocumentToolbar>
				{invalidRange ? (
					<Alert variant="destructive">The start date must be on or before the end date.</Alert>
				) : null}
				{!invalidRange && expenses.isPending ? <ModuleLoadingSkeleton /> : null}
				{!invalidRange && expenses.isError ? (
					<Alert
						variant="destructive"
						className="flex flex-wrap items-center justify-between gap-3"
					>
						<p>
							{expenses.data
								? "Expenses could not be refreshed. Showing the last loaded records."
								: "Expenses could not be loaded."}
						</p>
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={expenses.isFetching}
							onClick={() => void expenses.refetch()}
						>
							Retry
						</Button>
					</Alert>
				) : null}
				{!invalidRange && expenses.data ? (
					<>
						<FinanceSummaryStrip
							items={[
								{ label: "Expense debits", value: formatAmount(totals.debit) },
								{ label: "Expense credits", value: formatAmount(totals.credit) },
								{ label: "Net expense", value: formatAmount(totals.debit - totals.credit) },
							]}
						/>
						<Table
							appearance="source-document"
							sizing="natural"
							className="min-w-[940px]"
							aria-label="Posted accounts payable expenses"
						>
							<TableHeader>
								<TableRow>
									{columns.map((column, index) => (
										<TableHead key={column} className={index >= 5 ? "text-right" : undefined}>
											{column}
										</TableHead>
									))}
								</TableRow>
							</TableHeader>
							<TableBody>
								{pagination.pageItems.map(row => (
									<TableRow key={row.id}>
										<TableCell className="whitespace-nowrap">{row.postingDate}</TableCell>
										<TableCell>
											<Link
												href={{
													pathname: "/accounting/accounts-payable",
													query: { search: row.invoiceNo, invoiceId: row.invoiceId },
												}}
												className="text-primary font-medium underline-offset-4 hover:underline"
											>
												{row.invoiceNo}
											</Link>
										</TableCell>
										<TableCell>{row.supplierName ?? "—"}</TableCell>
										<TableCell>
											{row.accountCode} · {row.accountName}
										</TableCell>
										<TableCell>{row.journalReference}</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatAmount(cents(row.debitAmount))}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatAmount(cents(row.creditAmount))}
										</TableCell>
									</TableRow>
								))}
								{!filtered.length ? (
									<TableRow>
										<TableCell
											colSpan={columns.length}
											className="text-muted-foreground h-24 text-center"
										>
											No expense postings match these filters.
										</TableCell>
									</TableRow>
								) : null}
							</TableBody>
						</Table>
						{filtered.length ? <RecordPagination {...pagination} itemLabel="postings" /> : null}
					</>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
