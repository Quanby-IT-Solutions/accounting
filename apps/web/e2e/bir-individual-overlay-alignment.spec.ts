import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFDocument, PDFName, PDFPage, PDFTextField, type PDFPageDrawTextOptions } from "pdf-lib"

import { createBlankBir1700Form } from "../app/(site)/(workspace)/accounting/bir-forms/1700-model"
import {
	BIR_1700_TEMPLATE_URL,
	buildFilledBir1700,
} from "../app/(site)/(workspace)/accounting/bir-forms/1700-pdf"
import { createBlankBir1701Form } from "../app/(site)/(workspace)/accounting/bir-forms/1701-model"
import { createBlankBir1701MsForm } from "../app/(site)/(workspace)/accounting/bir-forms/1701-ms-model"
import {
	BIR_1701_MS_TEMPLATE_URL,
	buildFilledBir1701Ms,
} from "../app/(site)/(workspace)/accounting/bir-forms/1701-ms-pdf"
import {
	BIR_1701_TEMPLATE_URL,
	buildFilledBir1701,
} from "../app/(site)/(workspace)/accounting/bir-forms/1701-pdf"
import { createBlankBir1701AForm } from "../app/(site)/(workspace)/accounting/bir-forms/1701a-model"
import {
	BIR_1701A_TEMPLATE_URL,
	buildFilledBir1701A,
} from "../app/(site)/(workspace)/accounting/bir-forms/1701a-pdf"
import { createBlankBir1701QForm } from "../app/(site)/(workspace)/accounting/bir-forms/1701q-model"
import {
	BIR_1701Q_TEMPLATE_URL,
	buildFilledBir1701Q,
} from "../app/(site)/(workspace)/accounting/bir-forms/1701q-pdf"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

type Draw = {
	page: number
	value: string
	left: number
	right: number
	top: number
	bottom: number
}
type Bounds = readonly [left: number, right: number, top: number, bottom: number]

async function template(url: string) {
	return Uint8Array.from(await readFile(new URL(`../public${url}`, import.meta.url))).buffer
}

async function capture(build: () => Promise<Uint8Array>) {
	const draws: Draw[] = []
	const original = PDFPage.prototype.drawText
	PDFPage.prototype.drawText = function (value: string, options: PDFPageDrawTextOptions = {}) {
		const { font, size = 12, x = 0, y = 0 } = options
		if (font) {
			const ascent = font.heightAtSize(size, { descender: false })
			const descender = font.heightAtSize(size) - ascent
			draws.push({
				page: this.doc.getPages().indexOf(this) + 1,
				value,
				left: x,
				right: x + font.widthOfTextAtSize(value, size),
				top: this.getHeight() - y - ascent,
				bottom: this.getHeight() - y + descender,
			})
		}
		return original.call(this, value, options)
	}
	try {
		return { draws, bytes: await build() }
	} finally {
		PDFPage.prototype.drawText = original
	}
}

function within(draws: Draw[], page: number, bounds: Bounds) {
	const [left, right, top, bottom] = bounds
	return draws.filter(
		draw =>
			draw.page === page &&
			draw.left >= left &&
			draw.right <= right &&
			draw.top >= top &&
			draw.bottom <= bottom
	)
}

// Bounds below come from the printed template's rectangles, independently of renderer coordinates.
test("individual continuation TINs print all fourteen digits uniformly, including nonzero branches", async () => {
	const forms = [
		{
			url: BIR_1700_TEMPLATE_URL,
			left: 13.44,
			right: 210.77,
			top: 100,
			bottom: 116.3,
			build: (bytes: ArrayBuffer) =>
				buildFilledBir1700(
					Object.assign(createBlankBir1700Form(), samples["1700"], {
						taxpayerTin: "12345678954321",
					}),
					bytes
				),
		},
		{
			url: BIR_1701_TEMPLATE_URL,
			left: 14.88,
			right: 208.85,
			top: 77.4,
			bottom: 93.02,
			build: (bytes: ArrayBuffer) =>
				buildFilledBir1701(
					Object.assign(createBlankBir1701Form(), samples["1701"], {
						taxpayerTin: "12345678954321",
					}),
					bytes
				),
		},
		{
			url: BIR_1701A_TEMPLATE_URL,
			left: 14.88,
			right: 208.85,
			top: 92,
			bottom: 107.66,
			build: (bytes: ArrayBuffer) =>
				buildFilledBir1701A(
					Object.assign(createBlankBir1701AForm(), samples["1701a"], {
						taxpayerTin: "12345678954321",
					}),
					bytes
				),
		},
		{
			url: BIR_1701Q_TEMPLATE_URL,
			left: 13.44,
			right: 207.41,
			top: 99,
			bottom: 114.5,
			build: (bytes: ArrayBuffer) =>
				buildFilledBir1701Q(
					Object.assign(createBlankBir1701QForm(), samples["1701q"], {
						taxpayer: { ...samples["1701q"].taxpayer, tin: "12345678954321" },
					}),
					bytes
				),
		},
	]
	for (const form of forms) {
		const bytes = await template(form.url)
		const { draws } = await capture(() => form.build(bytes))
		const digits = within(draws, 2, [form.left, form.right, form.top, form.bottom])
		expect(digits.map(draw => draw.value).join(""), form.url).toBe("12345678954321")
		expect(digits).toHaveLength(14)
	}
})

test("1701 totals, joint-filing check and NOLCO rows stay inside their printed fields", async () => {
	const data = Object.assign(createBlankBir1701Form(), samples["1701"])
	const bytes = await template(BIR_1701_TEMPLATE_URL)
	const { draws } = await capture(() => buildFilledBir1701(data, bytes))
	expect(
		within(draws, 1, [328.15, 462.45, 464.71, 481.39])
			.map(draw => draw.value)
			.join("")
	).toBe("245000")
	expect(within(draws, 1, [438.48, 451.2, 353.04, 364.32]).map(draw => draw.value)).toEqual(["X"])
	expect(within(draws, 3, [29.04, 84.5, 859.44, 869.88]).map(draw => draw.value)).toEqual(["2023"])
	expect(within(draws, 4, [29.04, 84.5, 142, 152.42]).map(draw => draw.value)).toEqual(["2023"])
})

test("1701A taxpayer amount, description and spouse TIN fit the actual data rows", async () => {
	const data = Object.assign(createBlankBir1701AForm(), samples["1701a"])
	const bytes = await template(BIR_1701A_TEMPLATE_URL)
	const { draws } = await capture(() => buildFilledBir1701A(data, bytes))
	expect(
		within(draws, 1, [358.51, 478.54, 432.55, 450.31])
			.map(draw => draw.value)
			.join("")
	).toBe("72500")
	expect(
		within(draws, 2, [29.5, 342, 239.5, 256.58]).some(draw =>
			draw.value.includes("CONSULTING RETAINER")
		)
	).toBe(true)
	expect(
		within(draws, 2, [28.56, 181.94, 721, 737.86])
			.map(draw => draw.value)
			.join("")
	).toBe("987654321")
})

test("1701Q uses the OSD data row instead of the OR separator and keeps TIN digits off hyphens", async () => {
	const data = Object.assign(createBlankBir1701QForm(), samples["1701q"])
	const bytes = await template(BIR_1701Q_TEMPLATE_URL)
	const { draws } = await capture(() => buildFilledBir1701Q(data, bytes))
	expect(
		within(draws, 2, [355.99, 476.01, 246.98, 262.46])
			.map(draw => draw.value)
			.join("")
	).toBe("600000")
	for (const [left, right, expected] of [
		[198.53, 241.85, "123"],
		[256.61, 299.69, "456"],
		[314.21, 357.31, "789"],
	] as const) {
		expect(
			within(draws, 1, [left, right, 126.74, 142.22])
				.map(draw => draw.value)
				.join("")
		).toBe(expected)
	}
	expect(within(draws, 2, [355.99, 476.01, 236.18, 246.5])).toHaveLength(0)
})

test("1701-MS preserves complete representative TIN and descriptive values before producing static pages", async () => {
	const data = Object.assign(createBlankBir1701MsForm(), samples["1701-ms"])
	const bytes = await template(BIR_1701_MS_TEMPLATE_URL)
	const values = new Map<string, string | undefined>()
	const original = PDFTextField.prototype.setText
	PDFTextField.prototype.setText = function (value) {
		values.set(this.getName(), value)
		return original.call(this, value)
	}
	try {
		const output = await capture(() => buildFilledBir1701Ms(data, bytes))
		expect(values.get("34 TIN")).toBe(data.authorizedRepresentativeTin)
		expect(values.get("TIN P2")).toBe(data.taxpayer.tin)
		expect(
			values.get(
				"Machine ValidationRevenue Official Receipt Details if not filed with an Authorized Agent Bank"
			)
		).toBe(data.paymentRows[3]!.particulars)
		expect(values.get("36 DATE")).toBe("04152027")
		const bank = within(output.draws, 1, [111.87, 197.08, 784.7, 796.87])
		expect(bank.map(draw => draw.value).join("")).toBe("BDO1")
		const bankTicks = [111.87, 125.97, 140.23, 154.33, 168.53]
		for (const [index, draw] of bank.entries()) {
			expect((draw.left + draw.right) / 2).toBeCloseTo(
				(bankTicks[index]! + bankTicks[index + 1]!) / 2,
				4
			)
		}
		expect(output.draws.some(draw => draw.value === ",")).toBe(false)
		expect(output.draws.some(draw => draw.value === data.authorizedRepresentativeTin)).toBe(true)
		const pdf = await PDFDocument.load(output.bytes)
		expect(pdf.getPageCount()).toBe(2)
		expect(pdf.catalog.has(PDFName.of("AcroForm"))).toBe(false)
		expect(pdf.getPages().every(page => (page.node.Annots()?.size() ?? 0) === 0)).toBe(true)
	} finally {
		PDFTextField.prototype.setText = original
	}
})
