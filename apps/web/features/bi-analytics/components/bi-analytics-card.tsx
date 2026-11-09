"use client"

import { createContext, useContext, useState } from "react"
import { toast } from "sonner"

import type {
	CompanyBiDataset,
	CompanyBiFilters,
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
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"

import { downloadBiChart } from "../lib/company-bi-chart-export"
import { openCompanyBiPrintWindow } from "../lib/company-bi-export"
import { BiIcon } from "./bi-icon"
import { BiWidgetView, type BiRecordSelection } from "./bi-widget-view"

export const BiChartContext = createContext<{
	filters?: CompanyBiFilters
	generatedAt?: string
	disabled?: boolean
}>({})

export function BiAnalyticsCard({
	widget,
	dataset,
	loading = false,
	showSummary = false,
	onRecords,
}: {
	widget: CompanyBiWidget
	dataset?: CompanyBiDataset
	loading?: boolean
	showSummary?: boolean
	onRecords?: (selection: BiRecordSelection) => void
}) {
	const context = useContext(BiChartContext)
	const [expanded, setExpanded] = useState(false)
	const [exporting, setExporting] = useState(false)
	const detail = dataset?.detail ?? "Posted company ledger data for the current selection."
	const disabled = context.disabled || exporting || loading || !dataset

	async function exportChart(format: "pdf" | "xlsx" | "print") {
		if (disabled || !dataset) return
		let printWindow: Window | undefined
		try {
			if (format === "print") printWindow = openCompanyBiPrintWindow()
			setExporting(true)
			await downloadBiChart({
				dataset,
				widget,
				filters: context.filters,
				generatedAt: context.generatedAt,
				format: format === "print" ? "pdf" : format,
				printWindow,
			})
		} catch (error) {
			printWindow?.close()
			toast.error(error instanceof Error ? error.message : "Unable to export this chart.")
		} finally {
			setExporting(false)
		}
	}

	function controls(fullScreen = false) {
		return (
			<div className="flex shrink-0 items-center gap-1" aria-label={`Actions for ${widget.title}`}>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label={`Information about ${widget.title}`}
							/>
						}
					>
						<BiIcon name="info" />
					</TooltipTrigger>
					<TooltipContent>{detail}</TooltipContent>
				</Tooltip>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`${fullScreen ? "Exit full screen" : "Full screen"} ${widget.title}`}
					onClick={() => setExpanded(!fullScreen)}
				>
					<BiIcon name={fullScreen ? "collapse" : "expand"} />
				</Button>
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="icon-sm"
								disabled={disabled}
								aria-label={`Download ${widget.title}`}
							/>
						}
					>
						<BiIcon name="download" />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onClick={() => void exportChart("pdf")}>
							Download PDF
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => void exportChart("xlsx")}>
							Download Excel
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
				<Button
					variant="ghost"
					size="icon-sm"
					disabled={disabled}
					aria-label={`Print ${widget.title}`}
					onClick={() => void exportChart("print")}
				>
					<BiIcon name="print" />
				</Button>
			</div>
		)
	}

	function content(fullScreen = false) {
		return (
			<>
				{showSummary && dataset && dataset.status !== "unavailable" && dataset.total !== null && (
					<div className="mb-4">
						<p className="text-muted-foreground mb-1 text-xs">Net movement for selected period</p>
						<BiWidgetView
							widget={{ ...widget, visualization: "metric" }}
							dataset={dataset}
							onRecords={onRecords}
						/>
					</div>
				)}
				<div className={fullScreen ? "min-h-80 flex-1" : "h-80"}>
					<BiWidgetView widget={widget} dataset={dataset} loading={loading} onRecords={onRecords} />
				</div>
			</>
		)
	}

	return (
		<>
			<article
				className="bg-card flex h-full min-w-0 flex-col rounded-2xl border p-5"
				aria-label={widget.title}
			>
				<div className="mb-4 flex flex-wrap items-start justify-between gap-2">
					<h2 className="min-w-0 flex-1 font-semibold">{widget.title}</h2>
					{controls()}
				</div>
				{content()}
			</article>
			<Dialog open={expanded} onOpenChange={setExpanded}>
				<DialogContent
					className="flex h-[calc(100dvh-2rem)] max-h-none! w-[calc(100vw-2rem)] max-w-none! flex-col"
					showCloseButton={false}
				>
					<DialogHeader>
						<div className="flex flex-wrap items-start justify-between gap-2">
							<DialogTitle>{widget.title}</DialogTitle>
							{controls(true)}
						</div>
						<DialogDescription>{detail}</DialogDescription>
					</DialogHeader>
					{content(true)}
				</DialogContent>
			</Dialog>
		</>
	)
}
