"use client"

import type { Route } from "next"
import Link from "next/link"

import type { CompanyBiRecordsQuery, CompanyBiRecordsResponse } from "@repo/contracts/company-bi"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"

import { biMoney } from "./bi-widget-view"
import styles from "./company-bi-dashboard.module.css"

export function BiRecordsDialog({
	input,
	data,
	loading,
	error,
	onClose,
	onPage,
	onRetry,
}: {
	input: CompanyBiRecordsQuery | null
	data?: CompanyBiRecordsResponse
	loading: boolean
	error: string | null
	onClose: () => void
	onPage: (page: number) => void
	onRetry: () => void
}) {
	if (!input) return null
	const page = input.page ?? 1
	const pageSize = input.pageSize ?? 25
	const date = (value: string) =>
		new Intl.DateTimeFormat("en-PH", {
			timeZone: "Asia/Manila",
			year: "numeric",
			month: "short",
			day: "numeric",
		}).format(new Date(value))
	return (
		<Dialog
			open
			onOpenChange={open => {
				if (!open) onClose()
			}}
		>
			<DialogContent className={styles.recordsDialog}>
				<DialogHeader>
					<DialogTitle>{data?.label ?? "Underlying records"}</DialogTitle>
					<DialogDescription>
						{input.datasetKey === "receivables" || input.datasetKey === "payables"
							? "Current ledger postings through now. The selected transaction dates do not apply."
							: `${input.dateFrom} to ${input.dateTo} · ${input.branchId ? "Selected branch" : "All company branches"}`}
					</DialogDescription>
				</DialogHeader>
				{error ? (
					<div className={styles.errorBanner} role="alert">
						<span>{error}</span>
						<Button variant="outline" onClick={onRetry}>
							Try again
						</Button>
					</div>
				) : loading ? (
					<div
						role="status"
						aria-label="Loading underlying records"
						className={styles.recordsLoading}
					>
						Loading company records…
					</div>
				) : (
					data && (
						<>
							<div className={styles.recordSummary}>
								<span>{data.total.toLocaleString("en-PH")} records</span>
								<strong>{biMoney(data.aggregateTotal)}</strong>
							</div>
							<div className={styles.recordsViewport}>
								<table className={styles.recordsTable}>
									<thead>
										<tr>
											<th>Date</th>
											<th>Reference</th>
											<th>Description</th>
											<th>Customer / party</th>
											<th>Amount (PHP)</th>
											<th>
												<span className="sr-only">Source</span>
											</th>
										</tr>
									</thead>
									<tbody>
										{data.rows.length ? (
											data.rows.map(row => (
												<tr key={row.id}>
													<td>{date(row.date)}</td>
													<td>{row.reference || "—"}</td>
													<td>{row.description}</td>
													<td>{row.party ?? "Unassigned"}</td>
													<td>{biMoney(row.amount)}</td>
													<td>
														{row.sourceHref && (
															<RowActionsMenu label={`Actions for ${row.reference || row.id}`}>
																<Link href={row.sourceHref as Route}>
																	Open source <span aria-hidden="true">↗</span>
																</Link>
															</RowActionsMenu>
														)}
													</td>
												</tr>
											))
										) : (
											<tr>
												<td colSpan={6} className={styles.emptyRecords}>
													No records match this chart selection.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
							<div className={styles.pagination}>
								<span>
									Page {page} of {Math.max(1, Math.ceil(data.total / pageSize))}
								</span>
								<div>
									<Button
										variant="outline"
										size="sm"
										disabled={page <= 1}
										onClick={() => onPage(page - 1)}
									>
										Previous
									</Button>
									<Button
										variant="outline"
										size="sm"
										disabled={page * pageSize >= data.total}
										onClick={() => onPage(page + 1)}
									>
										Next
									</Button>
								</div>
							</div>
						</>
					)
				)}
			</DialogContent>
		</Dialog>
	)
}
