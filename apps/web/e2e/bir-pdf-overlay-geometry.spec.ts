import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFDocument, PDFPage, StandardFonts, type PDFPageDrawTextOptions } from "pdf-lib"

import { createBlankBir0619EForm } from "../app/(site)/(workspace)/accounting/bir-forms/0619-e-model"
import { buildFilledBir0619E } from "../app/(site)/(workspace)/accounting/bir-forms/0619-e-pdf"
import { createBlankBir0619FForm } from "../app/(site)/(workspace)/accounting/bir-forms/0619-f-model"
import { buildFilledBir0619F } from "../app/(site)/(workspace)/accounting/bir-forms/0619-f-pdf"
import { createBlankBir1601CForm } from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-model"
import { buildFilledBir1601C } from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-pdf"
import { createBlankBir1601EQForm } from "../app/(site)/(workspace)/accounting/bir-forms/1601-eq-model"
import { buildFilledBir1601EQ } from "../app/(site)/(workspace)/accounting/bir-forms/1601-eq-pdf"
import { createBlankBir1601FQForm } from "../app/(site)/(workspace)/accounting/bir-forms/1601-fq-model"
import { buildFilledBir1601FQ } from "../app/(site)/(workspace)/accounting/bir-forms/1601-fq-pdf"
import { createBlankBir1604CForm } from "../app/(site)/(workspace)/accounting/bir-forms/1604-c-model"
import { buildFilledBir1604C } from "../app/(site)/(workspace)/accounting/bir-forms/1604-c-pdf"
import { createBlankBir1604EForm } from "../app/(site)/(workspace)/accounting/bir-forms/1604-e-model"
import { buildFilledBir1604E } from "../app/(site)/(workspace)/accounting/bir-forms/1604-e-pdf"
import { createBlankBir1604FForm } from "../app/(site)/(workspace)/accounting/bir-forms/1604-f-model"
import { buildFilledBir1604F } from "../app/(site)/(workspace)/accounting/bir-forms/1604-f-pdf"
import { createBlankBir2550QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import { buildFilledBir2550Q } from "../app/(site)/(workspace)/accounting/bir-forms/2550q-pdf"
import { createBlankBir2551QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"
import { buildFilledBir2551Q } from "../app/(site)/(workspace)/accounting/bir-forms/2551q-pdf"
import {
	drawPdfCharacterRows as drawLegacyPdfCharacterRows,
	drawPdfAmountCells,
	drawStrictPdfCharacterRows as drawPdfCharacterRows,
	drawPdfWholeAmountCells,
	drawPdfWrappedText,
	editableTinDigits,
	pdfSignatoryDetails,
	pdfTinDigits,
} from "../app/(site)/(workspace)/accounting/bir-forms/pdf-character-cells"

async function templateBytes(filename: string) {
	const bytes = await readFile(new URL(`../public/bir-forms/${filename}`, import.meta.url))
	return Uint8Array.from(bytes).buffer
}

test("normalizes taxpayer and legacy branch digits without losing nonzero branches", () => {
	expect(pdfTinDigits("123-456-789-54321")).toBe("12345678954321")
	expect(pdfTinDigits("123456789001")).toBe("12345678900001")
	expect(pdfTinDigits("123456789")).toBe("12345678900000")
	expect(pdfTinDigits("")).toBe("")
	// Unchanged helper remains available to other fixed-branch income tax templates.
	expect(editableTinDigits("12345678954321")).toBe("123456789")
})

test("does not print signatory separators for empty fields", () => {
	expect(pdfSignatoryDetails("", "")).toBe("")
	expect(pdfSignatoryDetails("President", "")).toBe("President")
	expect(pdfSignatoryDetails("", "123456789")).toBe("TIN 123456789")
})

test("rejects monetary overflow instead of dropping digits or the minus sign", async () => {
	const pdf = await PDFDocument.create()
	const page = pdf.addPage()
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	const row = {
		wholeLeft: 10,
		separatorLeft: 54,
		decimalLeft: 58,
		right: 80,
		wholeColumns: 4,
		fieldBottom: 100,
	}
	expect(() => drawPdfAmountCells(page, font, "9999.99", row)).not.toThrow()
	expect(() => drawPdfAmountCells(page, font, "-999.99", row)).not.toThrow()
	for (const value of ["10000.00", "9999.995", "-1000.00"]) {
		expect(() => drawPdfAmountCells(page, font, value, row)).toThrow(/amount is too large/)
	}
	expect(() =>
		drawPdfWholeAmountCells(page, font, "-1000", {
			left: 10,
			right: 54,
			columns: 4,
			fieldBottom: 120,
		})
	).toThrow(/amount is too large/)
})

test("preserves full repeated header names and rejects oversized primary fields", async () => {
	const pdf = await PDFDocument.create()
	const page = pdf.addPage()
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	const rows = [{ left: 20, right: 390, columns: 26, fieldBottom: 100 }]
	const longName = "A REGISTERED BUSINESS NAME WITH 40 LETTERS"
	expect(() => drawPdfCharacterRows(page, font, longName, rows)).toThrow(/26 characters maximum/)
	expect(() => drawPdfCharacterRows(page, font, longName, rows, { overflow: "fit" })).not.toThrow()
	expect(() =>
		drawPdfWrappedText(page, font, "W".repeat(500), {
			x: 20,
			y: 100,
			width: 80,
			size: 7,
			lineHeight: 9,
			maxLines: 3,
		})
	).toThrow(/receipt details exceed/)
})

type TextDraw = { page: PDFPage; value: string; options: PDFPageDrawTextOptions }

const formCases = [
	{
		slug: "1601-c",
		fields: [
			[233.09, 476.62, 157.46],
			[23.04, 213.05, 102.14],
		],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir1601CForm()
			data.tin = "12345678954321"
			return buildFilledBir1601C(data, await templateBytes("1601C-final-Jan-2018-with-DPA.pdf"))
		},
	},
	{
		slug: "1604-c",
		fields: [[238.37, 476.38, 171.86]],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir1604CForm()
			data.tin = "12345678954321"
			return buildFilledBir1604C(data, await templateBytes("1604-C-Jan-2018-Final.pdf"))
		},
	},
	{
		slug: "0619-e",
		fields: [[218.33, 463.9, 183.14]],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir0619EForm()
			data.tin = "12345678954321"
			return buildFilledBir0619E(data, await templateBytes("0619-E-Jan-2018-rev-final.pdf"))
		},
	},
	{
		slug: "1601-eq",
		fields: [
			[233.09, 476.62, 161.78],
			[23.04, 213.05, 128.42],
		],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir1601EQForm()
			data.tin = "12345678954321"
			return buildFilledBir1601EQ(data, await templateBytes("1601-EQ-January-2019-ENCS-final.pdf"))
		},
	},
	{
		slug: "1604-e",
		fields: [
			[235.97, 475.3, 177.98],
			[23.28, 221.69, 141.98],
		],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir1604EForm()
			data.tin = "12345678954321"
			return buildFilledBir1604E(data, await templateBytes("1604E-Jan-2018-ENCS-Final2.pdf"))
		},
	},
	{
		slug: "0619-f",
		fields: [[218.33, 463.9, 161.3]],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir0619FForm()
			data.tin = "12345678954321"
			return buildFilledBir0619F(data, await templateBytes("0619-F-Jan-2018-rev-final.pdf"))
		},
	},
	{
		slug: "1601-fq",
		fields: [
			[233.09, 476.62, 165.98],
			[23.04, 213.29, 128.3],
		],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir1601FQForm()
			data.tin = "12345678954321"
			return buildFilledBir1601FQ(data, await templateBytes("1601-FQ-2020-final.pdf"))
		},
	},
	{
		slug: "1604-f",
		fields: [
			[228.17, 473.26, 163.82],
			[21, 225.65, 121.1],
		],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir1604FForm()
			data.tin = "12345678954321"
			return buildFilledBir1604F(data, await templateBytes("1604-F-Jan-2018-Final-2.pdf"))
		},
	},
	{
		slug: "2550q",
		fields: [
			[233.1, 475.52, 186.03],
			[22.8, 219.35, 106.7],
		],
		bottomGap: 2.25,
		async build() {
			const data = createBlankBir2550QForm()
			data.taxpayerTin = "12345678954321"
			return buildFilledBir2550Q(data, await templateBytes("2550Q-April-2024-ENCS-Final.pdf"))
		},
	},
	{
		slug: "2551q",
		fields: [
			[220.61, 462.46, 177.86],
			[23.76, 221.33, 129.5],
		],
		bottomGap: 2.5,
		async build() {
			const data = createBlankBir2551QForm()
			data.taxpayerTin = "12345678954321"
			return buildFilledBir2551Q(data, await templateBytes("2551Q-Jan-2018-ENCS-final-rev-3.pdf"))
		},
	},
]

for (const form of formCases) {
	test(`${form.slug} prints all 14 TIN digits inside each official taxpayer field`, async () => {
		const draws: TextDraw[] = []
		const original = PDFPage.prototype.drawText
		const originalFetch = globalThis.fetch
		PDFPage.prototype.drawText = function (value, options = {}) {
			draws.push({ page: this, value, options })
			return original.call(this, value, options)
		}
		if (form.slug === "2550q") {
			globalThis.fetch = async () =>
				new Response(await templateBytes("noto-sans-v27-latin-regular.ttf"))
		}
		try {
			const bytes = await form.build()
			const pdf = await PDFDocument.load(bytes)
			expect(pdf.getPageCount()).toBe(form.fields.length)
			const pages = [...new Set(draws.map(draw => draw.page))]
			for (const [index, [left, right, bottom]] of form.fields.entries()) {
				const page = pages[index]!
				const digits = draws.filter(draw => {
					if (
						draw.page !== page ||
						draw.value.length !== 1 ||
						!draw.options.font ||
						draw.options.x === undefined ||
						draw.options.y === undefined
					)
						return false
					const font = draw.options.font
					const size = draw.options.size!
					const baseline =
						page.getHeight() -
						bottom! +
						form.bottomGap +
						font.heightAtSize(size) -
						font.heightAtSize(size, { descender: false })
					return (
						draw.options.x >= left! &&
						draw.options.x < right! &&
						Math.abs(draw.options.y - baseline) < 0.01
					)
				})
				expect(
					digits.map(draw => draw.value).join(""),
					`page ${index + 1} TIN and branch code`
				).toBe("12345678954321")
			}
		} finally {
			PDFPage.prototype.drawText = original
			globalThis.fetch = originalFetch
		}
	})
}

test("2550q preserves populated extra VAT schedule rows in attached continuation pages", async () => {
	const data = createBlankBir2550QForm()
	data.taxpayerName = "A TAXPAYER WITH A LONG REGISTERED NAME"
	data.otherCurrentDescription = "LOCAL OPERATING PURCHASES"
	data.otherCreditsDescription = "INPUT TAX CREDIT CERTIFICATE"
	data.taxpayerTin = "12345678954321"
	data.withholdingRows = [
		{ periodCovered: "", agentName: "", incomePayment: "", taxWithheld: "" },
		{ periodCovered: "", agentName: "", incomePayment: "", taxWithheld: "" },
		{
			periodCovered: "01/01/2026-03/31/2026",
			agentName: "EXTRA WITHHOLDING AGENT",
			incomePayment: "1000.00",
			taxWithheld: "12.34",
		},
	]
	data.advanceVatRows = [
		{
			periodCovered: "",
			millerName: "",
			taxpayerName: "",
			officialReceiptNumber: "",
			amountPaid: "",
		},
		{
			periodCovered: "",
			millerName: "",
			taxpayerName: "",
			officialReceiptNumber: "",
			amountPaid: "",
		},
		{
			periodCovered: "01/01/2026-03/31/2026",
			millerName: "EXTRA VAT MILLER",
			taxpayerName: "A LONG REGISTERED NAME",
			officialReceiptNumber: "EXTRA-RECEIPT",
			amountPaid: "56.78",
		},
	]
	const draws: TextDraw[] = []
	const original = PDFPage.prototype.drawText
	const originalFetch = globalThis.fetch
	PDFPage.prototype.drawText = function (value, options = {}) {
		draws.push({ page: this, value, options })
		return original.call(this, value, options)
	}
	globalThis.fetch = async () =>
		new Response(await templateBytes("noto-sans-v27-latin-regular.ttf"))
	try {
		const bytes = await buildFilledBir2550Q(
			data,
			await templateBytes("2550Q-April-2024-ENCS-Final.pdf")
		)
		expect((await PDFDocument.load(bytes)).getPageCount()).toBe(4)
		const pages = [...new Set(draws.map(draw => draw.page))]
		for (const amount of ["12.34", "56.78"]) {
			expect(draws.some(draw => draw.page === pages[1] && draw.value === amount)).toBeTruthy()
		}
		expect(
			draws.some(draw => draw.page === pages[2] && draw.value === "EXTRA WITHHOLDING AGENT")
		).toBeTruthy()
		expect(
			draws.some(draw => draw.page === pages[3] && draw.value === "EXTRA VAT MILLER")
		).toBeTruthy()
		expect(
			draws.some(draw => draw.page === pages[1] && draw.value.includes("CONTINUED ON ATTACHED"))
		).toBeTruthy()
		const purchaseDescription = draws.filter(
			draw => draw.page === pages[1] && ["LOCAL OPERATING", "PURCHASES"].includes(draw.value)
		)
		expect(purchaseDescription).toHaveLength(2)
		const creditsDescription = draws.find(
			draw => draw.page === pages[0] && draw.value === "INPUT TAX CREDIT CERTIFICATE"
		)!
		expect(creditsDescription.options.x).toBeGreaterThan(165.48)
		expect(
			creditsDescription.options.x! +
				creditsDescription.options.font!.widthOfTextAtSize(
					creditsDescription.value,
					creditsDescription.options.size!
				)
		).toBeLessThan(375.63)
		for (const draw of purchaseDescription) {
			expect(
				draw.options.x! + draw.options.font!.widthOfTextAtSize(draw.value, draw.options.size!)
			).toBeLessThan(162.48)
		}
	} finally {
		PDFPage.prototype.drawText = original
		globalThis.fetch = originalFetch
	}
})

test("keeps older six-cell form fields compatible while requested forms stay strict", async () => {
	const pdf = await PDFDocument.create()
	const page = pdf.addPage()
	const font = await pdf.embedFont(StandardFonts.Helvetica)
	const row = [{ left: 20, right: 106, columns: 6, fieldBottom: 100 }]
	// The existing 1700 sample uses OTHER BANK in a six-cell payment field.
	expect(() => drawLegacyPdfCharacterRows(page, font, "OTHER BANK", row)).not.toThrow()
	expect(() => drawPdfCharacterRows(page, font, "OTHER BANK", row)).toThrow(/6 characters maximum/)
})
