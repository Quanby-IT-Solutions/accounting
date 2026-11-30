"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import { EJournalExportButton } from "@/features/e-journal/components/e-journal-export-button"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { type StatutorySalesBookKey } from "./statutory-books"

const money = new Intl.NumberFormat("en-PH", {
	style: "currency",
	currency: "PHP",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
})

function currency(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return money.format(Number.isFinite(parsed) ? parsed : 0)
}

function sum(values: string[]) {
	return values.reduce((total, value) => total + (Number(value) || 0), 0)
}

export function StatutorySalesBookPage({
	book,
	title,
	description,
	idLabel,
}: {
	book: StatutorySalesBookKey
	title: string
	description: string
	idLabel: string
}) {
	const [search, setSearch] = useState("")
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const periodReady = !dateFrom || !dateTo || dateFrom <= dateTo
	const report = useQuery({
		...orpc.einvoiceFunctional.statutoryBook.queryOptions({
			input: {
				book,
				...(dateFrom ? { from: dateFrom } : {}),
				...(dateTo ? { to: dateTo } : {}),
			},
		}),
		enabled: periodReady,
		retry: false,
	})
	const rows = useMemo(() => {
		const query = search.trim().toLowerCase()
		return (report.data ?? []).filter(row => {
			if (!query) return true
			return [row.beneficiaryName, row.idNo, row.tin ?? "", row.invoiceNo]
				.join(" ")
				.toLowerCase()
				.includes(query)
		})
	}, [report.data, search])
	const totals = {
		gross: sum(rows.map(row => row.grossSales)),
		exempt: sum(rows.map(row => row.vatExemptAmount)),
		discount: sum(rows.map(row => row.discount)),
		net: sum(rows.map(row => row.net)),
	}

	function exportCsv() {
		const header = [
			"Date",
			"Invoice no.",
			"Beneficiary name",
			idLabel,
			"TIN",
			"Gross sales",
			"VAT-exempt sales",
			"Discount",
			"Net sales",
		]
		const body = rows.map(row =>
			[
				row.transactionDate,
				row.invoiceNo,
				row.beneficiaryName,
				row.idNo,
				row.tin ?? "",
				row.grossSales,
				row.vatExemptAmount,
				row.discount,
				row.net,
			]
				.map(value => `"${String(value).replaceAll('"', '""')}"`)
				.join(",")
		)
		const totalsRow = [
			"Total",
			"",
			"",
			"",
			"",
			totals.gross.toFixed(2),
			totals.exempt.toFixed(2),
			totals.discount.toFixed(2),
			totals.net.toFixed(2),
		]
			.map(value => `"${value}"`)
			.join(",")
		const blob = new Blob([[header.join(","), ...body, totalsRow].join("\n")], { type: "text/csv" })
		const url = URL.createObjectURL(blob)
		const link = document.createElement("a")
		link.href = url
		link.download = `${book}-sales-book.csv`
		link.click()
		URL.revokeObjectURL(url)
	}

	const waiting = report.isPending && !report.isError && !report.data

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end print:hidden">
					<EJournalExportButton />
					<Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
						Print
					</Button>
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={rows.length === 0}
						onClick={exportCsv}
					>
						Export
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{waiting ? <ModuleLoadingSkeleton /> : null}
				{!periodReady ? (
					<Alert>
						<AlertTitle>The period end is before the start</AlertTitle>
						<AlertDescription>Choose a Date To that is on or after Date From.</AlertDescription>
					</Alert>
				) : null}
				{report.isError ? (
					<Alert variant="destructive">
						<AlertTitle>Unable to load this book</AlertTitle>
						<AlertDescription>
							{getApiErrorMessage(report.error, "Unable to load this sales book.")}
						</AlertDescription>
					</Alert>
				) : null}
				<FinanceSummaryStrip
					variant="cards"
					items={[
						{ label: "Records", value: String(rows.length) },
						{ label: "Gross sales", value: currency(totals.gross) },
						{ label: "Discount", value: currency(totals.discount) },
						{ label: "Net sales", value: currency(totals.net) },
					]}
				/>
				<SourceDocumentToolbar
					id={`${book}-search`}
					search={search}
					onSearchChange={setSearch}
					placeholder="Beneficiary, ID, TIN, or invoice"
					countLabel={`${rows.length} records`}
					onReset={
						search || dateFrom || dateTo
							? () => {
									setSearch("")
									setDateFrom("")
									setDateTo("")
								}
							: undefined
					}
				>
					<div>
						<Label htmlFor={`${book}-from`} className="text-muted-foreground text-xs font-medium">
							Date From
						</Label>
						<Input
							id={`${book}-from`}
							type="date"
							value={dateFrom}
							onChange={event => setDateFrom(event.target.value)}
							className="h-9"
						/>
					</div>
					<div>
						<Label htmlFor={`${book}-to`} className="text-muted-foreground text-xs font-medium">
							Date To
						</Label>
						<Input
							id={`${book}-to`}
							type="date"
							value={dateTo}
							onChange={event => setDateTo(event.target.value)}
							className="h-9"
						/>
					</div>
				</SourceDocumentToolbar>
				<div className="bg-background shadow-xs min-w-0 overflow-hidden rounded-lg border">
					<Table className="w-full text-sm">
						<TableHeader>
							<TableRow className="bg-muted/40 border-b text-left">
								{[
									"Date",
									"Invoice no.",
									"Beneficiary name",
									idLabel,
									"TIN",
									"Gross sales",
									"VAT-exempt sales",
									"Discount",
									"Net sales",
								].map(heading => (
									<TableHead
										key={heading}
										className="text-muted-foreground px-4 py-3 text-xs font-semibold uppercase tracking-wide"
									>
										{heading}
									</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.length === 0 ? (
								<TableRow>
									<TableCell colSpan={9} className="text-muted-foreground h-24 text-center">
										{waiting
											? "Loading this sales book…"
											: report.isError
												? "This book could not be loaded."
												: "No source documents match the current filters."}
									</TableCell>
								</TableRow>
							) : (
								rows.map(row => (
									<TableRow key={`${row.invoiceNo}-${row.idNo}-${row.beneficiaryName}`}>
										<TableCell className="whitespace-nowrap px-4 py-3">
											{row.transactionDate}
										</TableCell>
										<TableCell className="whitespace-nowrap px-4 py-3">{row.invoiceNo}</TableCell>
										<TableCell className="px-4 py-3">{row.beneficiaryName}</TableCell>
										<TableCell className="px-4 py-3">{row.idNo || "—"}</TableCell>
										<TableCell className="px-4 py-3">{row.tin || "—"}</TableCell>
										<TableCell className="px-4 py-3 text-right tabular-nums">
											{currency(row.grossSales)}
										</TableCell>
										<TableCell className="px-4 py-3 text-right tabular-nums">
											{currency(row.vatExemptAmount)}
										</TableCell>
										<TableCell className="px-4 py-3 text-right tabular-nums">
											{currency(row.discount)}
										</TableCell>
										<TableCell className="px-4 py-3 text-right tabular-nums">
											{currency(row.net)}
										</TableCell>
									</TableRow>
								))
							)}
						</TableBody>
						{rows.length > 0 ? (
							<TableFooter>
								<TableRow>
									<TableCell colSpan={5} className="px-4 py-3 font-medium">
										Total
									</TableCell>
									<TableCell className="px-4 py-3 text-right tabular-nums">
										{currency(totals.gross)}
									</TableCell>
									<TableCell className="px-4 py-3 text-right tabular-nums">
										{currency(totals.exempt)}
									</TableCell>
									<TableCell className="px-4 py-3 text-right tabular-nums">
										{currency(totals.discount)}
									</TableCell>
									<TableCell className="px-4 py-3 text-right tabular-nums">
										{currency(totals.net)}
									</TableCell>
								</TableRow>
							</TableFooter>
						) : null}
					</Table>
				</div>
			</div>
		</PsmsModulePage>
	)
}
