"use client"

import { useState } from "react"

import {
	getCompanyBiDataset,
	type CompanyBiDataset,
	type CompanyBiDatasetKey,
	type CompanyBiVisualization,
	type CompanyBiWidget,
} from "@repo/contracts/company-bi"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/core/components/ui/command"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"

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
	const accounts = datasets.filter(item => item.account)
	const initialAccount =
		accounts.find(item => item.account?.active && item.account.posting) ?? accounts[0]
	const [sourceOpen, setSourceOpen] = useState(false)
	const [title, setTitle] = useState(widget?.title ?? initialAccount?.label ?? "Account activity")
	const [datasetKey, setDatasetKey] = useState<CompanyBiDatasetKey>(
		widget?.datasetKey ?? initialAccount?.key ?? "profitability-trend"
	)
	const [visualization, setVisualization] = useState<CompanyBiVisualization>(
		widget?.visualization ?? "area"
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
	const dataset =
		widget || initialAccount ? datasets.find(item => item.key === datasetKey) : undefined

	function chooseDataset(key: CompanyBiDatasetKey) {
		const next = getCompanyBiDataset(key)
		setDatasetKey(key)
		setTitle(datasets.find(item => item.key === key)?.label ?? next.label)
		setSourceOpen(false)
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
						Choose a Chart of Accounts entry to visualize its posted Books activity.
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={event => {
						event.preventDefault()
						if (!dataset || (!widget && !dataset.account)) {
							setError("Choose an account from the company's Chart of Accounts.")
							return
						}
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
							<div className="grid min-w-0 gap-2">
								<label id="bi-widget-dataset-label">Data source · Chart of Accounts</label>
								<Popover open={sourceOpen} onOpenChange={setSourceOpen}>
									<PopoverTrigger
										render={
											<Button
												type="button"
												variant="outline"
												role="combobox"
												aria-expanded={sourceOpen}
												aria-labelledby="bi-widget-dataset-label"
												className="h-auto min-h-10 w-full justify-between whitespace-normal text-left"
											/>
										}
									>
										{dataset?.label ?? "Select an account"}
										<span aria-hidden="true">⌄</span>
									</PopoverTrigger>
									<PopoverContent align="start" className="w-[var(--anchor-width)] min-w-64 p-0">
										<Command>
											<CommandInput placeholder="Search account code or name…" />
											<CommandList>
												<CommandEmpty>
													{accounts.length
														? "No matching accounts."
														: "No company accounts available. Check Chart of Accounts setup."}
												</CommandEmpty>
												{[...new Set(accounts.map(item => item.account!.type))].sort().map(type => (
													<CommandGroup
														key={type}
														heading={type
															.replaceAll("_", " ")
															.replace(/^./, value => value.toUpperCase())}
													>
														{accounts
															.filter(item => item.account?.type === type)
															.map(item => (
																<CommandItem
																	key={item.key}
																	data-checked={datasetKey === item.key}
																	className="data-[selected=false]:bg-transparent"
																	value={`${item.label} ${item.key}`}
																	onSelect={() => chooseDataset(item.key)}
																>
																	<span className="min-w-0 flex-1 whitespace-normal">
																		{item.label}
																		{!item.account!.active && (
																			<span className="text-muted-foreground"> · Inactive</span>
																		)}
																		{!item.account!.posting && (
																			<span className="text-muted-foreground"> · Non-posting</span>
																		)}
																	</span>
																</CommandItem>
															))}
													</CommandGroup>
												))}
												{widget && !widget.datasetKey.startsWith("account:") && (
													<CommandGroup heading="Current summary">
														<CommandItem
															value={widget.datasetKey}
															onSelect={() => chooseDataset(widget.datasetKey)}
														>
															{getCompanyBiDataset(widget.datasetKey).label}
														</CommandItem>
													</CommandGroup>
												)}
											</CommandList>
										</Command>
									</PopoverContent>
								</Popover>
							</div>
							<p className={styles.fieldDescription}>{dataset?.detail ?? catalog.description}</p>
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
						<Card className={styles.previewPanel}>
							<CardHeader className="px-0">
								<div className={styles.previewCaption}>
									<span className={styles.liveDot} />
									Live preview · company data
								</div>
								<CardTitle>{title || "Untitled widget"}</CardTitle>
							</CardHeader>
							<CardContent className={`${styles.previewChart} px-0`}>
								<BiWidgetView widget={draft} dataset={dataset} />
							</CardContent>
						</Card>
					</div>
					<DialogFooter className={styles.editorFooter}>
						<Button type="button" variant="outline" onClick={onClose}>
							Cancel
						</Button>
						<Button type="submit" disabled={!dataset || (!widget && !dataset.account)}>
							{widget ? "Update widget" : "Add to dashboard"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	)
}
