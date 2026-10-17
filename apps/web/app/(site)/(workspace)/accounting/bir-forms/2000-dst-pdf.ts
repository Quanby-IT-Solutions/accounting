import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	characterGrid,
	characters,
	check,
	dateText,
	equalCells,
	text,
	tinCells,
} from "./1702-ex-pdf"
import { amountValue, calculateBir2000Dst, type Bir2000DstFormData } from "./2000-dst-model"
import {
	drawPdfCharacterRows,
	drawPdfDecimalAmountCells,
	editableTinDigits,
} from "./pdf-character-cells"

export const BIR_2000_DST_TEMPLATE_URL = "/bir-forms/2000-DST-Jan-2018-final.pdf"
const BIR_2000_DST_FONT_URL = "/bir-forms/noto-sans-v27-latin-regular.ttf"
const PAGE_HEIGHT = 936

let fontBytesPromise: Promise<ArrayBuffer> | null = null

function loadOverlayFont() {
	fontBytesPromise ??= fetch(BIR_2000_DST_FONT_URL).then(response => {
		if (!response.ok) throw new Error("The embedded PDF overlay font could not be loaded.")
		return response.arrayBuffer()
	})
	return fontBytesPromise
}

type TemplateMarker = {
	x0: number
	x1: number
	top: number
	bottom: number
}

const PAGE_ONE_MARKERS: readonly TemplateMarker[] = [
	[548.86, 552.484, 389.66, 396.35],
	[548.86, 552.484, 407.9, 414.59],
	[548.86, 552.484, 426.14, 432.83],
	[548.86, 552.484, 444.4, 451.09],
	[548.86, 552.484, 462.64, 469.33],
	[548.86, 552.484, 480.88, 487.57],
	[548.86, 552.484, 499.24, 505.93],
	[548.86, 552.484, 517.48, 524.17],
	[548.86, 552.484, 535.72, 542.41],
	[548.86, 552.484, 553.96, 560.65],
	[548.86, 552.484, 572.2, 578.89],
	[548.86, 552.484, 605.32, 612.01],
	[548.74, 552.364, 750.19, 756.88],
	[548.74, 552.364, 768.43, 775.12],
	[548.74, 552.364, 786.67, 793.36],
	[548.74, 552.364, 815.73, 822.42],
].map(marker => ({
	x0: marker[0]!,
	x1: marker[1]!,
	top: marker[2]!,
	bottom: marker[3]!,
}))

const PAGE_TWO_MARKERS: readonly TemplateMarker[] = [
	[255.41, 259.034, 157.43, 164.12],
	[550.18, 553.804, 157.43, 164.12],
	[255.41, 259.034, 175.55, 182.24],
	[550.18, 553.804, 175.55, 182.24],
	[255.41, 259.034, 193.79, 200.48],
	[550.18, 553.804, 193.79, 200.48],
	[550.18, 553.804, 211.79, 218.48],
	[550.18, 553.804, 256.31, 263],
	[550.18, 553.804, 274.58, 281.27],
	[550.18, 553.804, 292.82, 299.51],
	[550.18, 553.804, 310.82, 317.51],
	[550.18, 553.804, 365.66, 372.35],
	[550.18, 553.804, 383.9, 390.59],
	[550.18, 553.804, 402.02, 408.71],
	[550.18, 553.804, 420.02, 426.71],
	[349.15, 352.774, 475.24, 481.93],
	[349.15, 352.774, 493.12, 499.81],
	[349.15, 352.774, 511.12, 517.81],
	[349.15, 352.774, 529.12, 535.81],
].map(marker => ({
	x0: marker[0]!,
	x1: marker[1]!,
	top: marker[2]!,
	bottom: marker[3]!,
}))

function eraseMarkers(page: PDFPage, markers: readonly TemplateMarker[]) {
	const padding = 1
	for (const marker of markers) {
		page.drawRectangle({
			x: marker.x0 - padding,
			y: PAGE_HEIGHT - marker.bottom - padding,
			width: marker.x1 - marker.x0 + padding * 2,
			height: marker.bottom - marker.top + padding * 2,
			color: rgb(1, 1, 1),
			borderWidth: 0,
		})
	}
}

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

function drawPageOne(page: PDFPage, font: PDFFont, data: Bir2000DstFormData) {
	const computed = calculateBir2000Dst(data)
	eraseMarkers(page, PAGE_ONE_MARKERS)

	characters(page, font, dateText(data.monthOf), equalCells(164, 248.5, 8), 129.5)
	check(page, font, data.amendedReturn === "yes", 345, 358.5, 129.5)
	check(page, font, data.amendedReturn === "no", 390, 403.5, 129.5)
	characters(page, font, data.numberOfSheets, equalCells(557.5, 585.5, 2), 129.5)

	characters(page, font, editableTinDigits(data.taxpayerTin), tinCells(192, 459), 160.5)
	characters(page, font, data.rdoCode, equalCells(529.5, 585.5, 3), 160.5)
	characterGrid(page, font, data.taxpayerName, 23.5, 585.5, 39, [189.5])
	characterGrid(page, font, data.registeredAddress, 23.5, 459, 30, [218.5, 237])
	characters(page, font, data.zipCode, equalCells(529.5, 585.5, 4), 237)
	characters(
		page,
		font,
		normalizeBirContactNumber(data.contactNumber, 12),
		equalCells(23.5, 192, 12),
		266
	)
	characterGrid(page, font, data.emailAddress, 192, 585.5, 27, [266])

	check(page, font, data.otherPartyType === "creditor", 192, 207, 283)
	check(page, font, data.otherPartyType === "debtor", 358.5, 372, 283)
	check(page, font, data.otherPartyType === "none", 521.5, 535, 283)
	characterGrid(page, font, data.otherPartyName, 23.5, 347, 22, [312, 330.5])
	characters(page, font, data.otherPartyTin, tinCells(390, 585.5), 330.5)

	check(page, font, data.affixtureMode === "edst", 137, 150.5, 348.5)
	check(page, font, data.affixtureMode === "constructive", 243.5, 257.5, 348.5)
	check(page, font, data.affixtureMode === "loose", 381.5, 395, 348.5)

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
	text(page, font, data.receivingOfficeDetails, 388.75, 196.75, 846, 5.5)
}

function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir2000DstFormData) {
	const computed = calculateBir2000Dst(data)
	eraseMarkers(page, PAGE_TWO_MARKERS)

	characters(page, font, editableTinDigits(data.taxpayerTin), tinCells(26, 222.5), 120.25)
	characterGrid(page, font, data.taxpayerName, 222.5, 587, 25, [120.25])

	const taxBottoms = [164, 182.5, 200.5]
	data.taxDueRows.slice(0, 3).forEach((row, index) => {
		const bottom = taxBottoms[index]!
		text(page, font, row.atc, 25.5, 70, bottom, 6, "center")
		money(page, font, row.taxBase, 95.5, 168.5, bottom)
		text(page, font, row.taxRate, 264, 126.5, bottom, 6.2, "right")
		money(page, font, row.taxDue, 390.5, 196.5, bottom)
	})
	money(page, font, computed.taxDueForMonth, 390.5, 196.5, 219)

	const constructiveBottoms = [263, 281.5, 299.5]
	data.constructiveAffixtureRows.slice(0, 3).forEach((row, index) => {
		const bottom = constructiveBottoms[index]!
		text(page, font, dateText(row.date), 25.5, 84, bottom, 5.7, "center")
		text(page, font, row.reference, 109.5, 281, bottom, 5.8)
		money(page, font, row.amount, 390.5, 196.5, bottom)
	})
	money(page, font, computed.constructiveAffixturePayments, 390.5, 196.5, 318)

	const paymentBottoms = [372.5, 390.5, 409]
	data.dstPaymentRows.slice(0, 3).forEach((row, index) => {
		const bottom = paymentBottoms[index]!
		text(page, font, dateText(row.date), 25.5, 84, bottom, 5.7, "center")
		text(page, font, row.reference, 109.5, 281, bottom, 5.8)
		money(page, font, row.amount, 390.5, 196.5, bottom)
	})
	money(page, font, computed.advancePayments, 390.5, 196.5, 427.5)

	const looseBottoms = [482, 500, 518]
	data.looseStampRows.slice(0, 3).forEach((row, index) => {
		const bottom = looseBottoms[index]!
		text(page, font, row.rcoCode, 25.5, 76.5, bottom, 5.2, "center")
		text(page, font, dateText(row.remittanceDate), 102, 102.5, bottom, 5.1, "center")
		text(page, font, row.authorizedAgentBank, 204.5, 64, bottom, 5, "center")
		money(page, font, row.amountRemitted, 268.5, 114.5, bottom)
		text(page, font, row.inclusiveFrom, 383, 102.5, bottom, 5.3, "center")
		text(page, font, row.inclusiveTo, 485.5, 101.5, bottom, 5.3, "center")
	})
	money(page, font, computed.looseStampRemittance, 268.5, 114.5, 539)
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

	output.registerFontkit(fontkit)
	const font = await output.embedFont(await loadOverlayFont(), { subset: true })
	drawPageOne(output.getPage(0), font, data)
	drawPageTwo(output.getPage(1), font, data)
	output.setTitle("BIR Form No. 2000 - Monthly Documentary Stamp Tax Declaration/Return")
	output.setSubject("January 2018 ENCS")
	output.setCreator("Quanby Accounting")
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
