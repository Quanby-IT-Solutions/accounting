"use client"

import { useState } from "react"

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

export function ReportLayoutDialog<Column extends string>({
	labels,
	defaultColumns,
	layout,
	onApply,
}: {
	labels: Record<Column, string>
	defaultColumns: readonly Column[]
	layout: { title?: string; columns: Column[] } | undefined
	onApply: (layout: { title?: string; columns: Column[] } | undefined) => void
}) {
	const [open, setOpen] = useState(false)
	const [title, setTitle] = useState("")
	const [selected, setSelected] = useState<Column[]>([])
	const options = Object.keys(labels) as Column[]
	const validTitle = !/\p{Cc}/u.test(title)

	function openEditor() {
		setTitle(layout?.title ?? "")
		setSelected(layout?.columns ?? [...defaultColumns])
		setOpen(true)
	}

	return (
		<>
			<Button type="button" variant="outline" onClick={openEditor}>
				Customize report
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Customize report</DialogTitle>
						<DialogDescription>
							Choose a title and columns for this view and its CSV.
						</DialogDescription>
					</DialogHeader>
					<label className="space-y-1 text-sm">
						<span>Report title</span>
						<Input value={title} maxLength={120} onChange={event => setTitle(event.target.value)} />
					</label>
					<fieldset className="grid gap-2 sm:grid-cols-2">
						<legend className="mb-2 font-medium">Columns</legend>
						{options.map(column => (
							<label className="flex items-center gap-2" key={column}>
								<input
									type="checkbox"
									className="size-4"
									checked={selected.includes(column)}
									onChange={event =>
										setSelected(value =>
											event.target.checked
												? [...value, column]
												: value.filter(item => item !== column)
										)
									}
								/>
								<span>{labels[column]}</span>
							</label>
						))}
					</fieldset>
					{!selected.length ? <p role="status">Choose at least one column.</p> : null}
					{!validTitle ? <p role="alert">Enter a one-line report title.</p> : null}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								onApply(undefined)
								setOpen(false)
							}}
						>
							Use standard layout
						</Button>
						<Button
							type="button"
							onClick={() => {
								onApply({
									title: title.trim() || undefined,
									columns: options.filter(column => selected.includes(column)),
								})
								setOpen(false)
							}}
							disabled={!selected.length || !validTitle}
						>
							Apply layout
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}
