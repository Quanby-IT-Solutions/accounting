"use client"

import { useMemo, useState } from "react"
import type { Route } from "next"
import { useRouter } from "next/navigation"
import { CheckmarkCircle02Icon, File01Icon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Textarea } from "@/core/components/ui/textarea"
import {
	useJournalBatchesQuery,
	useJournalBatchQuery,
	usePostJournalBatchMutation,
	useRetryJournalBatchMutation,
	useSetJournalBatchStatusMutation,
	useTraceJournalBatchSourceMutation,
	type JournalBatch,
} from "@/features/accounting-engine/api/use-accounting-engine"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

type StatusFilter = "All" | JournalBatch["status"]

const STATUS_FILTERS: StatusFilter[] = [
	"All",
	"queued",
	"posted",
	"reviewed",
	"exception",
	"closed",
]

// Source modules that have a dedicated page to trace the originating document to.
const SOURCE_ROUTES: Record<string, Route> = {
	"sales": "/accounting/sales-invoice-official-receipt",
	"payments": "/accounting/payments",
	"discounts": "/accounting/discounts",
	"voids": "/accounting/void-transactions",
	"refunds": "/accounting/refund-transactions",
	"returns": "/accounting/sales-return",
	"tax-management": "/accounting/tax-configuration",
	"manual": "/accounting/general-journal",
}

function formatCurrency(value: string | number | null | undefined) {
	const parsed = typeof value === "number" ? value : Number(value ?? 0)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(Number.isFinite(parsed) ? parsed : 0)
}

function getStatusBadgeClass(status: string) {
	switch (status) {
		case "posted":
			return "bg-primary/10 text-primary"
		case "closed":
			return "bg-emerald-100 text-emerald-700"
		case "reviewed":
			return "bg-sky-100 text-sky-700"
		case "queued":
			return "bg-amber-100 text-amber-700"
		case "exception":
			return "bg-rose-100 text-rose-700"
		default:
			return "bg-slate-100 text-slate-700"
	}
}

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return fallback
}

export default function AccountingEnginePage() {
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("All")
	const [search, setSearch] = useState("")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [retryReason, setRetryReason] = useState("")

	const batchesQuery = useJournalBatchesQuery({})
	const detailQuery = useJournalBatchQuery(selectedId)
	const postMutation = usePostJournalBatchMutation()
	const retryMutation = useRetryJournalBatchMutation()
	const reviewMutation = useSetJournalBatchStatusMutation()
	const traceMutation = useTraceJournalBatchSourceMutation()
	const router = useRouter()

	const batches = useMemo(() => batchesQuery.data ?? [], [batchesQuery.data])

	const visibleBatches = useMemo(() => {
		const q = search.trim().toLowerCase()
		return batches.filter(batch => {
			const matchesStatus = statusFilter === "All" || batch.status === statusFilter
			const matchesSearch =
				q.length === 0 ||
				[batch.batchNo, batch.sourceModule, batch.sourceRecordId, batch.sourceReference ?? ""]
					.join(" ")
					.toLowerCase()
					.includes(q)
			return matchesStatus && matchesSearch
		})
	}, [batches, search, statusFilter])

	const metrics = useMemo(() => {
		const posted = batches.filter(b => b.status === "posted" || b.status === "closed").length
		const queued = batches.filter(b => b.status === "queued" || b.status === "reviewed").length
		const exceptions = batches.filter(b => b.status === "exception").length
		return { total: batches.length, posted, queued, exceptions }
	}, [batches])

	const statusCount = (status: StatusFilter) =>
		status === "All" ? batches.length : batches.filter(b => b.status === status).length

	const detail = detailQuery.data ?? null

	async function handlePost(id: number) {
		try {
			await postMutation.mutateAsync({ id })
			toast.success("Batch posted to the general journal.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to post this batch."))
		}
	}

	async function handleReview(id: number) {
		try {
			await reviewMutation.mutateAsync({ id, status: "reviewed" })
			toast.success("Batch marked reviewed.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to review this batch."))
		}
	}

	async function handleClose(id: number) {
		try {
			await reviewMutation.mutateAsync({ id, status: "closed" })
			toast.success("Batch closed.")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to close this batch."))
		}
	}

	async function handleTrace(id: number, sourceModule: string) {
		const route = SOURCE_ROUTES[sourceModule]
		try {
			// Record the source-trace-open audit event before navigating away.
			await traceMutation.mutateAsync({ id })
		} catch {
			// Tracing is best-effort; never block navigation on an audit write.
		}
		if (route) router.push(route)
	}

	async function handleRetry(id: number) {
		if (!retryReason.trim()) {
			toast.error("A reason is required to retry a batch.")
			return
		}
		try {
			await retryMutation.mutateAsync({ id, reason: retryReason.trim() })
			toast.success("Batch retried.")
			setRetryReason("")
		} catch (error) {
			toast.error(getErrorMessage(error, "Unable to retry this batch."))
		}
	}

	const description =
		"Generate balanced journal batches from source transactions and trace them to the ledger."

	if (batchesQuery.isLoading) {
		return (
			<PsmsModulePage title="Accounting Engine" description={description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage title="Accounting Engine" description={description}>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Batches"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Posted"
						value={metrics.posted}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Queued / Reviewed"
						value={metrics.queued}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Exceptions"
						value={metrics.exceptions}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="mb-3 flex flex-wrap gap-2">
						{STATUS_FILTERS.map(status => (
							<button
								key={status}
								type="button"
								onClick={() => setStatusFilter(status)}
								className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
									statusFilter === status
										? "border-green-600 bg-green-700 text-white"
										: "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
								}`}
							>
								{status} ({statusCount(status)})
							</button>
						))}
					</div>
					<Input
						value={search}
						onChange={e => setSearch(e.target.value)}
						placeholder="Search by batch no., source module, or source record…"
						className="mb-3"
					/>

					<div className="overflow-x-auto">
						<table className="min-w-full text-xs">
							<thead>
								<tr className="border-b bg-green-700 text-white">
									<th className="px-3 py-2 text-left font-semibold">Batch No.</th>
									<th className="px-3 py-2 text-left font-semibold">Source Module</th>
									<th className="px-3 py-2 text-left font-semibold">Source Record</th>
									<th className="px-3 py-2 text-right font-semibold">Debit</th>
									<th className="px-3 py-2 text-right font-semibold">Credit</th>
									<th className="px-3 py-2 text-left font-semibold">Status</th>
									<th className="px-3 py-2 text-left font-semibold">Journal Entry</th>
									<th className="px-3 py-2 text-right font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{visibleBatches.length === 0 ? (
									<tr>
										<td colSpan={8} className="text-muted-foreground px-3 py-6 text-center">
											No journal batches found.
										</td>
									</tr>
								) : (
									visibleBatches.map(batch => (
										<tr key={batch.id} className="border-b last:border-0 hover:bg-slate-50">
											<td className="px-3 py-2 font-mono font-medium">{batch.batchNo}</td>
											<td className="px-3 py-2">{batch.sourceModule}</td>
											<td className="px-3 py-2 font-mono text-slate-600">{batch.sourceRecordId}</td>
											<td className="px-3 py-2 text-right font-mono">
												{formatCurrency(batch.totalDebit)}
											</td>
											<td className="px-3 py-2 text-right font-mono">
												{formatCurrency(batch.totalCredit)}
											</td>
											<td className="px-3 py-2">
												<span
													className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(batch.status)}`}
												>
													{batch.status}
												</span>
											</td>
											<td className="px-3 py-2 font-mono text-slate-500">
												{batch.journalEntryId ? `#${batch.journalEntryId}` : "—"}
											</td>
											<td className="px-3 py-2 text-right">
												<DataTableRowActions
													row={batch}
													onView={row => {
														setSelectedId(row.id)
														setRetryReason("")
													}}
												/>
											</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</div>
				</div>
			</div>

			{/* ── Batch detail ── */}
			<Dialog
				open={selectedId !== null}
				onOpenChange={open => {
					if (!open) setSelectedId(null)
				}}
			>
				<DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>{detail ? detail.batchNo : "Batch"}</DialogTitle>
						<DialogDescription>
							{detail
								? `${detail.sourceModule} · ${detail.sourceRecordId}`
								: "Loading batch detail…"}
						</DialogDescription>
					</DialogHeader>

					{detail ? (
						<div className="space-y-4 text-sm">
							{/* Status + trace */}
							<div className="flex flex-wrap items-center gap-2">
								<span
									className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(detail.status)}`}
								>
									{detail.status}
								</span>
								{detail.journalEntryId ? (
									<span className="text-muted-foreground text-xs">
										Trace → Journal Entry #{detail.journalEntryId}
									</span>
								) : null}
								{SOURCE_ROUTES[detail.sourceModule] ? (
									<button
										type="button"
										onClick={() => handleTrace(detail.id, detail.sourceModule)}
										disabled={traceMutation.isPending}
										className="text-primary text-xs underline-offset-2 hover:underline disabled:opacity-50"
									>
										Trace → Source ({detail.sourceModule} · {detail.sourceRecordId})
									</button>
								) : (
									<span className="text-muted-foreground text-xs">
										Source: {detail.sourceModule} · {detail.sourceRecordId}
									</span>
								)}
								{detail.generatedByName ? (
									<span className="text-muted-foreground text-xs">
										Generated by {detail.generatedByName}
									</span>
								) : null}
							</div>

							{detail.status === "exception" && detail.exceptionReason ? (
								<div className="rounded-md border bg-rose-50 p-3 text-xs text-rose-700">
									<p className="font-semibold">Exception: {detail.exceptionType}</p>
									<p>{detail.exceptionReason}</p>
								</div>
							) : null}

							{/* Lines */}
							<div>
								<h4 className="mb-1 text-xs font-semibold text-slate-600">Journal Lines</h4>
								<table className="min-w-full text-xs">
									<thead>
										<tr className="border-b text-left text-slate-500">
											<th className="py-1 pr-2">Account</th>
											<th className="py-1 pr-2 text-right">Debit</th>
											<th className="py-1 pr-2 text-right">Credit</th>
											<th className="py-1">Memo</th>
										</tr>
									</thead>
									<tbody>
										{detail.lines.map(line => (
											<tr key={line.id} className="border-b last:border-0">
												<td className="py-1 pr-2 font-mono">
													{line.accountCode ?? "—"}
													{line.accountTitle ? ` · ${line.accountTitle}` : ""}
												</td>
												<td className="py-1 pr-2 text-right font-mono">
													{formatCurrency(line.debit)}
												</td>
												<td className="py-1 pr-2 text-right font-mono">
													{formatCurrency(line.credit)}
												</td>
												<td className="py-1 text-slate-500">{line.memo ?? "—"}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>

							{/* Audit trail */}
							<div>
								<h4 className="mb-1 text-xs font-semibold text-slate-600">Audit Trail</h4>
								<ul className="space-y-1 text-xs text-slate-600">
									{detail.auditTrail.map(event => (
										<li key={event.id} className="flex gap-2">
											<span className="font-medium">{event.action}</span>
											<span className="text-slate-500">{event.detail ?? ""}</span>
											{event.actorName ? (
												<span className="text-slate-400">— {event.actorName}</span>
											) : null}
										</li>
									))}
								</ul>
							</div>

							{/* Actions */}
							<div className="flex flex-wrap items-center gap-2 border-t pt-3">
								{detail.status === "queued" && (
									<Button
										size="sm"
										variant="outline"
										onClick={() => handleReview(detail.id)}
										disabled={reviewMutation.isPending}
									>
										Mark Reviewed
									</Button>
								)}
								{(detail.status === "queued" || detail.status === "reviewed") && (
									<Button
										size="sm"
										onClick={() => handlePost(detail.id)}
										disabled={postMutation.isPending}
									>
										Post to Journal
									</Button>
								)}
								{detail.status === "posted" && (
									<Button
										size="sm"
										variant="outline"
										onClick={() => handleClose(detail.id)}
										disabled={reviewMutation.isPending}
									>
										Close Batch
									</Button>
								)}
								{detail.status === "exception" && (
									<div className="w-full space-y-2">
										<Textarea
											value={retryReason}
											onChange={e => setRetryReason(e.target.value)}
											rows={2}
											placeholder="Reason for retry (required)…"
										/>
										<Button
											size="sm"
											onClick={() => handleRetry(detail.id)}
											disabled={retryMutation.isPending}
										>
											Retry Batch
										</Button>
									</div>
								)}
							</div>
						</div>
					) : (
						<p className="text-muted-foreground text-sm">Loading…</p>
					)}
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
