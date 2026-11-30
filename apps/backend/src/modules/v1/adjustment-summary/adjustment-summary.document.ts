import PDFDocument from "pdfkit"

import type { AdjustmentSummarySchema } from "@repo/contracts/src/modules/v1/adjustment-summary/adjustment-summary.schema"
import type { z } from "zod"

export type AdjustmentSummary = z.infer<typeof AdjustmentSummarySchema>

const COLUMNS = [
	["Adjustment SN", "adjustmentSn"],
	["Date", "date"],
	["Type", "type"],
	["Reference Invoice No.", "referenceInvoiceNo"],
	["Invoice date", "invoiceDate"],
	["Customer", "customer"],
	["TIN", "tin"],
	["Reason", "reason"],
	["VATable", "vatable"],
	["VAT", "vat"],
	["Exempt", "exempt"],
	["Zero-rated", "zeroRated"],
	["Total amount", "totalAmount"],
	["Reversal JE", "reversalJournal"],
	["Prepared by", "preparedBy"],
] as const

function csvCell(value: string) {
	return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function buildAdjustmentSummaryCsv(summary: AdjustmentSummary) {
	const header = summary.header
	const lines = [
		["Taxpayer", header.taxpayerName],
		["TIN", header.tin],
		["Address", header.address],
		["Period", header.period],
		["Generated", header.generatedAt],
		["User", header.user],
		[],
		COLUMNS.map(([label]) => label),
		...summary.rows.map(row => COLUMNS.map(([, key]) => row[key])),
		[
			"Totals",
			"",
			"",
			"",
			"",
			"",
			"",
			"",
			summary.totals.vatable,
			summary.totals.vat,
			summary.totals.exempt,
			summary.totals.zeroRated,
			summary.totals.totalAmount,
			"",
			"",
		],
	]
	return lines.map(line => line.map(csvCell).join(",")).join("\r\n")
}

export function buildAdjustmentSummaryPdfBase64(summary: AdjustmentSummary) {
	return new Promise<string>((resolve, reject) => {
		const doc = new PDFDocument({
			size: "A4",
			layout: "landscape",
			margin: 28,
			info: { Title: "Summary of Adjustments", Author: summary.header.taxpayerName },
		})
		const chunks: Buffer[] = []
		doc.on("data", chunk => chunks.push(Buffer.from(chunk)))
		doc.on("end", () => resolve(Buffer.concat(chunks).toString("base64")))
		doc.on("error", reject)
		const header = summary.header
		doc.font("Helvetica-Bold").fontSize(12).text(header.taxpayerName, { align: "center" })
		doc.font("Helvetica").fontSize(8).text(`TIN ${header.tin}`, { align: "center" })
		doc.text(header.address, { align: "center" })
		doc.moveDown(0.4)
		doc.font("Helvetica-Bold").fontSize(11).text("Summary of Adjustments", { align: "center" })
		doc.font("Helvetica").fontSize(8).text(`Period ${header.period}`, { align: "center" })
		doc.text(
			`${summary.rows.length} adjustment document${summary.rows.length === 1 ? "" : "s"}`,
			{ align: "center" }
		)
		doc.text(`Generated ${header.generatedAt} · ${header.user}`, { align: "center" })
		doc.moveDown(0.6)
		const labels = COLUMNS.map(([label]) => label).join(" | ")
		doc.font("Helvetica-Bold").fontSize(6).text(labels, { width: doc.page.width - 56 })
		doc.moveDown(0.2)
		doc.font("Helvetica").fontSize(6)
		if (summary.rows.length === 0) doc.text("No adjustments were issued in this period.")
		for (const row of summary.rows) {
			doc.text(COLUMNS.map(([, key]) => row[key] || "—").join(" | "))
		}
		doc.moveDown(0.3)
		doc
			.font("Helvetica-Bold")
			.text(
				`Totals | VATable ${summary.totals.vatable} | VAT ${summary.totals.vat} | Exempt ${summary.totals.exempt} | Zero-rated ${summary.totals.zeroRated} | Total ${summary.totals.totalAmount}`
			)
		doc.end()
	})
}
