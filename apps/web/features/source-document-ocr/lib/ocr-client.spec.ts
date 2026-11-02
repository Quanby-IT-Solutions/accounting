import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { SourceDocumentOcrResult } from "../components/source-document-ocr-dialog"
import {
	invoiceOcrReviewFields,
	isOcrResult,
	MAX_OCR_FILE_SIZE,
	ocrErrorMessage,
	validateOcrFile,
} from "./ocr-client"

function invoiceFile(overrides: Partial<Pick<File, "name" | "size" | "type">> = {}) {
	return { name: "invoice.png", size: 1024, type: "image/png", ...overrides }
}

function recognitionResult(): SourceDocumentOcrResult {
	return {
		documentType: "invoices",
		sourceFile: {
			name: "invoice.png",
			contentType: "image/png",
			size: 1024,
			key: "ocr/test/invoice.png",
		},
		fields: {
			invoice_number: { value: "INV-TEST-20261021", confidence: 98.5, source: "text" },
			customer_name: { value: null, confidence: null, source: "text" },
		},
		tables: [{ headers: ["Description", "Amount"], rows: [["Paper", "700.00"]] }],
		extractedText: "INV-TEST-20261021 Paper 700.00",
		overallConfidence: 96.2,
		warnings: ["Check the customer name against the invoice."],
		hasHandwriting: false,
	}
}

describe("invoiceOcrReviewFields", () => {
	it("shows aliases in the same core fields the invoice forms apply, with source confidence", () => {
		const buyer = { value: "Scanned Buyer", confidence: 85, source: "text" }
		const fields = Object.fromEntries(
			invoiceOcrReviewFields(
				{
					fields: {
						"Buyer Name": buyer,
						"invoiceDate": { value: "2026-10-22", confidence: 97, source: "text" },
						"document_number": { value: "INV-105", confidence: 99, source: "text" },
						"Business Style": { value: "Consulting", confidence: 92, source: "text" },
					},
				},
				"invoices"
			)
		)
		assert.deepEqual(fields.customer_name, buyer)
		assert.equal(fields.document_date?.value, "2026-10-22")
		assert.equal(fields.invoice_number?.value, "INV-105")
		assert.equal(fields["Business Style"]?.value, "Consulting")
		assert.equal(fields["Buyer Name"], undefined)
	})

	it("keeps a manually cleared value blank and retains separately labeled totals", () => {
		const fields = Object.fromEntries(
			invoiceOcrReviewFields(
				{
					fields: {
						buyer_name: { value: "Old buyer", confidence: 80, source: "text" },
						customer_name: { value: "", confidence: null, source: "manual" },
						total_amount_due: { value: "1000.00", confidence: 98, source: "text" },
						total_sales_vat_inclusive: { value: "1120.00", confidence: 98, source: "text" },
					},
				},
				"invoices"
			)
		)
		assert.equal(fields.customer_name?.value, "")
		assert.equal(fields.customer_name?.source, "manual")
		assert.equal(fields.buyer_name, undefined)
		assert.equal(fields.total_amount_due?.value, "1000.00")
		assert.equal(fields.total_sales_vat_inclusive?.value, "1120.00")
	})

	it("keeps buyer and supplier identities separate and leaves other document fields unchanged", () => {
		const result = {
			fields: {
				buyer_name: { value: "Buyer", confidence: 95, source: "text" },
				seller_name: { value: "Seller", confidence: 96, source: "text" },
			},
		}
		const purchase = Object.fromEntries(invoiceOcrReviewFields(result, "purchase-invoices"))
		assert.equal(purchase.vendor_name?.value, "Seller")
		assert.equal(purchase.buyer_name?.value, "Buyer")
		assert.deepEqual(
			invoiceOcrReviewFields(result, "bank-statements"),
			Object.entries(result.fields)
		)
	})
})

describe("validateOcrFile", () => {
	it("rejects empty invoices before upload", () => {
		assert.match(validateOcrFile(invoiceFile({ size: 0 })) ?? "", /empty/i)
	})

	it("accepts the 5 MB limit and rejects a file one byte over it", () => {
		assert.equal(validateOcrFile(invoiceFile({ size: MAX_OCR_FILE_SIZE })), null)
		assert.match(validateOcrFile(invoiceFile({ size: MAX_OCR_FILE_SIZE + 1 })) ?? "", /5 MB/)
	})

	for (const [name, type] of [
		["invoice.jpg", "image/jpeg"],
		["invoice.png", "image/png"],
		["invoice.tiff", "image/tiff"],
		["invoice.pdf", "application/pdf"],
		["INVOICE.JPG", "IMAGE/JPEG"],
	]) {
		it(`accepts the supported MIME type ${type}`, () => {
			assert.equal(validateOcrFile(invoiceFile({ name, type })), null)
		})
	}

	it("allows recognized extensions when the browser omits the MIME type", () => {
		for (const extension of ["jpg", "jpeg", "png", "tif", "tiff", "pdf", "PDF"]) {
			for (const type of ["", "application/octet-stream"]) {
				assert.equal(
					validateOcrFile(invoiceFile({ name: `invoice.${extension}`, type })),
					null,
					`${extension} with MIME ${type || "(empty)"}`
				)
			}
		}
	})

	it("rejects an unsupported declared MIME type even with an image filename", () => {
		for (const type of ["text/html", "application/x-msdownload", "image/svg+xml", "image/heic"]) {
			assert.match(validateOcrFile(invoiceFile({ name: "invoice.jpg", type })) ?? "", /JPEG/)
		}
	})

	it("rejects an unknown extension when MIME is missing or generic", () => {
		for (const name of ["invoice", "invoice.exe", "invoice.png.exe", "invoice.heic"]) {
			for (const type of ["", "application/octet-stream"]) {
				assert.notEqual(validateOcrFile(invoiceFile({ name, type })), null, name)
			}
		}
	})
})

describe("ocrErrorMessage", () => {
	it("uses the nested HTTP error message before a generic envelope message", () => {
		assert.equal(
			ocrErrorMessage({ error: { message: "Camera image could not be read." }, message: "Failed" }),
			"Camera image could not be read."
		)
	})

	it("joins server validation messages while ignoring non-string entries", () => {
		assert.equal(
			ocrErrorMessage({
				error: { message: ["Choose an invoice.", null, 400, "Use JPEG or PNG."] },
			}),
			"Choose an invoice. Use JPEG or PNG."
		)
		assert.equal(
			ocrErrorMessage({ error: { message: [" ", " Check the photo. ", ""] }, message: "Failed" }),
			"Check the photo."
		)
	})

	it("supports top-level Nest messages and string error responses", () => {
		assert.equal(
			ocrErrorMessage({ message: ["File is too large.", "Limit is 5 MB."] }),
			"File is too large. Limit is 5 MB."
		)
		assert.equal(
			ocrErrorMessage({ error: "Recognition is temporarily unavailable." }),
			"Recognition is temporarily unavailable."
		)
	})

	it("falls through empty nested messages to a useful envelope message", () => {
		assert.equal(
			ocrErrorMessage({ error: { message: "  " }, message: "Please choose another file." }),
			"Please choose another file."
		)
	})

	it("uses a custom fallback for malformed or blank error payloads", () => {
		for (const payload of [
			null,
			undefined,
			"not JSON",
			413,
			{},
			{ error: {} },
			{ message: " " },
			{ error: { message: ["", " "] } },
		]) {
			assert.equal(
				ocrErrorMessage(payload, "Choose a file under 5 MB."),
				"Choose a file under 5 MB."
			)
		}
	})
})

describe("isOcrResult", () => {
	it("accepts a complete result with nullable fields and a line-item table", () => {
		assert.equal(isOcrResult(recognitionResult()), true)
	})

	it("accepts an empty recognition result so the review screen can explain missing data", () => {
		assert.equal(
			isOcrResult({
				...recognitionResult(),
				fields: {},
				tables: [],
				warnings: [],
				extractedText: "",
			}),
			true
		)
	})

	it("accepts supported document types and an omitted optional handwriting flag", () => {
		const { hasHandwriting: _hasHandwriting, ...result } = recognitionResult()
		for (const documentType of [
			"invoices",
			"purchase-invoices",
			"receipts",
			"bank-statements",
			"time-sheets",
		]) {
			assert.equal(isOcrResult({ ...result, documentType }), true, documentType)
		}
	})

	it("rejects non-object responses and missing result collections", () => {
		for (const payload of [
			null,
			undefined,
			false,
			"OCR result",
			[],
			{},
			{ ...recognitionResult(), fields: [] },
			{ ...recognitionResult(), fields: null },
			{ ...recognitionResult(), tables: null },
			{ ...recognitionResult(), warnings: null },
		]) {
			assert.equal(isOcrResult(payload), false)
		}
	})

	it("rejects missing or incorrectly typed source file metadata", () => {
		for (const sourceFile of [
			null,
			"invoice.png",
			{},
			{ name: "invoice.png" },
			{ ...recognitionResult().sourceFile, name: 123 },
			{ ...recognitionResult().sourceFile, contentType: null },
			{ ...recognitionResult().sourceFile, size: "1024" },
			{ ...recognitionResult().sourceFile, size: NaN },
			{ ...recognitionResult().sourceFile, size: Infinity },
			{ ...recognitionResult().sourceFile, size: -1 },
			{ ...recognitionResult().sourceFile, key: null },
		]) {
			assert.equal(isOcrResult({ ...recognitionResult(), sourceFile }), false)
		}
	})

	it("rejects invalid document types, recognized text and handwriting flags", () => {
		for (const overrides of [
			{ documentType: "unsupported" },
			{ documentType: null },
			{ extractedText: 42 },
			{ hasHandwriting: "false" },
		]) {
			assert.equal(isOcrResult({ ...recognitionResult(), ...overrides }), false)
		}
	})

	it("rejects non-finite, out-of-range or non-numeric overall confidence", () => {
		for (const overallConfidence of [NaN, Infinity, -Infinity, -0.1, 100.1, "96", null]) {
			assert.equal(isOcrResult({ ...recognitionResult(), overallConfidence }), false)
		}
	})

	it("accepts confidence at both ends of the 0–100 range", () => {
		for (const confidence of [0, 100]) {
			assert.equal(
				isOcrResult({
					...recognitionResult(),
					overallConfidence: confidence,
					fields: { invoice_number: { value: "INV-TEST", confidence, source: "text" } },
				}),
				true
			)
		}
	})

	it("rejects malformed field values, confidence and source labels", () => {
		for (const field of [
			null,
			"INV-1",
			{ value: 1120, confidence: 95, source: "text" },
			{ value: "1120", confidence: NaN, source: "text" },
			{ value: "1120", confidence: Infinity, source: "text" },
			{ value: "1120", confidence: -0.1, source: "text" },
			{ value: "1120", confidence: 100.1, source: "text" },
			{ value: "1120", confidence: "95", source: "text" },
			{ value: "1120", confidence: 95, source: null },
			{ value: "1120", source: "text" },
		]) {
			assert.equal(isOcrResult({ ...recognitionResult(), fields: { total_amount: field } }), false)
		}
	})

	it("rejects non-string warnings", () => {
		assert.equal(isOcrResult({ ...recognitionResult(), warnings: ["Review totals.", null] }), false)
	})

	it("rejects malformed tables before the review screen maps headers and cells", () => {
		for (const table of [
			null,
			{},
			{ headers: "Description", rows: [] },
			{ headers: [42], rows: [] },
			{ headers: ["Amount"], rows: null },
			{ headers: ["Amount"], rows: ["1120"] },
			{ headers: ["Amount"], rows: [[1120]] },
		]) {
			assert.equal(isOcrResult({ ...recognitionResult(), tables: [table] }), false)
		}
	})
})
