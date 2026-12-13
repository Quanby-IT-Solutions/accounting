"use client"

import { useId, useState } from "react"
import Link from "next/link"
import { Download01Icon, SearchIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
import { Button, buttonVariants } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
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
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import {
	useBirEisHealthQuery,
	useBirEisReportQuery,
	useExportBirEisReportMutation,
	type BirEisReportFilter,
	type BirEisSubmission,
} from "@/features/bir-eis/api/use-bir-eis"
import { TableSkeletonRows } from "@/app/(site)/(workspace)/accounting/components/table-skeleton-rows"

import { birEisStatusLabels, BirEisSubmissionStatus, birEisTimestamp } from "./bir-eis-status-panel"

const reportHeadings = ["Invoice Number", "Status", "Queued", "Attempts", "Outcome Code", "Actions"]

export function BirEisSalesReport({
	onViewInvoice,
	embedded = false,
}: {
	onViewInvoice?: (id: number) => void
	embedded?: boolean
}) {
	const filterId = useId()
	const [open, setOpen] = useState(false)
	const [filters, setFilters] = useState<BirEisReportFilter>({})
	const [statusFilter, setStatusFilter] = useState<BirEisSubmission["status"] | "all">("all")
	const [cursors, setCursors] = useState<Array<string | undefined>>([undefined])
	const [selected, setSelected] = useState<BirEisSubmission | null>(null)
	const health = useBirEisHealthQuery(open || embedded)
	const report = useBirEisReportQuery({ ...filters, cursor: cursors.at(-1) }, open || embedded)
	const exportReport = useExportBirEisReportMutation()
	const nextCursor = report.data?.nextCursor

	function applyFilters(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		const documentNo = String(data.get("documentNo") ?? "").trim()
		const period = String(data.get("period") ?? "")
		setFilters({
			documentNo: documentNo || undefined,
			period: period || undefined,
			status: statusFilter === "all" ? undefined : statusFilter,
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

	const reportContent = selected ? (
		<section className="bg-background space-y-4 rounded-lg border p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => {
						setStatusFilter(filters.status ?? "all")
						setSelected(null)
					}}
				>
					Back to submissions
				</Button>
				{onViewInvoice ? (
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => {
							setOpen(false)
							setSelected(null)
							onViewInvoice(selected.invoiceId)
						}}
					>
						View invoice
					</Button>
				) : (
					<Link
						className={buttonVariants({ variant: "outline", size: "sm" })}
						href={`/accounting/sales-invoice?search=${encodeURIComponent(selected.documentNo)}`}
					>
						View invoice
					</Link>
				)}
			</div>
			<BirEisSubmissionStatus submission={selected} />
		</section>
	) : (
		<section className="bg-background min-w-0 space-y-4 rounded-lg border p-4">
			<Alert
				variant={health.isError ? "destructive" : "default"}
				role={health.isError ? "alert" : "status"}
			>
				<AlertTitle>
					{health.isError
						? "Certification setup could not be checked."
						: health.data?.ready
							? "Certification transmission is ready."
							: health.isLoading
								? "Checking certification setup…"
								: "Certification setup is required."}
				</AlertTitle>
				<AlertDescription className="flex flex-wrap gap-x-4 gap-y-1">
					<Link href="/accounting/company-profile">BIR registration</Link>
					<Link href="/settings/branches">Branch registration</Link>
					<a href="https://eis-cert.bir.gov.ph/" target="_blank" rel="noreferrer">
						BIR certification portal
					</a>
				</AlertDescription>
			</Alert>
			<form className="space-y-3" onSubmit={applyFilters}>
				<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,180px)_minmax(0,240px)]">
					<div className="min-w-0 space-y-1.5">
						<Label htmlFor={`${filterId}-invoice`} className="text-muted-foreground text-xs">
							Invoice number
						</Label>
						<div className="relative">
							<HugeiconsIcon
								icon={SearchIcon}
								aria-hidden="true"
								className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
							/>
							<Input
								id={`${filterId}-invoice`}
								name="documentNo"
								className="h-9 pl-8"
								maxLength={128}
								defaultValue={filters.documentNo}
								placeholder="Search by invoice number"
							/>
						</div>
					</div>
					<div className="min-w-0 space-y-1.5">
						<Label htmlFor={`${filterId}-period`} className="text-muted-foreground text-xs">
							Queue month (PHT)
						</Label>
						<Input
							id={`${filterId}-period`}
							name="period"
							type="month"
							className="h-9"
							defaultValue={filters.period}
							min="1000-01"
							max="9999-12"
						/>
					</div>
					<div className="min-w-0 space-y-1.5">
						<Label htmlFor={`${filterId}-status`} className="text-muted-foreground text-xs">
							Submission status
						</Label>
						<Select value={statusFilter} onValueChange={value => setStatusFilter(value ?? "all")}>
							<SelectTrigger id={`${filterId}-status`} className="h-9 w-full">
								<SelectValue>
									{statusFilter === "all" ? "All statuses" : birEisStatusLabels[statusFilter]}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">All statuses</SelectItem>
								{Object.entries(birEisStatusLabels).map(([status, label]) => (
									<SelectItem key={status} value={status}>
										{label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				</div>
				<div className="flex flex-wrap justify-end gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => void download()}
						disabled={
							exportReport.isPending ||
							report.isFetching ||
							report.isError ||
							!report.data?.submissions.length
						}
					>
						<HugeiconsIcon icon={Download01Icon} aria-hidden="true" />
						{exportReport.isPending ? "Exporting…" : "Export results"}
					</Button>
					<Button type="submit" size="sm">
						Apply filters
					</Button>
				</div>
			</form>
			{report.isError ? (
				<Alert
					variant="destructive"
					className="flex flex-wrap items-center justify-between gap-2 p-3"
				>
					<AlertTitle>Certification submissions could not be loaded.</AlertTitle>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => void report.refetch()}
						disabled={report.isFetching}
					>
						Retry report
					</Button>
				</Alert>
			) : null}
			<Table
				appearance="source-document"
				sizing="natural"
				stackOnSmallScreens
				aria-label="Certification submissions"
				aria-busy={report.isFetching}
			>
				<TableHeader>
					<TableRow>
						{reportHeadings.map(heading => (
							<TableHead
								key={heading}
								scope="col"
								className={
									heading === "Actions" || heading === "Attempts" ? "px-3 text-right" : "px-3"
								}
							>
								{heading}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{report.isLoading ? (
						<TableSkeletonRows columnCount={reportHeadings.length} rowCount={5} />
					) : null}
					{report.data?.submissions.map(submission => (
						<TableRow key={submission.id}>
							<TableCell data-label="Invoice number" className="font-medium">{submission.documentNo}</TableCell>
							<TableCell data-label="Status">
								<Badge variant={submission.status === "accepted" ? "secondary" : "outline"}>
									{birEisStatusLabels[submission.status]}
								</Badge>
							</TableCell>
							<TableCell data-label="Queued">{birEisTimestamp(submission.createdAt)}</TableCell>
							<TableCell data-label="Attempts" className="text-right tabular-nums">
								{submission.attemptCount}
							</TableCell>
							<TableCell data-label="Outcome code">{submission.lastError ?? "—"}</TableCell>
							<TableCell data-label="Actions" className="text-right">
								<RowActionsMenu label={`Actions for ${submission.documentNo}`}>
									<Button
										aria-label={`Review submission for ${submission.documentNo}`}
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => setSelected(submission)}
									>
										Review
									</Button>
								</RowActionsMenu>
							</TableCell>
						</TableRow>
					))}
					{!report.isError && report.data?.submissions.length === 0 ? (
						<TableRow>
							<TableCell
								colSpan={reportHeadings.length}
								className="text-muted-foreground px-3 py-6 text-center"
							>
								No submissions match the selected filters.
							</TableCell>
						</TableRow>
					) : null}
				</TableBody>
			</Table>
			<div
				className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs"
				aria-label="Report pagination"
			>
				<span className="text-muted-foreground">Page {cursors.length}</span>
				<div className="flex flex-wrap gap-2.5">
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={cursors.length === 1 || report.isFetching}
						onClick={() => setCursors(current => current.slice(0, -1))}
					>
						Previous
					</Button>
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={!nextCursor || report.isFetching || report.isError}
						onClick={() => {
							if (nextCursor) setCursors(current => [...current, nextCursor])
						}}
					>
						Next
					</Button>
				</div>
			</div>
		</section>
	)

	if (embedded) return reportContent
	return (
		<Dialog
			open={open}
			onOpenChange={value => {
				setOpen(value)
				if (!value) {
					setSelected(null)
					setStatusFilter(filters.status ?? "all")
				}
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
				{reportContent}
			</DialogContent>
		</Dialog>
	)
}
