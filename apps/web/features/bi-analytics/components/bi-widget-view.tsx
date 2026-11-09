"use client"

import { useId, useState } from "react"
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Line,
	LineChart,
	Pie,
	PieChart,
	XAxis,
	YAxis,
} from "recharts"

import type {
	CompanyBiDataset,
	CompanyBiDatasetKey,
	CompanyBiWidget,
} from "@repo/contracts/company-bi"

import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/core/components/ui/chart"

import { BiIcon } from "./bi-icon"
import styles from "./company-bi-dashboard.module.css"

export type BiRecordSelection = {
	datasetKey: CompanyBiDatasetKey
	bucketKey?: string
	seriesKey?: string
}

const colors = ["var(--primary)", "var(--chart-2)", "var(--chart-3)", "var(--chart-5)"]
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
	const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "")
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
		}
		const key = point.payload?.key ?? point.activePayload?.[0]?.payload?.key ?? point.key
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
			{ label: item.label, color: colors[index % colors.length] },
		])
	)
	const tooltip = (
		<ChartTooltip
			content={
				<ChartTooltipContent
					indicator="line"
					formatter={(value, name) => (
						<div className="flex min-w-40 items-center justify-between gap-4">
							<span className="text-muted-foreground">{name}</span>
							<span className="font-mono font-medium tabular-nums">{biMoney(String(value))}</span>
						</div>
					)}
				/>
			}
		/>
	)
	const axis = [
		<CartesianGrid key="grid" stroke="var(--border)" strokeDasharray="3 5" vertical={false} />,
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
				<ChartContainer config={config} className="aspect-auto h-full min-h-24 w-full">
					{donut ? (
						<PieChart>
							<Pie
								data={rows.filter(row => !hiddenBuckets.includes(row.key))}
								dataKey={firstSeries.key}
								nameKey="label"
								innerRadius="55%"
								outerRadius="82%"
								paddingAngle={3}
								stroke="var(--card)"
								onClick={(value: unknown) => selectRow(value, firstSeries.key)}
								style={{ cursor: onRecords ? "pointer" : undefined }}
							>
								{rows
									.filter(row => !hiddenBuckets.includes(row.key))
									.map(row => (
										<Cell
											key={row.key}
											fill={colors[rows.findIndex(item => item.key === row.key) % colors.length]}
										/>
									))}
							</Pie>
							{tooltip}
						</PieChart>
					) : widget.visualization === "line" ? (
						<LineChart {...chartProps} onClick={(value: unknown) => selectRow(value)}>
							{axis}
							{tooltip}
							{series.map(item => (
								<Line
									key={item.key}
									name={item.label}
									dataKey={item.key}
									type="monotone"
									stroke={
										colors[
											dataset.series.findIndex(value => value.key === item.key) % colors.length
										]
									}
									strokeWidth={2.5}
									dot={rows.length < 16 ? { r: 3 } : false}
									activeDot={activeDot(item.key)}
									isAnimationActive={false}
								/>
							))}
						</LineChart>
					) : widget.visualization === "area" ? (
						<AreaChart {...chartProps} onClick={(value: unknown) => selectRow(value)}>
							<defs>
								{dataset.series.map((item, index) => (
									<linearGradient
										key={item.key}
										id={`${gradientId}-${item.key}`}
										x1="0"
										y1="0"
										x2="0"
										y2="1"
									>
										<stop offset="5%" stopColor={colors[index % colors.length]} stopOpacity={0.3} />
										<stop
											offset="95%"
											stopColor={colors[index % colors.length]}
											stopOpacity={0.025}
										/>
									</linearGradient>
								))}
							</defs>
							{axis}
							{tooltip}
							{series.map(item => (
								<Area
									key={item.key}
									name={item.label}
									dataKey={item.key}
									type="monotone"
									stroke={
										colors[
											dataset.series.findIndex(value => value.key === item.key) % colors.length
										]
									}
									fill={`url(#${gradientId}-${item.key})`}
									fillOpacity={1}
									activeDot={activeDot(item.key)}
									strokeWidth={2}
									isAnimationActive={false}
								/>
							))}
						</AreaChart>
					) : horizontal ? (
						<BarChart
							{...chartProps}
							layout="vertical"
							margin={{ top: 2, right: 18, left: 4, bottom: 0 }}
						>
							<CartesianGrid stroke="var(--border)" strokeDasharray="3 5" horizontal={false} />
							<XAxis
								type="number"
								tickFormatter={compact}
								axisLine={false}
								tickLine={false}
								tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
							/>
							<YAxis
								dataKey="label"
								type="category"
								width={120}
								axisLine={false}
								tickLine={false}
								tick={({
									x,
									y,
									payload,
								}: {
									x?: number
									y?: number
									payload?: { value: string }
								}) => (
									<text
										x={x}
										y={y}
										dy={3}
										textAnchor="end"
										fill="var(--muted-foreground)"
										fontSize={10}
									>
										<title>{payload?.value}</title>
										{(payload?.value.length ?? 0) > 20
											? `${payload!.value.slice(0, 19)}…`
											: payload?.value}
									</text>
								)}
							/>
							{tooltip}
							{series.map((item, index) => (
								<Bar
									key={item.key}
									name={item.label}
									dataKey={item.key}
									fill={colors[index % colors.length]}
									radius={[0, 4, 4, 0]}
									maxBarSize={28}
									onClick={(value: unknown) => selectRow(value, item.key)}
									isAnimationActive={false}
									style={{ cursor: onRecords ? "pointer" : undefined }}
								/>
							))}
						</BarChart>
					) : (
						<BarChart {...chartProps}>
							{axis}
							{tooltip}
							{series.map(item => (
								<Bar
									key={item.key}
									name={item.label}
									dataKey={item.key}
									fill={
										colors[
											dataset.series.findIndex(value => value.key === item.key) % colors.length
										]
									}
									radius={[4, 4, 0, 0]}
									maxBarSize={36}
									onClick={(value: unknown) => selectRow(value, item.key)}
									isAnimationActive={false}
									style={{ cursor: onRecords ? "pointer" : undefined }}
								/>
							))}
						</BarChart>
					)}
				</ChartContainer>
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
