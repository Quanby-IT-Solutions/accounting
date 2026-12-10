// FND-5. The server-produced golden fixtures (fixtures/calculation/, written
// by `pnpm --filter @repo/backend fixtures:calculation` from the real API)
// replayed through the shared calculation the web uses for its estimates. The
// server calls calculateInvoiceAmounts once per line (computeTotals); so does
// this test, for every ordinary line, and the result must equal what the
// server saved to the cent. Statutory-benefit lines (resolved against the
// beneficiary's verification) and historical captures are covered by their
// own suites and are not replayed here.
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import test from "node:test"

import { calculateInvoiceAmounts } from "../dist/invoice-calculation.js"

const dir = join(import.meta.dirname, "../fixtures/calculation")
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"))
const cases = manifest.categories.flatMap(category =>
	JSON.parse(readFileSync(join(dir, category.file), "utf8")).cases.map(item => ({
		...item,
		category: category.id,
	}))
)

/** The seed's tax treatments (packages/db/src/seed-invoicing.ts), by code. */
const TAX = {
	VAT12: { taxType: "vatable", taxRate: "0.12" },
	VATEX: { taxType: "vat_exempt", taxRate: "0" },
	ZERO: { taxType: "zero_rated", taxRate: "0" },
	NONVAT: { taxType: "non_vat", taxRate: "0" },
}

const replayable = cases.filter(
	item =>
		!item.error &&
		(item.kind ?? "invoice") === "invoice" &&
		!item.input.invoice.header?.statutoryBenefitVerification &&
		item.input.invoice.lines.every(line => line.tax && !line.product)
)

test("the fixture set covers every file the manifest names, and nothing else", () => {
	const listed = new Set(manifest.categories.map(category => category.file))
	const present = readdirSync(dir).filter(
		name => name.endsWith(".json") && name !== "manifest.json"
	)
	assert.deepEqual(new Set(present), listed)
	assert.ok(replayable.length >= 10, `only ${replayable.length} replayable cases`)
})

for (const item of replayable) {
	test(`${item.id}: the shared calculation reproduces the server's saved lines`, () => {
		const sellerIsNonVat = item.seller === "non_vat"
		const saved = item.expected.lines
		assert.equal(saved.length, item.input.invoice.lines.length)
		item.input.invoice.lines.forEach((input, index) => {
			const result = calculateInvoiceAmounts({
				sellerIsNonVat,
				lines: [
					{
						quantity: input.quantity,
						unitPrice: input.unitPrice,
						discountAmount: input.discountAmount ?? "0",
						vatInclusive: input.vatInclusive ?? true,
						...TAX[input.tax],
					},
				],
			})
			assert.equal(
				result.isComplete,
				true,
				`${item.id} line ${index + 1}: ${result.errors.join("; ")}`
			)
			const line = result.lines[0]
			const server = saved[index]
			assert.equal(line.grossAmount, server.grossAmount, `${item.id} line ${index + 1} gross`)
			assert.equal(
				line.discountAmount,
				server.discountAmount,
				`${item.id} line ${index + 1} discount`
			)
			assert.equal(line.vatAmount, server.vatAmount, `${item.id} line ${index + 1} VAT`)
			assert.equal(line.netAmount, server.netAmount, `${item.id} line ${index + 1} net`)
		})
	})
}

test("every refusal carries the server's status and message, and no amounts", () => {
	for (const item of cases.filter(entry => entry.error)) {
		assert.ok(item.refused.status >= 400 && item.refused.status < 500, item.id)
		assert.equal(typeof item.refused.message, "string", item.id)
		assert.equal(item.expected, undefined, item.id)
	}
})
