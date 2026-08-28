import { adjustmentDocumentNoFromId } from "./adjustment-document.factory"

describe("adjustment document numbering", () => {
	it("uses a stable sequential, zero-padded number", () => {
		expect(adjustmentDocumentNoFromId(42, new Date("2026-08-28T00:00:00Z"))).toBe("ADJ-2026-000042")
	})

	it("does not reuse a source transaction reference as the evidence number", () => {
		expect(adjustmentDocumentNoFromId(7, new Date("2026-08-28T00:00:00Z"))).not.toContain("VOID")
	})
})
