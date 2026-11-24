"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { jsPDF } from "jspdf"
import { autoTable } from "jspdf-autotable"
import * as XLSX from "xlsx-js-style"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import type {
	GamField,
	GamRow,
	GamStatus,
	GamTableField,
} from "@/features/gam/components/gam-report-workbench"

export const propertyCardKeys = {
	all: ["propertyCards"] as const,
	lists: () => [...propertyCardKeys.all, "list"] as const,
	list: (filters: string) => [...propertyCardKeys.lists(), { filters }] as const,
	details: () => [...propertyCardKeys.all, "detail"] as const,
	detail: (id: string) => [...propertyCardKeys.details(), id] as const,
}

export function usePropertyCardsQuery() {
	return useQuery(orpc.propertyCards.list.queryOptions())
}

export function usePropertyCardQuery(id: string) {
	return useQuery(
		orpc.propertyCards.get.queryOptions({
			input: { id },
			enabled: !!id,
		})
	)
}

export function useCreatePropertyCardMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.propertyCards.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.propertyCards.key() })
			},
		})
	)
}

export function useUpdatePropertyCardMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.propertyCards.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.propertyCards.key() })
			},
		})
	)
}

export function useDeletePropertyCardMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.propertyCards.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.propertyCards.key() })
			},
		})
	)
}

export function useUpdatePropertyCardStatusMutation() {
	const queryClient = useQueryClient()

	return useMutation({
		mutationFn: async ({
			id,
			status,
			note,
		}: {
			id: string
			status: GamStatus
			note?: string
		}): Promise<GamRow> => {
			const res = await fetch(`/api/v1/property-cards/${id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status, note }),
			})
			if (!res.ok)
				throw new Error(
					getApiErrorMessage(
						await res.json().catch(() => null),
						"Failed to update property card status"
					)
				)
			return res.json() as Promise<GamRow>
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: propertyCardKeys.lists() })
		},
	})
}

const COLUMNS = [
	{ key: "entryDate", label: "Entry Date", width: 14, type: "date" as const },
	{ key: "referenceParNo", label: "Reference PAR No", width: 22, type: "text" as const },
	{
		key: "receiptQty",
		label: "Receipt Qty",
		width: 12,
		type: "number" as const,
		numberType: "int" as const,
	},
	{
		key: "issueTransferDisposalQty",
		label: "Issue Transfer Disposal Qty",
		width: 24,
		type: "number" as const,
		numberType: "int" as const,
	},
	{
		key: "issueTransferDisposalOfficeOfficer",
		label: "Issue Transfer Disposal Office Officer",
		width: 36,
		type: "text" as const,
	},
	{
		key: "balanceQty",
		label: "Balance Qty",
		width: 12,
		type: "number" as const,
		numberType: "int" as const,
	},
	{
		key: "amount",
		label: "Amount",
		width: 14,
		type: "number" as const,
		numberType: "float" as const,
	},
	{ key: "remarks", label: "Remarks", width: 34, type: "text" as const },
]

type ColumnDef = (typeof COLUMNS)[number]

function getFieldConfig(
	key: string,
	_fields: GamField[],
	tableFields?: GamTableField[]
): ColumnDef | undefined {
	const tableField = tableFields?.find(f => f.id === key)
	if (tableField) {
		const fieldType =
			tableField.type === "select" || tableField.type === "textarea" ? "text" : tableField.type
		return {
			key: tableField.id,
			label: tableField.label,
			width: 14,
			type: fieldType as ColumnDef["type"],
			numberType: tableField.numberType,
		} as ColumnDef
	}
	return undefined
}

function formatExportValue(
	value: string | undefined,
	fieldType?: "text" | "number" | "date" | "textarea" | "select",
	numberType?: "int" | "float"
): string {
	if (!value || value.trim() === "") return "-"

	if (fieldType === "number") {
		const num = Number(value)
		if (Number.isNaN(num)) return value

		if (numberType === "int") {
			return Number.isInteger(num) ? num.toString() : Math.round(num).toString()
		}
		return num.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
	}

	if (fieldType === "date") {
		try {
			return new Date(value).toLocaleDateString("en-PH")
		} catch {
			return value
		}
	}

	return value
}

function toLabel(key: string) {
	return key.replace(/([A-Z])/g, " $1").replace(/^./, s => s.toUpperCase())
}

function normalize(v?: string) {
	return v && v.trim() !== "" ? v : "-"
}

const BORDER = {
	top: { style: "thin", color: { rgb: "000000" } },
	bottom: { style: "thin", color: { rgb: "000000" } },
	left: { style: "thin", color: { rgb: "000000" } },
	right: { style: "thin", color: { rgb: "000000" } },
}

function exportPDF(row: GamRow, fields: GamField[], tableFields?: GamTableField[]) {
	const doc = new jsPDF({
		orientation: "landscape",
		unit: "mm",
		format: "a4",
	})

	const pageWidth = doc.internal.pageSize.getWidth()

	let y = 15

	doc.setFont("helvetica", "bold")
	doc.setFontSize(14)
	doc.text("PROPERTY CARD", pageWidth / 2, y, { align: "center" })

	y += 12

	doc.setFont("helvetica", "normal")
	doc.setFontSize(10)

	const details = Object.entries(row.values)

	const leftX = 14
	const rightX = pageWidth / 2 + 5

	for (let i = 0; i < details.length; i += 2) {
		const left = details[i]
		const right = details[i + 1]

		if (left) {
			const fieldConfig = getFieldConfig(left[0], fields, tableFields)
			const formatted = formatExportValue(left[1], fieldConfig?.type, fieldConfig?.numberType)
			doc.text(`${toLabel(left[0])}: ${formatted}`, leftX, y)
		}

		if (right) {
			const fieldConfig = getFieldConfig(right[0], fields, tableFields)
			const formatted = formatExportValue(right[1], fieldConfig?.type, fieldConfig?.numberType)
			doc.text(`${toLabel(right[0])}: ${formatted}`, rightX, y)
		}

		y += 6
	}

	y += 4

	const tableRows = row.tableRows ?? []

	const headers = COLUMNS.map(c => c.label)

	const body = tableRows.map(r =>
		COLUMNS.map(col => {
			const fieldConfig = getFieldConfig(col.key, fields, tableFields)
			return formatExportValue(r[col.key], fieldConfig?.type, fieldConfig?.numberType)
		})
	)

	autoTable(doc, {
		startY: y,
		head: [headers],
		body,
		theme: "grid",
		styles: {
			fontSize: 8,
			halign: "center",
			cellPadding: 2,
		},
		headStyles: {
			fillColor: [224, 224, 224],
			fontStyle: "bold",
		},
	})

	doc.save(`property-card-${row.id}.pdf`)
}

function exportXLSX(row: GamRow, fields: GamField[], tableFields?: GamTableField[]) {
	const numCols = COLUMNS.length

	const aoa: (string | number)[][] = []

	aoa.push(["PROPERTY CARD"])
	aoa.push([])
	aoa.push([])

	const entries = Object.entries(row.values)

	const leftStart = 0
	const rightStart = 4

	for (let i = 0; i < entries.length; i += 2) {
		const arr = new Array(numCols).fill("")

		const left = entries[i]
		const right = entries[i + 1]

		if (left) {
			const fieldConfig = getFieldConfig(left[0], fields, tableFields)
			const formatted = formatExportValue(left[1], fieldConfig?.type, fieldConfig?.numberType)
			arr[leftStart] = `${toLabel(left[0])}: ${formatted}`
		}

		if (right) {
			const fieldConfig = getFieldConfig(right[0], fields, tableFields)
			const formatted = formatExportValue(right[1], fieldConfig?.type, fieldConfig?.numberType)
			arr[rightStart] = `${toLabel(right[0])}: ${formatted}`
		}

		aoa.push(arr)
	}

	aoa.push([])

	const tableStart = aoa.length

	const headers = COLUMNS.map(c => c.label)

	aoa.push(headers)

	const tableRows = row.tableRows ?? []

	for (const r of tableRows) {
		aoa.push(
			COLUMNS.map(col => {
				const fieldConfig = getFieldConfig(col.key, fields, tableFields)
				return formatExportValue(r[col.key], fieldConfig?.type, fieldConfig?.numberType)
			})
		)
	}

	const ws = XLSX.utils.aoa_to_sheet(aoa)

	const merges: XLSX.Range[] = []

	merges.push({
		s: { r: 0, c: 0 },
		e: { r: 0, c: numCols - 1 },
	})

	const detailStart = 3
	const detailRows = Math.ceil(entries.length / 2)

	for (let i = 0; i < detailRows; i++) {
		const r = detailStart + i

		merges.push({
			s: { r, c: 0 },
			e: { r, c: 3 },
		})

		merges.push({
			s: { r, c: 4 },
			e: { r, c: 7 },
		})
	}

	ws["!merges"] = merges

	ws["A1"].s = {
		font: { bold: true, sz: 14 },
		alignment: {
			horizontal: "center",
			vertical: "center",
		},
	}

	for (let c = 0; c < numCols; c++) {
		const ref = XLSX.utils.encode_cell({ r: tableStart, c })

		ws[ref].s = {
			font: { bold: true },
			fill: { fgColor: { rgb: "E0E0E0" } },
			border: BORDER,
			alignment: {
				horizontal: "center",
				vertical: "center",
				wrapText: true,
			},
		}
	}

	for (let r = tableStart + 1; r < tableStart + 1 + tableRows.length; r++) {
		for (let c = 0; c < numCols; c++) {
			const ref = XLSX.utils.encode_cell({ r, c })

			if (!ws[ref]) continue

			ws[ref].s = {
				border: BORDER,
				alignment: {
					horizontal: c === numCols - 1 ? "left" : "center",
					vertical: "center",
					wrapText: true,
				},
			}
		}
	}

	ws["!cols"] = COLUMNS.map(c => ({ wch: c.width }))

	ws["!rows"] = [{ hpt: 32 }, {}, {}, { hpt: 20 }, { hpt: 20 }, { hpt: 20 }, {}, { hpt: 40 }]

	ws["!pageSetup"] = {
		orientation: "landscape",
		fitToPage: true,
		fitToWidth: 1,
		fitToHeight: 0,
	}

	const wb = XLSX.utils.book_new()

	XLSX.utils.book_append_sheet(wb, ws, "Property Card")

	XLSX.writeFile(wb, `property-card-${row.id}.xlsx`)
}

export function exportPropertyCard(
	format: "PDF" | "XLSX",
	row: GamRow,
	fields: GamField[],
	tableFields?: GamTableField[]
) {
	if (format === "PDF") {
		exportPDF(row, fields, tableFields)
	} else {
		exportXLSX(row, fields, tableFields)
	}
}

export function useExportPropertyCardMutation() {
	return useMutation({
		mutationFn: async ({
			format,
			row,
			fields,
			tableFields,
		}: {
			format: "PDF" | "XLSX"
			row: GamRow
			fields: GamField[]
			tableFields?: GamTableField[]
		}) => {
			exportPropertyCard(format, row, fields, tableFields)

			return { success: true }
		},
	})
}
