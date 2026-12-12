import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { PDFDocument } from "pdf-lib"

import {
	calculateBir2000Dst,
	calculateDstScheduleLine,
	createBlankBir2000DstForm,
	dstScheduleRateLabel,
	validateBir2000DstForm,
	type TaxDueRow,
} from "./2000-dst-model"
import { buildFilledBir2000Dst } from "./2000-dst-pdf"

const manual: TaxDueRow = { atc: "TEST1", taxBase: "500.00", taxRate: "", taxDue: "25.00" }
const percentage: TaxDueRow = { ...manual, calculation: "percentage", taxRate: "3.125" }
const perUnit: TaxDueRow = {
	...manual,
	calculation: "per_unit",
	taxBase: "500.01",
	taxUnit: "100.00",
	unitTaxAmount: "1.50",
}

test("calculates fixed evidence, reviewed percentage and commenced units in one return", () => {
	assert.equal(calculateDstScheduleLine(manual), 25)
	assert.equal(calculateDstScheduleLine(percentage), 15.63)
	assert.equal(calculateDstScheduleLine(perUnit), 9)
	assert.equal(calculateDstScheduleLine({ ...perUnit, taxBase: "500.00" }), 7.5)
	assert.equal(dstScheduleRateLabel(perUnit), "1.50 / 100.00")
	assert.equal(dstScheduleRateLabel(percentage), "3.125%")
	assert.equal(
		calculateBir2000Dst({
			...createBlankBir2000DstForm(),
			taxDueRows: [manual, percentage, perUnit],
		}).taxDueForMonth,
		49.63
	)
})

test("rejects invalid calculation bases without substituting a manual assessment", () => {
	assert.equal(calculateDstScheduleLine({ ...percentage, atc: "" }), null)
	assert.equal(calculateDstScheduleLine({ ...percentage, taxRate: "101" }), null)
	assert.equal(calculateDstScheduleLine({ ...perUnit, taxUnit: "0" }), null)
	assert.equal(calculateDstScheduleLine({ ...perUnit, unitTaxAmount: "-1.50" }), null)
	const invalid = { ...createBlankBir2000DstForm(), taxDueRows: [{ ...perUnit, taxUnit: "0" }] }
	assert.ok(validateBir2000DstForm(invalid)["taxDueRows[0].calculation"])
})

test("adds continuation sheets to the BIR template for additional assessments and payments", async () => {
	const template = await readFile(
		new URL("../../../../../public/bir-forms/2000-DST-Jan-2018-final.pdf", import.meta.url)
	)
	const bytes = Uint8Array.from(template).buffer
	const standard = { ...createBlankBir2000DstForm(), taxDueRows: [manual, percentage, perUnit] }
	const standardPdf = await PDFDocument.load(await buildFilledBir2000Dst(standard, bytes))
	assert.equal(standardPdf.getPageCount(), 2)
	const additional = {
		...standard,
		taxDueRows: [...standard.taxDueRows, { ...manual, atc: "EXTRA", taxDue: "99.00" }],
		paymentRows: [
			...standard.paymentRows,
			{
				particulars: "Test payment",
				draweeBank: "Demo bank",
				number: "EXTRA",
				date: "2026-03-05",
				amount: "99.00",
			},
		],
	}
	const additionalPdf = await PDFDocument.load(await buildFilledBir2000Dst(additional, bytes))
	assert.equal(additionalPdf.getPageCount(), 4)
	assert.equal(calculateBir2000Dst(additional).taxDueForMonth, 148.63)
})
