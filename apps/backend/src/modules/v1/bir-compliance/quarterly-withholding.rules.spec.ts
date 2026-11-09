import {
	assertFqReady,
	fqPeriod,
	fqSchedules,
	fqTotals,
	type FqSource,
} from "@repo/contracts/bir-1601fq"

const source = (eventId = 1, extra: Partial<FqSource> = {}): FqSource => ({
	eventId,
	atc: "WI250",
	taxBase: "10000.00",
	taxWithheld: "2000.00",
	rate: "20",
	treatment: "regular",
	incomeNature: "Passive royalty",
	...extra,
})
describe("1601-FQ quarterly calculations", () => {
	it("keeps blank manual draft rows viewable without inventing a tax rate", () => {
		expect(
			fqTotals({
				regularTaxRows: [{ taxWithheld: "" }],
				treatyScheduleRows: [{ incomePayment: "", taxRate: "" }],
			}).total
		).toBe("0.00")
		expect(() => fqTotals({ treatyScheduleRows: [{ incomePayment: "100", taxRate: "" }] })).toThrow(
			"rate"
		)
	})
	it("covers all three months including leap February", () =>
		expect(fqPeriod(2028, 1)).toMatchObject({
			months: ["2028-01", "2028-02", "2028-03"],
			start: "2028-01-01",
			end: "2028-03-31",
		}))
	it.each([
		[2026, 0],
		[2026, 5],
		["26", 1],
		["2026-01", 1],
	])("rejects invalid period %s/%s", (y, q) => expect(() => fqPeriod(y, q)).toThrow())
	it("keeps treaty and regular sources disjoint and subtracts verified payments", () => {
		const schedules = fqSchedules([
			source(),
			source(2, {
				treatment: "treaty",
				country: "US",
				reliefBasis: "Reviewed treaty fixture",
				rate: "10",
				taxWithheld: "1000.00",
			}),
		])
		expect(
			fqTotals({ ...schedules, firstMonthRemittance: "500", secondMonthRemittance: "1000" })
		).toMatchObject({ regular: "2000.00", treaty: "1000.00", withheld: "3000.00", due: "1500.00" })
	})
	it("preserves over-remittance instead of clamping to zero", () =>
		expect(fqTotals({ ...fqSchedules([source()]), firstMonthRemittance: "2500" }).total).toBe(
			"-500.00"
		))
	it("reconciles the regular plus treaty acceptance fixture after two monthly payments", () => {
		const rows = fqSchedules([
			source(1, { taxBase: "100000.00", rate: "10", taxWithheld: "10000.00" }),
			source(2, {
				taxBase: "100000.00",
				rate: "10",
				taxWithheld: "10000.00",
				treatment: "treaty",
				country: "US",
				reliefBasis: "Approved synthetic fixture",
			}),
		])
		expect(
			fqTotals({ ...rows, firstMonthRemittance: "5000.00", secondMonthRemittance: "3000.00" })
		).toMatchObject({ withheld: "20000.00", remittances: "8000.00", due: "12000.00" })
	})
	it("prevents duplicate event inclusion", () =>
		expect(() => fqSchedules([source(), source()])).toThrow("Duplicate"))
	it("does not merge different rates or treaty countries", () => {
		const rows = fqSchedules([
			source(1, { treatment: "treaty", country: "US", reliefBasis: "Fixture" }),
			source(2, { treatment: "treaty", country: "JP", reliefBasis: "Fixture" }),
			source(3, { rate: "10", taxWithheld: "1000.00" }),
		])
		expect(rows.treatyScheduleRows).toHaveLength(2)
		expect(rows.regularTaxRows).toHaveLength(1)
	})
	it("preserves event rounding when grouping would change tax", () => {
		const rows = fqSchedules([
			source(1, { taxBase: "0.05", rate: "10", taxWithheld: "0.01" }),
			source(2, { taxBase: "0.05", rate: "10", taxWithheld: "0.01" }),
		])
		expect(rows.regularTaxRows).toHaveLength(2)
		expect(fqTotals(rows).withheld).toBe("0.02")
	})
	it("blocks overflow instead of losing rows", () =>
		expect(() =>
			fqSchedules(
				Array.from({ length: 7 }, (_, i) => source(i, { incomeNature: `Different income ${i}` }))
			)
		).toThrow("capacity"))
	it("requires taxpayer confirmation and source provenance", () =>
		expect(() => assertFqReady({ year: "2026", quarter: "4" })).toThrow("Generate"))
	it("rejects remittance ATCs and unsubstantiated treaty rows", () => {
		expect(() => fqSchedules([source(1, { atc: "WMF20" })])).toThrow("income ATC")
		expect(() => fqSchedules([source(1, { treatment: "treaty" })])).toThrow("Treaty")
	})
})
