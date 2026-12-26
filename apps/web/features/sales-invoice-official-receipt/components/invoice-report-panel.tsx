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
	salesChannel: NonNullable<ReportInput["salesChannel"]> | ""
	search: string
	ownBillingOnly: boolean
}
const statuses = ["draft", "posted", "voided", "refunded", "cancelled"] as const
const deliveryLabels = {
	not_sent: "No recorded send",
	pending: "Sending (outcome pending)",
	sent: "Email sent",
	failed: "Email failed",
	unknown: "Unknown (legacy)",
} as const
const salesChannelLabels = {
	online: "Online store",
	physical: "Physical store",
	unclassified: "Unclassified",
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
		"issueDate" | "netInvoiced" | "issuedCount"
	>[]
) {
	const end = dayStamp(to)
	const days = (end - dayStamp(from)) / calendarDayMs + 1
	const byDate = new Map(daily.map(point => [point.issueDate, point]))
	const buckets: { from: string; to: string; net: bigint; issued: number }[] = []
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
		let issued = 0
		for (let day = start; day <= stop; day += calendarDayMs) {
			const point = byDate.get(civilDay(day))
			if (!point) continue
			net += reportMoneyCents(point.netInvoiced)
			issued += point.issuedCount
		}
		buckets.push({ from: civilDay(start), to: civilDay(stop), net, issued })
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

type SalesBucket = ReturnType<typeof invoiceSalesBuckets>[number]
type Analytics = NonNullable<ReportOverview["analytics"]>

const monthLabel = new Intl.DateTimeFormat("en-PH", { month: "short", timeZone: "UTC" })
const monthYearLabel = new Intl.DateTimeFormat("en-PH", {
	month: "short",
	year: "numeric",
	timeZone: "UTC",
})

const centsMoney = (cents: bigint) => formatInvoiceReportMoney(centsToReportMoney(cents))

function monthEnd(day: string) {
	const date = new Date(dayStamp(day))
	return civilDay(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
}

/** The change from `before` to `now` in tenths of a percent, or null without a base. */
export function salesChange(now: bigint, before: bigint) {
	return before > 0n ? Number(((now - before) * 1000n) / before) / 10 : null
}

/** Sales of the latest month so far against the same days of the month before. */
export function monthToDateSales(from: string, to: string, daily: Analytics["daily"]) {
	const start = `${to.slice(0, 8)}01`
	const lastMonthEnd = civilDay(dayStamp(start) - calendarDayMs)
	const lastStart = `${lastMonthEnd.slice(0, 8)}01`
	const sameDay = `${lastStart.slice(0, 8)}${to.slice(8)}`
	const lastTo = to === monthEnd(to) || sameDay > lastMonthEnd ? lastMonthEnd : sameDay
	const total = (first: string, last: string) =>
		daily.reduce(
			(sum, point) =>
				point.issueDate >= first && point.issueDate <= last
					? sum + reportMoneyCents(point.netInvoiced)
					: sum,
			0n
		)
	return {
		from: start < from ? from : start,
		net: total(start < from ? from : start, to),
		// Without the whole of last month's days there is nothing fair to compare with.
		before:
			from <= lastStart ? { from: lastStart, to: lastTo, net: total(lastStart, lastTo) } : null,
	}
}

function SalesChange({ now, before, against }: { now: bigint; before: bigint; against: string }) {
	const change = salesChange(now, before)
	if (change === null) return <span className={styles.change}>No sales in {against}</span>
	const direction = change > 0 ? "up" : change < 0 ? "down" : "same"
	return (
		<span className={styles.change} data-direction={direction}>
			<b>
				{direction === "same"
					? "No change"
					: `${direction === "up" ? "▲ Up" : "▼ Down"} ${Math.abs(change).toLocaleString("en-PH")}%`}
			</b>{" "}
			{direction === "same" ? "from" : "vs"} {against}
		</span>
	)
}

function SalesMovement({
	from,
	to,
	daily,
}: Pick<ReportInput, "from" | "to"> & { daily: Analytics["daily"] }) {
	const buckets = invoiceSalesBuckets(from, to, daily)
	const [selected, setSelected] = useState<string | null>(null)
	const maximum = buckets.reduce((max, point) => (point.net > max ? point.net : max), 0n)
	const activeIndex = Math.max(
		buckets.findIndex(point => point.from === selected),
		selected === null ? buckets.findLastIndex(point => point.net > 0n) : -1
	)
	const active = buckets[activeIndex]
	const scale = [maximum, maximum / 2n, 0n]
	const days = (dayStamp(to) - dayStamp(from)) / calendarDayMs + 1
	const unit = days <= 16 ? "day" : days <= 112 ? "week" : "month"
	// Daily and weekly labels are longer, so only some are written under the bars.
	const labelEvery = unit === "month" ? 1 : Math.ceil(buckets.length / 6)

	const whole = (point: SalesBucket) =>
		unit === "day" ||
		(unit === "week"
			? dayStamp(point.to) - dayStamp(point.from) === 6 * calendarDayMs
			: point.from.endsWith("-01") && point.to === monthEnd(point.from))
	const label = (point: SalesBucket) =>
		unit === "month"
			? `${monthYearLabel.format(dayStamp(point.from))}${
					whole(point) ? "" : point.to === to ? " (so far)" : " (part)"
				}`
			: dateRangeLabel(point.from, point.to)
	/** A part of a month or week is never compared with a whole one. */
	const previous = (index: number) => {
		const point = buckets[index]
		const before = buckets[index - 1]
		return point && before && whole(point) && whole(before) ? before : null
	}
	const changeText = (index: number) => {
		const before = previous(index)
		const change = before && salesChange(buckets[index]!.net, before.net)
		return change === null ? "—" : `${change > 0 ? "+" : ""}${change.toLocaleString("en-PH")}%`
	}
	const activeBefore = previous(activeIndex)

	return (
		<section className={styles.chart} aria-labelledby="invoice-dashboard-chart-title">
			<h3 id="invoice-dashboard-chart-title" className={styles.cardTitle}>
				Net sales by {unit}
			</h3>
			{active ? (
				<>
					<p className={styles.chartReading} aria-live="polite">
						<span>{label(active)}</span>
						<strong>{centsMoney(active.net)}</strong>
						<span>
							{active.issued.toLocaleString("en-PH")} posted{" "}
							{active.issued === 1 ? "invoice" : "invoices"}
						</span>
						{activeBefore ? (
							<SalesChange
								now={active.net}
								before={activeBefore.net}
								against={unit === "month" ? label(activeBefore) : `the ${unit} before`}
							/>
						) : null}
					</p>
					<div className={styles.plot}>
						<div aria-hidden="true" className={styles.axis}>
							{scale.map((cents, index) => (
								<span key={index}>
									{cents >= 100000n ? shortMoney.format(cents / 100n) : centsMoney(cents)}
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
										aria-pressed={point === active}
										aria-label={`${label(point)}, net sales ${centsMoney(point.net)}, ${point.issued} posted`}
										onClick={() => setSelected(point.from)}
										onFocus={() => setSelected(point.from)}
										onMouseEnter={() => setSelected(point.from)}
									>
										<span
											aria-hidden="true"
											className={styles.netBar}
											style={{ height: `${portion(point.net, maximum)}%` }}
										/>
									</button>
								))}
							</div>
						</div>
						<div
							className={styles.chartDates}
							style={{ "--chart-columns": buckets.length } as CSSProperties}
							aria-hidden="true"
						>
							{buckets.map((point, index) => (
								<span key={point.from}>
									{index % labelEvery
										? null
										: (unit === "month" ? monthLabel : dayLabel).format(dayStamp(point.from))}
								</span>
							))}
						</div>
					</div>
					<details className={styles.figures}>
						<summary>View as a table</summary>
						<div className={styles.tableViewport}>
							<table className={styles.table}>
								<thead>
									<tr>
										<th scope="col">Period</th>
										<th scope="col">Posted invoices</th>
										<th scope="col">Net sales</th>
										<th scope="col">Change</th>
									</tr>
								</thead>
								<tbody>
									{buckets
										.map((point, index) => (
											<tr key={point.from}>
												<th scope="row">{label(point)}</th>
												<td>{point.issued.toLocaleString("en-PH")}</td>
												<td>{centsMoney(point.net)}</td>
												<td>{changeText(index)}</td>
											</tr>
										))
										.reverse()}
								</tbody>
							</table>
						</div>
					</details>
				</>
			) : (
				<p className={styles.emptyChart}>No posted sales match the selected period and filters.</p>
			)}
		</section>
	)
}

function TopCustomers({
	customers,
	net,
}: {
	customers: NonNullable<Analytics["topCustomers"]>
	net: bigint
}) {
	return (
		<section className={styles.chart} aria-labelledby="invoice-dashboard-customers-title">
			<h3 id="invoice-dashboard-customers-title" className={styles.cardTitle}>
				Top customers
			</h3>
			{customers.length ? (
				<ol className={styles.customers}>
					{customers.map((customer, index) => {
						const cents = reportMoneyCents(customer.netInvoiced)
						return (
							<li key={`${index}:${customer.customerName}`}>
								<span className={styles.customerName}>
									{customer.customerName || "Customer not recorded"}
								</span>
								<b>{centsMoney(cents)}</b>
								<span aria-hidden="true" className={styles.share}>
									<i style={{ width: `${portion(cents, net)}%` }} />
								</span>
								<small>
									{customer.issuedCount.toLocaleString("en-PH")} posted ·{" "}
									{portion(cents, net).toLocaleString("en-PH", { maximumFractionDigits: 1 })}% of
									sales
								</small>
							</li>
						)
					})}
				</ol>
			) : (
				<p className={styles.emptyChart}>No posted sales match the selected period and filters.</p>
			)}
		</section>
	)
}

/** What the dashboard's cards above do not say: direction, size and corrections. */
function PostedInvoiceFigures({
	data,
	from,
	to,
}: Pick<ReportInput, "from" | "to"> & { data: ReportOverview }) {
	const daily = data.analytics?.daily ?? []
	const month = monthToDateSales(from, to, daily)
	const net = reportMoneyCents(data.totals.netInvoiced)
	const issued = data.totals.issuedCount
	const credits = reportMoneyCents(data.totals.credits)
	const best = daily.reduce<{ day: string; net: bigint } | null>((top, point) => {
		const cents = reportMoneyCents(point.netInvoiced)
		return cents > (top?.net ?? 0n) ? { day: point.issueDate, net: cents } : top
	}, null)
	return (
		<dl className={styles.metrics} data-testid="invoice-report-financial-totals">
			{data.analytics ? (
				<div data-testid="invoice-dashboard-month">
					<dt>{dateRangeLabel(month.from, to)}</dt>
					<dd>
						<strong>{centsMoney(month.net)}</strong>
						{month.before ? (
							<SalesChange
								now={month.net}
								before={month.before.net}
								against={dateRangeLabel(month.before.from, month.before.to)}
							/>
						) : (
							<span>Sales in the latest month shown</span>
						)}
					</dd>
				</div>
			) : null}
			<div data-testid="invoice-dashboard-average">
				<dt>Average posted invoice</dt>
				<dd>
					<strong>{issued ? centsMoney((net + BigInt(issued) / 2n) / BigInt(issued)) : "—"}</strong>
					<span>
						From {issued.toLocaleString("en-PH")} posted {issued === 1 ? "invoice" : "invoices"}
					</span>
				</dd>
			</div>
			{data.analytics ? (
				<div data-testid="invoice-dashboard-best">
					<dt>Best day</dt>
					<dd>
						<strong>{best ? centsMoney(best.net) : "—"}</strong>
						<span>{best ? longDayLabel.format(dayStamp(best.day)) : "No sales yet"}</span>
					</dd>
				</div>
			) : null}
			<div data-testid="invoice-dashboard-credits">
				<dt>Posted credits</dt>
				<dd>
					<strong>{centsMoney(credits)}</strong>
					<span>
						Taken off {formatInvoiceReportMoney(data.totals.originalInvoiced)} originally invoiced
					</span>
				</dd>
			</div>
		</dl>
	)
}

function ChannelAndDelivery({ analytics }: { analytics: Analytics }) {
	const delivery = analytics.delivery
	return (
		<div className={styles.analytics} data-customers={Boolean(analytics.salesChannels && delivery)}>
			{analytics.salesChannels ? (
				<section className={styles.chart} aria-labelledby="invoice-channel-title">
					<h3 id="invoice-channel-title" className={styles.cardTitle}>
						Sales channels
					</h3>
					<dl className={styles.metrics}>
						{Object.entries(salesChannelLabels).map(([channel, label]) => {
							const totals = analytics.salesChannels?.find(row => row.salesChannel === channel)
							return (
								<div key={channel}>
									<dt>{label}</dt>
									<dd>
										<strong>{formatInvoiceReportMoney(totals?.netInvoiced ?? "0.00")}</strong>
										<span>{(totals?.issuedCount ?? 0).toLocaleString("en-PH")} issued</span>
									</dd>
								</div>
							)
						})}
					</dl>
				</section>
			) : null}
			{delivery ? (
				<section className={styles.chart} aria-labelledby="invoice-delivery-title">
					<h3 id="invoice-delivery-title" className={styles.cardTitle}>
						Invoice delivery
					</h3>
					<dl className={styles.metrics}>
						{(
							[
								[deliveryLabels.sent, delivery.emailSent],
								["Email received", delivery.received],
								[deliveryLabels.failed, delivery.emailFailed],
								[
									delivery.invoiceViewed === undefined ? "Invoice viewed (QR)" : "Invoice viewed",
									delivery.invoiceViewed ?? delivery.qrViewed,
								],
								["Latest send pending", delivery.emailPending],
							] as const
						).map(([label, value]) => (
							<div key={label}>
								<dt>{label}</dt>
								<dd>
									<strong>{value.toLocaleString("en-PH")}</strong>
								</dd>
							</div>
						))}
					</dl>
				</section>
			) : null}
		</div>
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
		salesChannel: "",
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
		...(form.salesChannel ? { salesChannel: form.salesChannel } : {}),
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
		!report.isPending &&
		!report.isPlaceholderData &&
		report.fetchStatus !== "paused"
	)
	// Figures stay on screen while they are read again; the own-billing right is rechecked first.
	const ownBillingAvailable =
		reportFresh && !report.isFetching && data?.ownBillingAvailable === true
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
			salesChannel: applied.salesChannel ?? "",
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
		data === undefined &&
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
						Sales movement
					</h2>
					<p className={styles.reportPeriod}>
						Posted invoices, after credits · {dateRangeLabel(applied.from, applied.to)} ·{" "}
						{branchName}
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
							Refresh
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
							<div className="space-y-1.5">
								<Label htmlFor="invoice-report-channel">Sales channel</Label>
								<select
									id="invoice-report-channel"
									className={selectClass}
									value={form.salesChannel}
									onChange={event =>
										setForm(current => ({
											...current,
											salesChannel: event.target.value as FilterForm["salesChannel"],
										}))
									}
								>
									<option value="">All sales channels</option>
									{Object.entries(salesChannelLabels).map(([value, label]) => (
										<option value={value} key={value}>
											{label}
										</option>
									))}
								</select>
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
						!applied.salesChannel &&
						!applied.search &&
						!applied.ownBillingOnly
					}
				>
					Applied report: {applied.from} to {applied.to} · {branchName} ·{" "}
					{applied.status?.replaceAll("_", " ") || "All invoice statuses"} ·{" "}
					{applied.deliveryStatus ? deliveryLabels[applied.deliveryStatus] : "All email statuses"}
					{applied.salesChannel ? ` · ${salesChannelLabels[applied.salesChannel]}` : ""}
					{applied.search ? ` · Search: ${applied.search}` : ""}.
					{applied.ownBillingOnly ? " ESP own billing only." : ""}
				</p>
				{unapplied ? (
					<p className="text-muted-foreground text-xs">
						Unapplied changes. Figures and CSV still use the applied report filters above.
					</p>
				) : null}
			</section>
			{!companyId || !userId ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading the active company for reports…
				</p>
			) : !online ? (
				<p role="status" className="text-muted-foreground text-sm">
					Reports and CSV export require a connection. Last-loaded figures are hidden while offline.
				</p>
			) : report.isError ? (
				<p role="alert" className="text-destructive text-sm">
					The report could not be refreshed. Last-loaded figures are hidden. Retry the applied
					filters.
				</p>
			) : !ready ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading the sales figures…
				</p>
			) : null}
			{data && ready ? (
				<>
					<PostedInvoiceFigures data={data} from={applied.from} to={applied.to} />
					{data.analytics?.salesChannels || data.analytics?.delivery ? (
						<ChannelAndDelivery analytics={data.analytics} />
					) : null}
					{data.analytics ? (
						<div className={styles.analytics} data-customers={Boolean(data.analytics.topCustomers)}>
							<SalesMovement
								key={appliedKey}
								from={applied.from}
								to={applied.to}
								daily={data.analytics.daily}
							/>
							{data.analytics.topCustomers ? (
								<TopCustomers
									customers={data.analytics.topCustomers}
									net={reportMoneyCents(data.totals.netInvoiced)}
								/>
							) : null}
						</div>
					) : null}
					<p className={styles.scopeNote}>
						Sales use posted electronic invoices and posted credits. Historical records and manual
						paper invoices are not included. The CSV lists every matching invoice, with its credits,
						balance and refunds.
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
