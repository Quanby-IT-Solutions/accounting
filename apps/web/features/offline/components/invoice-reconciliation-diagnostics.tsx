"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { Button } from "@/core/components/ui/button"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { orpc } from "@/services/orpc/client"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

const ISSUE_LABELS: Record<string, string> = {
	LOCAL_INVOICE_MISSING: "Retained certification capture has no matching local invoice.",
	LOCAL_ARCHIVE_MISSING: "Issued local invoice has no retained issuance archive.",
	LOCAL_ARCHIVE_INCOMPLETE: "Saved issuance PDF preparation is incomplete.",
	LOCAL_ARCHIVE_INVALID: "Saved archive identity or recorded amount needs review.",
	LOCAL_ARCHIVE_NUMBER_MISMATCH: "Local and frozen invoice numbers disagree.",
	LOCAL_ARCHIVE_AMOUNT_MISMATCH: "Local and frozen invoice amounts disagree.",
	RETAINED_DUPLICATE: "Multiple retained certification captures refer to this invoice.",
	RETAINED_REJECTED: "A retained certification record is marked rejected.",
	RETAINED_INCOMPLETE: "Retained certification processing or terminal evidence is incomplete.",
	RETAINED_SOURCE_INVALID: "Retained legacy source facts are incomplete or invalid.",
	RETAINED_SOURCE_MISMATCH: "Retained certification source does not match the local invoice.",
	RETAINED_HASH_MISMATCH: "Retained certification source hash does not match.",
	RETAINED_RESULT_INCONSISTENT: "Retained terminal results conflict with the recorded status.",
}

export function InvoiceReconciliationDiagnostics() {
	const branch = useOptionalBranchWorkspaces()
	return <DiagnosticsPage key={branch?.scopeKey ?? "company"} />
}

function DiagnosticsPage() {
	const [pages, setPages] = useState<number[]>([])
	const afterInvoiceId = pages.at(-1)
	const report = useQuery({
		...orpc.birEis.reconciliation.queryOptions({
			input: { limit: 25, ...(afterInvoiceId ? { afterInvoiceId } : {}) },
		}),
		networkMode: "always",
		retry: false,
	})
	const data = report.isError ? undefined : report.data
	return (
		<section className="mt-6 space-y-3" aria-labelledby="invoice-evidence-review">
			<h2 id="invoice-evidence-review" className="text-sm font-semibold">
				Local invoice and retained certification checks
			</h2>
			<p className="text-muted-foreground text-sm">
				Read-only checks for human review. Standalone BIR capture and transmission remain gated, so
				an invoice without an EIS submission is not treated as missing transmission. Retained
				certification records belong to their original legacy environment; they do not prove current
				standalone acceptance.
			</p>
			{report.isError ? (
				<p role="alert" className="text-destructive text-sm">
					Evidence checks could not be loaded. No reconciliation result is available.
				</p>
			) : report.isPending ? (
				<DataTableSkeleton columnCount={4} rowCount={4} showPagination={false} />
			) : (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Invoice</TableHead>
							<TableHead>Local status</TableHead>
							<TableHead>Evidence</TableHead>
							<TableHead>Review findings</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{data?.rows.length === 0 ? (
							<TableRow>
								<TableCell colSpan={4}>
									No matching issued or retained records on this page.
								</TableCell>
							</TableRow>
						) : (
							data?.rows.map(row => (
								<TableRow key={row.invoiceId}>
									<TableCell>{row.invoiceNo || `Source invoice #${row.invoiceId}`}</TableCell>
									<TableCell>{row.invoiceStatus || "Local record missing"}</TableCell>
									<TableCell>
										{row.evidenceScope === "local_only"
											? "Local archive only"
											: `Retained certification (${row.retainedSubmissionCount})`}
										{row.retainedStatuses.length > 0 ? (
											<p className="text-muted-foreground text-xs">
												Recorded: {row.retainedStatuses.join(", ")}
											</p>
										) : null}
									</TableCell>
									<TableCell>
										{row.issues.length
											? row.issues.map(issue => (
													<p key={issue} className="text-destructive text-xs">
														{ISSUE_LABELS[issue] ?? "Saved evidence needs review."}
													</p>
												))
											: "No discrepancy identified by these checks."}
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			)}
			<div className="flex items-center gap-2">
				<Button
					variant="outline"
					size="sm"
					disabled={pages.length === 0 || report.isFetching}
					onClick={() => setPages(value => value.slice(0, -1))}
				>
					Previous
				</Button>
				<span className="text-muted-foreground text-xs">
					Page {pages.length + 1} · up to 25 source records
				</span>
				<Button
					variant="outline"
					size="sm"
					disabled={!data?.hasMore || report.isFetching}
					onClick={() => {
						if (data?.nextAfterInvoiceId) setPages(value => [...value, data.nextAfterInvoiceId!])
					}}
				>
					Next
				</Button>
			</div>
		</section>
	)
}
