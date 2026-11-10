"use client"

import Link from "next/link"

import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"

import type { TrialBalanceRunDetail } from "../api/use-trial-balance"
import { reportAmount } from "./report-money"

export function AnnualTrialBalanceReport({
	run,
	rounded = false,
	onOpenLedger,
}: {
	run: TrialBalanceRunDetail
	rounded?: boolean
	onOpenLedger: (lineId: number) => void
}) {
	const lines = [...run.lines].sort((left, right) => left.lineNo - right.lineNo)
	return (
		<div className="space-y-5">
			<header className="space-y-1 text-center">
				<h2 className="text-lg font-semibold">{run.companyName}</h2>
				<p className="font-medium">
					{run.reportScope === "annual" ? "Annual Trial Balance" : "Monthly Trial Balance"}
					{rounded ? " · Rounded view" : ""}
				</p>
				<p className="text-muted-foreground text-sm">
					{run.periodStart} to {run.periodEnd} · {run.currencyCode}
				</p>
				{run.status === "final" ? <p className="text-sm font-medium">Final</p> : null}
				{rounded ? (
					<p className="text-muted-foreground text-xs">
						The rounded view preserves the same two-decimal amounts.
					</p>
				) : null}
			</header>
			<Table
				sizing="natural"
				className="min-w-[480px]"
				aria-label={rounded ? "Annual Rounded trial balance" : "Annual trial balance"}
			>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">Account title</TableHead>
						<TableHead scope="col" className="w-40 text-right">
							Dr
						</TableHead>
						<TableHead scope="col" className="w-40 text-right">
							Cr
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{lines.map(line => (
						<TableRow key={line.id}>
							<TableCell>
								<button
									type="button"
									onClick={() => onOpenLedger(line.id)}
									className="text-left font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-offset-4"
									aria-label={`Open ledger for ${line.accountName}`}
								>
									{line.accountName}
								</button>
								<div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
									<span>{line.accountCode}</span>
									<Link
										href={{
											pathname: "/accounting/schedules",
											query: { runId: run.id, lineId: line.id },
										}}
										className="underline underline-offset-4"
										aria-label={`Supporting schedule and invoices for ${line.accountCode}`}
									>
										Schedule &amp; invoices
									</Link>
								</div>
							</TableCell>
							<TableCell className="text-right tabular-nums">
								{reportAmount(line.endingDebit)}
							</TableCell>
							<TableCell className="text-right tabular-nums">
								{reportAmount(line.endingCredit)}
							</TableCell>
						</TableRow>
					))}
					{!lines.length ? (
						<TableRow>
							<TableCell colSpan={3} className="text-muted-foreground py-8 text-center">
								This saved report contains no company accounts.
							</TableCell>
						</TableRow>
					) : null}
				</TableBody>
				<TableFooter>
					<TableRow>
						<TableCell>Total</TableCell>
						<TableCell className="text-right tabular-nums">
							{reportAmount(run.totalDebit)}
						</TableCell>
						<TableCell className="text-right tabular-nums">
							{reportAmount(run.totalCredit)}
						</TableCell>
					</TableRow>
					<TableRow>
						<TableCell colSpan={2}>Difference</TableCell>
						<TableCell
							className={`text-right tabular-nums ${run.isBalanced ? "" : "text-destructive"}`}
						>
							{reportAmount(run.variance)}
						</TableCell>
					</TableRow>
				</TableFooter>
			</Table>
			<details className="rounded-lg border p-4">
				<summary className="cursor-pointer text-sm font-medium">
					Beginning balances and period totals
				</summary>
				<div className="mt-3">
					<Table sizing="natural" className="min-w-[700px]">
						<TableHeader>
							<TableRow>
								<TableHead>Account</TableHead>
								<TableHead className="text-right">Beginning</TableHead>
								<TableHead className="text-right">Period debit</TableHead>
								<TableHead className="text-right">Period credit</TableHead>
								<TableHead className="text-right">Ending debit</TableHead>
								<TableHead className="text-right">Ending credit</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{lines.map(line => (
								<TableRow key={line.id}>
									<TableCell>
										{line.accountCode} · {line.accountName}
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{reportAmount(line.beginningBalance)}{" "}
										{line.beginningBalanceSide === "zero"
											? ""
											: line.beginningBalanceSide === "credit"
												? "Cr"
												: "Dr"}
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{reportAmount(line.periodDebit)}
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{reportAmount(line.periodCredit)}
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{reportAmount(line.endingDebit)}
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{reportAmount(line.endingCredit)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			</details>
		</div>
	)
}
