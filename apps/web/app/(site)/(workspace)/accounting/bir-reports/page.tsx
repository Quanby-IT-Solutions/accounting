"use client"

import { useMemo, useState } from "react"
import { Download01Icon, File01Icon, Invoice01Icon, ViewIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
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
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import {
	useBirReportQuery,
	useBirReportsQuery,
	useExportBirReportMutation,
	useFinalizeBirReportMutation,
	useGenerateBirReportMutation,
	useReviewBirReportMutation,
	useSetBirReportStatusMutation,
} from "@/features/bir-compliance/api/use-bir-compliance"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "bir-reports")!

function quarterRange() {
	const now = new Date()
	const quarter = Math.floor(now.getMonth() / 3)
	const start = new Date(Date.UTC(now.getFullYear(), quarter * 3, 1)).toISOString().slice(0, 10)
	const end = new Date(Date.UTC(now.getFullYear(), quarter * 3 + 3, 0)).toISOString().slice(0, 10)
	return { start, end }
}

function money(value: unknown) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
		Number(value ?? 0)
	)
}

export default function BirReportsPage() {
	const range = quarterRange()
	const [reportType, setReportType] = useState<"2550Q" | "2551Q" | "0605">("2550Q")
	const [periodStart, setPeriodStart] = useState(range.start)
	const [periodEnd, setPeriodEnd] = useState(range.end)
	const [liabilityAmount, setLiabilityAmount] = useState("")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [error, setError] = useState<string | null>(null)
	const reportsQuery = useBirReportsQuery()
	const detailQuery = useBirReportQuery(selectedId)
	const generate = useGenerateBirReportMutation()
	const review = useReviewBirReportMutation()
	const finalize = useFinalizeBirReportMutation()
	const exportReport = useExportBirReportMutation()
	const setStatus = useSetBirReportStatusMutation()
	const reports = reportsQuery.data ?? []
	const metrics = useMemo(
		() => ({
			total: reports.length,
			generated: reports.filter(row => row.status === "generated").length,
			submitted: reports.filter(row => row.status === "submitted").length,
			sourceCount: reports.reduce((sum, row) => sum + Number(row.summary.sourceCount ?? 0), 0),
		}),
		[reports]
	)

	async function generateRun() {
		setError(null)
		try {
			const result = await generate.mutateAsync({
				reportType,
				periodStart,
				periodEnd,
				liabilityAmount: reportType === "0605" ? liabilityAmount : undefined,
			})
			setSelectedId(result.id)
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to generate the BIR report.")
		}
	}

	async function downloadReport(id: number) {
		setError(null)
		try {
			const result = await exportReport.mutateAsync({ id, format: "csv" })
			const url = URL.createObjectURL(new Blob([result.content], { type: result.mimeType }))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = result.fileName
			anchor.click()
			URL.revokeObjectURL(url)
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to export the BIR report.")
		}
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="Generate persisted BIR report runs exclusively from posted official books and approved accounting data."
			headerChildren={<Badge>Posted data only</Badge>}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Report Runs"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Generated"
						value={metrics.generated}
						icon={<HugeiconsIcon icon={Invoice01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={metrics.submitted}
						icon={<HugeiconsIcon icon={Invoice01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Source Records"
						value={metrics.sourceCount}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
				</div>
				<div className="bg-background grid gap-3 rounded-lg border p-4 md:grid-cols-5">
					<div>
						<Label>Report</Label>
						<Select
							value={reportType}
							onValueChange={value => value && setReportType(value as typeof reportType)}
						>
							<SelectTrigger className="mt-1.5 w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="2550Q">2550Q · Quarterly VAT</SelectItem>
								<SelectItem value="2551Q">2551Q · Percentage Tax</SelectItem>
								<SelectItem value="0605">0605 · Payment</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<div>
						<Label>Period Start</Label>
						<Input
							type="date"
							className="mt-1.5"
							value={periodStart}
							onChange={event => setPeriodStart(event.target.value)}
						/>
					</div>
					<div>
						<Label>Period End</Label>
						<Input
							type="date"
							className="mt-1.5"
							value={periodEnd}
							onChange={event => setPeriodEnd(event.target.value)}
						/>
					</div>
					<div>
						<Label>{reportType === "0605" ? "Final Liability" : "Source"}</Label>
						<Input
							className="mt-1.5"
							value={reportType === "0605" ? liabilityAmount : "Posted official books"}
							onChange={event => setLiabilityAmount(event.target.value)}
							disabled={reportType !== "0605"}
						/>
					</div>
					<div className="flex items-end">
						<Button className="w-full" onClick={generateRun} disabled={generate.isPending}>
							Generate Report
						</Button>
					</div>
					{error ? <p className="text-destructive text-sm md:col-span-5">{error}</p> : null}
				</div>
				<div className="bg-background overflow-x-auto rounded-lg border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Report</TableHead>
								<TableHead>Period</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Sources</TableHead>
								<TableHead>Computed Liability</TableHead>
								<TableHead className="text-right">Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{reports.map(row => (
								<TableRow key={row.id}>
									<TableCell className="font-medium">
										BIR {row.reportType} #{row.id}
									</TableCell>
									<TableCell>
										{row.periodStart} — {row.periodEnd}
									</TableCell>
									<TableCell>
										<Badge variant="outline">{row.status}</Badge>
									</TableCell>
									<TableCell>{String(row.summary.sourceCount ?? 0)}</TableCell>
									<TableCell>
										{money(
											row.summary.vatPayable ??
												row.summary.percentageTaxDue ??
												row.summary.liabilityAmount
										)}
									</TableCell>
									<TableCell>
										<div className="flex justify-end gap-2">
											<Button
												variant="ghost"
												size="icon"
												aria-label={`View BIR ${row.reportType} report`}
												onClick={() => setSelectedId(row.id)}
											>
												<HugeiconsIcon icon={ViewIcon} className="size-4" />
											</Button>
											<Button
												variant="ghost"
												size="icon"
												aria-label={`Export BIR ${row.reportType} report`}
												onClick={() => void downloadReport(row.id)}
											>
												<HugeiconsIcon icon={Download01Icon} className="size-4" />
											</Button>
											{row.status === "generated" ? (
												<Button
													size="sm"
													variant="outline"
													onClick={() => review.mutate({ id: row.id })}
												>
													Review
												</Button>
											) : null}
											{row.status === "reviewed" ? (
												<Button
													size="sm"
													variant="outline"
													onClick={() => finalize.mutate({ id: row.id })}
												>
													Finalize
												</Button>
											) : null}
											{row.status === "finalized" ? (
												<Button
													size="sm"
													variant="outline"
													onClick={() => setStatus.mutate({ id: row.id, status: "submitted" })}
												>
													Mark Submitted
												</Button>
											) : null}
										</div>
									</TableCell>
								</TableRow>
							))}
							{reports.length === 0 ? (
								<TableRow>
									<TableCell colSpan={6} className="text-muted-foreground h-32 text-center">
										No persisted BIR report runs yet.
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
				</div>
				{detailQuery.data ? (
					<div className="bg-background rounded-lg border p-4">
						<h3 className="font-semibold">Source trace · BIR {detailQuery.data.reportType}</h3>
						<p className="text-muted-foreground mt-1 text-sm">
							Hash: {detailQuery.data.sourceHash}
						</p>
						<div className="mt-3 grid gap-2 md:grid-cols-3">
							{Object.entries(detailQuery.data.summary).map(([key, value]) => (
								<div key={key} className="rounded border p-3">
									<div className="text-muted-foreground text-xs">{key}</div>
									<div className="font-medium">{String(value ?? "—")}</div>
								</div>
							))}
						</div>
						<p className="mt-3 text-sm">
							{detailQuery.data.lines.length} immutable line snapshots are attached to this report.
						</p>
					</div>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
