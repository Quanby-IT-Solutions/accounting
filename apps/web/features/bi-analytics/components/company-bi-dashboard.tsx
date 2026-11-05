"use client"

import { useState } from "react"
import { toast } from "sonner"

import type {
	CompanyBiDefinition,
	CompanyBiFilters,
	CompanyBiSnapshot,
	CompanyBiWidget,
} from "@repo/contracts/company-bi"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

import {
	companyBiDatePreset,
	defaultCompanyBiFilters,
	type CompanyBiDatePreset,
} from "../lib/company-bi-format"
import { BiDashboardCanvas } from "./bi-dashboard-canvas"
import { BiIcon } from "./bi-icon"
import { appendBiWidget, resizeBiWidget, updateBiWidget, type BiWidgetSize } from "./bi-layout"
import { BiWidgetEditor } from "./bi-widget-editor"
import { BiWidgetView, type BiRecordSelection } from "./bi-widget-view"
import styles from "./company-bi-dashboard.module.css"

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
	onExport: (format: "pdf" | "xlsx") => void
	exporting: boolean
}

export function CompanyBiDashboardView(props: CompanyBiDashboardViewProps) {
	const { definition, snapshot, filters, onFiltersChange, canEdit, saveStatus } = props
	const [customizing, setCustomizing] = useState(false)
	const [editor, setEditor] = useState<{ widget?: CompanyBiWidget; epoch: number } | null>(null)
	const [expanded, setExpanded] = useState<CompanyBiWidget | null>(null)
	const [preset, setPreset] = useState<CompanyBiDatePreset | "custom">("ytd")
	const blocked = saveStatus === "error" || saveStatus === "conflict"
	const invalidDates = !filters.dateFrom || !filters.dateTo || filters.dateFrom > filters.dateTo
	const datasets = snapshot?.datasets ?? []
	const branches = props.branches ?? snapshot?.branches ?? []
	const unavailableCount = datasets.filter(item => item.status === "unavailable").length
	const savedLabel =
		saveStatus === "saving"
			? "Saving changes…"
			: saveStatus === "error"
				? "Changes not saved"
				: saveStatus === "conflict"
					? "Layout changed elsewhere"
					: "All changes saved"

	function commit(next: CompanyBiDefinition) {
		try {
			props.onCommit(next)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to update this layout.")
		}
	}

	function saveWidget(widget: CompanyBiWidget, size: BiWidgetSize, sizeChanged: boolean) {
		if (!definition) return
		try {
			const exists = definition.widgets.some(item => item.id === widget.id)
			const updated = exists ? updateBiWidget(definition, widget) : null
			const next = updated
				? sizeChanged
					? resizeBiWidget(updated, widget.id, size, "lg")
					: updated
				: appendBiWidget(definition, widget, size)
			props.onCommit(next)
			setEditor(null)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to save the widget.")
		}
	}

	function duplicateWidget(widget: CompanyBiWidget) {
		if (!definition) return
		try {
			commit(
				appendBiWidget(
					definition,
					{ ...widget, id: crypto.randomUUID(), title: `${widget.title} copy`.slice(0, 100) },
					"medium"
				)
			)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to duplicate this widget.")
		}
	}

	return (
		<section className={`psms-module-page ${styles.page}`}>
			<header className={styles.pageHeader}>
				<div>
					<p className={styles.eyebrow}>
						<BiIcon name="chart" />
						Shared company dashboard
					</p>
					<h1>Business intelligence</h1>
					<p className={styles.subtitle}>
						Understand performance. Follow the numbers. Decide with confidence.
					</p>
				</div>
				<div className={styles.headerActions}>
					<Button variant="outline" onClick={props.onRefresh} disabled={props.refreshing}>
						<BiIcon name="refresh" />
						{props.refreshing ? "Refreshing…" : "Refresh"}
					</Button>
					<Button
						variant="outline"
						onClick={() => props.onExport("pdf")}
						disabled={
							!snapshot ||
							props.exporting ||
							props.refreshing ||
							props.loading ||
							!!props.error ||
							saveStatus !== "saved" ||
							invalidDates
						}
					>
						<BiIcon name="download" />
						PDF
					</Button>
					<Button
						variant="outline"
						onClick={() => props.onExport("xlsx")}
						disabled={
							!snapshot ||
							props.exporting ||
							props.refreshing ||
							props.loading ||
							!!props.error ||
							saveStatus !== "saved" ||
							invalidDates
						}
					>
						XLSX
					</Button>
					{canEdit && (
						<Button
							onClick={() => setEditor({ epoch: Date.now() })}
							disabled={!definition || blocked || (definition?.widgets.length ?? 0) >= 24}
						>
							<BiIcon name="add" />
							Create widget
						</Button>
					)}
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

			<div className={styles.canvasToolbar}>
				<div className={styles.dataStamp}>
					<span className={styles.liveDot} />
					<span>
						{snapshot
							? `Updated ${new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }).format(new Date(snapshot.generatedAt))}`
							: "Connecting to company records"}
					</span>
					<span className={styles.stampDivider}>·</span>
					<span>PHP · Philippine business dates</span>
				</div>
				<div className={styles.layoutTools}>
					{canEdit && (
						<span className={styles.saveStatus} data-state={saveStatus} role="status">
							{saveStatus === "saved" && <BiIcon name="check" />}
							{savedLabel}
						</span>
					)}
					{canEdit && (
						<Button
							variant={customizing ? "secondary" : "ghost"}
							size="sm"
							aria-pressed={customizing}
							onClick={() => setCustomizing(value => !value)}
							disabled={blocked}
						>
							<BiIcon name="settings" />
							{customizing ? "Done arranging" : "Customize"}
						</Button>
					)}
				</div>
			</div>
			{customizing && canEdit && (
				<p className={styles.arrangeHint}>
					Drag widgets using their handles, resize a corner, or use the widget menu. Each completed
					change saves automatically.
				</p>
			)}
			{definition ? (
				definition.widgets.length ? (
					<BiDashboardCanvas
						definition={definition}
						datasets={datasets}
						customizing={customizing}
						canEdit={canEdit}
						blocked={blocked}
						loading={props.loading}
						onChange={commit}
						onEdit={widget => setEditor({ widget, epoch: Date.now() })}
						onDuplicate={duplicateWidget}
						onExpand={setExpanded}
						onRecords={props.onRecords}
					/>
				) : (
					<div className={styles.emptyDashboard}>
						<BiIcon name="chart" />
						<h2>Your canvas is ready</h2>
						<p>
							{canEdit
								? "Add your first widget to start exploring company performance."
								: "A company admin can add charts and metrics to this shared dashboard."}
						</p>
						{canEdit && (
							<Button onClick={() => setEditor({ epoch: Date.now() })} disabled={blocked}>
								<BiIcon name="add" />
								Create widget
							</Button>
						)}
					</div>
				)
			) : props.loading ? (
				<div
					className={styles.canvasSkeleton}
					role="status"
					aria-label="Loading company dashboard"
				/>
			) : null}
			<p className={styles.dataFootnote}>
				Revenue and expenses follow posted ledger entries, including adjustments. Current net
				receivables and payables use all posted dates through now.
			</p>

			{editor && definition && (
				<BiWidgetEditor
					key={`${editor.widget?.id ?? "new"}:${editor.epoch}`}
					widget={editor.widget}
					initialSize={
						editor.widget
							? (definition.layouts.lg.find(item => item.i === editor.widget?.id)?.w ?? 6) <= 4
								? "small"
								: (definition.layouts.lg.find(item => item.i === editor.widget?.id)?.w ?? 6) <= 6
									? "medium"
									: "wide"
							: "medium"
					}
					datasets={datasets}
					onClose={() => setEditor(null)}
					onSave={saveWidget}
				/>
			)}
			{expanded && (
				<Dialog
					open
					onOpenChange={open => {
						if (!open) setExpanded(null)
					}}
				>
					<DialogContent className={styles.expandedDialog}>
						<DialogHeader>
							<DialogTitle>{expanded.title}</DialogTitle>
							<DialogDescription>
								{datasets.find(item => item.key === expanded.datasetKey)?.detail ??
									"Company accounting data for the current selection."}
							</DialogDescription>
						</DialogHeader>
						<div className={styles.expandedChart}>
							<BiWidgetView
								widget={expanded}
								dataset={datasets.find(item => item.key === expanded.datasetKey)}
								onRecords={selection => {
									setExpanded(null)
									props.onRecords(selection)
								}}
							/>
						</div>
						<Button
							variant="outline"
							onClick={() => {
								props.onRecords({ datasetKey: expanded.datasetKey })
								setExpanded(null)
							}}
						>
							View underlying records
						</Button>
					</DialogContent>
				</Dialog>
			)}
		</section>
	)
}
