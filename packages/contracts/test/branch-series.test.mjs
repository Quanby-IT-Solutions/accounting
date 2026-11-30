import assert from "node:assert/strict"
import test from "node:test"

import {
	fiveDigitBranchCode,
	formatSeriesInvoiceNumber,
	HEAD_OFFICE_SERIES_CODE,
	lastIssuedSerial,
	seriesBranchCode,
	takeNextSerial,
} from "../dist/bir-functional.js"

test("branch series codes use 000 for the head office", () => {
	assert.equal(seriesBranchCode(""), HEAD_OFFICE_SERIES_CODE)
	assert.equal(seriesBranchCode("000"), "000")
	assert.equal(seriesBranchCode("001"), "001")
	assert.equal(seriesBranchCode("00000"), "000")
	assert.equal(seriesBranchCode("00012"), "012")
	assert.equal(seriesBranchCode("MAIN"), null)
	assert.equal(fiveDigitBranchCode("001"), "00001")
})

test("a locked series hands out the next number without gaps", () => {
	const first = takeNextSerial({ startNo: 1, nextNo: 1, endNo: 3 })
	assert.deepEqual(first, { number: 1, nextNo: 2 })
	const second = takeNextSerial({ startNo: 1, nextNo: first.nextNo, endNo: 3 })
	assert.deepEqual(second, { number: 2, nextNo: 3 })
	const third = takeNextSerial({ startNo: 1, nextNo: second.nextNo, endNo: 3 })
	assert.deepEqual(third, { number: 3, nextNo: 4 })
	assert.equal("error" in takeNextSerial({ startNo: 1, nextNo: 4, endNo: 3 }), true)
	assert.equal(lastIssuedSerial(1, 1), null)
	assert.equal(lastIssuedSerial(4, 1), 3)
})

test("optional prefix keeps the shared digit formatter", () => {
	assert.equal(formatSeriesInvoiceNumber(1, 6, ""), "000001")
	assert.equal(formatSeriesInvoiceNumber(12, 6, "B"), "B000012")
})
