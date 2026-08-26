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
	useReviewBirReportMutation,
	useSetBirReportStatusMutation,
} from "@/features/bir-compliance/api/use-bir-compliance"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "bir-reports")!
type AutomatedReportType = "2550Q" | "2551Q"
type TaxRegime = "loading" | "unconfigured" | "vat" | "non_vat"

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
	const [selectedId, setSelectedId] = useState<number | null>(null)
	const [error, setError] = useState<string | null>(null)
	const reportsQuery = useBirReportsQuery()
	const detailQuery = useBirReportQuery(selectedId)
	const generate = useGenerateBirReportMutation()
	const review = useReviewBirReportMutation()
	const finalize = useFinalizeBirReportMutation()
	const exportReport = useExportBirReportMutation()
	const setStatus = useSetBirReportStatusMutation()
	const reports = (reportsQuery.data ?? []).filter(row =>
		["2550Q", "2551Q", "0605"].includes(row.reportType)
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

	function createPaymentForm(reportId: number) {
		window.location.assign(`/accounting/bir-forms/0605?reportRunId=${reportId}`)
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="Generate reviewable VAT or percentage-tax returns from posted Sales Book and Purchases Book records."
			headerChildren={<Badge>Automated from posted books</Badge>}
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
							{detailQuery.data.lines.length} immutable line snapshots are attached to this return.
						</p>
					</div>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
