import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFPage, type PDFPageDrawTextOptions } from "pdf-lib"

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

type TextDraw = {
	page: number
	value: string
	x: number
	right: number
	y: number
	top: number
	bottom: number
	size: number
}
type Box = readonly [left: number, top: number, right: number, bottom: number]

async function template(filename: string) {
	return Uint8Array.from(
		await readFile(new URL(`../public/bir-forms/${filename}`, import.meta.url))
	).buffer
}

async function capture(build: () => Promise<Uint8Array>) {
	const draws: TextDraw[] = []
	const pages: PDFPage[] = []
	const original = PDFPage.prototype.drawText
	PDFPage.prototype.drawText = function (value, options: PDFPageDrawTextOptions = {}) {
		if (!pages.includes(this)) pages.push(this)
		const { font, size, x, y } = options
		if (font && size !== undefined && x !== undefined && y !== undefined) {
			const ascent = font.heightAtSize(size, { descender: false })
			draws.push({
				page: pages.indexOf(this) + 1,
				value,
				x,
				right: x + font.widthOfTextAtSize(value, size),
				y,
				top: this.getHeight() - y - ascent,
				bottom: this.getHeight() - y + font.heightAtSize(size) - ascent,
				size,
			})
		}
		return original.call(this, value, options)
	}
	try {
		await build()
		return draws
	} finally {
		PDFPage.prototype.drawText = original
	}
}

function glyphsIn(draws: TextDraw[], box: Box, page = 1) {
	const [left, top, right, bottom] = box
	return draws.filter(
		d =>
			d.page === page &&
			d.value.length === 1 &&
			d.x >= left &&
			d.x < right &&
			d.top >= top &&
			d.bottom <= bottom
	)
}

function expectInCells(draws: TextDraw[], text: string, cells: readonly Box[], page = 1) {
	for (const [index, box] of cells.entries()) {
		const matching = glyphsIn(draws, box, page)
		expect(matching.map(d => d.value).join(""), `official cell ${index + 1}`).toBe(text[index])
		expect(matching[0]!.right).toBeLessThan(box[2])
	}
}

// These cell bounds are measured from the supplied official PDF's white regions,
// independently of the renderer's equal-cell ranges. Gray spacer cells are excluded.
test("0619-F period digits stay in the month and due-date white cells", async () => {
	const data = createBlankBir0619FForm()
	data.monthOf = "2027-12"
	data.dueDate = "2028-01-10"
	const draws = await capture(async () =>
		buildFilledBir0619F(data, await template("0619-F-Jan-2018-rev-final.pdf"))
	)
	const cells = (ranges: readonly (readonly [number, number])[]): Box[] =>
		ranges.map(([l, r]) => [l, 109.7, r, 127.58])
	expectInCells(
		draws,
		"122027",
		cells([
			[46.32, 60.12],
			[60.72, 74.18],
			[74.66, 88.58],
			[89.18, 102.86],
			[103.46, 117.14],
			[117.74, 131.18],
		])
	)
	expectInCells(
		draws,
		"01102028",
		cells([
			[174.86, 188.9],
			[189.5, 203.2],
			[203.69, 217.73],
			[218.33, 232.01],
			[232.49, 246.53],
			[247.13, 260.93],
			[261.53, 275.81],
			[276.41, 290.09],
		])
	)
})

for (const form of [
	{
		slug: "1601-EQ",
		create: createBlankBir1601EQForm,
		build: buildFilledBir1601EQ,
		filename: "1601-EQ-January-2019-ENCS-final.pdf",
		top: 110.3,
		bottom: 128.06,
	},
	{
		slug: "1601-FQ",
		create: createBlankBir1601FQForm,
		build: buildFilledBir1601FQ,
		filename: "1601-FQ-2020-final.pdf",
		top: 115.7,
		bottom: 133.46,
	},
]) {
	test(`${form.slug} attachment count excludes the gray spacer area`, async () => {
		const data = form.create()
		data.sheetsAttached = "2"
		const draws = await capture(async () =>
			form.build(data as never, await template(form.filename))
		)
		expectInCells(draws, "02", [
			[522.58, form.top, 536.62, form.bottom],
			[537.1, form.top, 550.9, form.bottom],
		])
		expect(glyphsIn(draws, [551.38, form.top, 593.64, form.bottom])).toHaveLength(0)
	})
}

test("1601-C adjustment period and paid date follow the schedule's actual dividers", async () => {
	const data = createBlankBir1601CForm()
	data.adjustmentRows = [
		{
			previousMonth: "2026-11",
			datePaid: "2026-12-10",
			bankCodeAgency: "BANK / 001",
			number: "ADJ-01",
			taxPaid: "1000",
			shouldBeTaxDue: "1000",
		},
	]
	const draws = await capture(async () =>
		buildFilledBir1601C(data, await template("1601C-final-Jan-2018-with-DPA.pdf"))
	)
	const boxes = (ranges: readonly (readonly [number, number])[]): Box[] =>
		ranges.map(([l, r]) => [l, 166.1, r, 182.42])
	expectInCells(
		draws,
		"112026",
		boxes([
			[31.92, 45.72],
			[45.96, 60.24],
			[60.72, 74.3],
			[74.54, 88.58],
			[88.82, 102.86],
			[103.1, 116.78],
		]),
		2
	)
	expectInCells(
		draws,
		"12102026",
		boxes([
			[117.26, 130.94],
			[131.18, 144.98],
			[145.46, 159.26],
			[159.5, 173.42],
			[173.9, 187.94],
			[188.18, 202.13],
			[202.37, 216.41],
			[216.65, 230.69],
		]),
		2
	)
	const bank = draws.find(d => d.value === "BANK / 001")!
	expect(bank.bottom).toBeLessThan(176.3)
	// The total uses the white amount area; the cells after 532.4 are gray spacers.
	expect(
		draws.filter(d => d.page === 2 && d.top > 286 && d.bottom < 302 && d.x > 532.4)
	).toHaveLength(0)
})

test("1601-FQ ATC, ZIP and payment dates use their own white cells", async () => {
	const data = createBlankBir1601FQForm()
	data.zipCode = "1200"
	data.cashDate = "2028-01-20"
	data.cashBankAgency = "TEST BANK"
	data.regularTaxRows = [{ atc: "WMF10", taxBase: "1000", taxRate: "10", taxWithheld: "100" }]
	const draws = await capture(async () =>
		buildFilledBir1601FQ(data, await template("1601-FQ-2020-final.pdf"))
	)
	expectInCells(draws, "WMF10", [
		[32.52, 322, 46.44, 340.25],
		[46.92, 322, 60.72, 340.25],
		[61.2, 322, 75, 340.25],
		[75.5, 322, 89.3, 340.25],
		[89.78, 322, 104.06, 340.25],
	])
	expectInCells(draws, "1200", [
		[534.1, 223.7, 548.98, 241.94],
		[549.22, 223.7, 564.1, 241.94],
		[564.34, 223.7, 579.22, 241.94],
		[579.46, 223.7, 593.64, 241.94],
	])
	expectInCells(draws, "01202028", [
		[276.29, 784, 290.33, 802.06],
		[290.57, 784, 304.49, 802.06],
		[304.73, 784, 318.89, 802.06],
		[319.13, 784, 333.19, 802.06],
		[333.43, 784, 347.71, 802.06],
		[347.95, 784, 361.99, 802.06],
		[362.23, 784, 376.27, 802.06],
		[376.51, 784, 390.55, 802.06],
	])
	expect(draws.find(d => d.value === "TEST BANK")!.bottom).toBeLessThan(795.1)
})

for (const form of [
	{
		slug: "1604-C",
		create: createBlankBir1604CForm,
		build: buildFilledBir1604C,
		filename: "1604-C-Jan-2018-Final.pdf",
		baseline: 805.18,
	},
	{
		slug: "1604-E",
		create: createBlankBir1604EForm,
		build: buildFilledBir1604E,
		filename: "1604E-Jan-2018-ENCS-Final2.pdf",
		baseline: 799.06,
	},
]) {
	test(`${form.slug} year suffix matches the printed 20 baseline and size`, async () => {
		const data = form.create()
		data.year = "2027"
		const draws = await capture(async () =>
			form.build(data as never, await template(form.filename))
		)
		const year = draws.filter(d => d.page === 1 && d.x > 171 && d.x < 208 && d.size > 14)
		expect(year.map(d => d.value).join("")).toBe("27")
		for (const d of year) {
			expect(d.size).toBe(14.52)
			expect(Math.abs(d.y - form.baseline)).toBeLessThan(0.02)
		}
	})
}
