"use client"

import { useState } from "react"
import Link from "next/link"

import { Button } from "@/core/components/ui/button"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"

import { useTrialBalanceLedgerQuery, type TrialBalanceRunDetail } from "../api/use-trial-balance"
import { reportAmount } from "./report-money"

const monthNames = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
]

export function ledgerBalance(value: string) {
	const amount = reportAmount(value.startsWith("-") ? value.slice(1) : value)
	if (amount === "Invalid amount") return amount
	if (/^-?0(?:\.0{1,2})?$/.test(value)) return amount
	return `${amount} ${value.startsWith("-") ? "Cr" : "Dr"}`
}

export function TrialBalanceLedgerPanel({
	run,
	lineId,
	month,
	onSelect,
}: {
	run: TrialBalanceRunDetail
	lineId: number | null
	month?: number
	onSelect: (lineId: number, month?: number) => void
}) {
	const [page, setPage] = useState(1)
	const year = run.fiscalYear ?? run.periodStart.slice(0, 4)
	const availableMonths = monthNames
		.map((name, index) => ({ name, month: index + 1 }))
		.filter(row => {
			const monthKey = `${year}-${String(row.month).padStart(2, "0")}`
			return monthKey >= run.periodStart.slice(0, 7) && monthKey <= run.periodEnd.slice(0, 7)
		})
	const selectedMonth = availableMonths.some(row => row.month === month) ? month : undefined
	const selectedAccount = run.lines.find(line => line.id === lineId)
	const report = useTrialBalanceLedgerQuery(run.id, lineId, selectedMonth)
	const data = report.data
	const pages = Math.max(1, Math.ceil((data?.entries.length ?? 0) / 25))
	const activePage = Math.min(page, pages)
	const change = (nextLine: number, nextMonth?: number) => {
		setPage(1)
		onSelect(nextLine, nextMonth)
	}
	return (
		<div className="space-y-5">
			<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:items-end">
				<div className="min-w-0 space-y-2">
					<Label htmlFor="tb-ledger-account">Ledger account</Label>
					<Select
						value={lineId ? String(lineId) : ""}
						onValueChange={value => value && change(Number(value), selectedMonth)}
					>
						<SelectTrigger id="tb-ledger-account" className="w-full" aria-label="Ledger account">
							<SelectValue>
								{selectedAccount
									? `${selectedAccount.accountCode} · ${selectedAccount.accountName}`
									: "Select an account"}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{run.lines.map(line => (
								<SelectItem key={line.id} value={String(line.id)}>
									{line.accountCode} · {line.accountName}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="min-w-0 space-y-2">
					<Label htmlFor="tb-ledger-month">Month</Label>
					<Select
						value={selectedMonth ? String(selectedMonth) : "all"}
						disabled={!lineId}
						onValueChange={value =>
							lineId && change(lineId, value === "all" ? undefined : Number(value))
						}
					>
						<SelectTrigger id="tb-ledger-month" className="w-full" aria-label="Ledger month">
							<SelectValue>
								{selectedMonth ? monthNames[selectedMonth - 1] : "Full report period"}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">Full report period</SelectItem>
							{availableMonths.map(row => (
								<SelectItem key={row.month} value={String(row.month)}>
									{row.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<Button
					variant="outline"
					className="w-full sm:w-auto"
					disabled={!lineId || report.isFetching}
					onClick={() => void report.refetch()}
				>
					{report.isFetching ? "Refreshing…" : "Refresh ledger"}
				</Button>
			</div>
			{!lineId ? (
				<p className="text-muted-foreground rounded-lg border p-4 text-sm">
					This report has no account lines to open.
				</p>
			) : null}
			{report.isLoading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading saved ledger…
				</p>
			) : null}
			{report.error ? (
				<div
					role="alert"
					className="border-destructive text-destructive space-y-2 rounded-lg border p-4 text-sm"
				>
					<p>{report.error.message}</p>
					<Button variant="outline" onClick={() => void report.refetch()}>
						Retry ledger
					</Button>
				</div>
			) : null}
			{data ? (
				<>
					<div>
						<h2 className="font-semibold">
							{data.accountCode} · {data.accountName}
						</h2>
						<p className="text-muted-foreground mt-1 text-sm">
							{data.periodStart} to {data.periodEnd} · {run.currencyCode} · Saved with {run.runNo}
						</p>
					</div>
					{data.status !== "available" || !data.isReconciled ? (
						<div
							role="alert"
							className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
						>
							<p className="font-medium">
								{data.status === "unavailable"
									? "Saved ledger unavailable"
									: data.status === "stale"
										? "Ledger has changed since this report was generated"
										: "Ledger does not reconcile to the saved Trial Balance"}
							</p>
							{data.issues.length ? (
								<ul className="list-disc space-y-1 pl-5">
									{data.issues.map(issue => (
										<li key={issue}>{issue}</li>
									))}
								</ul>
							) : null}
							{data.status === "unavailable" ? (
								<p>Generate a new Trial Balance to save its ledger detail.</p>
							) : null}
						</div>
					) : (
						<p role="status" className="text-muted-foreground text-sm">
							The saved ledger reconciles to this Trial Balance account.
						</p>
					)}
					{data.status !== "unavailable" ? (
						<>
							<div className="grid gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
								{[
									["Opening balance", ledgerBalance(data.openingBalance)],
									["Period debit", reportAmount(data.periodDebit)],
									["Period credit", reportAmount(data.periodCredit)],
									["Closing balance", ledgerBalance(data.closingBalance)],
								].map(([label, value]) => (
									<div key={label}>
										<p className="text-muted-foreground text-xs">{label}</p>
										<p className="mt-1 font-semibold tabular-nums">{value}</p>
									</div>
								))}
							</div>
							<p className="text-muted-foreground text-xs">
								Full report reconciliation: Saved TB Dr {reportAmount(data.controlDebit)} / Cr{" "}
								{reportAmount(data.controlCredit)}
								{data.difference !== null ? ` · Difference ${reportAmount(data.difference)}` : ""}.
								Month filters do not change this control. Balances show Dr or Cr independently of
								the account’s normal side.
							</p>
							<section className="space-y-2" aria-label="Monthly ledger summary">
								<h3 className="text-sm font-semibold">Monthly summary</h3>
								<Table sizing="natural" className="min-w-[600px]">
									<TableHeader>
										<TableRow>
											<TableHead>Month</TableHead>
											<TableHead className="text-right">Opening</TableHead>
											<TableHead className="text-right">Dr</TableHead>
											<TableHead className="text-right">Cr</TableHead>
											<TableHead className="text-right">Closing</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{data.months.map(row => (
											<TableRow key={row.month}>
												<TableCell>
													<button
														type="button"
														className="text-primary underline underline-offset-4"
														onClick={() => lineId && change(lineId, row.month)}
													>
														{monthNames[row.month - 1]}
													</button>
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{ledgerBalance(row.openingBalance)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportAmount(row.debit)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportAmount(row.credit)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{ledgerBalance(row.closingBalance)}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</section>
							<section className="space-y-2" aria-label="Saved ledger transactions">
								<h3 className="text-sm font-semibold">Transactions</h3>
								<Table sizing="natural" className="min-w-[760px]">
									<TableHeader>
										<TableRow>
											<TableHead>Date</TableHead>
											<TableHead>Reference / description</TableHead>
											<TableHead className="text-right">Dr</TableHead>
											<TableHead className="text-right">Cr</TableHead>
											<TableHead className="text-right">Balance</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{data.entries.slice((activePage - 1) * 25, activePage * 25).map(row => (
											<TableRow key={row.id}>
												<TableCell className="whitespace-nowrap">{row.date}</TableCell>
												<TableCell>
													<Link
														className="text-primary font-medium underline underline-offset-4"
														href={{
															pathname: "/accounting/general-ledger",
															query: { search: row.referenceNo },
														}}
													>
														{row.referenceNo}
													</Link>
													<p className="text-muted-foreground mt-1 text-xs">{row.description}</p>
													{row.sourceModule ? (
														<p className="text-muted-foreground mt-1 text-xs">
															{row.sourceModule}
															{row.sourceRecordId ? ` · ${row.sourceRecordId}` : ""}
														</p>
													) : null}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportAmount(row.debit)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{reportAmount(row.credit)}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{ledgerBalance(row.runningBalance)}
												</TableCell>
											</TableRow>
										))}
										{!data.entries.length ? (
											<TableRow>
												<TableCell colSpan={5} className="text-muted-foreground py-8 text-center">
													No posted entries in the selected report period.
												</TableCell>
											</TableRow>
										) : null}
									</TableBody>
								</Table>
								{pages > 1 ? (
									<div className="flex items-center justify-between gap-3 text-sm">
										<p className="text-muted-foreground">
											Page {activePage} of {pages} · {data.entries.length} transactions
										</p>
										<div className="flex gap-2">
											<Button
												size="sm"
												variant="outline"
												disabled={activePage === 1}
												onClick={() => setPage(activePage - 1)}
											>
												Previous
											</Button>
											<Button
												size="sm"
												variant="outline"
												disabled={activePage === pages}
												onClick={() => setPage(activePage + 1)}
											>
												Next
											</Button>
										</div>
									</div>
								) : null}
							</section>
						</>
					) : null}
				</>
			) : null}
		</div>
	)
}
