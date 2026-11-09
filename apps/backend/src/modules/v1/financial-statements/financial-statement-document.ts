import ExcelJS from "exceljs"
import PDFDocument from "pdfkit"

export type StatementDocumentLine = {
	section: string
	label: string
	amount: string
	comparativeAmount: string
	variance: string
	isSubtotal: boolean
	isTotal: boolean
}

export type StatementDocumentModel = {
	companyName: string
	tradeName?: string | null
	tin?: string | null
	businessAddress?: string | null
	statementTitle: string
	runNo: string
	status: string
	periodLabel: string
	comparativePeriodLabel?: string | null
	isComparative: boolean
	generatedAtLabel: string
	currencyCode: string
	lines: StatementDocumentLine[]
	netAmount: string
}

function moneyDisplay(value: string | number, currencyCode = "PHP") {
	const amount = typeof value === "number" ? value : Number(value)
	const safe = Number.isFinite(amount) ? amount : 0
	return `${currencyCode} ${safe.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})}`
}

function moneyNumber(value: string | number) {
	const amount = typeof value === "number" ? value : Number(value)
	return Number.isFinite(amount) ? amount : 0
}

export function buildFinancialStatementCsv(model: StatementDocumentModel) {
	const escape = (value: string | number) => {
		const text = String(value ?? "")
		if (!/[",\r\n]/.test(text)) return text
		return `"${text.replaceAll('"', '""')}"`
	}
	const rows: string[][] = [
		[model.companyName],
		[model.statementTitle],
		[`Period: ${model.periodLabel}`],
		...(model.isComparative && model.comparativePeriodLabel
			? [[`Comparative: ${model.comparativePeriodLabel}`]]
			: []),
		[`Run No: ${model.runNo}`],
		[],
		model.isComparative
			? ["Section", "Line", "Amount", "Comparative", "Variance"]
			: ["Section", "Line", "Amount"],
		...model.lines.map(line =>
			model.isComparative
				? [line.section, line.label, line.amount, line.comparativeAmount, line.variance]
				: [line.section, line.label, line.amount]
		),
		[],
		["Headline", model.netAmount],
	]
	return rows.map(row => row.map(escape).join(",")).join("\r\n")
}

export async function buildFinancialStatementPdfBase64(model: StatementDocumentModel) {
	return new Promise<string>((resolve, reject) => {
		const doc = new PDFDocument({
			size: "A4",
			margin: 48,
			bufferPages: true,
			info: {
				Title: `${model.statementTitle} · ${model.runNo}`,
				Author: model.companyName,
				Subject: "Financial statement export",
			},
		})
		const chunks: Buffer[] = []
		doc.on("data", chunk => chunks.push(Buffer.from(chunk)))
		doc.on("end", () => resolve(Buffer.concat(chunks).toString("base64")))
		doc.on("error", reject)

		const pageWidth = doc.page.width
		const left = doc.page.margins.left
		const right = pageWidth - doc.page.margins.right
		const contentWidth = right - left
		const amountWidth = model.isComparative ? 90 : 110
		const comparativeWidth = model.isComparative ? 90 : 0
		const varianceWidth = model.isComparative ? 90 : 0
		const labelWidth = contentWidth - amountWidth - comparativeWidth - varianceWidth

		doc.fillColor("#111827")
		doc.font("Helvetica-Bold").fontSize(14).text(model.companyName, { align: "center" })
		if (model.tradeName && model.tradeName !== model.companyName) {
			doc
				.font("Helvetica")
				.fontSize(9)
				.fillColor("#4b5563")
				.text(model.tradeName, { align: "center" })
		}
		const metaBits = [model.tin ? `TIN ${model.tin}` : null, model.businessAddress ?? null].filter(
			Boolean
		)
		if (metaBits.length) {
			doc.font("Helvetica").fontSize(8).fillColor("#6b7280").text(metaBits.join(" · "), {
				align: "center",
			})
		}

		doc.moveDown(0.8)
		doc.fillColor("#111827").font("Helvetica-Bold").fontSize(16).text(model.statementTitle, {
			align: "center",
		})
		doc
			.font("Helvetica")
			.fontSize(10)
			.fillColor("#374151")
			.text(`For the period: ${model.periodLabel}`, {
				align: "center",
			})
		if (model.isComparative && model.comparativePeriodLabel) {
			doc
				.fontSize(9)
				.text(`Comparative period: ${model.comparativePeriodLabel}`, { align: "center" })
		}
		doc.moveDown(0.4)
		doc
			.fontSize(8)
			.fillColor("#6b7280")
			.text(`Run ${model.runNo} · Status ${model.status} · Generated ${model.generatedAtLabel}`, {
				align: "center",
			})

		doc.moveDown(0.8)
		doc.strokeColor("#d1d5db").lineWidth(1)
		doc.moveTo(left, doc.y).lineTo(right, doc.y).stroke()
		doc.moveDown(0.5)

		const drawHeader = () => {
			const y = doc.y
			doc.font("Helvetica-Bold").fontSize(8).fillColor("#111827")
			doc.text("Section / Line", left, y, { width: labelWidth, continued: false })
			let x = left + labelWidth
			doc.text("Amount", x, y, { width: amountWidth, align: "right" })
			x += amountWidth
			if (model.isComparative) {
				doc.text("Comparative", x, y, { width: comparativeWidth, align: "right" })
				x += comparativeWidth
				doc.text("Variance", x, y, { width: varianceWidth, align: "right" })
			}
			doc.moveDown(0.35)
			doc.strokeColor("#e5e7eb").moveTo(left, doc.y).lineTo(right, doc.y).stroke()
			doc.moveDown(0.35)
		}

		drawHeader()

		for (const line of model.lines) {
			if (doc.y > doc.page.height - 72) {
				doc.addPage()
				drawHeader()
			}
			const y = doc.y
			const font = line.isTotal || line.isSubtotal ? "Helvetica-Bold" : "Helvetica"
			const indent = line.isTotal || line.isSubtotal ? "" : "  "
			doc.font(font).fontSize(8).fillColor("#111827")
			doc.text(`${line.section}`, left, y, { width: 70, continued: false })
			doc.text(`${indent}${line.label}`, left + 70, y, {
				width: labelWidth - 70,
				continued: false,
			})
			let x = left + labelWidth
			doc.text(moneyDisplay(line.amount, model.currencyCode), x, y, {
				width: amountWidth,
				align: "right",
			})
			x += amountWidth
			if (model.isComparative) {
				doc.text(moneyDisplay(line.comparativeAmount, model.currencyCode), x, y, {
					width: comparativeWidth,
					align: "right",
				})
				x += comparativeWidth
				doc.text(moneyDisplay(line.variance, model.currencyCode), x, y, {
					width: varianceWidth,
					align: "right",
				})
			}
			if (line.isTotal) {
				doc.moveDown(0.15)
				doc
					.strokeColor("#9ca3af")
					.moveTo(left + 70, doc.y)
					.lineTo(right, doc.y)
					.stroke()
			}
			doc.moveDown(0.45)
		}

		doc.moveDown(0.4)
		doc.font("Helvetica-Bold").fontSize(10).fillColor("#111827")
		doc.text(`Headline figure: ${moneyDisplay(model.netAmount, model.currencyCode)}`, {
			align: "right",
		})

		const range = doc.bufferedPageRange()
		for (let i = 0; i < range.count; i += 1) {
			doc.switchToPage(i)
			const footerY = doc.page.height - 36
			doc.font("Helvetica").fontSize(7).fillColor("#9ca3af")
			doc.text(`${model.companyName} · ${model.statementTitle} · ${model.runNo}`, left, footerY, {
				width: contentWidth - 80,
				align: "left",
				lineBreak: false,
			})
			doc.text(`Page ${i + 1} of ${range.count}`, left, footerY, {
				width: contentWidth,
				align: "right",
				lineBreak: false,
			})
		}

		doc.end()
	})
}

export async function buildFinancialStatementXlsxBase64(model: StatementDocumentModel) {
	const workbook = new ExcelJS.Workbook()
	workbook.creator = model.companyName
	workbook.created = new Date()
	const sheet = workbook.addWorksheet(model.statementTitle.slice(0, 28) || "Statement", {
		views: [{ state: "frozen", ySplit: 8 }],
	})

	const columns = model.isComparative
		? [
				{ header: "Section", key: "section", width: 18 },
				{ header: "Line", key: "label", width: 42 },
				{ header: "Amount", key: "amount", width: 16 },
				{ header: "Comparative", key: "comparativeAmount", width: 16 },
				{ header: "Variance", key: "variance", width: 16 },
			]
		: [
				{ header: "Section", key: "section", width: 18 },
				{ header: "Line", key: "label", width: 48 },
				{ header: "Amount", key: "amount", width: 18 },
			]
	sheet.columns = columns

	sheet.mergeCells(1, 1, 1, columns.length)
	sheet.getCell(1, 1).value = model.companyName
	sheet.getCell(1, 1).font = { bold: true, size: 14, color: { argb: "FF111827" } }
	sheet.getCell(1, 1).alignment = { horizontal: "center" }

	sheet.mergeCells(2, 1, 2, columns.length)
	sheet.getCell(2, 1).value = model.statementTitle
	sheet.getCell(2, 1).font = { bold: true, size: 12 }
	sheet.getCell(2, 1).alignment = { horizontal: "center" }

	sheet.mergeCells(3, 1, 3, columns.length)
	sheet.getCell(3, 1).value = `For the period: ${model.periodLabel}`
	sheet.getCell(3, 1).alignment = { horizontal: "center" }

	sheet.mergeCells(4, 1, 4, columns.length)
	sheet.getCell(4, 1).value =
		model.isComparative && model.comparativePeriodLabel
			? `Comparative period: ${model.comparativePeriodLabel}`
			: " "
	sheet.getCell(4, 1).alignment = { horizontal: "center" }

	sheet.mergeCells(5, 1, 5, columns.length)
	sheet.getCell(5, 1).value =
		`Run ${model.runNo} · Status ${model.status} · Generated ${model.generatedAtLabel}`
	sheet.getCell(5, 1).font = { size: 9, color: { argb: "FF6B7280" } }
	sheet.getCell(5, 1).alignment = { horizontal: "center" }

	sheet.addRow([])
	const headerRow = sheet.addRow(
		model.isComparative
			? ["Section", "Line", "Amount", "Comparative", "Variance"]
			: ["Section", "Line", "Amount"]
	)
	headerRow.font = { bold: true }
	headerRow.eachCell(cell => {
		cell.fill = {
			type: "pattern",
			pattern: "solid",
			fgColor: { argb: "FFF3F4F6" },
		}
		cell.border = {
			bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
		}
	})

	for (const line of model.lines) {
		const row = sheet.addRow(
			model.isComparative
				? [
						line.section,
						line.label,
						moneyNumber(line.amount),
						moneyNumber(line.comparativeAmount),
						moneyNumber(line.variance),
					]
				: [line.section, line.label, moneyNumber(line.amount)]
		)
		row.getCell(3).numFmt = "#,##0.00"
		if (model.isComparative) {
			row.getCell(4).numFmt = "#,##0.00"
			row.getCell(5).numFmt = "#,##0.00"
		}
		if (line.isTotal || line.isSubtotal) {
			row.font = { bold: true }
		}
		if (line.isTotal) {
			row.eachCell(cell => {
				cell.border = {
					top: { style: "thin", color: { argb: "FF9CA3AF" } },
					bottom: { style: "double", color: { argb: "FF111827" } },
				}
			})
		}
	}

	sheet.addRow([])
	const headline = sheet.addRow(["Headline figure", "", moneyNumber(model.netAmount)])
	headline.font = { bold: true }
	headline.getCell(3).numFmt = "#,##0.00"

	sheet.headerFooter.oddFooter = `&L${model.companyName}&C${model.runNo}&RPage &P of &N`

	const buffer = await workbook.xlsx.writeBuffer()
	return Buffer.from(buffer).toString("base64")
}

export function statementDocumentFileName(runNo: string, format: "csv" | "xlsx" | "pdf") {
	const safe = runNo.replace(/[^A-Za-z0-9_-]+/g, "-")
	return `${safe}.${format}`
}

export function statementDocumentMime(format: "csv" | "xlsx" | "pdf") {
	if (format === "pdf") return "application/pdf"
	if (format === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	return "text/csv"
}
