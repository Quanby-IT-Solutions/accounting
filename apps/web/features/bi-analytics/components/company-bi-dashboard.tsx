"use client"

import { useState } from "react"
import { toast } from "sonner"

import {
	getCompanyBiOverviewWidgets,
	type CompanyBiDefinition,
	type CompanyBiFilters,
	type CompanyBiSnapshot,
} from "@repo/contracts/company-bi"

import { Button } from "@/core/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"

import { biAccountActivityWidgets, biAccountItemChart } from "../lib/company-bi-chart-template"
import {
	companyBiDatePreset,
	defaultCompanyBiFilters,
	type CompanyBiDatePreset,
} from "../lib/company-bi-format"
import { BiAccountSelector } from "./bi-account-selector"
import { BiAnalyticsCard, BiChartContext } from "./bi-analytics-card"
import { BiFinancialOverview } from "./bi-financial-overview"
import { BiIcon } from "./bi-icon"
import { BiOverview } from "./bi-overview"
import { BiSelectedAccountAllocation } from "./bi-selected-account-allocation"
import { type BiRecordSelection } from "./bi-widget-view"
import styles from "./company-bi-dashboard.module.css"

const periodHighlightKeys = new Set(["revenue", "expenses", "profit", "collections"])

export type CompanyBiDashboardViewProps = {
	definition: CompanyBiDefinition | null
	snapshot?: CompanyBiSnapshot
	branches?: CompanyBiSnapshot["branches"]
	filters: CompanyBiFilters
	onFiltersChange: (filters: CompanyBiFilters) => void
	loading: boolean
	refreshing: boolean
	error: string | null
	canEdit: boolean
	saveStatus: "saved" | "saving" | "error" | "conflict"
	saveError: string | null
	onCommit: (definition: CompanyBiDefinition) => void
	onRetrySave: () => void
	onDiscard: () => void
	onReload: () => void
	onRefresh: () => void
	onRecords: (selection: BiRecordSelection) => void
	onExport: (format: "pdf" | "xlsx" | "print", widgetId?: string) => void
	exporting: boolean
}

export function CompanyBiDashboardView(props: CompanyBiDashboardViewProps) {
	const { definition, snapshot, filters, onFiltersChange, canEdit, saveStatus } = props
	const [preset, setPreset] = useState<CompanyBiDatePreset | "custom">("ytd")
	const blocked = saveStatus === "error" || saveStatus === "conflict"
	const invalidDates = !filters.dateFrom || !filters.dateTo || filters.dateFrom > filters.dateTo
	const exportDisabled =
		!snapshot ||
		props.exporting ||
		props.refreshing ||
		props.loading ||
		!!props.error ||
		saveStatus !== "saved" ||
		invalidDates
	const datasets = props.error || invalidDates ? [] : (snapshot?.datasets ?? [])
	const branches = props.branches ?? snapshot?.branches ?? []
	const unavailableCount = datasets.filter(item => item.status === "unavailable").length
	const accountWidgets =
		definition?.widgets.filter(widget => widget.datasetKey.startsWith("account:")) ?? []
	const highlights = getCompanyBiOverviewWidgets(definition?.widgets ?? []).filter(widget =>
		periodHighlightKeys.has(widget.datasetKey)
	)
	const profitability = definition?.widgets.find(
		widget => widget.datasetKey === "profitability-trend"
	)

	return (
		<BiChartContext.Provider
			value={{ filters, generatedAt: snapshot?.generatedAt, disabled: exportDisabled }}
		>
			<section className={`psms-module-page ${styles.page}`}>
				<header className={styles.pageHeader}>
					<div>
						<p className={styles.eyebrow}>
							<BiIcon name="chart" />
							Shared company dashboard
						</p>
						<h1>Business intelligence</h1>
						<p className={styles.subtitle}>
							Explore your Chart of Accounts through posted Books and General Ledger activity.
						</p>
					</div>
					<div className={styles.headerActions}>
						<Button variant="outline" onClick={props.onRefresh} disabled={props.refreshing}>
							<BiIcon name="refresh" />
							{props.refreshing ? "Refreshing…" : "Refresh"}
						</Button>
						<DropdownMenu>
							<DropdownMenuTrigger render={<Button variant="outline" disabled={exportDisabled} />}>
								<BiIcon name="download" />
								{props.exporting ? "Exporting…" : "Export"}
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								<DropdownMenuItem onClick={() => props.onExport("pdf")}>
									<BiIcon name="download" /> Download PDF
								</DropdownMenuItem>
								<DropdownMenuItem onClick={() => props.onExport("print")}>
									<BiIcon name="print" /> Print / Save as PDF
								</DropdownMenuItem>
								<DropdownMenuItem onClick={() => props.onExport("xlsx")}>
									<BiIcon name="download" /> Download Excel
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</header>

				<div className={styles.filters} aria-label="Analytics filters">
					<label>
						Period
						<select
							className={styles.select}
							value={preset}
							onChange={event => {
								const value = event.target.value as CompanyBiDatePreset | "custom"
								setPreset(value)
								if (value !== "custom") onFiltersChange(companyBiDatePreset(value, filters))
							}}
						>
							<option value="ytd">Year to date</option>
							<option value="this-month">This month</option>
							<option value="last-month">Last month</option>
							<option value="last-90-days">Last 90 days</option>
							<option value="custom">Custom dates</option>
						</select>
					</label>
					<label>
						From
						<input
							className={styles.dateInput}
							type="date"
							value={filters.dateFrom}
							onChange={event => {
								setPreset("custom")
								onFiltersChange({ ...filters, dateFrom: event.target.value })
							}}
						/>
					</label>
					<label>
						To
						<input
							className={styles.dateInput}
							type="date"
							value={filters.dateTo}
							onChange={event => {
								setPreset("custom")
								onFiltersChange({ ...filters, dateTo: event.target.value })
							}}
						/>
					</label>
					<label>
						Branch
						<select
							className={styles.select}
							value={filters.branchId ?? "all"}
							onChange={event =>
								onFiltersChange({
									...filters,
									branchId: event.target.value === "all" ? undefined : Number(event.target.value),
								})
							}
						>
							<option value="all">All company branches</option>
							{branches.map(branch => (
								<option key={branch.id} value={branch.id}>
									{branch.name}
								</option>
							))}
						</select>
					</label>
					<label>
						Group by
						<select
							className={styles.select}
							value={filters.granularity}
							onChange={event =>
								onFiltersChange({
									...filters,
									granularity: event.target.value as CompanyBiFilters["granularity"],
								})
							}
						>
							<option value="day">Day</option>
							<option value="week">Week</option>
							<option value="month">Month</option>
						</select>
					</label>
					<div className={styles.accountFilter}>
						<span id="bi-accounts-filter-label">Accounts</span>
						<BiAccountSelector
							definition={definition ?? { widgets: [], layouts: { lg: [] } }}
							datasets={snapshot?.datasets ?? []}
							disabled={
								!canEdit ||
								!definition ||
								!snapshot ||
								blocked ||
								saveStatus === "saving" ||
								props.loading ||
								props.refreshing ||
								!!props.error ||
								invalidDates
							}
							onChange={next => {
								try {
									props.onCommit(next)
								} catch (error) {
									toast.error(
										error instanceof Error ? error.message : "Unable to save account selection."
									)
								}
							}}
						/>
					</div>
					<button
						type="button"
						className={styles.resetFilters}
						onClick={() => {
							setPreset("ytd")
							onFiltersChange(defaultCompanyBiFilters())
						}}
					>
						Reset filters
					</button>
				</div>
				{invalidDates && (
					<p className={styles.errorBanner} role="alert">
						Choose a valid date range. The start date must come before the end date.
					</p>
				)}
				{props.error && (
					<div className={styles.errorBanner} role="alert">
						<span>{props.error}</span>
						<Button variant="outline" size="sm" onClick={props.onRefresh}>
							Try again
						</Button>
					</div>
				)}
				{blocked && (
					<div className={styles.errorBanner} role="alert">
						<span>{props.saveError ?? "Your layout changes could not be saved."}</span>
						<div className={styles.inlineActions}>
							{saveStatus === "conflict" ? (
								<Button size="sm" onClick={props.onReload}>
									Reload latest layout
								</Button>
							) : (
								<>
									<Button size="sm" onClick={props.onRetrySave}>
										Retry save
									</Button>
									<Button variant="outline" size="sm" onClick={props.onDiscard}>
										Discard unsaved changes
									</Button>
								</>
							)}
						</div>
					</div>
				)}
				{!props.error && unavailableCount > 0 && (
					<p className={styles.sourceBanner}>
						<BiIcon name="info" />
						Some ledger sources need attention. Affected widgets explain what is missing.
					</p>
				)}

				{!props.error && !invalidDates && (
					<BiOverview
						heading="Financial Highlights"
						widgets={highlights}
						datasets={datasets}
						loading={props.loading}
						onRecords={props.onRecords}
					>
						{profitability && (
							<BiAnalyticsCard
								widget={profitability}
								dataset={datasets.find(item => item.key === profitability.datasetKey)}
								loading={props.loading}
								onRecords={props.onRecords}
							/>
						)}
					</BiOverview>
				)}

				{accountWidgets.length > 0 ? (
					<div
						className="my-6 grid min-w-0 gap-4 md:grid-cols-2"
						aria-label="Selected account charts"
					>
						<BiSelectedAccountAllocation
							accounts={datasets.filter(
								item =>
									item.account && accountWidgets.some(widget => widget.datasetKey === item.key)
							)}
							dateTo={filters.dateTo}
						/>
						{biAccountActivityWidgets(accountWidgets).map(widget => {
							const dataset = datasets.find(item => item.key === widget.datasetKey)
							const chart = biAccountItemChart(dataset, datasets)
							return (
								<BiAnalyticsCard
									key={widget.id}
									widget={{
										...widget,
										title:
											widget.visualization === "metric" ? `${widget.title} activity` : widget.title,
										visualization: chart.visualization,
									}}
									dataset={chart.dataset}
									loading={props.loading}
									showSummary
									onRecords={props.onRecords}
								/>
							)
						})}
					</div>
				) : (
					<BiFinancialOverview
						datasets={datasets}
						dateTo={filters.dateTo}
						loading={props.loading}
						onRecords={props.onRecords}
					/>
				)}
			</section>
		</BiChartContext.Provider>
	)
}
