import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	characterGrid,
	characterRows,
	characters,
	check,
	dateCharacters,
	dateText,
	equalCells,
	text,
} from "./1702-ex-pdf"
import {
	amountValue,
	calculateBir2000Dst,
	calculateDstScheduleLine,
	dstScheduleRateLabel,
	formatMoney,
	type Bir2000DstFormData,
} from "./2000-dst-model"
import {
	drawPdfCharacterRows,
	drawPdfDecimalAmountCells,
	pdfTinDigits,
} from "./pdf-character-cells"

export const BIR_2000_DST_TEMPLATE_URL = "/bir-forms/2000-DST-Jan-2018-final.pdf"
function money(
	page: PDFPage,
	font: PDFFont,
	value: number | string,
	x: number,
	width: number,
	bottom: number
) {
	const numeric = typeof value === "number" ? value : amountValue(value)
	drawPdfDecimalAmountCells(
		page,
		font,
		numeric,
		{
			left: x,
			right: x + width,
			columns: Math.max(4, Math.round(width / 14)),
			fieldBottom: bottom,
		},
		{ size: 7.2, bottomGap: 2.25 }
	)
}

function drawPageOne(
	page: PDFPage,
	font: PDFFont,
	data: Bir2000DstFormData,
	numberOfSheets: string
) {
	const computed = calculateBir2000Dst(data)

	const monthOf = data.monthOf.match(/^(\d{4})-(\d{2})-\d{2}$/)
	characters(
		page,
		font,
		monthOf ? `${monthOf[2]}${monthOf[1]}` : "",
		equalCells(164.54, 248.45, 6),
		129.02
	)
	check(page, font, data.amendedReturn === "yes", 345.36, 358.8, 125.4)
	check(page, font, data.amendedReturn === "no", 390.24, 403.68, 125.52)
	characters(page, font, numberOfSheets, equalCells(557.5, 585.5, 2), 129.5)

	characters(
		page,
		font,
		pdfTinDigits(data.taxpayerTin),
		[
			...equalCells(220.61, 262.61, 3),
			...equalCells(276.77, 318.89, 3),
			...equalCells(332.95, 375.07, 3),
			...equalCells(389.11, 459.31, 5),
		],
		160.46
	)
	characters(page, font, data.rdoCode, equalCells(529.78, 571.42, 3), 160.46)
	characterGrid(page, font, data.taxpayerName, 23.4, 585.34, 40, [189.5])
	characterRows(page, font, data.registeredAddress, [
		{ left: 23.4, right: 585.34, columns: 40, fieldBottom: 218.66 },
		{ left: 23.4, right: 459.31, columns: 31, fieldBottom: 236.9 },
	])
	characters(page, font, data.zipCode, equalCells(529.54, 585.34, 4), 236.9)
	characters(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		equalCells(23.5, 192, 12),
		266
	)
	characterGrid(page, font, data.emailAddress, 192.38, 585.34, 28, [266.06])

	check(page, font, data.otherPartyType === "creditor", 194.04, 207.36, 280.56)
	check(page, font, data.otherPartyType === "debtor", 358.8, 372.24, 279.96)
	check(page, font, data.otherPartyType === "none", 522, 535.32, 279.96)
	characterRows(page, font, data.otherPartyName, [
		{ left: 23.4, right: 585.34, columns: 40, fieldBottom: 312.17 },
		{ left: 23.4, right: 346.99, columns: 23, fieldBottom: 330.41 },
	])
	characters(page, font, pdfTinDigits(data.otherPartyTin), equalCells(389.11, 585.34, 14), 330.41)

	check(page, font, data.affixtureMode === "edst", 137.16, 150.6, 345.24)
	check(page, font, data.affixtureMode === "constructive", 244.08, 257.4, 345.36)
	check(page, font, data.affixtureMode === "loose", 381.84, 395.16, 345.36)

	const payableRows = [
		computed.taxDueForMonth,
		amountValue(data.balanceCarriedOver),
		computed.constructiveAffixturePayments,
		computed.advancePayments,
		computed.totalDeductions,
		computed.netTaxPayable,
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise),
		computed.totalPenalties,
		computed.totalAmountPayable,
	]
	const payableBottoms = [396.5, 415, 433, 451.5, 469.5, 488, 506, 524, 542.5, 560.5, 579]
	payableRows.forEach((value, index) =>
		money(page, font, value, 389, 196.5, payableBottoms[index]!)
	)
	money(page, font, computed.looseStampRemittance, 389, 196.5, 612)

	text(page, font, data.individualSignatory.name, 23.5, 281, 657, 6.8, "center")
	text(page, font, data.nonIndividualSignatory.name, 304.5, 281, 657, 6.8, "center")
	text(
		page,
		font,
		`${data.individualSignatory.title} / ${data.individualSignatory.tin}`,
		23.5,
		281,
		668,
		4.8,
		"center"
	)
	text(
		page,
		font,
		`${data.nonIndividualSignatory.title} / ${data.nonIndividualSignatory.tin}`,
		304.5,
		281,
		668,
		4.8,
		"center"
	)
	text(page, font, data.taxAgentAccreditationNo, 146, 130, 712.5, 5.6)
	text(page, font, dateText(data.accreditationDateIssued), 338, 100, 712.5, 5.6, "center")
	text(page, font, dateText(data.accreditationDateExpiry), 494.5, 91, 712.5, 5.6, "center")

	const paymentBottoms = [757, 775, 793.5, 823]
	data.paymentRows.slice(0, 4).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		if (index === 3) {
			drawPdfCharacterRows(
				page,
				font,
				row.particulars,
				[{ left: 23.5, right: 121.75, columns: 7, fieldBottom: bottom }],
				{ size: 5.2 }
			)
		}
		drawPdfCharacterRows(
			page,
			font,
			row.draweeBank,
			[{ left: 121.75, right: 192.25, columns: 5, fieldBottom: bottom }],
			{ size: 5.2 }
		)
		drawPdfCharacterRows(
			page,
			font,
			row.number,
			[{ left: 192.25, right: 276.25, columns: 6, fieldBottom: bottom }],
			{ size: 5.2 }
		)
		drawPdfCharacterRows(
			page,
			font,
			dateText(row.date).replace(/\D/g, ""),
			[{ left: 276.25, right: 388.75, columns: 8, fieldBottom: bottom }],
			{ size: 5.4 }
		)
		money(page, font, row.amount, 388.75, 196.75, bottom)
	})
	text(page, font, data.machineValidationDetails, 23.5, 365.25, 846, 5.7)
	text(page, font, data.receivingOfficeDetails, 388.75, 196.75, 859, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir2000DstFormData) {
	const computed = calculateBir2000Dst(data)

	characters(page, font, pdfTinDigits(data.taxpayerTin), equalCells(26.52, 222.74, 14), 120.25)
	characterGrid(page, font, data.taxpayerName, 222.74, 586.54, 26, [120.25])

	const taxBottoms = [164, 182.5, 200.5]
	data.taxDueRows.slice(0, 3).forEach((row, index) => {
		const bottom = taxBottoms[index]!
		characterGrid(page, font, row.atc.replace(/\s/g, ""), 26.52, 95.54, 5, [bottom])
		money(page, font, row.taxBase, 96.02, 196.22, bottom)
		text(page, font, dstScheduleRateLabel(row), 292.73, 97.58, bottom, 6.2, "right")
		money(page, font, calculateDstScheduleLine(row) ?? 0, 390.5, 196.5, bottom)
	})
	money(page, font, computed.taxDueForMonth, 390.5, 196.5, 219)

	const constructiveBottoms = [263, 281.5, 299.5]
	data.constructiveAffixtureRows.slice(0, 3).forEach((row, index) => {
		const bottom = constructiveBottoms[index]!
		dateCharacters(page, font, row.date, 26.52, 165.62, bottom)
		text(page, font, row.reference, 166.22, 224.09, bottom - 8.5, 5.8)
		money(page, font, row.amount, 390.5, 196.5, bottom)
	})
	money(page, font, computed.constructiveAffixturePayments, 390.5, 196.5, 318)

	const paymentBottoms = [372.5, 390.5, 409]
	data.dstPaymentRows.slice(0, 3).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		dateCharacters(page, font, row.date, 26.52, 165.62, bottom)
		text(page, font, row.reference, 166.22, 224.09, bottom - 8.5, 5.8)
		money(page, font, row.amount, 390.5, 196.5, bottom)
	})
	money(page, font, computed.advancePayments, 390.5, 196.5, 427.5)

	const looseBottoms = [482, 500, 518]
	data.looseStampRows.slice(0, 3).forEach((row, index) => {
		const bottom = looseBottoms[index]!
		text(page, font, row.rcoCode, 25.5, 76.5, bottom - 8.5, 5.2, "center")
		text(page, font, dateText(row.remittanceDate), 102, 102.5, bottom - 8.5, 5.1, "center")
		text(page, font, row.authorizedAgentBank, 204.5, 64, bottom - 8.5, 5, "center")
		money(page, font, row.amountRemitted, 268.5, 114.5, bottom)
		text(page, font, row.inclusiveFrom, 383, 102.5, bottom - 8.5, 5.3, "center")
		text(page, font, row.inclusiveTo, 485.5, 101.5, bottom - 8.5, 5.3, "center")
	})
	money(page, font, computed.looseStampRemittance, 268.5, 114.5, 539)
}

function drawContinuationSheets(output: PDFDocument, font: PDFFont, data: Bir2000DstFormData) {
	const formatAmount = (value: string) => (value.trim() ? formatMoney(amountValue(value)) : "")
	const schedules = [
		{
			title: "Part III - Details of Payment",
			headings: ["Particulars", "Drawee Bank", "Number", "Date", "Amount (PHP)"],
			rows: data.paymentRows
				.slice(4)
				.map(row => [
					row.particulars,
					row.draweeBank,
					row.number,
					row.date,
					formatAmount(row.amount),
				]),
		},
		{
			title: "Schedule 1 - Taxes Due for the Month",
			headings: ["ATC", "Tax Base (PHP)", "Tax Rate", "Tax Due (PHP)"],
			rows: data.taxDueRows
				.slice(3)
				.map(row => [
					row.atc,
					formatAmount(row.taxBase),
					dstScheduleRateLabel(row),
					formatMoney(calculateDstScheduleLine(row) ?? 0),
				]),
		},
		...[
			{ title: "Schedule 2 - Constructive Affixture", data: data.constructiveAffixtureRows },
			{ title: "Schedule 3 - DST Payments and Purchases", data: data.dstPaymentRows },
		].map(schedule => ({
			title: schedule.title,
			headings: ["Date", "Receipt / Reference", "Amount (PHP)"],
			rows: schedule.data.slice(3).map(row => [row.date, row.reference, formatAmount(row.amount)]),
		})),
		{
			title: "Schedule 4 - Remittance from Loose Stamp Sales",
			headings: [
				"RCO Code",
				"Remittance Date",
				"Agent Bank",
				"Amount (PHP)",
				"First Serial",
				"Last Serial",
			],
			rows: data.looseStampRows
				.slice(3)
				.map(row => [
					row.rcoCode,
					row.remittanceDate,
					row.authorizedAgentBank,
					formatAmount(row.amountRemitted),
					row.inclusiveFrom,
					row.inclusiveTo,
				]),
		},
	]
	const rowsPerSheet = 24
	for (const schedule of schedules) {
		for (let index = 0; index < schedule.rows.length; index += rowsPerSheet) {
			const page = output.addPage([612, 792])
			text(page, font, "BIR FORM 2000 - CONTINUATION SHEET", 36, 540, 58, 14)
			text(page, font, schedule.title, 36, 540, 84, 12)
			text(
				page,
				font,
				`${data.taxpayerName} / TIN ${data.taxpayerTin} / ${data.monthOf.slice(0, 7)}`,
				36,
				540,
				106,
				10
			)
			const width = 540 / schedule.headings.length
			schedule.headings.forEach((heading, column) =>
				text(page, font, heading, 36 + column * width, width, 140, 9)
			)
			schedule.rows.slice(index, index + rowsPerSheet).forEach((row, rowIndex) => {
				row.forEach((value, column) =>
					text(page, font, value, 36 + column * width, width, 165 + rowIndex * 23, 9)
				)
			})
		}
	}
}

export async function buildFilledBir2000Dst(data: Bir2000DstFormData, templateBytes?: ArrayBuffer) {
	assertValidBirAmounts(data, false)
	let sourceBytes: ArrayBuffer
	if (templateBytes) sourceBytes = templateBytes
	else {
		sourceBytes = await fetch(BIR_2000_DST_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 2000-DST template could not be loaded.")
			return response.arrayBuffer()
		})
	}

	const source = await PDFDocument.load(sourceBytes)
	const output = await PDFDocument.create()
	const backgrounds = await output.embedPdf(sourceBytes, source.getPageIndices())
	backgrounds.forEach(background => {
		const page = output.addPage([background.width, background.height])
		page.drawPage(background, {
			x: 0,
			y: 0,
			width: background.width,
			height: background.height,
		})
	})
	if (output.getPageCount() !== 2)
		throw new Error("The BIR Form 2000-DST template must have two pages.")

	const font = await output.embedFont(StandardFonts.Helvetica)
	drawContinuationSheets(output, font, data)
	const continuationSheets = output.getPageCount() - 2
	const attachedSheets = continuationSheets + Number(data.numberOfSheets || 0)
	if (!Number.isInteger(attachedSheets) || attachedSheets < 0 || attachedSheets > 99) {
		throw new Error("BIR Form 2000 supports up to 99 attached sheets.")
	}
	drawPageOne(
		output.getPage(0),
		font,
		data,
		continuationSheets ? String(attachedSheets).padStart(2, "0") : data.numberOfSheets
	)
	drawPageTwo(output.getPage(1), font, data)
	output.setTitle("BIR Form No. 2000 - Monthly Documentary Stamp Tax Declaration/Return")
	output.setSubject("January 2018 ENCS")
	output.setCreator("Quanby Computerized Accounting System")
	return output.save({ useObjectStreams: false })
}

export function pdf2000DstDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]!)
	return `data:application/pdf;base64,${btoa(binary)}`
}

export function pdf2000DstBlobFromBytes(bytes: Uint8Array) {
	return new Blob([bytes as BlobPart], { type: "application/pdf" })
}
