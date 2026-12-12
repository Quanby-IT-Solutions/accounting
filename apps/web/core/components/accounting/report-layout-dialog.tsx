"use client"

import { useId, useState } from "react"

import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"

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
	const formId = useId()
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
			<Button type="button" variant="outline" size="sm" onClick={openEditor}>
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
					<div className="space-y-1.5">
						<Label htmlFor={`${formId}-title`}>Report title</Label>
						<Input
							id={`${formId}-title`}
							value={title}
							maxLength={120}
							aria-invalid={!validTitle}
							onChange={event => setTitle(event.target.value)}
						/>
					</div>
					<fieldset className="grid gap-3 rounded-lg border px-3 pt-2 pb-3 sm:grid-cols-2">
						<legend className="px-1 font-medium">Columns</legend>
						{options.map(column => (
							<div className="flex items-center gap-2" key={column}>
								<Checkbox
									id={`${formId}-${column}`}
									checked={selected.includes(column)}
									onCheckedChange={checked =>
										setSelected(value =>
											checked ? [...value, column] : value.filter(item => item !== column)
										)
									}
								/>
								<Label
									htmlFor={`${formId}-${column}`}
									className="cursor-pointer leading-tight font-normal"
								>
									{labels[column]}
								</Label>
							</div>
						))}
					</fieldset>
					{!selected.length ? (
						<p role="status" className="text-muted-foreground">
							Choose at least one column.
						</p>
					) : null}
					{!validTitle ? (
						<p role="alert" className="text-destructive">
							Enter a one-line report title.
						</p>
					) : null}
					<DialogFooter className="-mx-4 -mb-4">
						<Button
							type="button"
							variant="ghost"
							className="sm:mr-auto"
							onClick={() => {
								onApply(undefined)
								setOpen(false)
							}}
						>
							Use standard layout
						</Button>
						<DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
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
