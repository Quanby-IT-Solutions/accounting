"use client"

import { useEffect, useMemo, useState } from "react"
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
	useRecordBirReportOutputMutation,
	useReviewBirReportMutation,
	useSetBirReportStatusMutation,
} from "@/features/bir-compliance/api/use-bir-compliance"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "bir-reports")!
type AutomatedReportType = "2550Q" | "2551Q"
type TaxRegime = "loading" | "unconfigured" | "vat" | "non_vat"
const statutoryReports = [
	{
		value: "bir_sales_summary",
		label: "BIR Sales Summary Report",
		note: "Posted Sales Book records",
	},
	{
		value: "senior_citizen_sales",
		label: "Senior Citizen Sales Report",
		note: "Approved SC benefits",
	},
	{ value: "pwd_sales", label: "PWD Sales Report", note: "Approved PWD benefits" },
	{
		value: "national_athlete_coach_sales",
		label: "National Athletes and Coaches Sales Report",
		note: "Verified athlete/coach benefits",
	},
	{
		value: "solo_parent_sales",
		label: "Solo Parent Sales Report",
		note: "Verified solo parent benefits",
	},
	{
		value: "void_transactions",
		label: "Void Transactions Report",
		note: "Posted void adjustments",
	},
	{ value: "refund_transactions", label: "Refund Transactions Report", note: "Posted refunds" },
	{
		value: "sales_returns",
		label: "Sales Return Report",
		note: "Posted return/credit adjustments",
	},
	{
		value: "discount_summary",
		label: "Discount Summary Report",
		note: "All approved statutory benefits",
	},
	{
		value: "vat_output_sales_summary",
		label: "VAT Output Sales Summary",
		note: "Posted vatable sales",
	},
] as const
type StatutoryReportType = (typeof statutoryReports)[number]["value"]
const statutoryTypeSet = new Set<string>(statutoryReports.map(report => report.value))

function reportLabel(type: string) {
	return statutoryReports.find(report => report.value === type)?.label ?? `BIR ${type}`
}

function escapeHtml(value: unknown) {
	return String(value ?? "—")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
}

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

function reportTypeForRegime(regime: TaxRegime): AutomatedReportType | null {
	if (regime === "vat") return "2550Q"
	if (regime === "non_vat") return "2551Q"
	return null
}

function normalizeTaxRegime(value: unknown): TaxRegime {
	const normalized = String(value ?? "")
		.trim()
		.toLowerCase()
		.replace(/[-\s]+/g, "_")
	if (normalized === "vat" || normalized === "vat_registered") return "vat"
	if (normalized === "non_vat" || normalized === "nonvat") return "non_vat"
	return "unconfigured"
}

export default function BirReportsPage() {
	const range = quarterRange()
	const [taxRegime, setTaxRegime] = useState<TaxRegime>("loading")
	const [reportType, setReportType] = useState<AutomatedReportType>("2550Q")
	const [periodStart, setPeriodStart] = useState(range.start)
	const [periodEnd, setPeriodEnd] = useState(range.end)
	const [statutoryType, setStatutoryType] = useState<StatutoryReportType>("bir_sales_summary")
	const [statutoryPeriodStart, setStatutoryPeriodStart] = useState(range.start)
	const [statutoryPeriodEnd, setStatutoryPeriodEnd] = useState(range.end)
	const [branchFilter, setBranchFilter] = useState("")
	const [terminalFilter, setTerminalFilter] = useState("")
	const [taxTreatment, setTaxTreatment] = useState("all")
	const [salesStatus, setSalesStatus] = useState("all")
	const [beneficiaryCategory, setBeneficiaryCategory] = useState("all")
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [error, setError] = useState<string | null>(null)
	const reportsQuery = useBirReportsQuery()
	const detailQuery = useBirReportQuery(selectedId)
	const generate = useGenerateBirReportMutation()
	const review = useReviewBirReportMutation()
	const finalize = useFinalizeBirReportMutation()
	const exportReport = useExportBirReportMutation()
	const recordOutput = useRecordBirReportOutputMutation()
	const setStatus = useSetBirReportStatusMutation()
	const reports = (reportsQuery.data ?? []).filter(row =>
		["2550Q", "2551Q", "0605"].includes(row.reportType)
	)
	const statutoryRuns = (reportsQuery.data ?? []).filter(row =>
		statutoryTypeSet.has(row.reportType)
	)
	const configuredReportType = reportTypeForRegime(taxRegime)

	useEffect(() => {
		let active = true
		void fetch("/api/setup/module-records?module=company-profile", { cache: "no-store" })
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load Company Profile.")
				return (await response.json()) as { records?: Array<{ businessTaxRegime?: unknown }> }
			})
			.then(payload => {
				if (!active) return
				const regime = normalizeTaxRegime(payload.records?.[0]?.businessTaxRegime)
				setTaxRegime(regime)
				const availableType = reportTypeForRegime(regime)
				if (availableType) setReportType(availableType)
			})
			.catch(cause => {
				if (active) {
					setTaxRegime("unconfigured")
					setError(cause instanceof Error ? cause.message : "Unable to load Company Profile.")
				}
			})
		return () => {
			active = false
		}
	}, [])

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
		if (!configuredReportType) {
			setError("Set Business Tax Registration in Company Profile before generating a BIR return.")
			return
		}
		try {
			const result = await generate.mutateAsync({ reportType, periodStart, periodEnd })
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

	async function generateStatutoryReport() {
		setError(null)
		try {
			const result = await generate.mutateAsync({
				reportType: statutoryType,
				periodStart: statutoryPeriodStart,
				periodEnd: statutoryPeriodEnd,
				branchId: branchFilter ? Number(branchFilter) : undefined,
				terminalId: terminalFilter ? Number(terminalFilter) : undefined,
				taxTreatment:
					taxTreatment === "all"
						? undefined
						: (taxTreatment as "vatable" | "tax_exempt" | "zero_rated"),
				salesStatus:
					salesStatus === "all"
						? undefined
						: (salesStatus as "posted" | "paid" | "partially_paid" | "voided" | "refunded"),
				beneficiaryCategory:
					beneficiaryCategory === "all"
						? undefined
						: (beneficiaryCategory as
								| "senior_citizen"
								| "pwd"
								| "national_athlete_coach"
								| "solo_parent"),
			})
			setSelectedId(result.id)
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Unable to generate the statutory sales report."
			)
		}
	}

	function printSelectedReport(kind: "print" | "pdf") {
		const report = detailQuery.data
		if (!report) return
		const popup = window.open("", "_blank", "noopener,noreferrer")
		if (!popup) {
			setError("Allow pop-ups to print or save the report as PDF.")
			return
		}
		const generatedOn = new Date().toLocaleString("en-PH")
		const summary = Object.entries(report.summary)
			.map(([key, value]) => `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`)
			.join("")
		const lines = report.lines
			.map(
				line =>
					`<tr><td>${line.lineNo}</td><td>${escapeHtml(line.category)}</td><td>${escapeHtml(
						line.amount
					)}</td><td>${escapeHtml(
						line.snapshot.adjustmentDocumentNo ??
							line.snapshot.receiptNo ??
							line.snapshot.invoiceNo ??
							line.snapshot.referenceNo
					)}</td><td>${escapeHtml(
						line.snapshot.originalDocumentNo ??
							line.snapshot.beneficiaryName ??
							line.snapshot.partyName
					)}</td></tr>`
			)
			.join("")
		popup.document.write(
			`<!doctype html><html><head><title>${escapeHtml(reportLabel(report.reportType))}</title><style>@page{size:A4;margin:16mm}body{font:12px Arial;color:#13233d}h1{font-size:20px;margin:0}p{color:#52637a}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left;vertical-align:top}th{background:#eaf1fb}.meta{display:flex;justify-content:space-between;border-bottom:2px solid #1e4d8f;padding-bottom:10px}.hash{font-family:monospace;font-size:9px;word-break:break-all}</style></head><body><div class="meta"><div><h1>${escapeHtml(reportLabel(report.reportType))}</h1><p>Persisted BIR report run #${report.id} · ${escapeHtml(report.periodStart)} to ${escapeHtml(report.periodEnd)}</p></div><div>Generated on<br><strong>${escapeHtml(generatedOn)}</strong></div></div><h2>Report summary</h2><table>${summary}</table><h2>Source-record appendix</h2><table><thead><tr><th>#</th><th>Category</th><th>Amount</th><th>Receipt / adjustment</th><th>Original / beneficiary</th></tr></thead><tbody>${lines || '<tr><td colspan="5">No eligible posted source records.</td></tr>'}</tbody></table><p class="hash">Immutable source snapshot hash: ${escapeHtml(report.sourceHash)}</p></body></html>`
		)
		popup.document.close()
		void recordOutput
			.mutateAsync({ id: report.id, kind })
			.catch(cause =>
				setError(
					cause instanceof Error ? cause.message : "Unable to record report output evidence."
				)
			)
		popup.focus()
		popup.print()
	}

	function createPaymentForm(reportId: number) {
		window.location.assign(`/accounting/bir-forms/0605?reportRunId=${reportId}`)
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="Generate reviewable tax returns and retain printable, source-backed statutory POS sales reports."
			headerChildren={<Badge>Persisted compliance records</Badge>}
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

				{taxRegime === "unconfigured" ? (
					<div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
						<strong>Business tax registration is not configured.</strong> Set the company to VAT
						registered or Non-VAT in{" "}
						<a className="underline underline-offset-2" href="/accounting/company-profile">
							Company Profile
						</a>{" "}
						before generating a return.
					</div>
				) : null}

				<div className="bg-background grid gap-3 rounded-lg border p-4 md:grid-cols-4">
					<div>
						<Label>Automated return</Label>
						<Select
							value={reportType}
							onValueChange={value => value && setReportType(value as AutomatedReportType)}
							disabled={!configuredReportType}
						>
							<SelectTrigger className="mt-1.5 w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{taxRegime === "vat" ? (
									<SelectItem value="2550Q">2550Q · Quarterly VAT</SelectItem>
								) : null}
								{taxRegime === "non_vat" ? (
									<SelectItem value="2551Q">2551Q · Percentage Tax</SelectItem>
								) : null}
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
							disabled={!configuredReportType}
						/>
					</div>
					<div>
						<Label>Period End</Label>
						<Input
							type="date"
							className="mt-1.5"
							value={periodEnd}
							onChange={event => setPeriodEnd(event.target.value)}
							disabled={!configuredReportType}
						/>
					</div>
					<div className="flex items-end">
						<Button
							className="w-full"
							onClick={generateRun}
							disabled={!configuredReportType || generate.isPending}
						>
							Generate Return
						</Button>
					</div>
					{error ? <p className="text-destructive text-sm md:col-span-4">{error}</p> : null}
				</div>

				<div className="bg-background overflow-x-auto rounded-lg border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Return</TableHead>
								<TableHead>Period</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Sources</TableHead>
								<TableHead>Computed Liability</TableHead>
								<TableHead className="text-right">Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{reports.map(row => {
								const canCreatePayment =
									(row.reportType === "2550Q" || row.reportType === "2551Q") &&
									(row.status === "finalized" || row.status === "submitted")
								return (
									<TableRow key={row.id}>
										<TableCell className="font-medium">
											BIR {row.reportType} #{row.id}
											{row.reportType === "0605" ? (
												<span className="text-muted-foreground ml-2 text-xs">
													historic read-only
												</span>
											) : null}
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
												{row.status === "generated" && row.reportType !== "0605" ? (
													<Button
														size="sm"
														variant="outline"
														onClick={() => review.mutate({ id: row.id })}
													>
														Review
													</Button>
												) : null}
												{row.status === "reviewed" && row.reportType !== "0605" ? (
													<Button
														size="sm"
														variant="outline"
														onClick={() => finalize.mutate({ id: row.id })}
													>
														Finalize
													</Button>
												) : null}
												{row.status === "finalized" && row.reportType !== "0605" ? (
													<Button
														size="sm"
														variant="outline"
														onClick={() => setStatus.mutate({ id: row.id, status: "submitted" })}
													>
														Mark Submitted
													</Button>
												) : null}
												{canCreatePayment ? (
													<Button size="sm" onClick={() => createPaymentForm(row.id)}>
														Create payment form
													</Button>
												) : null}
											</div>
										</TableCell>
									</TableRow>
								)
							})}
							{reports.length === 0 ? (
								<TableRow>
									<TableCell colSpan={6} className="text-muted-foreground h-32 text-center">
										No persisted BIR return runs yet.
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
				</div>

				<section className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60 shadow-sm">
					<div className="flex flex-col gap-2 border-b border-slate-200 bg-[linear-gradient(115deg,#102c57,#1d4f91)] px-5 py-4 text-white md:flex-row md:items-end md:justify-between">
						<div>
							<p className="text-xs font-semibold tracking-[0.16em] text-blue-100 uppercase">
								BIR compliance catalogue
							</p>
							<h2 className="mt-1 text-lg font-semibold">Source-backed statutory sales reports</h2>
							<p className="mt-1 text-sm text-blue-100">
								Each run keeps its filters, totals, source snapshot, hash, and output audit trail.
							</p>
						</div>
						<Badge className="w-fit bg-white/15 text-white hover:bg-white/15">
							{statutoryRuns.length} saved runs
						</Badge>
					</div>

					<div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-5">
						<div className="xl:col-span-2">
							<Label>Report type</Label>
							<Select
								value={statutoryType}
								onValueChange={value => value && setStatutoryType(value as StatutoryReportType)}
							>
								<SelectTrigger className="mt-1.5 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{statutoryReports.map(report => (
										<SelectItem key={report.value} value={report.value}>
											{report.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className="text-muted-foreground mt-1 text-xs">
								{statutoryReports.find(report => report.value === statutoryType)?.note}
							</p>
						</div>
						<div>
							<Label>From</Label>
							<Input
								className="mt-1.5"
								type="date"
								value={statutoryPeriodStart}
								onChange={event => setStatutoryPeriodStart(event.target.value)}
							/>
						</div>
						<div>
							<Label>To</Label>
							<Input
								className="mt-1.5"
								type="date"
								value={statutoryPeriodEnd}
								onChange={event => setStatutoryPeriodEnd(event.target.value)}
							/>
						</div>
						<div className="flex items-end">
							<Button
								className="w-full"
								onClick={generateStatutoryReport}
								disabled={generate.isPending}
							>
								Generate saved report
							</Button>
						</div>
					</div>

					<div className="grid gap-3 border-t bg-white p-4 md:grid-cols-3 xl:grid-cols-6">
						<div>
							<Label>Branch ID</Label>
							<Input
								className="mt-1.5"
								inputMode="numeric"
								value={branchFilter}
								onChange={event => setBranchFilter(event.target.value.replace(/\D/g, ""))}
								placeholder="All branches"
							/>
						</div>
						<div>
							<Label>Terminal ID</Label>
							<Input
								className="mt-1.5"
								inputMode="numeric"
								value={terminalFilter}
								onChange={event => setTerminalFilter(event.target.value.replace(/\D/g, ""))}
								placeholder="All terminals"
							/>
						</div>
						<div>
							<Label>Tax treatment</Label>
							<Select value={taxTreatment} onValueChange={value => setTaxTreatment(value ?? "all")}>
								<SelectTrigger className="mt-1.5 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All treatments</SelectItem>
									<SelectItem value="vatable">VATable</SelectItem>
									<SelectItem value="tax_exempt">Tax exempt</SelectItem>
									<SelectItem value="zero_rated">Zero rated</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div>
							<Label>Sales status</Label>
							<Select value={salesStatus} onValueChange={value => setSalesStatus(value ?? "all")}>
								<SelectTrigger className="mt-1.5 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All posted statuses</SelectItem>
									<SelectItem value="posted">Posted</SelectItem>
									<SelectItem value="paid">Paid</SelectItem>
									<SelectItem value="partially_paid">Partially paid</SelectItem>
									<SelectItem value="voided">Voided</SelectItem>
									<SelectItem value="refunded">Refunded</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div className="md:col-span-2">
							<Label>Beneficiary category</Label>
							<Select
								value={beneficiaryCategory}
								onValueChange={value => setBeneficiaryCategory(value ?? "all")}
							>
								<SelectTrigger className="mt-1.5 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All beneficiaries</SelectItem>
									<SelectItem value="senior_citizen">Senior Citizen</SelectItem>
									<SelectItem value="pwd">PWD</SelectItem>
									<SelectItem value="national_athlete_coach">National Athlete / Coach</SelectItem>
									<SelectItem value="solo_parent">Solo Parent</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<p className="text-muted-foreground self-end text-xs xl:col-span-1">
							Draft and rejected source transactions are never included.
						</p>
					</div>

					<div className="overflow-x-auto bg-white p-4 pt-0">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Saved report</TableHead>
									<TableHead>Period</TableHead>
									<TableHead>Source records</TableHead>
									<TableHead>Net total</TableHead>
									<TableHead>Generated</TableHead>
									<TableHead className="text-right">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{statutoryRuns.map(run => (
									<TableRow key={run.id}>
										<TableCell>
											<div className="font-medium">{reportLabel(run.reportType)}</div>
											<div className="text-muted-foreground text-xs">
												Run #{run.id} · {run.status}
											</div>
										</TableCell>
										<TableCell>
											{run.periodStart} — {run.periodEnd}
										</TableCell>
										<TableCell>{String(run.summary.sourceCount ?? 0)}</TableCell>
										<TableCell>{money(run.summary.netTotal ?? run.summary.grossTotal)}</TableCell>
										<TableCell>{new Date(run.generatedAt).toLocaleString("en-PH")}</TableCell>
										<TableCell className="text-right">
											<Button size="sm" variant="outline" onClick={() => setSelectedId(run.id)}>
												Open / print
											</Button>
										</TableCell>
									</TableRow>
								))}
								{statutoryRuns.length === 0 ? (
									<TableRow>
										<TableCell colSpan={6} className="text-muted-foreground h-28 text-center">
											No saved statutory report runs. Choose a catalogue report and generate it from
											posted records.
										</TableCell>
									</TableRow>
								) : null}
							</TableBody>
						</Table>
					</div>
				</section>

				{detailQuery.data ? (
					<div className="bg-background rounded-lg border p-4">
						<div className="flex flex-wrap items-start justify-between gap-3">
							<div>
								<h3 className="font-semibold">
									Source trace · {reportLabel(detailQuery.data.reportType)}
								</h3>
								<p className="text-muted-foreground mt-1 text-sm">
									Hash: {detailQuery.data.sourceHash}
								</p>
							</div>
							{statutoryTypeSet.has(detailQuery.data.reportType) ? (
								<div className="flex gap-2">
									<Button size="sm" variant="outline" onClick={() => printSelectedReport("print")}>
										Print
									</Button>
									<Button size="sm" onClick={() => printSelectedReport("pdf")}>
										Export PDF
									</Button>
								</div>
							) : null}
						</div>
						<div className="mt-3 grid gap-2 md:grid-cols-3">
							{Object.entries(detailQuery.data.summary).map(([key, value]) => (
								<div key={key} className="rounded border p-3">
									<div className="text-muted-foreground text-xs">{key}</div>
									<div className="font-medium">{String(value ?? "—")}</div>
								</div>
							))}
						</div>
						<p className="mt-3 text-sm">
							{detailQuery.data.lines.length} immutable line snapshots are attached to this
							persisted report.
						</p>
					</div>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
