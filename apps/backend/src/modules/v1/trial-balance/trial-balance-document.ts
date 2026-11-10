import ExcelJS from "exceljs"
import PDFDocument from "pdfkit"

import { cents, money } from "./trial-balance.calculation"

export type TrialBalanceDocumentLine = {
	accountCode: string
	accountName: string
	endingDebit: string
	endingCredit: string
	beginningBalance: string
	beginningBalanceSide: "debit" | "credit" | "zero"
	periodDebit: string
	periodCredit: string
}

export type TrialBalanceDocumentLedgerLine = {
	accountCode: string
	entryDate: string | Date
	referenceNo: string
	description: string
	debitAmount: string
	creditAmount: string
	sourceModule?: string | null
	sourceDocumentType?: string | null
	sourceRecordId?: string | number | null
}

export type TrialBalanceDocumentModel = {
	companyName: string
	currencyCode: string
	runNo: string
	reportScope: "annual" | "monthly"
	periodStart: string
	periodEnd: string
	status: string
	generatedAt: string
	lines: TrialBalanceDocumentLine[]
	ledgerSnapshotAvailable: boolean
	ledgerLines: TrialBalanceDocumentLedgerLine[]
}

const ACCOUNTING_FORMAT = '#,##0.00;(#,##0.00);"-"'
// Excel preserves 15 significant decimal digits. Reserve two of them for cents.
const MAX_EXCEL_CENTS = 999_999_999_999_999n
const INK = "FF111827"
const RULE = "FFD1D5DB"
const BUSINESS_TIMEZONE = "Asia/Manila"

type PreparedLine = {
	line: TrialBalanceDocumentLine
	opening: bigint
	debit: bigint
	credit: bigint
	endingDebit: bigint
	endingCredit: bigint
}

function absolute(value: bigint) {
	return value < 0n ? -value : value
}

function nonnegative(value: string) {
	const result = cents(value)
	if (result < 0n) throw new RangeError("Debit, credit and opening amounts cannot be negative.")
	return result
}

function excelMoney(value: bigint) {
	if (absolute(value) > MAX_EXCEL_CENTS) {
		throw new RangeError(
			"Amount exceeds Excel's safe two-decimal numeric precision. Use CSV or PDF."
		)
	}
	const result = Number(money(value))
	if (!Number.isFinite(result) || cents(result.toFixed(2)) !== value) {
		throw new RangeError(
			"Amount cannot be represented in Excel without losing cents. Use CSV or PDF."
		)
	}
	return result
}

function displayMoney(value: bigint) {
	if (value === 0n) return "-"
	const [whole = "0", fraction = "00"] = money(absolute(value)).split(".")
	const result = `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`
	return value < 0n ? `(${result})` : result
}

function businessDate(value: string | Date) {
	if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
		const parsed = new Date(`${value}T00:00:00.000Z`)
		if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
			throw new RangeError("Invalid report date.")
		}
		return value
	}
	const parsed = value instanceof Date ? value : new Date(value)
	if (!Number.isFinite(parsed.getTime())) throw new RangeError("Invalid report date.")
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: BUSINESS_TIMEZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(parsed)
	const part = (name: string) => parts.find(item => item.type === name)?.value
	return `${part("year")}-${part("month")}-${part("day")}`
}

function dateLabel(value: string) {
	return new Intl.DateTimeFormat("en-PH", {
		timeZone: "UTC",
		year: "numeric",
		month: "long",
		day: "numeric",
	}).format(new Date(`${businessDate(value)}T00:00:00.000Z`))
}

function periodLabel(model: TrialBalanceDocumentModel) {
	return `For the ${model.reportScope === "annual" ? "year" : "month"} ended ${dateLabel(model.periodEnd)}`
}

function generatedLabel(model: TrialBalanceDocumentModel) {
	const parsed = new Date(model.generatedAt)
	if (!Number.isFinite(parsed.getTime())) throw new RangeError("Invalid generated timestamp.")
	return `${new Intl.DateTimeFormat("en-PH", {
		timeZone: BUSINESS_TIMEZONE,
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(parsed)} (${BUSINESS_TIMEZONE})`
}

function prepare(model: TrialBalanceDocumentModel) {
	if (!model.companyName.trim()) throw new RangeError("Company name is required for the report.")
	const start = businessDate(model.periodStart)
	const end = businessDate(model.periodEnd)
	if (start > end) throw new RangeError("The report period starts after it ends.")
	const codes = new Set<string>()
	const lines: PreparedLine[] = model.lines.map(line => {
		if (codes.has(line.accountCode))
			throw new RangeError("Trial balance account codes must be unique.")
		codes.add(line.accountCode)
		const openingAmount = nonnegative(line.beginningBalance)
		if (line.beginningBalanceSide === "zero" && openingAmount !== 0n) {
			throw new RangeError("An opening balance with zero side must be zero.")
		}
		const opening = line.beginningBalanceSide === "credit" ? -openingAmount : openingAmount
		const endingDebit = nonnegative(line.endingDebit)
		const endingCredit = nonnegative(line.endingCredit)
		if (endingDebit > 0n && endingCredit > 0n) {
			throw new RangeError("An account cannot have both debit and credit ending balances.")
		}
		return {
			line,
			opening,
			debit: nonnegative(line.periodDebit),
			credit: nonnegative(line.periodCredit),
			endingDebit,
			endingCredit,
		}
	})
	return {
		start,
		end,
		lines,
		debit: lines.reduce((sum, item) => sum + item.endingDebit, 0n),
		credit: lines.reduce((sum, item) => sum + item.endingCredit, 0n),
	}
}

function setMoney(cell: ExcelJS.Cell, value: bigint) {
	cell.value = excelMoney(value)
	cell.numFmt = ACCOUNTING_FORMAT
	cell.alignment = { horizontal: "right", vertical: "middle" }
}

function sheetTitle(
	sheet: ExcelJS.Worksheet,
	row: number,
	columns: number,
	text: string,
	size = 10
) {
	sheet.mergeCells(row, 1, row, columns)
	const cell = sheet.getCell(row, 1)
	cell.value = text
	cell.font = { name: "Arial", size, bold: row <= 2, color: { argb: INK } }
	cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
	sheet.getRow(row).height = size >= 13 ? 24 : 22
}

function styleHeader(row: ExcelJS.Row) {
	row.height = 26
	row.eachCell(cell => {
		cell.font = { name: "Arial", bold: true, size: 10, color: { argb: INK } }
		cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } }
		cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
		cell.border = { bottom: { style: "thin", color: { argb: RULE } } }
	})
}

function setPrintLayout(
	sheet: ExcelJS.Worksheet,
	columns: number,
	lastRow: number,
	landscape = false
) {
	sheet.pageSetup = {
		paperSize: 9,
		orientation: landscape ? "landscape" : "portrait",
		fitToPage: true,
		fitToWidth: 1,
		fitToHeight: 0,
		printArea: `A1:${sheet.getColumn(columns).letter}${lastRow}`,
		printTitlesRow: landscape ? "1:6" : "1:7",
		margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
	}
}

function addAnnualSheet(
	workbook: ExcelJS.Workbook,
	model: TrialBalanceDocumentModel,
	prepared: ReturnType<typeof prepare>,
	name: "ANNUAL" | "ANNUAL ROUNDED"
) {
	const sheet = workbook.addWorksheet(name, {
		views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
	})
	sheet.columns = [{ width: 16 }, { width: 54 }, { width: 22 }, { width: 22 }]
	sheet.properties.defaultRowHeight = 18
	sheetTitle(sheet, 1, 4, model.companyName, 14)
	sheetTitle(sheet, 2, 4, "TRIAL BALANCE", 13)
	sheetTitle(sheet, 3, 4, periodLabel(model))
	sheetTitle(
		sheet,
		4,
		4,
		`${name === "ANNUAL ROUNDED" ? (model.status === "final" ? "Final (2 decimal places). " : "Two decimal places. ") : ""}Currency: ${model.currencyCode}`
	)
	sheetTitle(
		sheet,
		5,
		4,
		`Run ${model.runNo}. Status: ${model.status}. Generated: ${generatedLabel(model)}`,
		8
	)
	sheet.getRow(5).height = 28
	const header = sheet.getRow(7)
	header.values = ["Account code", "Account name", "Dr", "Cr"]
	styleHeader(header)
	const first = 8
	for (const [index, item] of prepared.lines.entries()) {
		const row = sheet.getRow(first + index)
		row.getCell(1).value = item.line.accountCode
		row.getCell(1).alignment = { horizontal: "left", vertical: "middle", wrapText: true }
		row.getCell(2).value = item.line.accountName
		row.font = { name: "Arial", size: 10, color: { argb: INK } }
		row.getCell(2).alignment = { wrapText: true, vertical: "middle" }
		row.height = Math.max(
			18,
			Math.ceil(item.line.accountName.length / 48) * 13 + 3,
			Math.ceil(item.line.accountCode.length / 14) * 13 + 3
		)
		setMoney(row.getCell(3), item.endingDebit)
		setMoney(row.getCell(4), item.endingCredit)
	}
	const last = first + prepared.lines.length - 1
	const totalRow = Math.max(first, last + 2)
	const total = sheet.getRow(totalRow)
	total.getCell(2).value = "TOTAL"
	for (const [column, value] of [
		[3, prepared.debit],
		[4, prepared.credit],
	] as const) {
		const letter = sheet.getColumn(column).letter
		total.getCell(column).value = {
			formula: prepared.lines.length ? `SUM(${letter}${first}:${letter}${last})` : "SUM(0)",
			result: excelMoney(value),
		}
		total.getCell(column).numFmt = ACCOUNTING_FORMAT
	}
	total.font = { name: "Arial", size: 10, bold: true }
	total.eachCell(cell => {
		cell.border = {
			top: { style: "thin", color: { argb: RULE } },
			bottom: { style: "double", color: { argb: INK } },
		}
	})
	const difference = sheet.getRow(totalRow + 1)
	difference.getCell(2).value = "Difference (Dr - Cr)"
	difference.getCell(4).value = {
		formula: `C${totalRow}-D${totalRow}`,
		result: excelMoney(prepared.debit - prepared.credit),
	}
	difference.getCell(4).numFmt = ACCOUNTING_FORMAT
	if (prepared.debit !== prepared.credit) {
		difference.getCell(4).font = { bold: true, color: { argb: "FFB91C1C" } }
	}
	if (prepared.lines.length) sheet.autoFilter = `A7:D${last}`
	setPrintLayout(sheet, 4, totalRow + 1)
	sheet.headerFooter.oddFooter = `&LRun ${model.runNo.replaceAll("&", "&&")}&RPage &P of &N`
}

function monthKeys(start: string, end: string) {
	const result: string[] = []
	let year = Number(start.slice(0, 4))
	let month = Number(start.slice(5, 7))
	while (`${year}-${String(month).padStart(2, "0")}` <= end.slice(0, 7)) {
		result.push(`${year}-${String(month).padStart(2, "0")}`)
		month++
		if (month > 12) {
			month = 1
			year++
		}
	}
	return result
}

function addLedgerSheet(
	workbook: ExcelJS.Workbook,
	model: TrialBalanceDocumentModel,
	prepared: ReturnType<typeof prepare>
) {
	const sheet = workbook.addWorksheet("Ledger", {
		views: [{ state: "frozen", ySplit: 6, xSplit: 2, showGridLines: false }],
	})
	sheet.columns = [12, 20, 34, 18, 18, 18, 18, 28].map(width => ({
		width,
		style: { font: { name: "Arial", size: 10, color: { argb: INK } } },
	}))
	sheet.properties.defaultRowHeight = 22
	sheetTitle(sheet, 1, 8, model.companyName, 14)
	sheetTitle(sheet, 2, 8, "GENERAL LEDGER", 13)
	sheetTitle(sheet, 3, 8, periodLabel(model))
	sheetTitle(
		sheet,
		4,
		8,
		`Run ${model.runNo}. Currency: ${model.currencyCode}. Captured report data.`
	)
	sheet.getRow(6).values = [
		"Date / Month",
		"Reference",
		"Description",
		"Debit",
		"Credit",
		"Balance Dr",
		"Balance Cr",
		"Source",
	]
	styleHeader(sheet.getRow(6))
	if (!model.ledgerSnapshotAvailable) {
		sheetTitle(
			sheet,
			5,
			8,
			"Ledger snapshot unavailable. This run predates captured ledger detail; regenerate a run to include it."
		)
		sheet.getRow(5).height = 30
		setPrintLayout(sheet, 8, 6, true)
		return
	}
	const groups = new Map(
		prepared.lines.map(item => [
			item.line.accountCode,
			[] as Array<{
				line: TrialBalanceDocumentLedgerLine
				date: string
				debit: bigint
				credit: bigint
				index: number
			}>,
		])
	)
	for (const [index, line] of model.ledgerLines.entries()) {
		const date = businessDate(line.entryDate)
		const group = groups.get(line.accountCode)
		if (!group) throw new RangeError("Ledger snapshot contains an unknown account code.")
		if (date < prepared.start || date > prepared.end)
			throw new RangeError("Ledger snapshot contains an outside-period transaction.")
		group.push({
			line,
			date,
			debit: nonnegative(line.debitAmount),
			credit: nonnegative(line.creditAmount),
			index,
		})
	}
	const months = monthKeys(prepared.start, prepared.end)
	let next = 8
	const writeAmounts = (row: ExcelJS.Row, debit: bigint, credit: bigint, balance: bigint) => {
		setMoney(row.getCell(4), debit)
		setMoney(row.getCell(5), credit)
		setMoney(row.getCell(6), balance > 0n ? balance : 0n)
		setMoney(row.getCell(7), balance < 0n ? -balance : 0n)
	}
	for (const item of prepared.lines) {
		const rows = groups
			.get(item.line.accountCode)!
			.sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index)
		const debit = rows.reduce((sum, row) => sum + row.debit, 0n)
		const credit = rows.reduce((sum, row) => sum + row.credit, 0n)
		const closing = item.opening + debit - credit
		if (
			debit !== item.debit ||
			credit !== item.credit ||
			closing !== item.endingDebit - item.endingCredit
		) {
			throw new RangeError(
				`Ledger snapshot does not reconcile for account ${item.line.accountCode}.`
			)
		}
		sheet.mergeCells(next, 1, next, 8)
		const title = sheet.getCell(next, 1)
		title.value = `${item.line.accountCode} - ${item.line.accountName}`
		title.font = { name: "Arial", size: 11, bold: true, color: { argb: INK } }
		title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } }
		title.alignment = { wrapText: true, vertical: "middle" }
		sheet.getRow(next++).height = Math.max(26, Math.ceil(String(title.value).length / 140) * 13 + 5)
		const opening = sheet.getRow(next++)
		opening.getCell(1).value = prepared.start
		opening.getCell(3).value = "Opening balance"
		writeAmounts(opening, 0n, 0n, item.opening)
		let running = item.opening
		for (const month of months) {
			const monthly = rows.filter(row => row.date.startsWith(month))
			const dr = monthly.reduce((sum, row) => sum + row.debit, 0n)
			const cr = monthly.reduce((sum, row) => sum + row.credit, 0n)
			running += dr - cr
			const row = sheet.getRow(next++)
			row.getCell(1).value = month
			row.getCell(3).value = "Monthly totals"
			writeAmounts(row, dr, cr, running)
		}
		const ending = sheet.getRow(next++)
		ending.getCell(1).value = prepared.end
		ending.getCell(3).value = "Closing balance"
		writeAmounts(ending, debit, credit, closing)
		ending.font = { name: "Arial", bold: true, size: 10 }
		sheet.mergeCells(next, 1, next, 8)
		sheet.getCell(next++, 1).value = "Captured transactions"
		const header = sheet.getRow(next++)
		header.values = [
			"Date",
			"Reference",
			"Description",
			"Debit",
			"Credit",
			"Balance Dr",
			"Balance Cr",
			"Source",
		]
		styleHeader(header)
		running = item.opening
		for (const entry of rows) {
			running += entry.debit - entry.credit
			const row = sheet.getRow(next++)
			row.getCell(1).value = entry.date
			row.getCell(2).value = entry.line.referenceNo || null
			row.getCell(2).alignment = { wrapText: true, vertical: "middle" }
			row.getCell(3).value = entry.line.description || null
			row.getCell(3).alignment = { wrapText: true, vertical: "middle" }
			const source = [
				entry.line.sourceModule ? `Module: ${entry.line.sourceModule}` : null,
				entry.line.sourceDocumentType ? `Type: ${entry.line.sourceDocumentType}` : null,
				entry.line.sourceRecordId == null ? null : `ID: ${entry.line.sourceRecordId}`,
			]
				.filter(Boolean)
				.join("\n")
			row.height = Math.min(
				400,
				Math.max(
					22,
					Math.ceil(entry.line.referenceNo.length / 18) * 13,
					Math.ceil(entry.line.description.length / 30) * 13,
					source
						.split("\n")
						.reduce((lines, text) => lines + Math.max(1, Math.ceil(text.length / 24)), 0) * 13
				)
			)
			writeAmounts(row, entry.debit, entry.credit, running)
			row.getCell(8).value = source || null
			row.getCell(8).alignment = { wrapText: true, vertical: "middle" }
		}
		if (!rows.length) {
			sheet.mergeCells(next, 1, next, 8)
			sheet.getCell(next++, 1).value = "No posted transactions in this period."
		}
		next += 2
	}
	if (!prepared.lines.length) sheetTitle(sheet, 8, 8, "No accounts in this report.")
	setPrintLayout(sheet, 8, Math.max(8, next - 1), true)
	sheet.headerFooter.oddFooter = `&LRun ${model.runNo.replaceAll("&", "&&")}&RPage &P of &N`
}

export async function buildTrialBalanceXlsxBase64(model: TrialBalanceDocumentModel) {
	const prepared = prepare(model)
	const workbook = new ExcelJS.Workbook()
	workbook.creator = model.companyName
	workbook.created = new Date(model.generatedAt)
	workbook.calcProperties.fullCalcOnLoad = true
	addAnnualSheet(workbook, model, prepared, "ANNUAL")
	addAnnualSheet(workbook, model, prepared, "ANNUAL ROUNDED")
	addLedgerSheet(workbook, model, prepared)
	const buffer = await workbook.xlsx.writeBuffer()
	return Buffer.from(buffer).toString("base64")
}

export async function buildTrialBalancePdfBase64(model: TrialBalanceDocumentModel) {
	const prepared = prepare(model)
	const generated = generatedLabel(model)
	return new Promise<string>((resolve, reject) => {
		const doc = new PDFDocument({
			size: "A4",
			margin: 42,
			bufferPages: true,
			info: {
				Title: `Trial Balance - ${model.companyName} - ${model.runNo}`,
				Author: model.companyName,
				Subject: "Trial balance export",
				CreationDate: new Date(model.generatedAt),
			},
		})
		const chunks: Buffer[] = []
		doc.on("data", chunk => chunks.push(Buffer.from(chunk)))
		doc.on("end", () => resolve(Buffer.concat(chunks).toString("base64")))
		doc.on("error", reject)
		const left = 42,
			right = doc.page.width - 42,
			contentWidth = right - left
		const codeWidth = 60,
			amountWidth = 104,
			nameWidth = contentWidth - codeWidth - amountWidth * 2
		const drawHeader = () => {
			doc
				.fillColor("#111827")
				.font("Helvetica-Bold")
				.fontSize(13)
				.text(model.companyName, left, 42, { width: contentWidth, align: "center" })
			doc.moveDown(0.5).fontSize(14).text("TRIAL BALANCE", { width: contentWidth, align: "center" })
			doc
				.moveDown(0.3)
				.font("Helvetica")
				.fontSize(9)
				.text(periodLabel(model), { width: contentWidth, align: "center" })
			doc
				.moveDown(0.3)
				.fontSize(8)
				.fillColor("#4b5563")
				.text(`Currency: ${model.currencyCode}. Run ${model.runNo}. Status: ${model.status}.`, {
					width: contentWidth,
					align: "center",
				})
			doc.fontSize(7).text(`Generated: ${generated}`, { width: contentWidth, align: "center" })
			const y = doc.y + 14
			doc.font("Helvetica-Bold").fontSize(8).fillColor("#111827")
			doc.text("Account code", left, y, { width: codeWidth })
			doc.text("Account name", left + codeWidth, y, { width: nameWidth })
			doc.text("Dr", right - amountWidth * 2, y, { width: amountWidth, align: "right" })
			doc.text("Cr", right - amountWidth, y, { width: amountWidth, align: "right" })
			doc
				.moveTo(left, y + 15)
				.lineTo(right, y + 15)
				.strokeColor("#d1d5db")
				.lineWidth(0.5)
				.stroke()
			doc.y = y + 22
		}
		const ensureSpace = (height: number) => {
			if (doc.y + height > doc.page.height - 62) {
				doc.addPage()
				drawHeader()
			}
		}
		drawHeader()
		for (const item of prepared.lines) {
			doc.font("Helvetica").fontSize(8)
			const dr = displayMoney(item.endingDebit),
				cr = displayMoney(item.endingCredit)
			const height = Math.max(
				18,
				doc.heightOfString(item.line.accountCode, { width: codeWidth - 6 }) + 7,
				doc.heightOfString(item.line.accountName, { width: nameWidth - 8 }) + 7,
				doc.heightOfString(dr, { width: amountWidth }) + 7,
				doc.heightOfString(cr, { width: amountWidth }) + 7
			)
			ensureSpace(height)
			const y = doc.y
			doc.font("Helvetica").fontSize(8).fillColor("#111827")
			doc.text(item.line.accountCode, left, y, { width: codeWidth - 6 })
			doc.text(item.line.accountName, left + codeWidth, y, { width: nameWidth - 8 })
			doc.text(dr, right - amountWidth * 2, y, { width: amountWidth, align: "right" })
			doc.text(cr, right - amountWidth, y, { width: amountWidth, align: "right" })
			doc.y = y + height
		}
		ensureSpace(56)
		const y = doc.y + 4
		doc.moveTo(left, y).lineTo(right, y).strokeColor("#6b7280").stroke()
		doc.font("Helvetica-Bold").fontSize(9).fillColor("#111827")
		doc.text("TOTAL", left, y + 7, { width: codeWidth + nameWidth })
		doc.text(displayMoney(prepared.debit), right - amountWidth * 2, y + 7, {
			width: amountWidth,
			align: "right",
		})
		doc.text(displayMoney(prepared.credit), right - amountWidth, y + 7, {
			width: amountWidth,
			align: "right",
		})
		doc.font("Helvetica").fontSize(8)
		doc.text("Difference (Dr - Cr)", left, y + 27, { width: codeWidth + nameWidth })
		doc.text(displayMoney(prepared.debit - prepared.credit), right - amountWidth, y + 27, {
			width: amountWidth,
			align: "right",
		})
		const pages = doc.bufferedPageRange()
		for (let index = 0; index < pages.count; index++) {
			doc.switchToPage(pages.start + index)
			doc.font("Helvetica").fontSize(7).fillColor("#6b7280")
			const footerY = doc.page.height - doc.page.margins.bottom - 14
			doc.text(`Run ${model.runNo}`, left, footerY, {
				width: contentWidth - 80,
				lineBreak: false,
			})
			doc.text(`Page ${index + 1} of ${pages.count}`, left, footerY, {
				width: contentWidth,
				align: "right",
				lineBreak: false,
			})
		}
		doc.end()
	})
}
