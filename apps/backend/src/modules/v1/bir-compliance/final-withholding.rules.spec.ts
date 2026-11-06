import { assertFwtReady, fwtIssues, fwtPeriod, fwtTax, fwtTotals } from "@repo/contracts/bir-0619f"

import { validateBirFormMetadata, validatePersistedBirData } from "./bir-compliance.form-validation"

const valid = {
	monthOf: "2026-10",
	taxTypeCode: "WF",
	taxesWithheld: "yes",
	amendedForm: "no",
	wmf10Amount: "0.00",
	wmf20Amount: "6000.00",
	previouslyRemittedAmount: "0.00",
}
describe("0619-F shared rules", () => {
	it("uses cent arithmetic and rounds each event once", () => {
		expect(fwtTax("123.45", "7.1250")).toBe("8.80")
		expect(fwtTax("0.05", "10")).toBe("0.01")
		expect(
			fwtTotals({
				...valid,
				amendedForm: "yes",
				previouslyRemittedAmount: "1000.01",
				surcharge: "12.34",
				interest: "0.01",
			})
		).toEqual({ gross: "6000.00", net: "4999.99", penalties: "12.35", total: "5012.34" })
	})
	it.each(["2026-03", "2026-06", "2026-09", "2026-12", "2026-13", "0000-01"])(
		"rejects invalid monthly return %s",
		month => expect(() => fwtPeriod(month)).toThrow()
	)
	it("accepts leap February", () => expect(fwtPeriod("2028-02").end).toBe("2028-02-29"))
	it.each([
		[{ wmf10Amount: "4000.00" }, "separate"],
		[{ taxTypeCode: "WB" }, "category"],
		[{ taxesWithheld: "no" }, "monthly total"],
		[{ previouslyRemittedAmount: "100" }, "amended"],
		[{ amendedForm: "yes", previouslyRemittedAmount: "7000" }, "exceeds"],
	])("enforces category and amendment rules %j", (change, message) =>
		expect(Object.values(fwtIssues({ ...valid, ...change })).join(" ")).toContain(message)
	)
	it("allows explicitly reviewed nil returns without inventing a tax amount", () =>
		expect(fwtIssues({ ...valid, taxesWithheld: "no", wmf20Amount: "0.00" })).toEqual({}))
	it("rejects the same invalid period through the persistence boundary", () =>
		expect(() => validatePersistedBirData("0619-F", { ...valid, monthOf: "2026-06" })).toThrow(
			"first two"
		))
	it("prevents form metadata from moving the generated period", () =>
		expect(() =>
			validateBirFormMetadata("0619-F", valid, {
				filingYear: 2026,
				periodStart: "2026-11-01",
				periodEnd: "2026-11-30",
			})
		).toThrow("month"))
	it("requires provenance and taxpayer confirmation before final PDF/review", () => {
		expect(() => assertFwtReady(valid)).toThrow("Generate")
		expect(() => assertFwtReady({ ...valid, fwtVersion: 1, fwtSourceHash: "hash" })).toThrow(
			"Confirm"
		)
	})
	it.each(["-1", "1e4", "1.005", "NaN"])("rejects malformed amount %s", value =>
		expect(() => fwtTax(value, "10")).toThrow()
	)
})
