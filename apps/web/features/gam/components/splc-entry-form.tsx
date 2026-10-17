"use client"

import { Button } from "@/core/components/ui/button"
import type { GamTableField } from "@/features/gam/components/gam-report-workbench"

type SplcEntryFormProps = {
	tableFields: GamTableField[]
	entryForm: Record<string, string>
	setEntryForm: React.Dispatch<React.SetStateAction<Record<string, string>>>
	entryFormError: string | null
	activeTableRowIndex: number | null
	tableRowsCount: number
	renderFieldInput: (
		field: GamTableField,
		value: string,
		onChange: (value: string) => void,
		className?: string
	) => React.ReactNode
	onAddOrSaveEntry: () => void
	onResetEntryForm: () => void
}

export function SplcEntryForm({
	tableFields,
	entryForm,
	setEntryForm,
	entryFormError,
	activeTableRowIndex,
	tableRowsCount,
	renderFieldInput,
	onAddOrSaveEntry,
	onResetEntryForm,
}: SplcEntryFormProps) {
	return (
		<div className="space-y-4">
			{activeTableRowIndex !== null && (
				<p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
					Editing Entry #{activeTableRowIndex + 1}
				</p>
			)}
			<div className="grid gap-3 md:grid-cols-2">
				{tableFields.map(field => (
					<div key={`splc-entry-form-${field.id}`}>
						<label className="mb-1 block text-xs font-medium">
							{field.label}
							{field.required ? " *" : ""}
						</label>
						{renderFieldInput(field, entryForm[field.id] ?? "", value =>
							setEntryForm(prev => ({ ...prev, [field.id]: value }))
						)}
					</div>
				))}
			</div>
			{entryFormError && (
				<p className="text-sm text-rose-600 dark:text-rose-400">{entryFormError}</p>
			)}
			<div className="flex flex-wrap gap-2">
				<Button type="button" onClick={onAddOrSaveEntry} className="shadow-sm">
					{activeTableRowIndex !== null ? "Save Entry" : "Add Entry"}
				</Button>
				<Button type="button" variant="outline" onClick={onResetEntryForm}>
					{activeTableRowIndex !== null ? "Cancel Edit" : "Clear Entry"}
				</Button>
			</div>
			<p className="text-muted-foreground text-xs">
				Entries added: {tableRowsCount}. Use document preview hover actions to edit or delete rows.
			</p>
		</div>
	)
}
