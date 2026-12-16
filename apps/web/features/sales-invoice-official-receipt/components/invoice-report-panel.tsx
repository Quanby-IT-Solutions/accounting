"use client"

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { philippineDay } from "@repo/contracts/downtime-invoice-report"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

import styles from "./invoice-report-panel.module.css"

type ReportInput = V1Inputs["invoiceReports"]["overview"]
type ReportOverview = V1Outputs["invoiceReports"]["overview"]
type BranchOption = { id: string | number; name: string; code?: string; seriesCode?: string }
type FilterForm = {
	from: string
	to: string
	branch: string
	status: string
	delivery: string
	search: string
	ownBillingOnly: boolean
}
const statuses = [
	"draft",
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
	"cancelled",
] as const
const deliveryLabels = {
	not_sent: "No recorded send",
	pending: "Sending (outcome pending)",
	sent: "SMTP accepted",
	failed: "Failed",
	unknown: "Unknown (legacy)",
} as const
const selectClass = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
const calendarDayMs = 86_400_000
const dayLabel = new Intl.DateTimeFormat("en-PH", {
	month: "short",
	day: "numeric",
	timeZone: "UTC",
})
const longDayLabel = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeZone: "UTC",
})
const shortMoney = new Intl.NumberFormat("en-PH", {
	style: "currency",
	currency: "PHP",
	notation: "compact",
	maximumFractionDigits: 1,
})

function dayStamp(day: string) {
	return Date.parse(`${day}T00:00:00Z`)
}

function civilDay(stamp: number) {
	return new Date(stamp).toISOString().slice(0, 10)
}

/** 365 days ending today, inside the report's 366-day limit. */
function twelveMonthStart(today: string) {
	return civilDay(dayStamp(today) - 364 * calendarDayMs)
}

function reportPresets(today: string) {
	const monthStart = `${today.slice(0, 8)}01`
	const lastMonthEnd = civilDay(dayStamp(monthStart) - calendarDayMs)
	return [
		{ label: "Month to date", from: monthStart, to: today },
		{ label: "Last month", from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
		{ label: "Last 90 days", from: civilDay(dayStamp(today) - 89 * calendarDayMs), to: today },
		{ label: "Last 12 months", from: twelveMonthStart(today), to: today },
	]
}

function reportMoneyCents(value: string) {
	return BigInt(value.replace(".", ""))
}

function centsToReportMoney(value: bigint) {
	const digits = value.toString().padStart(3, "0")
	return `${digits.slice(0, -2)}.${digits.slice(-2)}`
}

export function invoiceSalesBuckets(
	from: string,
	to: string,
	daily: readonly Pick<
		NonNullable<ReportOverview["analytics"]>["daily"][number],
		"issueDate" | "netInvoiced" | "appliedPayments"
	>[]
) {
	const end = dayStamp(to)
	const days = (end - dayStamp(from)) / calendarDayMs + 1
	const byDate = new Map(daily.map(point => [point.issueDate, point]))
	const buckets: { from: string; to: string; net: bigint; paid: bigint }[] = []
	for (let start = dayStamp(from); start <= end;) {
		const first = new Date(start)
		const next =
			days <= 16
				? start + calendarDayMs
				: days <= 112
					? start + 7 * calendarDayMs
					: first.setUTCMonth(first.getUTCMonth() + 1, 1)
		const stop = Math.min(end, next - calendarDayMs)
		let net = 0n
		let paid = 0n
		for (let day = start; day <= stop; day += calendarDayMs) {
			const point = byDate.get(civilDay(day))
			if (!point) continue
			net += reportMoneyCents(point.netInvoiced)
			paid += reportMoneyCents(point.appliedPayments)
		}
		buckets.push({ from: civilDay(start), to: civilDay(stop), net, paid })
		start = next
	}
	return buckets
}

function portion(part: bigint, total: bigint) {
	return total > 0n ? Number((part * 10_000n) / total) / 100 : 0
}

function dateRangeLabel(from: string, to: string) {
	const toLabel = longDayLabel.format(dayStamp(to))
	return from === to
		? toLabel
		: `${from.slice(0, 4) === to.slice(0, 4) ? dayLabel.format(dayStamp(from)) : longDayLabel.format(dayStamp(from))} – ${toLabel}`
}

function InvoiceSalesChart({
	from,
	to,
	daily,
}: Pick<ReportInput, "from" | "to"> & {
	daily: NonNullable<ReportOverview["analytics"]>["daily"]
}) {
	const buckets = invoiceSalesBuckets(from, to, daily)
	const [selected, setSelected] = useState<string | null>(null)
	const maximum = buckets.reduce((max, point) => (point.net > max ? point.net : max), 0n)
	const active =
		buckets.find(point => point.from === selected) ?? buckets.findLast(point => point.net > 0n)
	const scale = [maximum, (maximum * 2n) / 3n, maximum / 3n, 0n]

	return (
		<section className={styles.chart} aria-labelledby="invoice-dashboard-chart-title">
			<div className={styles.sectionHeading}>
				<div>
					<h3 id="invoice-dashboard-chart-title">Sales by invoice date</h3>
					<p>Payments are grouped by the date of the invoice they settle.</p>
				</div>
				<div className={styles.legend} aria-label="Chart series">
					<span>
						<i className={styles.netSwatch} /> Net invoiced
					</span>
					<span>
						<i className={styles.paidSwatch} /> Payments applied
					</span>
				</div>
			</div>
			{active ? (
				<>
					<p className={styles.chartReading} aria-live="polite">
						<strong>{dateRangeLabel(active.from, active.to)}</strong>
						<span>Net {formatInvoiceReportMoney(centsToReportMoney(active.net))}</span>
						<span>Applied {formatInvoiceReportMoney(centsToReportMoney(active.paid))}</span>
					</p>
					<div className={styles.plot}>
						<div aria-hidden="true" className={styles.axis}>
							{scale.map((cents, index) => (
								<span key={index}>
									{cents >= 100000n
										? shortMoney.format(cents / 100n)
										: formatInvoiceReportMoney(centsToReportMoney(cents))}
								</span>
							))}
						</div>
						<div className={styles.plotArea}>
							<div className={styles.chartGrid} aria-hidden="true">
								{scale.map((_tick, index) => (
									<i key={index} />
								))}
							</div>
							<div
								className={styles.chartBars}
								style={{ "--chart-columns": buckets.length } as CSSProperties}
							>
								{buckets.map(point => (
									<button
										key={point.from}
										type="button"
										className={styles.bucket}
										aria-pressed={point.from === active.from}
										aria-label={`${dateRangeLabel(point.from, point.to)}, net invoiced ${formatInvoiceReportMoney(centsToReportMoney(point.net))}, payments applied ${formatInvoiceReportMoney(centsToReportMoney(point.paid))}`}
										onClick={() => setSelected(point.from)}
									>
										<span
											aria-hidden="true"
											className={styles.netBar}
											style={{ height: `${portion(point.net, maximum)}%` }}
										/>
										<span
											aria-hidden="true"
											className={styles.paidBar}
											style={{ height: `${portion(point.paid, maximum)}%` }}
										/>
									</button>
								))}
							</div>
						</div>
						<div className={styles.chartDates} aria-hidden="true">
							<span>{dayLabel.format(dayStamp(from))}</span>
							{from !== to ? <span>{dayLabel.format(dayStamp(to))}</span> : null}
						</div>
					</div>
				</>
			) : (
				<p className={styles.emptyChart}>No net invoiced sales match the selected filters.</p>
			)}
		</section>
	)
}

/** Format database amounts without converting their integer or fraction through Number. */
export function formatInvoiceReportMoney(value: string) {
	const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)
	if (!match) return "—"
	const negativeZero = match[1] === "-" && BigInt(match[2]!) === 0n
	const integer = negativeZero ? -1n : BigInt(`${match[1]}${match[2]}`)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
		.formatToParts(integer)
		.map(part =>
			part.type === "fraction"
				? (match[3] ?? "").padEnd(2, "0")
				: part.type === "integer" && negativeZero
					? "0"
					: part.value
		)
		.join("")
}
type ReportPeriod = "month" | "twelve-months"
function initialFilters(period: ReportPeriod = "month"): FilterForm {
	const to = philippineDay(new Date().toISOString())
	return {
		from: period === "month" ? `${to.slice(0, 8)}01` : twelveMonthStart(to),
		to,
		branch: "",
		status: "",
		delivery: "",
		search: "",
		ownBillingOnly: false,
	}
}
function filterInput(form: FilterForm): ReportInput {
	return {
		from: form.from,
		to: form.to,
		...(form.branch ? { branchId: Number(form.branch) } : {}),
		...(form.status ? { status: form.status as NonNullable<ReportInput["status"]> } : {}),
		...(form.delivery
			? { deliveryStatus: form.delivery as NonNullable<ReportInput["deliveryStatus"]> }
			: {}),
		...(form.search.trim() ? { search: form.search.trim() } : {}),
		...(form.ownBillingOnly ? { ownBillingOnly: true } : {}),
	}
}
/** The report the dashboard opens with, so its summary cards share this panel's request. */
export function dashboardReport(workspaceBranchId: number | null): ReportInput {
	return filterInput({
		...initialFilters("twelve-months"),
		branch: workspaceBranchId ? String(workspaceBranchId) : "",
	})
}
function validDay(day: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
	const date = new Date(`${day}T00:00:00.000Z`)
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
}
function generatedTime(value: string) {
	const date = new Date(value)
	return Number.isFinite(date.getTime())
		? `${new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "medium" }).format(date)} Philippine time`
		: "Time not recorded"
}

function reportHighlights(data: ReportOverview) {
	const invoiced = reportMoneyCents(data.totals.netInvoiced)
	const due = reportMoneyCents(data.totals.outstanding)
	const paid = data.analytics
		? reportMoneyCents(data.analytics.appliedPayments)
		: invoiced > due
			? invoiced - due
			: 0n

	return {
		paid,
		appliedShare: portion(paid, invoiced),
		metrics: [
			{
				key: "net",
				label: "Net invoiced",
				value: data.totals.netInvoiced,
				note: "Sales after posted credits",
			},
			{
				key: "payments",
				label: "Payments applied",
				value: centsToReportMoney(paid),
				note: "Toward these invoices",
			},
			{
				key: "outstanding",
				label: "Outstanding",
				value: data.totals.outstanding,
				note: "Remaining balance due",
			},
			{
				key: "original",
				label: "Original invoiced",
				value: data.totals.originalInvoiced,
				note: "Sales before posted credits",
			},
		],
	}
}

export function InvoiceReportPanel({
	companyId,
	userId,
	branches,
	branchesReady = true,
	workspaceBranchId = null,
	initialPeriod = "month",
	initialLoadingFallback,
}: {
	companyId: string
	userId: string
	branches: readonly BranchOption[]
	branchesReady?: boolean
	workspaceBranchId?: number | null
	initialPeriod?: ReportPeriod
	initialLoadingFallback?: ReactNode
}) {
	const queryClient = useQueryClient()
	const defaultFilters = () => ({
		...initialFilters(initialPeriod),
		branch: workspaceBranchId ? String(workspaceBranchId) : "",
	})
	const [form, setForm] = useState<FilterForm>(defaultFilters)
	const [applied, setApplied] = useState<ReportInput>(() => filterInput(defaultFilters()))
	const [hasAppliedFilters, setHasAppliedFilters] = useState(false)
	const [advancedFilters, setAdvancedFilters] = useState(false)
	const [online, setOnline] = useState(true)
	const [filterError, setFilterError] = useState<string | null>(null)
	const [exportError, setExportError] = useState<string | null>(null)
	const [exportNotice, setExportNotice] = useState<string | null>(null)
	const [exporting, setExporting] = useState(false)
	const exportRequest = useRef<object | null>(null)
	const appliedKey = JSON.stringify(applied)
	const currentScope = useRef("")
	useEffect(() => {
		const update = () => setOnline(navigator.onLine)
		update()
		window.addEventListener("online", update)
		window.addEventListener("offline", update)
		return () => {
			window.removeEventListener("online", update)
			window.removeEventListener("offline", update)
		}
	}, [])
	useEffect(() => {
		exportRequest.current = null
		setExporting(false)
		setExportError(null)
		setExportNotice(null)
		return () => {
			exportRequest.current = null
		}
	}, [companyId, userId, appliedKey, online])
	const connected = online && typeof navigator !== "undefined" && navigator.onLine
	const overviewOptions = orpc.invoiceReports.overview.queryOptions({ input: applied })
	const report = useQuery({
		...overviewOptions,
		queryKey: [...overviewOptions.queryKey, { companyId, userId }],
		enabled: Boolean(companyId && userId && connected),
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const data = report.data
	const reportFresh = Boolean(
		companyId &&
		userId &&
		connected &&
		data &&
		!report.isError &&
		!report.isFetching &&
		!report.isPending &&
		!report.isPlaceholderData &&
		report.fetchStatus !== "paused"
	)
	const ownBillingAvailable = reportFresh && data?.ownBillingAvailable === true
	const ready = reportFresh && (!applied.ownBillingOnly || ownBillingAvailable)
	const scopeKey = JSON.stringify({
		companyId,
		userId,
		appliedKey,
		...(applied.ownBillingOnly ? { ownBillingAvailable } : {}),
	})
	currentScope.current = scopeKey
	const unapplied = JSON.stringify(filterInput(form)) !== appliedKey
	const branchName = applied.branchId
		? (branches.find(branch => String(branch.id) === String(applied.branchId))?.name ??
			`Branch ${applied.branchId}`)
		: "All available branches"
	const presets = reportPresets(philippineDay(new Date().toISOString()))
	const highlights = ready && data ? reportHighlights(data) : null

	function applyFilters(nextForm: FilterForm) {
		setFilterError(null)
		if (!online || !navigator.onLine) {
			setFilterError("Connect to the internet before applying report filters.")
			return
		}
		if (nextForm.ownBillingOnly && !ownBillingAvailable) {
			setFilterError(
				"ESP own billing is not currently available. Clear the own-billing filter before applying report filters."
			)
			return
		}
		if (!validDay(nextForm.from) || !validDay(nextForm.to) || nextForm.from > nextForm.to) {
			setFilterError("Enter a valid report date range.")
			return
		}
		if ((dayStamp(nextForm.to) - dayStamp(nextForm.from)) / calendarDayMs + 1 > 366) {
			setFilterError("Choose a report period of no more than 366 days.")
			return
		}
		if (
			nextForm.branch &&
			(!branchesReady || !branches.some(branch => String(branch.id) === nextForm.branch))
		) {
			setFilterError("Choose an available branch from the current company setup.")
			return
		}
		const next = filterInput(nextForm)
		setHasAppliedFilters(true)
		if (JSON.stringify(next) === appliedKey) void report.refetch()
		else {
			// Cancel the previous export immediately, before React commits the new filters.
			exportRequest.current = null
			setExporting(false)
			setApplied(next)
		}
	}
	function apply(event: React.FormEvent) {
		event.preventDefault()
		applyFilters(form)
	}

	function selectPeriod({ from, to }: Pick<FilterForm, "from" | "to">) {
		setForm(current => ({ ...current, from, to }))
		applyFilters({
			from,
			to,
			branch: applied.branchId ? String(applied.branchId) : "",
			status: applied.status ?? "",
			delivery: applied.deliveryStatus ?? "",
			search: applied.search ?? "",
			ownBillingOnly: applied.ownBillingOnly === true,
		})
	}
	function clearOwnBilling() {
		exportRequest.current = null
		setExporting(false)
		setFilterError(null)
		setForm(current => ({ ...current, ownBillingOnly: false }))
		const next = { ...applied }
		delete next.ownBillingOnly
		setApplied(next)
	}
	async function exportCsv() {
		if (exportRequest.current) return
		if (!online || !navigator.onLine || !ready) {
			setExportError("Refresh the applied report while connected before exporting CSV.")
			return
		}
		const request = {}
		exportRequest.current = request
		setExporting(true)
		setExportError(null)
		setExportNotice(null)
		try {
			const options = orpc.invoiceReports.exportCsv.queryOptions({ input: applied })
			const file = await queryClient.fetchQuery({
				...options,
				queryKey: [...options.queryKey, { companyId, userId }],
				retry: false,
				networkMode: "always",
				staleTime: 0,
				gcTime: 0,
			})
			if (
				exportRequest.current !== request ||
				currentScope.current !== scopeKey ||
				!navigator.onLine
			)
				return
			const bytes = Uint8Array.from(atob(file.bodyBase64), character => character.charCodeAt(0))
			const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }))
			try {
				const anchor = document.createElement("a")
				anchor.href = url
				anchor.download = file.fileName
				anchor.click()
			} finally {
				URL.revokeObjectURL(url)
			}
			setExportNotice(
				`CSV exported with ${file.rowCount} matching records using the applied filters.`
			)
		} catch (error) {
			if (exportRequest.current === request && currentScope.current === scopeKey)
				setExportError(
					getApiErrorMessage(
						error,
						"The CSV export could not be completed. No partial file was downloaded."
					)
				)
		} finally {
			if (exportRequest.current === request) {
				exportRequest.current = null
				setExporting(false)
			}
		}
	}
	if (
		initialLoadingFallback &&
		!hasAppliedFilters &&
		companyId &&
		userId &&
		connected &&
		!report.isFetchedAfterMount &&
		!report.isError &&
		report.fetchStatus !== "paused" &&
		(report.isFetching || report.isPending)
	)
		return initialLoadingFallback
	if (
		companyId &&
		userId &&
		connected &&
		report.isPending &&
		data === undefined &&
		!report.isError &&
		report.fetchStatus !== "paused"
	)
		return <WorkspacePageSkeleton pathname="/dashboard" contentOnly />

	return (
		<section
			className={styles.dashboard}
			data-testid="invoice-report-panel"
			aria-labelledby="invoice-report-title"
		>
			<div className={styles.heading}>
				<div>
					<h2 id="invoice-report-title" className={styles.title}>
						Invoice performance
					</h2>
					<p className={styles.reportPeriod}>
						{dateRangeLabel(applied.from, applied.to)} · {branchName}
					</p>
				</div>
				<div className={styles.headingActions}>
					{companyId && userId && online ? (
						<Button
							type="button"
							size="sm"
							variant="ghost"
							disabled={report.isFetching}
							onClick={() => void report.refetch()}
						>
							Refresh applied report
						</Button>
					) : null}
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={!ready || exporting}
						onClick={() => void exportCsv()}
					>
						{exporting ? "Exporting CSV…" : "Export applied report CSV"}
					</Button>
				</div>
			</div>
			<section className={styles.filterPanel} aria-labelledby="invoice-dashboard-filter-title">
				<h3 id="invoice-dashboard-filter-title" className="sr-only">
					Dashboard filters
				</h3>
				<form onSubmit={apply} data-testid="invoice-report-filters">
					<div className={styles.periodControls}>
						<div className={styles.presets} role="group" aria-label="Quick date ranges">
							{presets.map(preset => (
								<Button
									key={preset.label}
									type="button"
									size="sm"
									variant="ghost"
									aria-pressed={applied.from === preset.from && applied.to === preset.to}
									disabled={
										!online || !companyId || !userId || Boolean(applied.branchId && !branchesReady)
									}
									onClick={() => selectPeriod(preset)}
								>
									{preset.label}
								</Button>
							))}
						</div>
						<div className={styles.dateFields}>
							<div className="space-y-1.5">
								<Label htmlFor="invoice-report-from" className="text-xs">
									From<span className="sr-only"> (Philippine date)</span>
								</Label>
								<Input
									id="invoice-report-from"
									type="date"
									value={form.from}
									onChange={event => setForm(current => ({ ...current, from: event.target.value }))}
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="invoice-report-to" className="text-xs">
									To<span className="sr-only"> (Philippine date)</span>
								</Label>
								<Input
									id="invoice-report-to"
									type="date"
									value={form.to}
									onChange={event => setForm(current => ({ ...current, to: event.target.value }))}
								/>
							</div>
						</div>
						<div className={styles.filterActions}>
							<Button
								type="button"
								variant="outline"
								aria-controls="invoice-report-extra-filters"
								aria-expanded={advancedFilters}
								onClick={() => setAdvancedFilters(current => !current)}
							>
								{advancedFilters ? "Fewer filters" : "More filters"}
							</Button>
							<Button type="submit" disabled={!online || !companyId || !userId}>
								Apply report filters
							</Button>
						</div>
					</div>
					<div id="invoice-report-extra-filters" hidden={!advancedFilters}>
						<div className={styles.filters}>
							<div className="space-y-1.5">
								<Label htmlFor="invoice-report-branch">Report branch</Label>
								<select
									id="invoice-report-branch"
									className={selectClass}
									value={form.branch}
									disabled={Boolean(workspaceBranchId) || !branchesReady}
									onChange={event =>
										setForm(current => ({ ...current, branch: event.target.value }))
									}
								>
									<option value="">All available branches</option>
									{branches.map(branch => (
										<option key={branch.id} value={String(branch.id)}>
											{branch.seriesCode || branch.code
												? `${branch.seriesCode || branch.code} · `
												: ""}
											{branch.name}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="invoice-report-status">Report invoice status</Label>
								<select
									id="invoice-report-status"
									className={selectClass}
									value={form.status}
									onChange={event =>
										setForm(current => ({ ...current, status: event.target.value }))
									}
								>
									<option value="">All invoice statuses</option>
									{statuses.map(status => (
										<option key={status} value={status}>
											{status.replaceAll("_", " ")}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="invoice-report-delivery">Report email status</Label>
								<select
									id="invoice-report-delivery"
									className={selectClass}
									value={form.delivery}
									onChange={event =>
										setForm(current => ({ ...current, delivery: event.target.value }))
									}
								>
									<option value="">All email statuses</option>
									{Object.entries(deliveryLabels).map(([value, label]) => (
										<option key={value} value={value}>
											{label}
										</option>
									))}
								</select>
							</div>
							<div className={`${styles.searchField} space-y-1.5`}>
								<Label htmlFor="invoice-report-search">Report search</Label>
								<Input
									id="invoice-report-search"
									value={form.search}
									maxLength={100}
									placeholder="Invoice number or customer"
									onChange={event =>
										setForm(current => ({ ...current, search: event.target.value }))
									}
								/>
							</div>
							{ownBillingAvailable ? (
								<div className="flex items-center gap-2 self-end pb-2">
									<input
										id="invoice-report-own-billing"
										type="checkbox"
										className="accent-primary size-4 rounded border"
										checked={form.ownBillingOnly}
										onChange={event =>
											setForm(current => ({ ...current, ownBillingOnly: event.target.checked }))
										}
									/>
									<Label htmlFor="invoice-report-own-billing">ESP own billing only</Label>
								</div>
							) : null}
						</div>
					</div>
				</form>
				{!ownBillingAvailable && (applied.ownBillingOnly || form.ownBillingOnly) ? (
					<div className="space-y-2 text-sm">
						<p role="status">
							ESP own billing availability could not be verified. Clear this filter to return to the
							standard report.
						</p>
						<Button type="button" variant="outline" size="sm" onClick={clearOwnBilling}>
							Clear ESP own-billing filter
						</Button>
					</div>
				) : null}
				{filterError ? (
					<p role="alert" className="text-destructive text-sm">
						{filterError}
					</p>
				) : null}
				<p
					className={styles.applied}
					data-testid="invoice-report-applied"
					hidden={
						!advancedFilters &&
						!applied.status &&
						!applied.deliveryStatus &&
						!applied.search &&
						!applied.ownBillingOnly
					}
				>
					Applied report: {applied.from} to {applied.to} · {branchName} ·{" "}
					{applied.status?.replaceAll("_", " ") || "All invoice statuses"} ·{" "}
					{applied.deliveryStatus ? deliveryLabels[applied.deliveryStatus] : "All email statuses"}
					{applied.search ? ` · Search: ${applied.search}` : ""}.
					{applied.ownBillingOnly ? " ESP own billing only." : ""}
				</p>
				{unapplied ? (
					<p className="text-muted-foreground text-xs">
						Unapplied changes. Totals, preview and CSV still use the applied report filters above.
					</p>
				) : null}
			</section>
			{!companyId || !userId ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading the active company for reports…
				</p>
			) : !online ? (
				<p role="status" className="text-muted-foreground text-sm">
					Reports and CSV export require a connection. Last-loaded totals and rows are hidden while
					offline.
				</p>
			) : report.isError ? (
				<p role="alert" className="text-destructive text-sm">
					The report could not be refreshed. Last-loaded totals and rows are hidden. Retry the
					applied filters.
				</p>
			) : !ready ? (
				<p role="status" className="text-muted-foreground text-sm">
					Refreshing the applied report…
				</p>
			) : null}
			{data && highlights ? (
				<>
					<dl className={styles.metrics} data-testid="invoice-report-financial-totals">
						{highlights.metrics.map(metric => (
							<div
								key={metric.key}
								className={styles.metric}
								data-metric={metric.key}
								data-testid={`invoice-dashboard-${metric.key}`}
							>
								<dt>{metric.label}</dt>
								<dd>
									<strong>{formatInvoiceReportMoney(metric.value)}</strong>
									<span>{metric.note}</span>
								</dd>
							</div>
						))}
						<div className={styles.adjustment} data-testid="invoice-dashboard-credits">
							<dt>Posted credits</dt>
							<dd>{formatInvoiceReportMoney(data.totals.credits)}</dd>
						</div>
						<div className={styles.adjustment} data-testid="invoice-dashboard-refunds">
							<dt>Recorded tender refunds</dt>
							<dd>{formatInvoiceReportMoney(data.totals.tenderRefunds)}</dd>
						</div>
					</dl>
					<div className={styles.analytics} data-has-series={Boolean(data.analytics)}>
						{data.analytics ? (
							<InvoiceSalesChart
								key={appliedKey}
								from={applied.from}
								to={applied.to}
								daily={data.analytics.daily}
							/>
						) : null}
						<section
							className={styles.activity}
							aria-labelledby="invoice-dashboard-settlement-title"
						>
							<div className={styles.sectionHeading}>
								<div>
									<h3 id="invoice-dashboard-settlement-title">Payment summary</h3>
									<p>For invoices dated in this period</p>
								</div>
							</div>
							{data.totals.netInvoiced !== "0.00" ? (
								<div className={styles.progress}>
									<div>
										<strong>{highlights.appliedShare}%</strong>
										<span>of net invoiced applied</span>
									</div>
									<meter
										min={0}
										max={100}
										value={highlights.appliedShare}
										aria-label="Share of net invoiced covered by applied payments"
									/>
								</div>
							) : (
								<p className={styles.zeroBalance}>No net invoiced amount in this selection.</p>
							)}
							{data.analytics ? (
								<dl className={styles.paymentCounts}>
									<div>
										<dt>No balance due</dt>
										<dd>{data.analytics.fullySettledCount.toLocaleString("en-PH")}</dd>
									</div>
									<div>
										<dt>With an open balance</dt>
										<dd>{data.analytics.openBalanceCount.toLocaleString("en-PH")}</dd>
									</div>
								</dl>
							) : null}
							<p className={styles.paymentNote}>Payments applied include recorded withholding.</p>
						</section>
					</div>
					<section
						className={styles.activity}
						data-testid="invoice-report-counts"
						aria-labelledby="invoice-dashboard-activity-title"
					>
						<div className={styles.sectionHeading}>
							<h3 id="invoice-dashboard-activity-title">Invoice activity</h3>
							<p>All matching records</p>
						</div>
						<dl className={styles.counts}>
							{[
								{ key: "records", label: "Matching records", count: data.totals.recordCount },
								{ key: "issued", label: "Issued", count: data.totals.issuedCount },
								{ key: "drafts", label: "Drafts", count: data.totals.draftCount },
								{ key: "voided", label: "Voided", count: data.totals.voidedCount },
								{ key: "cancelled", label: "Cancelled", count: data.totals.cancelledCount },
							].map(item => (
								<div key={item.key} data-testid={`invoice-dashboard-count-${item.key}`}>
									<dt>{item.label}</dt>
									<dd>{item.count.toLocaleString("en-PH")}</dd>
								</div>
							))}
						</dl>
						<p className={styles.paymentNote}>
							Verified tender refunds are reported across all matching records and are not
							subtracted again from net invoiced.
						</p>
					</section>
					<section className={styles.records} aria-labelledby="invoice-dashboard-records-title">
						<div className={styles.recordsHeading}>
							<div>
								<h3 id="invoice-dashboard-records-title">Matching invoice records</h3>
								<p>Preview of the applied selection</p>
							</div>
							<span className={styles.previewCount}>{data.rows.length} preview rows</span>
						</div>
						<div className="space-y-3 border-t p-3">
							<p className="text-muted-foreground text-xs">
								{data.truncated
									? `Preview limited to ${data.rowLimit} rows of ${data.totals.recordCount} matching records.`
									: `${data.rows.length} matching records in this preview.`}{" "}
								Totals cover all matched records. CSV includes all matching records or fails if the
								export limit is exceeded; it never silently exports a partial report.
							</p>
							<div className={styles.tableViewport}>
								<table className={styles.table}>
									<thead className="bg-muted/40">
										<tr>
											{[
												"Invoice",
												"Invoice date",
												"Branch",
												"Customer",
												"Invoice status",
												"Email status",
												"Original amount",
												"Posted credit",
												"Net amount",
												"Outstanding",
												"Recorded tender refunds",
												"Sales totals",
											].map(label => (
												<th key={label} scope="col" className="px-3 py-2 whitespace-nowrap">
													{label}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{data.rows.map(row => (
											<tr
												key={row.id}
												className="border-t"
												data-testid={`invoice-report-row-${row.id}`}
											>
												<td className="px-3 py-2 whitespace-nowrap">
													{row.invoiceNo || "Not assigned"}
												</td>
												<td className="px-3 py-2 whitespace-nowrap">
													{row.issueDate || "Not recorded"}
												</td>
												<td className="px-3 py-2">{row.branchName || "Not recorded"}</td>
												<td className="px-3 py-2">{row.customerName || "Not recorded"}</td>
												<td className="px-3 py-2">
													<span className={styles.invoiceStatus} data-status={row.status}>
														{row.status.replaceAll("_", " ")}
													</span>
												</td>
												<td className="px-3 py-2">{deliveryLabels[row.deliveryStatus]}</td>
												{[
													row.originalAmount,
													row.creditAmount,
													row.netAmount,
													row.outstanding,
													row.tenderRefunds,
												].map((amount, index) => (
													<td key={index} className="px-3 py-2 whitespace-nowrap tabular-nums">
														{formatInvoiceReportMoney(amount)}
													</td>
												))}
												<td className="px-3 py-2">
													{row.includedInTotals
														? "Included in sales totals"
														: "Excluded from sales totals"}
												</td>
											</tr>
										))}
									</tbody>
								</table>
								{data.rows.length === 0 ? (
									<p className="text-muted-foreground p-3 text-sm">
										No invoice records match the applied filters.
									</p>
								) : null}
							</div>
						</div>
					</section>
					<p className={styles.scopeNote}>
						Sales totals use confirmed electronic invoices and posted credits. Historical source
						records and manual paper invoices are excluded. SMTP acceptance does not confirm inbox
						delivery. Generated {generatedTime(data.generatedAt)}.
					</p>
				</>
			) : null}
			{exportError ? (
				<p role="alert" className="text-destructive text-sm">
					{exportError}
				</p>
			) : null}
			{exportNotice ? (
				<p role="status" className="text-sm">
					{exportNotice}
				</p>
			) : null}
		</section>
	)
}
