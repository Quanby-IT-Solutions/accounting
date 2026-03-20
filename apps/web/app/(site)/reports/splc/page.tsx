"use client"

import { useMemo } from "react"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import * as XLSX from "xlsx"

import {
	GamReportWorkbench,
	type GamField,
	type GamRow,
	type GamStatus,
	type GamTableField,
} from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import { useItemsQuery } from "@/features/gam/items/api/use-items"
import {
	useCreateSplcReportMutation,
	useDeleteSplcReportMutation,
	useSplcReportsQuery,
	useUpdateSplcReportMutation,
} from "@/features/gam/splc-reports/use-splc-reports"

function toGamStatus(status: string): GamStatus {
	if (status === "Draft") return "Draft"
	if (status === "Submitted") return "Submitted"
	if (status === "Approved") return "Approved"
	if (status === "Closed") return "Closed"
	if (status === "Returned") return "Returned"
	if (status === "Cancelled") return "Cancelled"
	return "Draft"
}

function toFileToken(value: string) {
	return value.replace(/[^a-zA-Z0-9-_]/g, "_")
}

function exportSplcPdf(row: GamRow, _fields: GamField[], _tableFields: GamTableField[]) {
	const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })

	const totalWidth = 277
	const columnWidths = [0.08, 0.13, 0.08, 0.09, 0.09, 0.11, 0.1, 0.09, 0.11, 0.12].map(
		w => Math.round(totalWidth * w * 100) / 100,
	)

	const fmtDate = (value: string) => {
		if (!value || value.trim() === "") return ""
		try {
			return new Date(value).toLocaleDateString("en-PH")
		} catch {
			return value
		}
	}

	const fmtAmount = (value: string) => {
		if (!value || value.trim() === "") return ""
		const n = Number(value)
		if (Number.isNaN(n)) return value
		return n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
	}

	const exportEntries: Record<string, string>[] =
		row.tableRows && row.tableRows.length > 0 ? row.tableRows : [{} as Record<string, string>]

	doc.setFontSize(11)
	doc.text("SEMI-EXPENDABLE PROPERTY LEDGER CARD", 148.5, 12, { align: "center" })

	autoTable(doc, {
		startY: 16,
		theme: "grid",
		body: [
			[
				{ content: `Entity Name: ${row.values.entityName ?? ""}`, colSpan: 7 },
				{ content: `Fund Cluster: ${row.values.fundCluster ?? ""}`, colSpan: 3 },
			],
			[
				{
					content: `Semi-expendable Property: ${row.values.semiExpendableProperty ?? ""}`,
					colSpan: 7,
				},
				{ content: "Semi-expendable Property Number:", colSpan: 3 },
			],
			[
				{ content: `Description: ${row.values.description ?? ""}`, colSpan: 5 },
				{ content: `UACS Object Code: ${row.values.uacsObjectCode ?? ""}`, colSpan: 3 },
				{ content: `Repair History: ${row.values.repairHistory ?? ""}`, colSpan: 1 },
				{ content: "", colSpan: 1 },
			],
		],
		styles: {
			fontSize: 7,
			cellPadding: { top: 1.3, right: 1.5, bottom: 1.3, left: 1.5 },
			lineColor: [34, 34, 34],
			lineWidth: 0.2,
		},
		columnStyles: {
			0: { cellWidth: columnWidths[0] },
			1: { cellWidth: columnWidths[1] },
			2: { cellWidth: columnWidths[2] },
			3: { cellWidth: columnWidths[3] },
			4: { cellWidth: columnWidths[4] },
			5: { cellWidth: columnWidths[5] },
			6: { cellWidth: columnWidths[6] },
			7: { cellWidth: columnWidths[7] },
			8: { cellWidth: columnWidths[8] },
			9: { cellWidth: columnWidths[9] },
		},
	})

	autoTable(doc, {
		startY: ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 33) +
			2,
		theme: "grid",
		head: [
			[
				{ content: "Date", rowSpan: 2 },
				{ content: "Reference", rowSpan: 2 },
				{ content: "Receipt", colSpan: 3 },
				{ content: "Issues / Transfers / Adjustments", rowSpan: 2 },
				{ content: "Accumulated Impairment Losses", rowSpan: 2 },
				{ content: "Adjusted Cost", rowSpan: 2 },
				{ content: "Repair History", colSpan: 2 },
			],
			[
				{ content: "Qty." },
				{ content: "Unit Cost" },
				{ content: "Total Cost" },
				{ content: "Nature of Repair" },
				{ content: "Amount" },
			],
		],
		body: exportEntries.map(entry => [
			fmtDate(entry.entryDate ?? ""),
			entry.reference ?? "",
			entry.receiptQty ?? "",
			fmtAmount(entry.unitCost ?? ""),
			fmtAmount(entry.totalCost ?? ""),
			entry.issuesTransfersAdjustments ?? "",
			fmtAmount(entry.accumulatedImpairmentLosses ?? ""),
			fmtAmount(entry.adjustedCost ?? ""),
			entry.natureOfRepair ?? "",
			fmtAmount(entry.amount ?? ""),
		]),
		headStyles: {
			fillColor: [239, 239, 239],
			textColor: [0, 0, 0],
			fontStyle: "bold",
			halign: "center",
			valign: "middle",
			lineColor: [34, 34, 34],
			lineWidth: 0.2,
		},
		styles: {
			fontSize: 6.8,
			cellPadding: { top: 1, right: 1.3, bottom: 1, left: 1.3 },
			lineColor: [34, 34, 34],
			lineWidth: 0.2,
			overflow: "linebreak",
		},
		columnStyles: {
			0: { cellWidth: columnWidths[0], halign: "center" },
			1: { cellWidth: columnWidths[1] },
			2: { cellWidth: columnWidths[2], halign: "center" },
			3: { cellWidth: columnWidths[3], halign: "right" },
			4: { cellWidth: columnWidths[4], halign: "right" },
			5: { cellWidth: columnWidths[5] },
			6: { cellWidth: columnWidths[6], halign: "right" },
			7: { cellWidth: columnWidths[7], halign: "right" },
			8: { cellWidth: columnWidths[8] },
			9: { cellWidth: columnWidths[9], halign: "right" },
		},
	})

	doc.save(`${toFileToken(row.id)}.pdf`)
}

function exportSplcXlsx(row: GamRow, _fields: GamField[], _tableFields: GamTableField[]) {
	const workbook = XLSX.utils.book_new()

	const fmtDate = (value: string) => {
		if (!value || value.trim() === "") return ""
		try {
			return new Date(value).toLocaleDateString("en-PH")
		} catch {
			return value
		}
	}

	const fmtAmount = (value: string) => {
		if (!value || value.trim() === "") return ""
		const n = Number(value)
		if (Number.isNaN(n)) return value
		return n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
	}

	const sourceEntries = row.tableRows ?? []
	const fixedRows = Math.max(12, sourceEntries.length)
	const exportEntries = Array.from({ length: fixedRows }, (_, index) =>
		sourceEntries[index] ?? ({} as Record<string, string>)
	)

	const rows: string[][] = []
	rows.push(["SEMI-EXPENDABLE PROPERTY LEDGER CARD", "", "", "", "", "", "", "", "", ""])
	rows.push([
		`Entity Name: ${row.values.entityName ?? ""}`,
		"",
		"",
		"",
		"",
		"",
		"",
		`Fund Cluster: ${row.values.fundCluster ?? ""}`,
		"",
		"",
	])
	rows.push([
		`Semi-expendable Property: ${row.values.semiExpendableProperty ?? ""}`,
		"",
		"",
		"",
		"",
		"",
		"",
		"Semi-expendable Property Number:",
		"",
		"",
	])
	rows.push([
		`Description: ${row.values.description ?? ""}`,
		"",
		"",
		"",
		"",
		`UACS Object Code: ${row.values.uacsObjectCode ?? ""}`,
		"",
		"",
		`Repair History: ${row.values.repairHistory ?? ""}`,
		"",
	])
	rows.push(["", "", "", "", "", "", "", "", "", ""])
	rows.push([
		"Date",
		"Reference",
		"Receipt",
		"",
		"",
		"Issues / Transfers / Adjustments",
		"Accumulated Impairment Losses",
		"Adjusted Cost",
		"Repair History",
		"",
	])
	rows.push(["", "", "Qty.", "Unit Cost", "Total Cost", "", "", "", "Nature of Repair", "Amount"])

	for (const entry of exportEntries) {
		rows.push([
			fmtDate(entry.entryDate ?? ""),
			entry.reference ?? "",
			entry.receiptQty ?? "",
			fmtAmount(entry.unitCost ?? ""),
			fmtAmount(entry.totalCost ?? ""),
			entry.issuesTransfersAdjustments ?? "",
			fmtAmount(entry.accumulatedImpairmentLosses ?? ""),
			fmtAmount(entry.adjustedCost ?? ""),
			entry.natureOfRepair ?? "",
			fmtAmount(entry.amount ?? ""),
		])
	}

	const sheet = XLSX.utils.aoa_to_sheet(rows)
	sheet["!cols"] = [
		{ wch: 11 },
		{ wch: 15 },
		{ wch: 10 },
		{ wch: 11 },
		{ wch: 11 },
		{ wch: 16 },
		{ wch: 15 },
		{ wch: 12 },
		{ wch: 15 },
		{ wch: 12 },
	]
	sheet["!merges"] = [
		{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
		{ s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
		{ s: { r: 1, c: 7 }, e: { r: 1, c: 9 } },
		{ s: { r: 2, c: 0 }, e: { r: 2, c: 6 } },
		{ s: { r: 2, c: 7 }, e: { r: 2, c: 9 } },
		{ s: { r: 3, c: 0 }, e: { r: 3, c: 4 } },
		{ s: { r: 3, c: 5 }, e: { r: 3, c: 7 } },
		{ s: { r: 5, c: 0 }, e: { r: 6, c: 0 } },
		{ s: { r: 5, c: 1 }, e: { r: 6, c: 1 } },
		{ s: { r: 5, c: 2 }, e: { r: 5, c: 4 } },
		{ s: { r: 5, c: 5 }, e: { r: 6, c: 5 } },
		{ s: { r: 5, c: 6 }, e: { r: 6, c: 6 } },
		{ s: { r: 5, c: 7 }, e: { r: 6, c: 7 } },
		{ s: { r: 5, c: 8 }, e: { r: 5, c: 9 } },
	]

	XLSX.utils.book_append_sheet(workbook, sheet, "SPLC")

	XLSX.writeFile(workbook, `${toFileToken(row.id)}.xlsx`)
}

export default function Page() {
	const config = newReportConfigs["splc"]
	const query = useSplcReportsQuery()
	const { data: items = [] } = useItemsQuery()
	const createMutation = useCreateSplcReportMutation()
	const updateMutation = useUpdateSplcReportMutation()
	const deleteMutation = useDeleteSplcReportMutation()

	const itemByStockNo = useMemo(
		() => new Map(items.map(item => [item.stockNo, item] as const)),
		[items]
	)

	const fields = useMemo<GamField[]>(() => {
		const reports = query.data ?? []
		const itemOptions = Array.from(
			new Set([
				...items.map(item => item.stockNo),
				...reports
					.map(report => report.propertyNo ?? "")
					.filter((propertyNo): propertyNo is string => propertyNo.trim().length > 0),
			])
		)
		const mappedFields = config.fields.map(field => {
			if (field.id === "semiExpendablePropertyNumber") {
				return {
					...field,
					type: "select",
					label: "Linked Inventory Item",
					options: itemOptions,
					placeholder: "Select inventory item",
				} satisfies GamField
			}
			return field
		})

		if (mappedFields.some(field => field.id === "semiExpendablePropertyNumber")) {
			return mappedFields
		}

		const insertAt = mappedFields.findIndex(field => field.id === "semiExpendableProperty")
		const linkedField: GamField = {
			id: "semiExpendablePropertyNumber",
			label: "Linked Inventory Item",
			type: "select",
			required: true,
			options: itemOptions,
			placeholder: "Select inventory item",
		}

		if (insertAt < 0) return [...mappedFields, linkedField]
		return [
			...mappedFields.slice(0, insertAt + 1),
			linkedField,
			...mappedFields.slice(insertAt + 1),
		]
	}, [config.fields, items, query.data])

	const rows = useMemo<GamRow[]>(() => {
		const reports = query.data ?? []
		return reports.map(report => {
			return {
				id: report.splcNo,
				values: {
					entityName: report.entityName ?? "",
					fundCluster: report.fundCluster ?? "",
					semiExpendableProperty: report.semiExpendableProperty ?? "",
					semiExpendablePropertyNumber: report.propertyNo ?? "",
					description: report.description ?? "",
					uacsObjectCode: report.uacsObjectCode ?? "",
					repairHistory: report.repairHistory ?? "",
				},
				tableRows: (report.entries ?? []).map(entry => ({
					entryDate: entry.entryDate ?? "",
					reference: entry.reference ?? "",
					receiptQty: entry.receiptQty ?? "",
					unitCost: entry.unitCost ?? "",
					totalCost: entry.totalCost ?? "",
					issuesTransfersAdjustments: entry.issuesTransfersAdjustments ?? "",
					accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses ?? "",
					adjustedCost: entry.adjustedCost ?? "",
					natureOfRepair: entry.natureOfRepair ?? "",
					amount: entry.amount ?? "",
				})),
				status: toGamStatus(report.status),
				updatedAt: report.updatedAt ?? report.createdAt ?? new Date().toISOString(),
				updatedBy: "reports.user",
			}
		})
	}, [query.data])

	const handleCreate = async (data: {
		values: Record<string, string>
		tableRows?: Record<string, string>[]
		status?: GamStatus
	}): Promise<boolean> => {
		const values = data.values
		const entries = (data.tableRows ?? []).map(row => ({
			entryDate: row.entryDate || undefined,
			reference: row.reference || undefined,
			receiptQty: row.receiptQty || undefined,
			unitCost: row.unitCost || undefined,
			totalCost: row.totalCost || undefined,
			issuesTransfersAdjustments: row.issuesTransfersAdjustments || undefined,
			accumulatedImpairmentLosses: row.accumulatedImpairmentLosses || undefined,
			adjustedCost: row.adjustedCost || undefined,
			natureOfRepair: row.natureOfRepair || undefined,
			amount: row.amount || undefined,
		}))
		try {
			await createMutation.mutateAsync({
				entityName: values.entityName || undefined,
				fundCluster: values.fundCluster || undefined,
				semiExpendableProperty: values.semiExpendableProperty || undefined,
				propertyNo: values.semiExpendablePropertyNumber || undefined,
				description: values.description || undefined,
				uacsObjectCode: values.uacsObjectCode || undefined,
				repairHistory: values.repairHistory || undefined,
				status: data.status,
				entries,
			})
			return true
		} catch {
			return false
		}
	}

	const handleUpdate = async (
		id: string,
		data: {
			values: Record<string, string>
			tableRows?: Record<string, string>[]
			status?: GamStatus
		}
	): Promise<boolean> => {
		const values = data.values
		const entries = (data.tableRows ?? []).map(row => ({
			entryDate: row.entryDate || undefined,
			reference: row.reference || undefined,
			receiptQty: row.receiptQty || undefined,
			unitCost: row.unitCost || undefined,
			totalCost: row.totalCost || undefined,
			issuesTransfersAdjustments: row.issuesTransfersAdjustments || undefined,
			accumulatedImpairmentLosses: row.accumulatedImpairmentLosses || undefined,
			adjustedCost: row.adjustedCost || undefined,
			natureOfRepair: row.natureOfRepair || undefined,
			amount: row.amount || undefined,
		}))
		try {
			await updateMutation.mutateAsync({
				id,
				entityName: values.entityName || undefined,
				fundCluster: values.fundCluster || undefined,
				semiExpendableProperty: values.semiExpendableProperty || undefined,
				propertyNo: values.semiExpendablePropertyNumber || undefined,
				description: values.description || undefined,
				uacsObjectCode: values.uacsObjectCode || undefined,
				repairHistory: values.repairHistory || undefined,
				status: data.status,
				entries,
			})
			return true
		} catch {
			return false
		}
	}

	const handleDelete = async (id: string): Promise<void> => {
		await deleteMutation.mutateAsync({ id })
	}

	const handleStatusChange = async (
		id: string,
		status: GamStatus,
	): Promise<void> => {
		await updateMutation.mutateAsync({ id, status })
	}

	const handleFieldChange = ({
		fieldId,
		value,
	}: {
		fieldId: string
		value: string
	}) => {
		if (fieldId !== "semiExpendablePropertyNumber") return
		const selectedItem = itemByStockNo.get(value)
		if (!selectedItem) return
		return {
			semiExpendableProperty: selectedItem.category,
			description: selectedItem.description,
			uacsObjectCode: selectedItem.stockNo,
		}
	}

	const handleExport = async (
		format: "PDF" | "XLSX",
		row: GamRow,
		fields: GamField[],
		tableFields?: GamTableField[]
	): Promise<void> => {
		const resolvedTableFields = tableFields ?? []
		if (format === "PDF") {
			exportSplcPdf(row, fields, resolvedTableFields)
			return
		}
		exportSplcXlsx(row, fields, resolvedTableFields)
	}

	return (
		<GamReportWorkbench
			{...config}
			fields={fields}
			rows={rows}
			isLoading={query.isLoading || query.isFetching}
			onCreate={handleCreate}
			onUpdate={handleUpdate}
			onDelete={handleDelete}
			onStatusChange={handleStatusChange}
			onFieldChange={handleFieldChange}
			onExport={handleExport}
		/>
	)
}
