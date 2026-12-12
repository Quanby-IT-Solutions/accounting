"use client"

import { useState } from "react"
import Link from "next/link"
import { toast } from "sonner"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import {
	useBirEisHealthQuery,
	useBirEisReportQuery,
	useExportBirEisReportMutation,
	type BirEisReportFilter,
	type BirEisSubmission,
} from "@/features/bir-eis/api/use-bir-eis"

import { birEisStatusLabels, BirEisSubmissionStatus, birEisTimestamp } from "./bir-eis-status-panel"

export function BirEisSalesReport({ onViewInvoice }: { onViewInvoice: (id: number) => void }) {
	const [open, setOpen] = useState(false)
	const [filters, setFilters] = useState<BirEisReportFilter>({})
	const [cursors, setCursors] = useState<Array<string | undefined>>([undefined])
	const [selected, setSelected] = useState<BirEisSubmission | null>(null)
	const health = useBirEisHealthQuery(open)
	const report = useBirEisReportQuery({ ...filters, cursor: cursors.at(-1) }, open)
	const exportReport = useExportBirEisReportMutation()
	const nextCursor = report.data?.nextCursor

	function applyFilters(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		const documentNo = String(data.get("documentNo") ?? "").trim()
		const period = String(data.get("period") ?? "")
		const status = String(data.get("status") ?? "")
		setFilters({
			documentNo: documentNo || undefined,
			period: period || undefined,
			status: status ? (status as BirEisSubmission["status"]) : undefined,
		})
		setCursors([undefined])
	}

	async function download() {
		try {
			const file = await exportReport.mutateAsync(filters)
			downloadCsv(file.filename, file.csv)
			toast.success(`Exported ${file.rowCount} certification submissions.`)
		} catch (error) {
			toast.error(getApiErrorMessage(error, "The certification report could not be exported."))
		}
	}

	return (
		<Dialog
			open={open}
			onOpenChange={value => {
				setOpen(value)
				if (!value) setSelected(null)
			}}
		>
			<DialogTrigger render={<Button type="button" size="sm" variant="outline" />}>
				Electronic Sales Report
			</DialogTrigger>
			<DialogContent className="sm:max-w-5xl">
				<DialogHeader>
					<DialogTitle>Electronic Sales Report</DialogTitle>
					<DialogDescription>
						Track certification submissions and BIR processing results for this company.
					</DialogDescription>
				</DialogHeader>
				{selected ? (
					<div className="space-y-3">
						<div className="flex flex-wrap gap-2">
							<Button type="button" variant="outline" onClick={() => setSelected(null)}>
								Back to submissions
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={() => {
									setOpen(false)
									setSelected(null)
									onViewInvoice(selected.invoiceId)
								}}
							>
								View invoice
							</Button>
						</div>
						<BirEisSubmissionStatus submission={selected} />
					</div>
				) : (
					<div className="space-y-4">
						<div className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
							<p className="text-sm" aria-live="polite">
								{health.isError
									? "Certification setup could not be checked."
									: health.data?.ready
										? "Certification transmission is ready."
										: health.isLoading
											? "Checking certification setup…"
											: "Certification setup is required."}
							</p>
							<div className="flex flex-wrap gap-3">
								<Link className="underline underline-offset-4" href="/accounting/company-profile">
									BIR registration
								</Link>
								<Link className="underline underline-offset-4" href="/settings/branches">
									Branch registration
								</Link>
								<a
									className="underline underline-offset-4"
									href="https://eis-cert.bir.gov.ph/"
									target="_blank"
									rel="noreferrer"
								>
									BIR certification portal
								</a>
							</div>
						</div>
						<form className="flex flex-wrap items-end gap-3" onSubmit={applyFilters}>
							<label className="space-y-1">
								<span>Invoice number</span>
								<Input name="documentNo" maxLength={128} defaultValue={filters.documentNo} />
							</label>
							<label className="space-y-1">
								<span>Queue month (PHT)</span>
								<Input
									name="period"
									type="month"
									defaultValue={filters.period}
									min="1000-01"
									max="9999-12"
								/>
							</label>
							<label className="space-y-1">
								<span>Submission status</span>
								<select
									name="status"
									defaultValue={filters.status ?? ""}
									className="bg-background block h-8 rounded-lg border px-2"
								>
									<option value="">All statuses</option>
									{Object.entries(birEisStatusLabels).map(([status, label]) => (
										<option key={status} value={status}>
											{label}
										</option>
									))}
								</select>
							</label>
							<Button type="submit">Apply filters</Button>
							<Button
								type="button"
								variant="outline"
								onClick={() => void download()}
								disabled={
									exportReport.isPending ||
									report.isLoading ||
									report.isError ||
									!report.data?.submissions.length
								}
							>
								{exportReport.isPending ? "Exporting…" : "Export results"}
							</Button>
						</form>
						{report.isError ? (
							<div className="text-destructive flex flex-wrap items-center gap-3" role="alert">
								<p>Certification submissions could not be loaded.</p>
								<Button type="button" variant="outline" onClick={() => void report.refetch()}>
									Retry report
								</Button>
							</div>
						) : null}
						{report.isLoading ? <p role="status">Loading submissions…</p> : null}
						{!report.isError && report.data?.submissions.length === 0 ? (
							<p className="text-muted-foreground">No submissions match the selected filters.</p>
						) : null}
						{report.data?.submissions.length ? (
							<RecordTableViewport>
								<table className="w-full min-w-[650px] text-left">
									<thead className="bg-muted/60">
										<tr>
											{[
												"Invoice number",
												"Status",
												"Queued",
												"Attempts",
												"Outcome code",
												"Actions",
											].map(heading => (
												<th key={heading} scope="col" className="px-3 py-2">
													{heading}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{report.data.submissions.map(submission => (
											<tr key={submission.id} className="border-b">
												<th scope="row" className="px-3 py-2 font-medium">
													{submission.documentNo}
												</th>
												<td className="px-3 py-2">
													<Badge variant="outline">{birEisStatusLabels[submission.status]}</Badge>
												</td>
												<td className="px-3 py-2">{birEisTimestamp(submission.createdAt)}</td>
												<td className="px-3 py-2">{submission.attemptCount}</td>
												<td className="px-3 py-2">{submission.lastError ?? "—"}</td>
												<td className="px-3 py-2">
													<Button
														aria-label={`Review submission for ${submission.documentNo}`}
														type="button"
														variant="outline"
														size="sm"
														onClick={() => setSelected(submission)}
													>
														Review
													</Button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</RecordTableViewport>
						) : null}
						<div className="flex items-center justify-end gap-2" aria-label="Report pagination">
							<Button
								type="button"
								variant="outline"
								disabled={cursors.length === 1}
								onClick={() => setCursors(current => current.slice(0, -1))}
							>
								Previous
							</Button>
							<span className="text-muted-foreground">Page {cursors.length}</span>
							<Button
								type="button"
								variant="outline"
								disabled={!nextCursor || report.isError}
								onClick={() => {
									if (nextCursor) setCursors(current => [...current, nextCursor])
								}}
							>
								Next
							</Button>
						</div>
					</div>
				)}
			</DialogContent>
		</Dialog>
	)
}
