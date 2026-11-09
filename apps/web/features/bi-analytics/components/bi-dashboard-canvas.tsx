"use client"

import { useState } from "react"
import GridLayout, { useContainerWidth, type Layout } from "react-grid-layout"

import "react-grid-layout/css/styles.css"
import "react-resizable/css/styles.css"

import {
	getCompanyBiDataset,
	type CompanyBiDataset,
	type CompanyBiDefinition,
	type CompanyBiWidget,
} from "@repo/contracts/company-bi"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader } from "@/core/components/ui/card"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"

import { BiIcon } from "./bi-icon"
import {
	BI_COLUMNS,
	biBreakpoint,
	biLayoutFor,
	moveBiWidget,
	removeBiWidget,
	resizeBiWidget,
	type BiWidgetSize,
} from "./bi-layout"
import { biMoney, BiWidgetView, type BiRecordSelection } from "./bi-widget-view"
import styles from "./company-bi-dashboard.module.css"

export function BiDashboardCanvas({
	definition,
	totalWidgetCount = definition.widgets.length,
	datasets,
	customizing,
	canEdit,
	blocked,
	loading,
	onChange,
	onEdit,
	onDuplicate,
	onExpand,
	onRecords,
}: {
	definition: CompanyBiDefinition
	totalWidgetCount?: number
	datasets: CompanyBiDataset[]
	customizing: boolean
	canEdit: boolean
	blocked: boolean
	loading: boolean
	onChange: (definition: CompanyBiDefinition) => void
	onEdit: (widget: CompanyBiWidget) => void
	onDuplicate: (widget: CompanyBiWidget) => void
	onExpand: (widget: CompanyBiWidget) => void
	onRecords: (selection: BiRecordSelection) => void
}) {
	const { width, containerRef, mounted } = useContainerWidth()
	const [announcement, setAnnouncement] = useState("")
	const breakpoint = biBreakpoint(width)
	const columns = BI_COLUMNS[breakpoint]
	const layout = biLayoutFor(definition, breakpoint)
	const editable = canEdit && customizing && !blocked

	function commitLayout(next: Layout) {
		if (!editable) return
		const clean = next.map(({ i, x, y, w, h }) => ({ i, x, y, w, h }))
		if (JSON.stringify(clean) === JSON.stringify(layout)) return
		onChange({ ...definition, layouts: { ...definition.layouts, [breakpoint]: clean } })
		setAnnouncement("Widget position and size updated. Saving dashboard.")
	}

	function resize(widget: CompanyBiWidget, size: BiWidgetSize) {
		onChange(resizeBiWidget(definition, widget.id, size, breakpoint))
		setAnnouncement(`${widget.title} resized to ${size}. Saving dashboard.`)
	}

	return (
		<div ref={containerRef} className={styles.canvas} data-customizing={editable || undefined}>
			<p className="sr-only" aria-live="polite">
				{announcement}
			</p>
			{!mounted ? (
				<div
					className={styles.canvasSkeleton}
					role="status"
					aria-label="Preparing dashboard layout"
				/>
			) : (
				<GridLayout
					width={width}
					layout={layout.map(item => ({
						...item,
						minW: Math.min(
							columns,
							definition.widgets.find(widget => widget.id === item.i)?.visualization === "metric"
								? 2
								: 3
						),
						minH:
							definition.widgets.find(widget => widget.id === item.i)?.visualization === "metric"
								? 2
								: 5,
						maxH: 12,
					}))}
					gridConfig={{
						cols: columns,
						rowHeight: 48,
						margin: [16, 16],
						containerPadding: [0, 0],
						maxRows: 212,
					}}
					dragConfig={{
						enabled: editable,
						handle: ".bi-widget-drag",
						cancel: "a,input,select,textarea,button:not(.bi-widget-drag),.recharts-wrapper",
						allowMobileScroll: true,
					}}
					resizeConfig={{ enabled: editable, handles: ["se"] }}
					onDragStop={commitLayout}
					onResizeStop={commitLayout}
				>
					{definition.widgets.map(widget => {
						const dataset = datasets.find(item => item.key === widget.datasetKey)
						const catalog = getCompanyBiDataset(widget.datasetKey)
						return (
							<Card
								key={widget.id}
								className={styles.widget}
								data-widget-id={widget.id}
								data-overview-source={
									widget.visualization === "metric" ? widget.datasetKey : undefined
								}
								data-visualization={widget.visualization}
								aria-label={widget.title}
							>
								<CardHeader className={styles.widgetHeader}>
									{editable && (
										<button
											type="button"
											className={`bi-widget-drag ${styles.dragHandle}`}
											aria-label={`Drag ${widget.title}. Use the widget menu for keyboard movement.`}
										>
											<BiIcon name="grip" />
										</button>
									)}
									<div className={styles.widgetHeading}>
										<h2>{widget.title}</h2>
										{dataset?.current && <span className={styles.currentBadge}>As of now</span>}
									</div>
									<span
										className={styles.sourceInfo}
										title={dataset?.detail ?? catalog.description}
									>
										<BiIcon name="info" />
										<span className="sr-only">{dataset?.detail ?? catalog.description}</span>
									</span>
									<Button
										variant="ghost"
										size="icon-sm"
										aria-label={`Full screen ${widget.title}`}
										onClick={() => onExpand(widget)}
									>
										<BiIcon name="expand" />
									</Button>
									<DropdownMenu>
										<DropdownMenuTrigger
											render={
												<Button
													variant="ghost"
													size="icon-sm"
													aria-label={`Options for ${widget.title}`}
												/>
											}
										>
											<BiIcon name="more" />
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end" className="w-48">
											<DropdownMenuItem
												onClick={() => onRecords({ datasetKey: widget.datasetKey })}
											>
												View records
											</DropdownMenuItem>
											<DropdownMenuItem onClick={() => onExpand(widget)}>
												Enlarge widget
											</DropdownMenuItem>
											{canEdit && (
												<>
													<DropdownMenuSeparator />
													<DropdownMenuItem disabled={blocked} onClick={() => onEdit(widget)}>
														Edit widget
													</DropdownMenuItem>
													<DropdownMenuItem
														disabled={blocked || totalWidgetCount >= 24}
														onClick={() => onDuplicate(widget)}
													>
														Duplicate widget
													</DropdownMenuItem>
												</>
											)}
											{editable && (
												<>
													<DropdownMenuSeparator />
													<DropdownMenuItem
														onClick={() => {
															onChange(moveBiWidget(definition, widget.id, -1, breakpoint))
															setAnnouncement(`${widget.title} moved earlier. Saving dashboard.`)
														}}
													>
														Move earlier
													</DropdownMenuItem>
													<DropdownMenuItem
														onClick={() => {
															onChange(moveBiWidget(definition, widget.id, 1, breakpoint))
															setAnnouncement(`${widget.title} moved later. Saving dashboard.`)
														}}
													>
														Move later
													</DropdownMenuItem>
													{(["small", "medium", "wide"] as const).map(size => (
														<DropdownMenuItem key={size} onClick={() => resize(widget, size)}>
															{size.charAt(0).toUpperCase() + size.slice(1)} size
														</DropdownMenuItem>
													))}
												</>
											)}
											{canEdit && (
												<>
													<DropdownMenuSeparator />
													<DropdownMenuItem
														variant="destructive"
														disabled={blocked}
														onClick={() => onChange(removeBiWidget(definition, widget.id))}
													>
														Remove widget
													</DropdownMenuItem>
												</>
											)}
										</DropdownMenuContent>
									</DropdownMenu>
								</CardHeader>
								{widget.visualization !== "metric" &&
									dataset?.total !== null &&
									dataset?.total !== undefined && (
										<div className={styles.chartSummary}>
											<strong>{biMoney(dataset.total)}</strong>
											<span>
												{dataset.account
													? "Net movement · selected period"
													: widget.datasetKey === "profitability-trend"
														? "Net profit · selected period"
														: "Total · selected period"}
											</span>
										</div>
									)}
								<CardContent className={styles.widgetContent}>
									<BiWidgetView
										key={widget.datasetKey}
										widget={widget}
										dataset={dataset}
										loading={loading}
										onRecords={onRecords}
									/>
								</CardContent>
							</Card>
						)
					})}
				</GridLayout>
			)}
		</div>
	)
}
