"use client"

import { useState } from "react"

import type { GamTableField } from "@/features/gam/components/gam-report-workbench"

function buildInitialTableRow(tableFields: GamTableField[]) {
	return tableFields.reduce<Record<string, string>>((acc, field) => {
		if (field.type === "select" && field.options && field.options.length > 0) {
			const firstOption = field.options[0]
			acc[field.id] = firstOption ?? ""
			return acc
		}
		acc[field.id] = ""
		return acc
	}, {})
}

type UseSplcEntryEditorArgs = {
	reportCode: string
	tableFields?: GamTableField[]
	tableRows: Record<string, string>[]
	setTableRows: React.Dispatch<React.SetStateAction<Record<string, string>[]>>
	onOpenDetailsTab: () => void
}

function validateTableEntry(row: Record<string, string>, tableFields: GamTableField[]) {
	for (const field of tableFields) {
		const currentValue = row[field.id] ?? ""
		if (field.required && currentValue.trim().length === 0) {
			return `Field "${field.label}" is required.`
		}
		if (field.type === "number" && currentValue.trim().length > 0) {
			const numeric = Number(currentValue)
			if (!Number.isFinite(numeric) || numeric < 0) {
				return `Field "${field.label}" must be a valid non-negative number.`
			}
		}
	}
	return null
}

export function getInitialTableRowsForReport(reportCode: string, tableFields?: GamTableField[]) {
	if (!tableFields || tableFields.length === 0) return []
	if (reportCode === "SPLC") return []
	return [buildInitialTableRow(tableFields)]
}

export function useSplcEntryEditor({
	reportCode,
	tableFields,
	tableRows,
	setTableRows,
	onOpenDetailsTab,
}: UseSplcEntryEditorArgs) {
	const isSplcReport = reportCode === "SPLC"
	const [activeTableRowIndex, setActiveTableRowIndex] = useState<number | null>(null)
	const [entryFormError, setEntryFormError] = useState<string | null>(null)
	const [entryForm, setEntryForm] = useState<Record<string, string>>(() =>
		tableFields && tableFields.length > 0 ? buildInitialTableRow(tableFields) : {}
	)

	function resetEntryForm() {
		setEntryForm(tableFields && tableFields.length > 0 ? buildInitialTableRow(tableFields) : {})
		setActiveTableRowIndex(null)
		setEntryFormError(null)
	}

	function resetSplcEntryEditor() {
		setActiveTableRowIndex(null)
		setEntryForm(tableFields && tableFields.length > 0 ? buildInitialTableRow(tableFields) : {})
		setEntryFormError(null)
	}

	function addOrUpdateEntryFromForm() {
		if (!isSplcReport || !tableFields || tableFields.length === 0) return
		const validationError = validateTableEntry(entryForm, tableFields)
		if (validationError) {
			setEntryFormError(validationError)
			return
		}
		if (activeTableRowIndex !== null) {
			setTableRows(prev =>
				prev.map((row, index) => (index === activeTableRowIndex ? { ...entryForm } : row))
			)
		} else {
			setTableRows(prev => [...prev, { ...entryForm }])
		}
		resetEntryForm()
	}

	function editEntryFromPreview(entryIndex: number) {
		if (!isSplcReport || !tableRows[entryIndex]) return
		onOpenDetailsTab()
		setActiveTableRowIndex(entryIndex)
		setEntryForm({ ...tableRows[entryIndex] })
		setEntryFormError(null)
	}

	function deleteEntryFromPreview(entryIndex: number) {
		if (!isSplcReport) return
		setTableRows(prev => prev.filter((_, index) => index !== entryIndex))
		if (activeTableRowIndex === null) return
		if (activeTableRowIndex === entryIndex) {
			resetEntryForm()
			return
		}
		if (activeTableRowIndex > entryIndex) {
			setActiveTableRowIndex(activeTableRowIndex - 1)
		}
	}

	return {
		isSplcReport,
		activeTableRowIndex,
		entryForm,
		setEntryForm,
		entryFormError,
		resetEntryForm,
		resetSplcEntryEditor,
		addOrUpdateEntryFromForm,
		editEntryFromPreview,
		deleteEntryFromPreview,
	}
}
