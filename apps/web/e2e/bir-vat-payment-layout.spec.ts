import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFDocument, PDFPage, type PDFPageDrawTextOptions } from "pdf-lib"

import { createBlankBir0605Form } from "../app/(site)/(workspace)/accounting/bir-forms/0605-model"
import { buildFilledBir0605 } from "../app/(site)/(workspace)/accounting/bir-forms/0605-pdf"
import { createBlankBir2550QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import { buildFilledBir2550Q } from "../app/(site)/(workspace)/accounting/bir-forms/2550q-pdf"
import { createBlankBir2551QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"
import { buildFilledBir2551Q } from "../app/(site)/(workspace)/accounting/bir-forms/2551q-pdf"

type Draw = { page: PDFPage; value: string; options: PDFPageDrawTextOptions }

async function templateBytes(filename: string) {
	return Uint8Array.from(
		await readFile(new URL(`../public/bir-forms/${filename}`, import.meta.url))
	).buffer
}

async function capture(build: () => Promise<Uint8Array>) {
	const draws: Draw[] = []
	const original = PDFPage.prototype.drawText
	PDFPage.prototype.drawText = function (value, options = {}) {
		draws.push({ page: this, value, options })
		return original.call(this, value, options)
	}
	try {
		const bytes = await build()
		return { draws, bytes, pages: [...new Set(draws.map(draw => draw.page))] }
	} finally {
		PDFPage.prototype.drawText = original
	}
}

function bounds(draw: Draw) {
	const { font, size = 0, x = 0, y = 0 } = draw.options
	if (!font) throw new Error("Expected an embedded overlay font")
	const ascent = font.heightAtSize(size, { descender: false })
	return {
		left: x,
		right: x + font.widthOfTextAtSize(draw.value, size),
		top: draw.page.getHeight() - y - ascent,
		bottom: draw.page.getHeight() - y + font.heightAtSize(size) - ascent,
	}
}

test("2550Q keeps capital goods below the A-I header and retains a third entry on an attachment", async () => {
	const data = createBlankBir2550QForm()
	data.capitalGoodRows = ["FIRST SERVER", "SECOND SERVER", "THIRD SERVER"].map(description => ({
		...data.capitalGoodRows[0]!,
		description,
		date: "2026-01-01",
		purchaseAmount: "100000.00",
	}))
	const { draws, bytes, pages } = await capture(async () =>
		buildFilledBir2550Q(data, await templateBytes("2550Q-April-2024-ENCS-Final.pdf"))
	)
	expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3)
	const first = draws.find(draw => draw.value === "FIRST SERVER")!
	const second = draws.find(draw => draw.value === "SECOND SERVER")!
	const third = draws.find(draw => draw.value === "THIRD SERVER")!
	expect(first.page).toBe(pages[1])
	expect(second.page).toBe(pages[1])
	expect(third.page).toBe(pages[2])
	// Measured white entry bands on the official template; 719.07-727.17 is the column-key row.
	expect(bounds(first).top).toBeGreaterThan(727.67)
	expect(bounds(first).bottom).toBeLessThan(735.67)
	expect(bounds(second).top).toBeGreaterThan(736.17)
	expect(bounds(second).bottom).toBeLessThan(744.28)
})

for (const slug of ["2550q", "2551q"] as const) {
	test(`${slug} places Others details in the entry row and descriptions above the underline`, async () => {
		const data = slug === "2550q" ? createBlankBir2550QForm() : createBlankBir2551QForm()
		data.paymentRows[3]!.particulars = "ONLINE"
		if ("otherCreditsDescription" in data) data.otherCreditsDescription = "TEST CREDIT"
		else data.otherTaxCreditDescription = "TEST CREDIT"
		const { draws, pages } = await capture(async () =>
			slug === "2550q"
				? buildFilledBir2550Q(
						data as ReturnType<typeof createBlankBir2550QForm>,
						await templateBytes("2550Q-April-2024-ENCS-Final.pdf")
					)
				: buildFilledBir2551Q(
						data as ReturnType<typeof createBlankBir2551QForm>,
						await templateBytes("2551Q-Jan-2018-ENCS-final-rev-3.pdf")
					)
		)
		const rowTop = slug === "2550q" ? 800.98 : 817.8
		const rowBottom = slug === "2550q" ? 817.58 : 835.56
		const left = slug === "2550q" ? 22.9 : 36.48
		const right = slug === "2550q" ? 107.22 : 124.22
		const particulars = draws.filter(draw => {
			const b = bounds(draw)
			return draw.page === pages[0] && b.left >= left && b.right < right && b.top > 780
		})
		expect(particulars.map(draw => draw.value).join("")).toBe("ONLINE")
		for (const draw of particulars) {
			expect(bounds(draw).top).toBeGreaterThan(rowTop)
			expect(bounds(draw).bottom).toBeLessThan(rowBottom)
		}
		const description = draws.find(draw => draw.value === "TEST CREDIT")!
		expect(bounds(description).bottom).toBeLessThan(440.5)
		expect(bounds(description).top).toBeGreaterThan(431)
	})

	test(`${slug} retains full bank names and references above the lower character ticks`, async () => {
		const data = slug === "2550q" ? createBlankBir2550QForm() : createBlankBir2551QForm()
		data.paymentRows[0]!.draweeBank = "BUREAU OF TREASURY"
		data.paymentRows[0]!.number = "REFERENCE-123456"
		data.paymentRows[3]!.particulars = "ONLINE PAYMENT"
		data.taxReliefDetails = "CREATE LAW INCENTIVE"
		const { draws, pages } = await capture(async () =>
			slug === "2550q"
				? buildFilledBir2550Q(
						data as ReturnType<typeof createBlankBir2550QForm>,
						await templateBytes("2550Q-April-2024-ENCS-Final.pdf")
					)
				: buildFilledBir2551Q(
						data as ReturnType<typeof createBlankBir2551QForm>,
						await templateBytes("2551Q-Jan-2018-ENCS-final-rev-3.pdf")
					)
		)
		for (const value of ["BUREAU OF TREASURY", "REFERENCE-123456", "ONLINE PAYMENT"]) {
			const draw = draws.find(draw => draw.page === pages[0] && draw.value === value)!
			expect(draw, value).toBeDefined()
			const firstRow = value !== "ONLINE PAYMENT"
			const rowBottom = slug === "2550q" ? (firstRow ? 755.37 : 817.58) : firstRow ? 768.58 : 835.56
			expect(bounds(draw).bottom).toBeLessThan(rowBottom - 7)
			expect(bounds(draw).top).toBeGreaterThan(rowBottom - 18)
		}
		const relief = draws.find(draw => draw.value === "CREATE LAW INCENTIVE")!
		expect(bounds(relief).bottom).toBeLessThan(slug === "2550q" ? 322.63 : 296.09)
	})
}

test("2551Q payment bank and reference values use the five and seven actual printed cells", async () => {
	const data = createBlankBir2551QForm()
	data.paymentRows[0]!.draweeBank = "ABCDE"
	data.paymentRows[0]!.number = "1234567"
	const { draws, pages } = await capture(async () =>
		buildFilledBir2551Q(data, await templateBytes("2551Q-Jan-2018-ENCS-final-rev-3.pdf"))
	)
	for (const [value, left, right, count] of [
		["ABCDE", 124.7, 187.46, 5],
		["1234567", 187.94, 276.28, 7],
	] as const) {
		const glyphs = draws.filter(draw => {
			const b = bounds(draw)
			return (
				draw.page === pages[0] &&
				b.left >= left &&
				b.right < right &&
				b.top > 750 &&
				b.bottom < 768.58
			)
		})
		expect(glyphs.map(draw => draw.value).join("")).toBe(value)
		for (const [index, draw] of glyphs.entries()) {
			const b = bounds(draw)
			expect((b.left + b.right) / 2).toBeCloseTo(left + ((right - left) / count) * (index + 0.5), 2)
		}
	}
})

test("2551Q puts every ATC character in one of the five printed cells", async () => {
	const data = createBlankBir2551QForm()
	data.scheduleRows[0]!.atc = "PT 010"
	const { draws, pages } = await capture(async () =>
		buildFilledBir2551Q(data, await templateBytes("2551Q-Jan-2018-ENCS-final-rev-3.pdf"))
	)
	const atc = draws.filter(draw => {
		const b = bounds(draw)
		return (
			draw.page === pages[1] &&
			b.left >= 36.96 &&
			b.right <= 108.38 &&
			b.top > 162 &&
			b.bottom < 180.26
		)
	})
	expect(atc.map(draw => draw.value).join("")).toBe("PT010")
	for (const [index, draw] of atc.entries()) {
		const b = bounds(draw)
		const expectedCenter = 36.96 + (71.42 / 5) * (index + 0.5)
		expect((b.left + b.right) / 2).toBeCloseTo(expectedCenter, 2)
	}
})

test("2551Q preserves fractional rates above the two-cell grid", async () => {
	const data = createBlankBir2551QForm()
	data.scheduleRows[0]!.taxRate = "0.5"
	const { draws, pages } = await capture(async () =>
		buildFilledBir2551Q(data, await templateBytes("2551Q-Jan-2018-ENCS-final-rev-3.pdf"))
	)
	const rate = draws.find(draw => draw.page === pages[1] && draw.value === "0.5")!
	expect(rate).toBeDefined()
	expect(bounds(rate).left).toBeGreaterThan(321.05)
	expect(bounds(rate).right).toBeLessThan(349.39)
	expect(bounds(rate).top).toBeGreaterThan(162.5)
	expect(bounds(rate).bottom).toBeLessThan(172.82)
})

test("0605 taxpayer and payment values stay inside their printed input rectangles", async () => {
	const data = createBlankBir0605Form()
	data.taxpayerName = "A LONG REGISTERED TAXPAYER NAME FOR ALIGNMENT"
	data.basicTax = "123456789.12"
	data.checkNumber = "CHECK-123456789"
	const { draws } = await capture(async () =>
		buildFilledBir0605(data, await templateBytes("0605version1999_09.02.2022_copy.pdf"))
	)
	for (const [value, left, right, top, bottom] of [
		[data.taxpayerName, 92.52, 450.96, 272, 291.24],
		["123,456,789.12", 404.28, 576.12, 453, 475.32],
		[data.checkNumber, 172.68, 241.2, 729, 746.28],
	] as const) {
		const draw = draws.find(draw => draw.value === value)!
		expect(draw, value).toBeDefined()
		const b = bounds(draw)
		expect(b.left).toBeGreaterThan(left)
		expect(b.right).toBeLessThan(right)
		expect(b.top).toBeGreaterThan(top)
		expect(b.bottom).toBeLessThan(bottom)
	}
})

test("0605 rejects an overlong payment reference rather than printing a truncated number", async () => {
	const data = createBlankBir0605Form()
	data.checkNumber = "1234567890".repeat(20)
	await expect(
		buildFilledBir0605(data, await templateBytes("0605version1999_09.02.2022_copy.pdf"))
	).rejects.toThrow("The text is too long")
})
