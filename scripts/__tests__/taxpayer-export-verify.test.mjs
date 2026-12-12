import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

import { verifyTaxpayerExport } from "../taxpayer-export-verify.mjs"

const hash = bytes => createHash("sha256").update(bytes).digest("hex")
const pdf = Buffer.from("%PDF-1.7\nSynthetic document\n")

function syntheticExport({ decimal = "1.20", pdfSha256 = hash(pdf) } = {}) {
	const data = {
		invoices: `[{"id":"synthetic-1","netAmount":${decimal}}]`,
		pdfs: JSON.stringify([
			{ byteSize: pdf.length, sha256: pdfSha256, base64: pdf.toString("base64") },
		]),
	}
	const sections = Object.entries(data).map(([name, array]) => ({
		name,
		count: 1,
		byteSize: Buffer.byteLength(array),
		sha256: hash(array),
	}))
	const manifest = { format: "quanby-taxpayer-invoice-export", version: 1, sections }
	return Buffer.from(
		`{"manifest":${JSON.stringify(manifest)},"data":{"invoices":${data.invoices},"pdfs":${data.pdfs}}}\n`
	)
}

test("verifies exact export bytes, section digests, and decoded PDF content", () => {
	const bytes = syntheticExport()
	assert.deepEqual(verifyTaxpayerExport(bytes, hash(bytes)), {
		sha256: hash(bytes),
		expectedDigestVerified: true,
		sections: 2,
		pdfs: 1,
	})
})

test("detects a changed financial numeric representation even when it has the same parsed value", () => {
	const changed = Buffer.from(syntheticExport().toString("utf8").replace("1.20", "1.2"))
	assert.throws(() => verifyTaxpayerExport(changed), /section-integrity-failed/)
})

test("rejects a PDF whose section digest is valid but whose file digest is wrong", () => {
	assert.throws(
		() => verifyTaxpayerExport(syntheticExport({ pdfSha256: "0".repeat(64) })),
		/pdf-integrity-failed/
	)
})

test("rejects suggested digest mismatch and ambiguous repeated object keys", () => {
	const bytes = syntheticExport()
	assert.throws(() => verifyTaxpayerExport(bytes, "0".repeat(64)), /export-digest-mismatch/)
	assert.throws(
		() =>
			verifyTaxpayerExport(
				Buffer.from(bytes.toString("utf8").replace('"data":', '"data":{},"data":'))
			),
		/duplicate-json-key/
	)
})
