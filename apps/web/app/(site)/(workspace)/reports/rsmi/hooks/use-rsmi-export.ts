import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import * as XLSX from "xlsx"

import type { RsmiLine, RsmiLineDraft, RsmiRecapLine, RsmiRecord } from "../components/rsmi-types"

export type RsmiExportRow = {
	risNo: string
	responsibilityCenterCode: string
	stockNo: string
	item: string
	unit: string
	quantityIssued: string
	unitCost: string
	amount: string
	recapStockNo: string
	recapQuantity: string
	recapUnitCost: string
	recapTotalCost: string
	uacsCode: string
}

function formatMoney(value: string | number) {
	const amount = typeof value === "string" ? Number(value) : value
	if (!Number.isFinite(amount)) return "0.00"
	return amount.toFixed(2)
}

function buildExportFileName(record: RsmiRecord) {
	const safeRsmiNo = record.rsmiNo.replace(/[^a-zA-Z0-9-_]/g, "_")
	const dateSuffix = new Date().toISOString().slice(0, 10)
	return `${safeRsmiNo || "rsmi"}-${dateSuffix}`
}

export function buildExportRows(record: RsmiRecord): RsmiExportRow[] {
	const rowCount = Math.max(record.lines.length, record.recapitulation.length)
	if (rowCount === 0) {
		return [
			{
				risNo: "",
				responsibilityCenterCode: "",
				stockNo: "",
				item: "",
				unit: "",
				quantityIssued: "",
				unitCost: "",
				amount: "",
				recapStockNo: "",
				recapQuantity: "",
				recapUnitCost: "",
				recapTotalCost: "",
				uacsCode: "",
			},
		]
	}

	return Array.from({ length: rowCount }, (_, index) => {
		const line = record.lines[index]
		const recap = record.recapitulation[index]

		return {
			risNo: line?.risNo ?? "",
			responsibilityCenterCode: line?.responsibilityCenterCode ?? "",
			stockNo: line?.stockNo ?? "",
			item: line?.item ?? "",
			unit: line?.unit ?? "",
			quantityIssued: line?.quantityIssued ?? "",
			unitCost: line ? formatMoney(line.unitCost) : "",
			amount: line ? formatMoney(line.amount) : "",
			recapStockNo: recap?.stockNo ?? "",
			recapQuantity: recap?.quantity ?? "",
			recapUnitCost: recap ? formatMoney(recap.unitCost) : "",
			recapTotalCost: recap ? formatMoney(recap.totalCost) : "",
			uacsCode: recap?.uacsCode ?? "",
		}
	})
}

export function exportRsmiPdf(record: RsmiRecord) {
	const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" })
	const exportRows = buildExportRows(record)
	const pageWidth = doc.internal.pageSize.getWidth()
	const marginX = 32

	doc.setFont("helvetica", "bold")
	doc.setFontSize(18)
	doc.text("RSMI", pageWidth / 2, 42, { align: "center" })
	doc.setFontSize(10)
	doc.setFont("helvetica", "normal")
	doc.text("REPORT OF SUPPLIES AND MATERIALS ISSUED", pageWidth / 2, 58, { align: "center" })

	doc.setFontSize(9)
	doc.text(`Entity Name: ${record.entityName || "-"}`, marginX, 84)
	doc.text(`Fund Cluster: ${record.fundCluster || "-"}`, marginX, 98)
	doc.text(`Serial No: ${record.serialNo || "-"}`, pageWidth - marginX, 84, { align: "right" })
	doc.text(
		`Date: ${record.reportDate ? new Date(record.reportDate).toLocaleDateString("en-PH") : "-"}`,
		pageWidth - marginX,
		98,
		{ align: "right" }
	)

	autoTable(doc, {
		startY: 112,
		theme: "grid",
		head: [
			[
				{ content: "RIS NO.", rowSpan: 2 },
				{ content: "RCC", rowSpan: 2 },
				{ content: "STOCK NO.", rowSpan: 2 },
				{ content: "ITEM", rowSpan: 2 },
				{ content: "UNIT", rowSpan: 2 },
				{ content: "QTY ISSUED", rowSpan: 2 },
				{ content: "UNIT COST", rowSpan: 2 },
				{ content: "AMOUNT", rowSpan: 2 },
				{ content: "RECAPITULATION", colSpan: 5 },
			],
			["STOCK NO.", "QTY", "UNIT COST", "TOTAL COST", "UACS"],
		],
		body: exportRows.map(row => [
			row.risNo,
			row.responsibilityCenterCode,
			row.stockNo,
			row.item,
			row.unit,
			row.quantityIssued,
			row.unitCost,
			row.amount,
			row.recapStockNo,
			row.recapQuantity,
			row.recapUnitCost,
			row.recapTotalCost,
			row.uacsCode,
		]),
		styles: {
			fontSize: 7,
			lineColor: [203, 213, 225],
			lineWidth: 0.5,
			cellPadding: 3,
			textColor: [51, 65, 85],
			valign: "middle",
		},
		headStyles: {
			fillColor: [248, 250, 252],
			textColor: [71, 85, 105],
			fontStyle: "bold",
			halign: "center",
		},
		columnStyles: {
			0: { cellWidth: 58 },
			1: { cellWidth: 48 },
			2: { cellWidth: 56 },
			3: { cellWidth: 92 },
			4: { cellWidth: 44 },
			5: { cellWidth: 54, halign: "right" },
			6: { cellWidth: 58, halign: "right" },
			7: { cellWidth: 62, halign: "right" },
			8: { cellWidth: 56 },
			9: { cellWidth: 42, halign: "right" },
			10: { cellWidth: 58, halign: "right" },
			11: { cellWidth: 62, halign: "right" },
			12: { cellWidth: 54, halign: "right" },
		},
		margin: { left: marginX, right: marginX },
	})

	const finalY = (doc as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 360
	const signY = finalY + 28
	const leftCenterX = pageWidth * 0.26
	const rightCenterX = pageWidth * 0.74

	doc.setFontSize(8)
	doc.text("I hereby certify to the correctness of the above information.", leftCenterX, signY, {
		align: "center",
	})
	doc.text("Posted by:", rightCenterX, signY, { align: "center" })

	const custodianName = (record.supplyCustodianName ?? record.supplyCustodian ?? "-").toUpperCase()
	const accountingName = (
		record.accountingStaffName ??
		record.designatedAccountingStaff ??
		"-"
	).toUpperCase()

	const sigLineY = signY + 42
	doc.line(pageWidth * 0.12, sigLineY, pageWidth * 0.4, sigLineY)
	doc.line(pageWidth * 0.6, sigLineY, pageWidth * 0.88, sigLineY)
	doc.setFont("helvetica", "bold")
	doc.text(custodianName, leftCenterX, sigLineY - 6, { align: "center" })
	doc.text(accountingName, rightCenterX, sigLineY - 6, { align: "center" })
	doc.setFont("helvetica", "normal")
	doc.text(
		"Signature over Printed Name of Supply and/or Property Custodian",
		leftCenterX,
		sigLineY + 12,
		{
			align: "center",
		}
	)
	doc.text(
		"Signature over Printed Name of Designated Accounting Staff",
		rightCenterX,
		sigLineY + 12,
		{
			align: "center",
		}
	)

	doc.save(`${buildExportFileName(record)}.pdf`)
}

export function exportRsmiXlsx(record: RsmiRecord) {
	const exportRows = buildExportRows(record)
	const worksheetData: (string | number)[][] = [
		["REPORT OF SUPPLIES AND MATERIALS ISSUED"],
		[`RSMI No: ${record.rsmiNo}`],
		[
			`Entity Name: ${record.entityName || "-"}`,
			"",
			"",
			"",
			"",
			"",
			"",
			"",
			"",
			"",
			`Fund Cluster: ${record.fundCluster || "-"}`,
		],
		[
			`Serial No: ${record.serialNo || "-"}`,
			"",
			"",
			"",
			"",
			"",
			"",
			"",
			"",
			"",
			`Date: ${record.reportDate ? new Date(record.reportDate).toLocaleDateString("en-PH") : "-"}`,
		],
		[],
		[
			"RIS NO.",
			"RCC",
			"STOCK NO.",
			"ITEM",
			"UNIT",
			"QTY ISSUED",
			"UNIT COST",
			"AMOUNT",
			"RECAPITULATION",
			"",
			"",
			"",
			"",
		],
		["", "", "", "", "", "", "", "", "STOCK NO.", "QTY", "UNIT COST", "TOTAL COST", "UACS"],
	]

	for (const row of exportRows) {
		worksheetData.push([
			row.risNo,
			row.responsibilityCenterCode,
			row.stockNo,
			row.item,
			row.unit,
			row.quantityIssued,
			row.unitCost,
			row.amount,
			row.recapStockNo,
			row.recapQuantity,
			row.recapUnitCost,
			row.recapTotalCost,
			row.uacsCode,
		])
	}

	worksheetData.push([])
	worksheetData.push([
		"I hereby certify to the correctness of the above information.",
		"",
		"",
		"",
		"",
		"",
		"",
		"",
		"Posted by:",
	])
	worksheetData.push([
		(record.supplyCustodianName ?? record.supplyCustodian ?? "-").toUpperCase(),
		"",
		"",
		"",
		"",
		"",
		"",
		"",
		(record.accountingStaffName ?? record.designatedAccountingStaff ?? "-").toUpperCase(),
	])
	worksheetData.push([
		"Signature over Printed Name of Supply and/or Property Custodian",
		"",
		"",
		"",
		"",
		"",
		"",
		"",
		"Signature over Printed Name of Designated Accounting Staff",
	])

	const sheet = XLSX.utils.aoa_to_sheet(worksheetData)
	sheet["!cols"] = [
		{ wch: 14 },
		{ wch: 10 },
		{ wch: 12 },
		{ wch: 28 },
		{ wch: 10 },
		{ wch: 12 },
		{ wch: 12 },
		{ wch: 12 },
		{ wch: 14 },
		{ wch: 10 },
		{ wch: 12 },
		{ wch: 12 },
		{ wch: 12 },
	]

	sheet["!merges"] = [
		{ s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
		{ s: { r: 1, c: 0 }, e: { r: 1, c: 12 } },
		{ s: { r: 2, c: 0 }, e: { r: 2, c: 9 } },
		{ s: { r: 2, c: 10 }, e: { r: 2, c: 12 } },
		{ s: { r: 3, c: 0 }, e: { r: 3, c: 9 } },
		{ s: { r: 3, c: 10 }, e: { r: 3, c: 12 } },
		{ s: { r: 5, c: 0 }, e: { r: 6, c: 0 } },
		{ s: { r: 5, c: 1 }, e: { r: 6, c: 1 } },
		{ s: { r: 5, c: 2 }, e: { r: 6, c: 2 } },
		{ s: { r: 5, c: 3 }, e: { r: 6, c: 3 } },
		{ s: { r: 5, c: 4 }, e: { r: 6, c: 4 } },
		{ s: { r: 5, c: 5 }, e: { r: 6, c: 5 } },
		{ s: { r: 5, c: 6 }, e: { r: 6, c: 6 } },
		{ s: { r: 5, c: 7 }, e: { r: 6, c: 7 } },
		{ s: { r: 5, c: 8 }, e: { r: 5, c: 12 } },
	]

	const workbook = XLSX.utils.book_new()
	XLSX.utils.book_append_sheet(workbook, sheet, "RSMI")
	XLSX.writeFileXLSX(workbook, `${buildExportFileName(record)}.xlsx`)
}
