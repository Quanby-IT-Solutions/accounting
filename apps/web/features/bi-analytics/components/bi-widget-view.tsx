"use client"

import { useState } from "react"
import { CartesianGrid, XAxis, YAxis } from "evil-recharts"

import type {
	CompanyBiDataset,
	CompanyBiDatasetKey,
	CompanyBiWidget,
} from "@repo/contracts/company-bi"

import { EvilAreaChart } from "@/core/components/evilcharts/charts/recharts-area-chart"
import { EvilBarChart } from "@/core/components/evilcharts/charts/recharts-bar-chart"
import { EvilComposedChart } from "@/core/components/evilcharts/charts/recharts-composed-chart"
import { EvilLineChart } from "@/core/components/evilcharts/charts/recharts-line-chart"
import { EvilPieChart } from "@/core/components/evilcharts/charts/recharts-pie-chart"
import { ChartTooltip, ChartTooltipContent } from "@/core/components/evilcharts/ui/recharts-tooltip"

import { BiIcon } from "./bi-icon"
import styles from "./company-bi-dashboard.module.css"

export type BiRecordSelection = {
	datasetKey: CompanyBiDatasetKey
	bucketKey?: string
	seriesKey?: string
}

// Evil Charts visual treatments, adapted to our existing Recharts data and interactions.
const colors = [
	"var(--primary)",
	"var(--chart-2)",
	"var(--chart-3)",
	"var(--chart-4)",
	"var(--chart-5)",
]
export const biMoney = (value: string | number | null | undefined) =>
	value === null || value === undefined || !Number.isFinite(Number(value))
		? "—"
		: new Intl.NumberFormat("en-PH", {
				style: "currency",
				currency: "PHP",
				minimumFractionDigits: 2,
				maximumFractionDigits: 2,
			}).format(Number(value ?? 0))

function compact(value: number) {
	return new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 }).format(
		value
	)
}

type ChartRow = { key: string; label: string; [key: string]: string | number }

export function BiWidgetView({
	widget,
	dataset,
	loading = false,
	onRecords,
}: {
	widget: CompanyBiWidget
	dataset?: CompanyBiDataset
	loading?: boolean
	onRecords?: (selection: BiRecordSelection) => void
}) {
	const [hiddenSeries, setHiddenSeries] = useState<string[]>([])
	const [hiddenBuckets, setHiddenBuckets] = useState<string[]>([])
	if (loading && !dataset)
		return (
			<div role="status" aria-label={`Loading ${widget.title}`} className={styles.chartSkeleton} />
		)
	if (!dataset)
		return <div className={styles.widgetEmpty}>Data is not available. Refresh to try again.</div>
	if (dataset.status === "unavailable")
		return (
			<div
				className={
					widget.visualization === "metric" ? styles.metricUnavailable : styles.widgetEmpty
				}
			>
				{widget.visualization !== "metric" && <BiIcon name="info" />}
				<strong>Source needs attention</strong>
				<p>{dataset.detail}</p>
			</div>
		)
	if (widget.visualization === "metric") {
		const change = dataset.comparison
		const increasing = Number(change?.change ?? 0) > 0
		return (
			<div className={styles.metricBody}>
				<button
					type="button"
					className={styles.metricValue}
					onClick={() => onRecords?.({ datasetKey: widget.datasetKey })}
					disabled={!onRecords}
					aria-label={`${widget.title}: ${biMoney(dataset.total)}. View underlying records`}
				>
					{biMoney(dataset.total)}
				</button>
				{dataset.status === "empty" ? (
					<p className={styles.metricNote}>
						{dataset.current ? "No ledger postings through now" : "No activity in this period"}
					</p>
				) : change && !dataset.current ? (
					<p className={styles.comparison}>
						<span>
							{increasing ? "+" : ""}
							{change.percent === null ? biMoney(change.change) : `${change.percent.toFixed(1)}%`}
						</span>
						vs previous period
					</p>
				) : (
					<p className={styles.metricNote}>
						{dataset.current ? "Current ledger balance · all dates" : dataset.detail}
					</p>
				)}
			</div>
		)
	}
	if (dataset.status === "empty" || dataset.rows.length === 0)
		return (
			<div className={styles.widgetEmpty}>
				<BiIcon name="chart" />
				<strong>No activity for this selection</strong>
				<p>Try another date range or branch.</p>
			</div>
		)
	const rows: ChartRow[] = dataset.rows.map(row => ({
		key: row.key,
		label: row.label,
		...Object.fromEntries(Object.entries(row.values).map(([key, value]) => [key, Number(value)])),
	}))
	const series = dataset.series.filter(item => !hiddenSeries.includes(item.key))
	const firstSeries = dataset.series[0]
	if (!firstSeries)
		return <div className={styles.widgetEmpty}>This source has no chart series.</div>
	function selectRow(value: unknown, seriesKey?: string) {
		if (!onRecords || !value || typeof value !== "object") return
		const point = value as {
			key?: string
			payload?: { key?: string }
			activePayload?: Array<{ payload?: { key?: string } }>
			activeTooltipIndex?: string | number
		}
		const key =
			point.payload?.key ??
			point.activePayload?.[0]?.payload?.key ??
			point.key ??
			(point.activeTooltipIndex !== undefined && point.activeTooltipIndex !== null
				? rows[Number(point.activeTooltipIndex)]?.key
				: undefined)
		if (typeof key === "string")
			onRecords({
				datasetKey: widget.datasetKey,
				bucketKey: key,
				...(seriesKey ? { seriesKey } : {}),
			})
	}
	function activeDot(seriesKey: string) {
		return function BiActiveDot(value: unknown) {
			const point = value as {
				cx?: number
				cy?: number
				stroke?: string
				payload?: { key?: string; label?: string }
			}
			return (
				<circle
					cx={point.cx}
					cy={point.cy}
					r={5}
					fill={point.stroke ?? "var(--primary)"}
					stroke="var(--card)"
					strokeWidth={2}
					role={onRecords ? "button" : undefined}
					tabIndex={onRecords ? 0 : undefined}
					aria-label={`View ${dataset?.series.find(item => item.key === seriesKey)?.label ?? seriesKey} records for ${point.payload?.label ?? "this period"}`}
					style={{ cursor: onRecords ? "pointer" : undefined }}
					onClick={event => {
						event.stopPropagation()
						selectRow(value, seriesKey)
					}}
					onKeyDown={event => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault()
							event.stopPropagation()
							selectRow(value, seriesKey)
						}
					}}
				/>
			)
		}
	}
	if (widget.visualization === "table")
		return (
			<div className={styles.widgetTableViewport}>
				<table className={styles.widgetTable}>
					<thead>
						<tr>
							<th>Group</th>
							{dataset.series.map(item => (
								<th key={item.key}>{item.label}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{dataset.rows.map(row => (
							<tr key={row.key}>
								<td>
									<button
										type="button"
										onClick={() =>
											onRecords?.({ datasetKey: widget.datasetKey, bucketKey: row.key })
										}
										disabled={!onRecords}
									>
										{row.label}
									</button>
								</td>
								{dataset.series.map(item => (
									<td key={item.key}>
										<button
											type="button"
											onClick={() =>
												onRecords?.({
													datasetKey: widget.datasetKey,
													bucketKey: row.key,
													seriesKey: item.key,
												})
											}
											disabled={!onRecords}
										>
											{biMoney(row.values[item.key])}
										</button>
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		)
	const containsNegative = dataset.rows.some(row => Number(row.values[firstSeries.key]) < 0)
	const donut = widget.visualization === "donut" && !containsNegative
	const horizontal = ["revenue-by-customer", "revenue-by-branch", "expenses-by-account"].includes(
		widget.datasetKey
	)
	const chartProps = { data: rows, margin: { top: 8, right: 14, left: 0, bottom: 0 } }
	const config = Object.fromEntries(
		dataset.series.map((item, index) => [
			item.key,
			{ label: item.label, colors: { light: [colors[index % colors.length]!] } },
		])
	)
	const tooltip = (
		<ChartTooltip
			content={
				<ChartTooltipContent
					indicator="dot"
					className="border-border/60 rounded-xl px-3 py-2.5 shadow-lg"
					formatter={(value, name, item) => (
						<div className="flex min-w-40 items-center justify-between gap-4">
							<span className="text-muted-foreground">
								{item.payload?.label && donut ? item.payload.label : name}
							</span>
							<span className="font-mono font-medium tabular-nums">{biMoney(String(value))}</span>
						</div>
					)}
				/>
			}
		/>
	)
	const axis = [
		<CartesianGrid key="grid" stroke="var(--border)" strokeOpacity={0.55} vertical={false} />,
		<XAxis
			key="x"
			dataKey="label"
			tickFormatter={value =>
				/^\d{4}-\d{2}-\d{2}$/.test(String(value))
					? new Intl.DateTimeFormat("en-PH", {
							month: "short",
							day: "numeric",
							timeZone: "UTC",
						}).format(new Date(`${value}T00:00:00Z`))
					: String(value)
			}
			axisLine={false}
			tickLine={false}
			tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
			minTickGap={24}
		/>,
		<YAxis
			key="y"
			width={55}
			tickFormatter={compact}
			axisLine={false}
			tickLine={false}
			tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
		/>,
	]
	return (
		<div className={styles.chartBody}>
			{widget.visualization === "donut" && containsNegative && (
				<p className={styles.chartNotice}>Bar view includes this period’s credit balances.</p>
			)}
			<div className={styles.chartPlot}>
				{donut ? (
					<EvilPieChart<ChartRow>
						className="aspect-auto h-full w-full"
						data={rows
							.map((row, index) => ({ ...row, chartName: `bucket${index}` }))
							.filter(row => !hiddenBuckets.includes(row.key))}
						dataKey={firstSeries.key}
						nameKey="chartName"
						config={Object.fromEntries(
							rows.map((row, index) => [
								`bucket${index}`,
								{ label: row.label, colors: { light: [colors[index % colors.length]!] } },
							])
						)}
					>
						<EvilPieChart.Pie
							innerRadius="64%"
							outerRadius="82%"
							paddingAngle={rows.filter(row => !hiddenBuckets.includes(row.key)).length > 1 ? 3 : 0}
							cornerRadius={6}
							pieProps={{
								isAnimationActive: false,
								onClick: (value: unknown) => selectRow(value, firstSeries.key),
							}}
						/>
						{tooltip}
					</EvilPieChart>
				) : !horizontal &&
				  ["inflow", "outflow", "net"].every(key =>
						dataset.series.some(item => item.key === key)
				  ) ? (
					<EvilComposedChart
						data={rows}
						config={config}
						className="aspect-auto h-full w-full"
						animationType="none"
						chartProps={chartProps}
					>
						{axis}
						{tooltip}
						{series.map(item =>
							item.key === "net" ? (
								<EvilComposedChart.Line
									key={item.key}
									dataKey={item.key}
									curveType="linear"
									strokeVariant="solid"
									lineProps={{ name: item.label, activeDot: activeDot(item.key), strokeWidth: 2 }}
								/>
							) : (
								<EvilComposedChart.Bar
									key={item.key}
									dataKey={item.key}
									variant="gradient"
									barProps={{
										name: item.label,
										maxBarSize: 30,
										onClick: (value: unknown) => selectRow(value, item.key),
									}}
								/>
							)
						)}
					</EvilComposedChart>
				) : widget.visualization === "area" ? (
					<EvilAreaChart
						data={rows}
						config={config}
						className="aspect-auto h-full w-full"
						animationType="none"
						curveType="monotone"
						chartProps={{ ...chartProps, onClick: (value: unknown) => selectRow(value) }}
					>
						{axis}
						{tooltip}
						{series.map(item => (
							<EvilAreaChart.Area
								key={item.key}
								dataKey={item.key}
								variant="gradient"
								strokeVariant="solid"
								strokeWidth={2}
								areaProps={{ dataKey: item.key, name: item.label, activeDot: activeDot(item.key) }}
							/>
						))}
					</EvilAreaChart>
				) : widget.visualization === "line" ? (
					<EvilLineChart
						data={rows}
						config={config}
						className="aspect-auto h-full w-full"
						animationType="none"
						curveType="linear"
						chartProps={{ ...chartProps, onClick: (value: unknown) => selectRow(value) }}
					>
						{axis}
						{tooltip}
						{series.map(item => (
							<EvilLineChart.Line
								key={item.key}
								dataKey={item.key}
								strokeVariant="solid"
								lineProps={{
									name: item.label,
									activeDot: activeDot(item.key),
									dot: rows.length < 16 ? { r: 3, fill: "var(--card)", strokeWidth: 2 } : false,
								}}
							/>
						))}
					</EvilLineChart>
				) : (
					<EvilBarChart
						data={rows}
						config={config}
						className="aspect-auto h-full w-full"
						animationType="none"
						layout={horizontal ? "horizontal" : "vertical"}
						chartProps={{ ...chartProps, barCategoryGap: "25%" }}
					>
						{horizontal ? (
							<>
								<CartesianGrid stroke="var(--border)" strokeOpacity={0.55} horizontal={false} />
								<XAxis type="number" tickFormatter={compact} axisLine={false} tickLine={false} />
								<YAxis
									dataKey="label"
									type="category"
									width={120}
									axisLine={false}
									tickLine={false}
									tickFormatter={value =>
										String(value).length > 20 ? `${String(value).slice(0, 19)}?` : String(value)
									}
								/>
							</>
						) : (
							axis
						)}
						{tooltip}
						{series.map(item => (
							<EvilBarChart.Bar
								key={item.key}
								dataKey={item.key}
								variant="gradient"
								radius={4}
								barProps={{
									name: item.label,
									maxBarSize: 36,
									onClick: (value: unknown) => selectRow(value, item.key),
									isAnimationActive: false,
								}}
							/>
						))}
					</EvilBarChart>
				)}
			</div>
			<div className={styles.chartLegend} aria-label="Chart series">
				{donut
					? rows.map((row, index) => (
							<button
								type="button"
								key={row.key}
								aria-pressed={!hiddenBuckets.includes(row.key)}
								onClick={() =>
									setHiddenBuckets(current =>
										current.includes(row.key)
											? current.filter(key => key !== row.key)
											: current.length < rows.length - 1
												? [...current, row.key]
												: current
									)
								}
							>
								<i style={{ background: colors[index % colors.length] }} />
								{row.label}
							</button>
						))
					: dataset.series.map((item, index) => (
							<button
								type="button"
								key={item.key}
								aria-pressed={!hiddenSeries.includes(item.key)}
								onClick={() =>
									setHiddenSeries(current =>
										current.includes(item.key)
											? current.filter(key => key !== item.key)
											: current.length < dataset.series.length - 1
												? [...current, item.key]
												: current
									)
								}
							>
								<i style={{ background: colors[index % colors.length] }} />
								{item.label}
							</button>
						))}
			</div>
		</div>
	)
}
