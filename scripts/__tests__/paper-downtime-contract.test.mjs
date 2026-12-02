import assert from "node:assert/strict"
import test from "node:test"

import { RecordDowntimePaperSchema } from "../../packages/contracts/dist/modules/v1/einvoice-functional/einvoice-functional.schema.js"

const base = { bookletSerial: "P-0001", exempt: "100.00", total: "100.00" }
test("paper registration requires original source date without inventing a timestamp", () => {
	assert.equal(RecordDowntimePaperSchema.safeParse(base).success, false)
	const saved = RecordDowntimePaperSchema.parse({ ...base, issuedDate: "2024-02-29" })
	assert.equal(saved.issuedDate, "2024-02-29")
	assert.equal(saved.issuedAt, undefined)
	assert.equal(
		RecordDowntimePaperSchema.safeParse({ ...base, issuedDate: "2026-02-29" }).success,
		false
	)
	assert.equal(
		RecordDowntimePaperSchema.safeParse({ ...base, issuedDate: "2026-02-30" }).success,
		false
	)
})
test("legacy exact UTC timestamps are distinct from date-only paper facts", () => {
	assert.equal(
		RecordDowntimePaperSchema.safeParse({ ...base, issuedAt: "2025-01-02T12:34:56.123Z" }).success,
		true
	)
	assert.equal(
		RecordDowntimePaperSchema.safeParse({ ...base, issuedAt: "2025-02-30T12:34:56Z" }).success,
		false
	)
	assert.equal(
		RecordDowntimePaperSchema.safeParse({
			...base,
			issuedAt: "2025-01-02T12:34:56Z",
			issuedDate: "2025-01-02",
		}).success,
		false
	)
	assert.equal(
		RecordDowntimePaperSchema.safeParse({ ...base, issuedAt: "2025-01-02T12:34:56+08:00" }).success,
		false
	)
})
