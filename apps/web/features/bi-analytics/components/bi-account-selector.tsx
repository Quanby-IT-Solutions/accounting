"use client"

import { useState } from "react"

import type { CompanyBiDataset, CompanyBiDefinition } from "@repo/contracts/company-bi"

import { Button } from "@/core/components/ui/button"
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/core/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"

import { biAccountChartType } from "../lib/company-bi-chart-template"
import { appendBiWidget, removeBiWidget } from "./bi-layout"

export function BiAccountSelector({
	definition,
	datasets,
	disabled,
	onChange,
}: {
	definition: CompanyBiDefinition
	datasets: CompanyBiDataset[]
	disabled: boolean
	onChange: (definition: CompanyBiDefinition) => void
}) {
	const [open, setOpen] = useState(false)
	const selected = new Set(
		definition.widgets
			.filter(item => item.datasetKey.startsWith("account:"))
			.map(item => item.datasetKey)
	)
	const accounts = datasets.filter(item => item.account)
	const types = [...new Set(accounts.map(item => item.account!.type))].sort()

	function toggle(dataset: CompanyBiDataset) {
		if (disabled) return
		if (selected.has(dataset.key)) {
			onChange(
				definition.widgets
					.filter(item => item.datasetKey === dataset.key)
					.reduce((next, item) => removeBiWidget(next, item.id), definition)
			)
			return
		}
		if (definition.widgets.length >= 24) return
		const title = dataset.label.slice(0, 90)
		onChange(
			appendBiWidget(
				definition,
				{
					id: crypto.randomUUID(),
					title: `${title} activity`,
					datasetKey: dataset.key,
					visualization: biAccountChartType(dataset.account?.type),
				},
				"medium"
			)
		)
	}

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button
						variant="outline"
						disabled={disabled}
						role="combobox"
						aria-expanded={open}
						aria-label="Select accounts for automatic charts"
						className="h-[35px] w-full justify-between font-normal"
					/>
				}
			>
				{selected.size ? `${selected.size} accounts selected` : "Select accounts"}{" "}
				<span aria-hidden="true">⌄</span>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)] p-0">
				<div className="text-muted-foreground border-b p-3 text-sm">
					Select accounts to add activity charts with totals automatically. Deselect to remove their
					charts.
				</div>
				<Command>
					<CommandInput placeholder="Search account code or name…" />
					<CommandList>
						<CommandEmpty>No matching accounts. Check your Chart of Accounts.</CommandEmpty>
						{types.map(type => (
							<CommandGroup key={type} heading={type.replaceAll("_", " ")}>
								{accounts
									.filter(item => item.account!.type === type)
									.map(item => (
										<CommandItem
											key={item.key}
											value={`${item.label} ${item.key}`}
											disabled={
												disabled || (!selected.has(item.key) && definition.widgets.length >= 24)
											}
											onSelect={() => toggle(item)}
										>
											<span aria-hidden="true">{selected.has(item.key) ? "☑" : "☐"}</span>
											<span className="min-w-0 flex-1 whitespace-normal">
												{item.label}
												{!item.account!.active && (
													<span className="text-muted-foreground"> · Inactive</span>
												)}
												{!item.account!.posting && (
													<span className="text-muted-foreground"> · Direct postings only</span>
												)}
											</span>
											<span className="sr-only">
												{selected.has(item.key) ? "Selected" : "Not selected"}
											</span>
										</CommandItem>
									))}
							</CommandGroup>
						))}
					</CommandList>
				</Command>
				<p className="text-muted-foreground border-t p-3 text-xs" role="status">
					{selected.size} accounts selected · {24 - definition.widgets.length} card slots available.
					Each new account uses one slot.
				</p>
			</PopoverContent>
		</Popover>
	)
}
