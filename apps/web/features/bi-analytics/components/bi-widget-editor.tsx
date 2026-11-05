"use client"

import { useState } from "react"

import {
	COMPANY_BI_DATASETS,
	getCompanyBiDataset,
	type CompanyBiDataset,
	type CompanyBiDatasetKey,
	type CompanyBiVisualization,
	type CompanyBiWidget,
} from "@repo/contracts/company-bi"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"

import type { BiWidgetSize } from "./bi-layout"
import { BiWidgetView } from "./bi-widget-view"
import styles from "./company-bi-dashboard.module.css"

export const BI_VISUALIZATION_LABELS: Record<CompanyBiVisualization, string> = {
	metric: "Metric card",
	bar: "Bar chart",
	line: "Line chart",
	area: "Area chart",
	donut: "Donut chart",
	table: "Data table",
}

export function BiWidgetEditor({
	widget,
	initialSize = "medium",
	datasets,
	onClose,
	onSave,
}: {
	widget?: CompanyBiWidget
	initialSize?: BiWidgetSize
	datasets: CompanyBiDataset[]
	onClose: () => void
	onSave: (widget: CompanyBiWidget, size: BiWidgetSize, sizeChanged: boolean) => void
}) {
	const [title, setTitle] = useState(widget?.title ?? "Revenue trend")
	const [datasetKey, setDatasetKey] = useState<CompanyBiDatasetKey>(
		widget?.datasetKey ?? "profitability-trend"
	)
	const [visualization, setVisualization] = useState<CompanyBiVisualization>(
		widget?.visualization ?? "bar"
	)
	const [size, setSize] = useState<BiWidgetSize>(initialSize)
	const [sizeChanged, setSizeChanged] = useState(false)
	const [error, setError] = useState("")
	const catalog = getCompanyBiDataset(datasetKey)
	const draft: CompanyBiWidget = {
		id: widget?.id ?? "00000000-0000-4000-8000-000000000001",
		title,
		datasetKey,
		visualization,
	}
	const dataset = datasets.find(item => item.key === datasetKey)

	function chooseDataset(key: CompanyBiDatasetKey) {
		const next = getCompanyBiDataset(key)
		setDatasetKey(key)
		setTitle(next.label)
		if (!next.visualizations.includes(visualization)) setVisualization(next.visualizations[0]!)
		setError("")
	}

	return (
		<Dialog
			open
			onOpenChange={open => {
				if (!open) onClose()
			}}
		>
			<DialogContent className={styles.editorDialog}>
				<DialogHeader>
					<DialogTitle>{widget ? "Edit widget" : "Create a widget"}</DialogTitle>
					<DialogDescription>
						Choose a company data source and how you want to see it.
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={event => {
						event.preventDefault()
						if (!title.trim()) {
							setError("Enter a widget title.")
							return
						}
						onSave(
							{ ...draft, id: widget?.id ?? crypto.randomUUID(), title: title.trim() },
							size,
							sizeChanged
						)
					}}
				>
					<div className={styles.editorGrid}>
						<div className={styles.editorFields}>
							<label htmlFor="bi-widget-title">
								Widget title
								<Input
									id="bi-widget-title"
									value={title}
									maxLength={100}
									onChange={event => setTitle(event.target.value)}
									autoFocus
								/>
							</label>
							<label htmlFor="bi-widget-dataset">
								Data source
								<select
									id="bi-widget-dataset"
									className={styles.select}
									value={datasetKey}
									onChange={event => chooseDataset(event.target.value as CompanyBiDatasetKey)}
								>
									{COMPANY_BI_DATASETS.map(item => (
										<option key={item.key} value={item.key}>
											{item.label}
										</option>
									))}
								</select>
							</label>
							<p className={styles.fieldDescription}>{catalog.description}</p>
							<label htmlFor="bi-widget-visualization">
								Visualization
								<select
									id="bi-widget-visualization"
									className={styles.select}
									value={visualization}
									onChange={event => setVisualization(event.target.value as CompanyBiVisualization)}
								>
									{catalog.visualizations.map(value => (
										<option key={value} value={value}>
											{BI_VISUALIZATION_LABELS[value]}
										</option>
									))}
								</select>
							</label>
							<label htmlFor="bi-widget-size">
								{widget ? "Desktop size" : "Starting size"}
								<select
									id="bi-widget-size"
									className={styles.select}
									value={size}
									onChange={event => {
										setSize(event.target.value as BiWidgetSize)
										setSizeChanged(true)
									}}
								>
									<option value="small">Small · one third</option>
									<option value="medium">Medium · half width</option>
									<option value="wide">Wide · full width</option>
								</select>
							</label>
							<p className={styles.fieldDescription}>
								{catalog.current
									? "This source shows the current balance, regardless of the date range."
									: "Uses the dashboard’s selected dates, branch, and grouping."}
							</p>
							{error && (
								<p role="alert" className={styles.formError}>
									{error}
								</p>
							)}
						</div>
						<div className={styles.previewPanel}>
							<div className={styles.previewCaption}>
								<span className={styles.liveDot} />
								Live preview · company data
							</div>
							<h3>{title || "Untitled widget"}</h3>
							<div className={styles.previewChart}>
								<BiWidgetView widget={draft} dataset={dataset} />
							</div>
						</div>
					</div>
					<DialogFooter className={styles.editorFooter}>
						<Button type="button" variant="outline" onClick={onClose}>
							Cancel
						</Button>
						<Button type="submit">{widget ? "Update widget" : "Add to dashboard"}</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	)
}
