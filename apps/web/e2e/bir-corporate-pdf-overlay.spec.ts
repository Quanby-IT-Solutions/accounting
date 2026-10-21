import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFPage, type PDFPageDrawTextOptions } from "pdf-lib"

import { createBlankBir1702ExForm } from "../app/(site)/(workspace)/accounting/bir-forms/1702-ex-model"
import { buildFilledBir1702Ex } from "../app/(site)/(workspace)/accounting/bir-forms/1702-ex-pdf"
import { createBlankBir1702MxForm } from "../app/(site)/(workspace)/accounting/bir-forms/1702-mx-model"
import { buildFilledBir1702Mx } from "../app/(site)/(workspace)/accounting/bir-forms/1702-mx-pdf"
import { createBlankBir1702RtForm } from "../app/(site)/(workspace)/accounting/bir-forms/1702-rt-model"
import { buildFilledBir1702Rt } from "../app/(site)/(workspace)/accounting/bir-forms/1702-rt-pdf"
import { createBlankBir1702QForm } from "../app/(site)/(workspace)/accounting/bir-forms/1702q-model"
import { buildFilledBir1702Q } from "../app/(site)/(workspace)/accounting/bir-forms/1702q-pdf"
import { createBlankBir2000DstForm } from "../app/(site)/(workspace)/accounting/bir-forms/2000-dst-model"
import { buildFilledBir2000Dst } from "../app/(site)/(workspace)/accounting/bir-forms/2000-dst-pdf"

type Draw = { value: string; page: PDFPage; x: number; top: number; right: number; bottom: number }
async function capture(build: (bytes: ArrayBuffer) => Promise<Uint8Array>, filename: string) {
	const draws: Draw[] = []
	const original = PDFPage.prototype.drawText
	PDFPage.prototype.drawText = function (value: string, options: PDFPageDrawTextOptions = {}) {
		const font = options.font!
		const size = options.size!
		const ascent = font.heightAtSize(size, { descender: false })
		draws.push({
			value,
			page: this,
			x: options.x!,
			right: options.x! + font.widthOfTextAtSize(value, size),
			top: this.getHeight() - options.y! - ascent,
			bottom: this.getHeight() - options.y! + font.heightAtSize(size) - ascent,
		})
		return original.call(this, value, options)
	}
	try {
		const bytes = await readFile(new URL(`../public/bir-forms/${filename}`, import.meta.url))
		await build(Uint8Array.from(bytes).buffer)
		const pages = [...new Set(draws.map(draw => draw.page))]
		return draws.map(({ page, ...draw }) => ({ ...draw, page: pages.indexOf(page) + 1 }))
	} finally {
		PDFPage.prototype.drawText = original
	}
}

// These bounds are the printed template's field rules, not copied renderer baselines.
test("corporate templates preserve all 14 TIN digits including nonzero branches", async () => {
	const fixtures = [
		[createBlankBir1702ExForm(), buildFilledBir1702Ex, "1702-EX-Jan-2018-ENCS-v2.pdf"],
		[createBlankBir1702RtForm(), buildFilledBir1702Rt, "1702-RT-Jan-2018-ENCS-Final-v3.pdf"],
		[
			createBlankBir1702MxForm(),
			buildFilledBir1702Mx,
			"1702-MX-Jan-2018-ENCS-Final-with-OSDv2.pdf",
		],
		[createBlankBir1702QForm(), buildFilledBir1702Q, "1702Q-2018ENCS-final2.pdf"],
	] as const
	for (const [blank, build, filename] of fixtures) {
		const data = { ...blank, taxpayerTin: "12345678954321" }
		const draws = await capture(
			bytes => (build as (data: unknown, bytes: ArrayBuffer) => Promise<Uint8Array>)(data, bytes),
			filename
		)
		const tin = draws.filter(
			draw =>
				draw.page === 1 &&
				draw.x > 215 &&
				draw.right < 473 &&
				draw.top > 175 &&
				draw.bottom < 205 &&
				/^\d$/.test(draw.value)
		)
		expect(tin.map(draw => draw.value).join(""), filename).toBe("12345678954321")
	}
})

test("1702RT incorporation date and contact number stay above the Email Address row", async () => {
	const data = {
		...createBlankBir1702RtForm(),
		dateOfIncorporation: "2018-01-15",
		contactNumber: "09171234567",
	}
	const draws = await capture(
		bytes => buildFilledBir1702Rt(data, bytes),
		"1702-RT-Jan-2018-ENCS-Final-v3.pdf"
	)
	const date = draws.filter(
		draw =>
			draw.page === 1 && draw.x > 184 && draw.right < 337 && draw.top > 337 && draw.bottom < 357
	)
	const contact = draws.filter(
		draw =>
			draw.page === 1 && draw.x > 427 && draw.right < 594 && draw.top > 337 && draw.bottom < 357
	)
	expect(date.map(draw => draw.value).join("")).toBe("01152018")
	expect(contact.map(draw => draw.value).join("")).toBe("09171234567")
})

test("long annual addresses keep the last row clear of the ZIP Code label and field", async () => {
	const data = {
		...createBlankBir1702RtForm(),
		registeredAddress: "A".repeat(106),
		zipCode: "1200",
	}
	const draws = await capture(
		bytes => buildFilledBir1702Rt(data, bytes),
		"1702-RT-Jan-2018-ENCS-Final-v3.pdf"
	)
	const lastRow = draws.filter(
		draw => draw.page === 1 && draw.value === "A" && draw.top > 320 && draw.bottom < 337
	)
	expect(lastRow).toHaveLength(30)
	for (const draw of lastRow) expect(draw.right).toBeLessThan(473)
})

test("1702Q tax relief value starts after the wrapped specify label", async () => {
	const data = { ...createBlankBir1702QForm(), taxReliefBasis: "CREATE LAW INCENTIVE" }
	const draws = await capture(
		bytes => buildFilledBir1702Q(data, bytes),
		"1702Q-2018ENCS-final2.pdf"
	)
	const basis = draws.find(draw => draw.value === "CREATE LAW INCENTIVE")!
	expect(basis.x).toBeGreaterThan(303.56)
	expect(basis.right).toBeLessThan(594)
	expect(basis.top).toBeGreaterThan(341.33)
	expect(basis.bottom).toBeLessThan(353.33)
})

test("1702RT NOLCO amount and previous applications occupy their own printed columns", async () => {
	const data = createBlankBir1702RtForm()
	data.nolcoRows[0] = {
		...data.nolcoRows[0]!,
		yearIncurred: "2024",
		amount: "987654321",
		appliedPreviousYears: "123456",
	}
	const draws = await capture(
		bytes => buildFilledBir1702Rt(data, bytes),
		"1702-RT-Jan-2018-ENCS-Final-v3.pdf"
	)
	const firstRow = draws.filter(
		draw => draw.page === 4 && /^\d$/.test(draw.value) && draw.top > 235 && draw.bottom < 250
	)
	const amount = firstRow.filter(draw => draw.x >= 199.96 && draw.right <= 381.91)
	const previous = firstRow.filter(draw => draw.x >= 412.15 && draw.right <= 593.52)
	expect(amount.map(draw => draw.value).join("")).toBe("987654321")
	expect(previous.map(draw => draw.value).join("")).toBe("123456")
})

test("2000DST tax base includes its full money field and references avoid date cells and bottom ticks", async () => {
	const data = createBlankBir2000DstForm()
	data.taxDueRows[0] = { ...data.taxDueRows[0]!, atc: "DS102", taxBase: "987654321.12" }
	data.constructiveAffixtureRows[0] = {
		...data.constructiveAffixtureRows[0]!,
		date: "2027-01-05",
		reference: "DST-CONSTRUCTIVE-001",
	}
	const draws = await capture(
		bytes => buildFilledBir2000Dst(data, bytes),
		"2000-DST-Jan-2018-final.pdf"
	)
	const taxbase = draws.filter(
		draw =>
			draw.page === 2 &&
			draw.x >= 96.02 &&
			draw.right <= 292.24 &&
			draw.top > 145 &&
			draw.bottom < 165
	)
	expect(taxbase.map(draw => draw.value).join("")).toBe("98765432112")
	const reference = draws.find(draw => draw.page === 2 && draw.value === "DST-CONSTRUCTIVE-001")!
	expect(reference.x).toBeGreaterThan(166)
	expect(reference.right).toBeLessThan(390.31)
	expect(reference.bottom).toBeLessThan(255.56)
})
