import { validateBirFormMetadata, validatePersistedBirData } from "./bir-compliance.form-validation"
import {
	assertBirPeriod,
	cents,
	compute2550QSummary,
	compute2551QSummary,
	manilaPeriodEnd,
	manilaPeriodStart,
	section116Rate,
} from "./bir-compliance.rules"
import {
	invoiceTaxComponents,
	purchaseTaxComponents,
	reverseTaxComponents,
} from "./bir-compliance.sources"

describe("BIR exact money and source projection", () => {
	it("accepts the income-tax relief containers while validating every nested amount", () => {
		expect(() =>
			validatePersistedBirData("1701", {
				taxpayerTaxRelief: { ordinaryDeductions: "1000", specialTaxCredit: "100" },
				spouseTaxRelief: { ordinaryDeductions: "0", specialTaxCredit: "0" },
			})
		).not.toThrow()
		expect(() =>
			validatePersistedBirData("1702-MX", {
				taxReliefBasis: { exempt: { grossIncome: "1000" }, special: { specialTaxRate: "5" } },
				sales: { exempt: "1000", special: "2000", regular: "3000" },
				costOfSales: { exempt: "0", special: "0", regular: "1000" },
			})
		).not.toThrow()
		expect(() =>
			validatePersistedBirData("1701", { taxpayerTaxRelief: { specialTaxCredit: "invalid" } })
		).toThrow(/decimal|precision/i)
		expect(() =>
			validatePersistedBirData("1702-MX", {
				taxReliefBasis: { special: { specialTaxRate: "101" } },
			})
		).toThrow(/100 percent/)
		expect(() => validatePersistedBirData("1702-MX", { sales: { exempt: {} } })).toThrow(
			/numeric amount/
		)
		expect(() => validatePersistedBirData("1702-MX", { sales: { regular: "invalid" } })).toThrow()
		expect(() => validatePersistedBirData("1702-RT", { sales: { regular: "1000" } })).toThrow()
	})
	it("rounds each source invoice to centavos before summing, symmetrically for reversals", () => {
		const row = {
			journalKind: "sales_book" as const,
			taxTreatment: "vatable" as const,
			grossAmount: "0.05",
			vatRate: "0.12",
		}
		expect(compute2550QSummary([row, row]).outputVat).toBe("0.02")
		expect(compute2550QSummary([row, { ...row, grossAmount: "-0.05" }]).outputVat).toBe("0.00")
	})
	it.each(["NaN", "Infinity", "1e4", "10abc", "", "1.001", "1000000000000.00"])(
		"rejects malformed, over-precision or excessive source amount %s",
		amount => {
			expect(() => cents(amount)).toThrow()
		}
	)
	it("uses exact posted tax amounts for mixed inclusive/exclusive invoices with line discounts", () => {
		const components = invoiceTaxComponents(
			[
				{ netAmount: "100.00", outputVatAmount: "12.00", vatInclusive: false, taxType: "vatable" },
				{ netAmount: "56.00", outputVatAmount: "6.00", vatInclusive: true, taxType: "vatable" },
				{ netAmount: "200.00", outputVatAmount: "0.00", vatInclusive: true, taxType: "vat_exempt" },
				{ netAmount: "300.00", outputVatAmount: "0.00", vatInclusive: true, taxType: "zero_rated" },
			],
			"668.00"
		)
		const row = {
			journalKind: "sales_book" as const,
			taxTreatment: "vatable" as const,
			grossAmount: "668.00",
			vatRate: "0.12",
			taxComponents: components,
		}
		const result = compute2550QSummary([row])
		expect(result).toMatchObject({
			vatableSales: "150.00",
			outputVat: "18.00",
			exemptSales: "200.00",
			zeroRatedSales: "300.00",
			vatPayable: "18.00",
		})
		expect(
			compute2550QSummary([
				row,
				{ ...row, grossAmount: "-668.00", taxComponents: reverseTaxComponents(components) },
			]).vatPayable
		).toBe("0.00")
	})
	it("refuses a missing, conflicting, or unreconciled invoice tax breakdown", () => {
		expect(() => invoiceTaxComponents([], "100")).toThrow(/no verifiable/)
		expect(() =>
			invoiceTaxComponents(
				[{ netAmount: "112", outputVatAmount: "12", vatInclusive: true, taxType: "vat_exempt" }],
				"112"
			)
		).toThrow(/conflicts/)
		expect(() =>
			invoiceTaxComponents(
				[{ netAmount: "112", outputVatAmount: "12", vatInclusive: true, taxType: null }],
				"112"
			)
		).toThrow()
		expect(() =>
			invoiceTaxComponents(
				[{ netAmount: "112", outputVatAmount: "12", vatInclusive: true, taxType: "vatable" }],
				"113"
			)
		).toThrow(/reconcile/)
	})
	it("uses the actual posted AP VAT amount instead of a truncated blended VAT rate", () => {
		const components = purchaseTaxComponents("100.00", "11.99", "111.99")
		expect(
			compute2550QSummary([
				{
					journalKind: "purchases_book",
					taxTreatment: "vatable",
					grossAmount: "111.99",
					vatRate: "0.119900",
					taxComponents: components,
				},
			]).inputVat
		).toBe("11.99")
		expect(() => purchaseTaxComponents("100", "12", "111")).toThrow()
	})
	it("separates mixed AP purchases carrying VAT from purchases with no input tax", () => {
		expect(
			purchaseTaxComponents("300.00", "12.00", "312.00", [
				{ lineTotal: "112.00", taxAmount: "12.00" },
				{ lineTotal: "200.00", taxAmount: "0.00" },
			])
		).toMatchObject({ vatableNet: "100.00", exempt: "200.00", vat: "12.00" })
		expect(() => purchaseTaxComponents("300", "12", "312", [])).toThrow(/no verifiable/)
	})
	it("includes genuinely non-VAT invoice sales without taxing independently exempt/zero-rated sales", () => {
		const components = invoiceTaxComponents(
			[
				{ netAmount: "10000", outputVatAmount: "0", vatInclusive: true, taxType: "non_vat" },
				{ netAmount: "1000", outputVatAmount: "0", vatInclusive: true, taxType: "vat_exempt" },
			],
			"11000"
		)
		expect(
			compute2551QSummary(
				[
					{
						journalKind: "sales_book",
						taxTreatment: "tax_exempt",
						grossAmount: "11000",
						vatRate: "0.12",
						taxComponents: components,
					},
				],
				"0.03"
			)
		).toEqual({
			grossTaxableSales: "10000.00",
			percentageTaxRate: "3.0000",
			percentageTaxDue: "300.00",
		})
	})
	it("rejects VAT-bearing records and invalid percentage tax rates", () => {
		const rows = [
			{
				journalKind: "sales_book" as const,
				taxTreatment: "vatable" as const,
				grossAmount: "112",
				vatRate: "0.12",
			},
		]
		expect(() => compute2551QSummary(rows, "0.03")).toThrow(/VAT-bearing/)
		expect(() => compute2551QSummary([], "-0.03")).toThrow()
		expect(() => compute2551QSummary([], "NaN")).toThrow()
	})
})

describe("BIR filing dates and historical tax rates", () => {
	it.each([
		["2026-02-30", "2026-03-31"],
		["2026-01-01", "2026-04-01"],
		["2026-01-02", "2026-03-31"],
		["2026-04-01", "2026-03-31"],
	])("rejects invalid/incomplete automatic quarter %s to %s", (start, end) =>
		expect(() => assertBirPeriod(start, end, true)).toThrow()
	)
	it("uses Manila midnight boundaries for dated source records", () => {
		expect(manilaPeriodStart("2026-01-01").toISOString()).toBe("2025-12-31T16:00:00.000Z")
		expect(manilaPeriodEnd("2026-03-31").toISOString()).toBe("2026-03-31T15:59:59.999Z")
	})
	it("applies CREATE's temporary Section 116 reduction only during its legal period", () => {
		expect(section116Rate("2020-04-01", "2020-06-30")).toBe("0.0300")
		expect(section116Rate("2020-07-01", "2020-09-30")).toBe("0.0100")
		expect(section116Rate("2023-04-01", "2023-06-30")).toBe("0.0100")
		expect(section116Rate("2023-07-01", "2023-09-30")).toBe("0.0300")
	})
})

describe("server-side BIR form validation", () => {
	it.each([
		{ quarter: "first", year: 2018, start: "2018-01-01", end: "2018-03-31" },
		{ quarter: "second", year: 2026, start: "2026-04-01", end: "2026-06-30" },
		{ quarter: "third", year: 2026, start: "2026-07-01", end: "2026-09-30" },
	])("accepts the full calendar $quarter quarter for 1701Q", ({ quarter, year, start, end }) => {
		expect(() =>
			validateBirFormMetadata(
				"1701Q",
				{ year: String(year), quarter, taxpayer: { name: "" } },
				{ filingYear: year, periodStart: start, periodEnd: end }
			)
		).not.toThrow()
	})
	it("keeps incomplete 1701Q drafts valid when the required quarter is selected", () => {
		expect(() =>
			validateBirFormMetadata("1701Q", { year: "2026", quarter: "first" }, { filingYear: 2026 })
		).not.toThrow()
	})
	it.each([undefined, "", "fourth", "4", "4th", "invalid"])(
		"rejects missing or unsupported 1701Q quarter %s",
		quarter => {
			expect(() =>
				validateBirFormMetadata("1701Q", { year: "2026", quarter }, { filingYear: 2026 })
			).toThrow(/first, second, or third quarter/)
		}
	)
	it.each([
		{ periodStart: "2026-04-01", periodEnd: "2026-06-29" },
		{ periodStart: "2026-04-02", periodEnd: "2026-06-30" },
		{ periodStart: "2026-01-01", periodEnd: "2026-03-31" },
		{ periodStart: "2025-04-01", periodEnd: "2025-06-30" },
		{ periodStart: "2026-04-01" },
		{ periodEnd: "2026-06-30" },
	])("rejects mismatched or incomplete 1701Q metadata %j", period => {
		expect(() =>
			validateBirFormMetadata(
				"1701Q",
				{ year: "2026", quarter: "second" },
				{ filingYear: 2026, ...period }
			)
		).toThrow(/full calendar quarter/)
	})
	it.each([
		{ periodType: "fiscal", yearEndedMonth: "06" },
		{ shortPeriodReturn: "yes" },
		{ periodType: "fiscal", yearEndedMonth: "06", shortPeriodReturn: "yes" },
	])("does not let unrelated period flags bypass 1701Q calendar-quarter validation: %j", flags => {
		expect(() =>
			validateBirFormMetadata(
				"1701Q",
				{ year: "2026", quarter: "first", ...flags },
				{ filingYear: 2026, periodStart: "2025-07-01", periodEnd: "2025-09-30" }
			)
		).toThrow(/full calendar quarter/)
	})
	it("rejects historical and differently printed 1701Q years", () => {
		expect(() =>
			validateBirFormMetadata("1701Q", { year: "2017", quarter: "first" }, { filingYear: 2017 })
		).toThrow(/historical income-tax year/)
		expect(() =>
			validateBirFormMetadata("1701Q", { year: "2025", quarter: "first" }, { filingYear: 2026 })
		).toThrow(/filing year/)
	})
	it("accepts a valid DST printed date and reconciles its entire filing month", () => {
		expect(() =>
			validateBirFormMetadata(
				"2000-DST",
				{ monthOf: "2024-02-29" },
				{ filingYear: 2024, periodStart: "2024-02-01", periodEnd: "2024-02-29" }
			)
		).not.toThrow()
		expect(() =>
			validateBirFormMetadata(
				"2000-DST",
				{ monthOf: "2024-02-29" },
				{ filingYear: 2024, periodStart: "2024-02-29", periodEnd: "2024-02-29" }
			)
		).toThrow(/month printed/)
		expect(() =>
			validateBirFormMetadata(
				"2000-DST",
				{ monthOf: "2026-02-29" },
				{ filingYear: 2026, periodStart: "2026-02-01", periodEnd: "2026-02-28" }
			)
		).toThrow(/valid calendar date/)
		expect(() =>
			validateBirFormMetadata(
				"1601-C",
				{ month: "2024-02-29" },
				{ filingYear: 2024, periodStart: "2024-02-01", periodEnd: "2024-02-29" }
			)
		).toThrow(/valid month/)
	})
	it("checks saved period metadata against calendar, fiscal, and monthly printed periods", () => {
		expect(() =>
			validateBirFormMetadata(
				"2551Q",
				{ periodType: "calendar", yearEndedYear: "2026", yearEndedMonth: "12", quarter: "first" },
				{ filingYear: 2026, periodStart: "2026-01-01", periodEnd: "2026-03-31" }
			)
		).not.toThrow()
		expect(() =>
			validateBirFormMetadata(
				"2551Q",
				{ periodType: "calendar", yearEndedYear: "2026", yearEndedMonth: "12", quarter: "second" },
				{ filingYear: 2026, periodStart: "2026-01-01", periodEnd: "2026-03-31" }
			)
		).toThrow(/quarter printed/)
		expect(() =>
			validateBirFormMetadata(
				"2550Q",
				{ periodType: "fiscal", yearEndedYear: "2026", yearEndedMonth: "06", quarter: "first" },
				{ filingYear: 2026, periodStart: "2025-07-01", periodEnd: "2025-09-30" }
			)
		).not.toThrow()
		expect(() =>
			validateBirFormMetadata(
				"1601-C",
				{ month: "2026-02" },
				{ filingYear: 2026, periodStart: "2026-02-01", periodEnd: "2026-02-27" }
			)
		).toThrow(/month printed/)
		expect(() =>
			validateBirFormMetadata("1601-C", { month: "2026-02" }, { filingYear: 2025 })
		).toThrow(/filing year/)
	})
	it.each(["NaN", "Infinity", "1e4", "1,00.00", "10xyz", "1.001", "1000000000000"])(
		"rejects corrupted persisted amount %s",
		amount => expect(() => validatePersistedBirData("0605", { basicTax: amount })).toThrow()
	)
	it("allows blank draft fields, valid grouping, and whole-peso zeros", () => {
		expect(() =>
			validatePersistedBirData("0605", { basicTax: "1,000.50", surcharge: "" })
		).not.toThrow()
		expect(() => validatePersistedBirData("1701Q", { sales: "1000.00" })).not.toThrow()
		expect(() => validatePersistedBirData("1701Q", { sales: "1000.50" })).toThrow(/whole pesos/)
		expect(() =>
			validatePersistedBirData("1601-C", { taxesWithheld: "no", totalTaxesWithheld: "0" })
		).not.toThrow()
		expect(() =>
			validatePersistedBirData("1604-C", { monthlyRows: [{ taxesWithheld: "NaN" }] })
		).toThrow()
		expect(() =>
			validatePersistedBirData("1702-EX", {
				ordinaryDeductions: { rent: "1000" },
				specialDeductions: [{ description: "Special deduction", amount: "100" }],
			})
		).not.toThrow()
		expect(() =>
			validatePersistedBirData("1702-MX", {
				ordinaryDeductions: { rent: { regular: "1000", special: "2000", exempt: "0" } },
				reconciliationNetIncome: { regular: "-1000", special: "0", exempt: "0" },
			})
		).not.toThrow()
		expect(() => validatePersistedBirData("0605", { basicTax: { value: "1000" } })).toThrow()
	})
	it("rejects schedule row computations that differ by even one cent", () => {
		expect(() =>
			validatePersistedBirData("2551Q", {
				scheduleRows: [{ taxableAmount: "1000.50", taxRate: "3", taxDue: "30.01" }],
			})
		).toThrow(/does not equal/)
		expect(() =>
			validatePersistedBirData("2551Q", {
				scheduleRows: [{ taxableAmount: "1000.50", taxRate: "3", taxDue: "30.02" }],
			})
		).not.toThrow()
		expect(() =>
			validatePersistedBirData("1601-EQ", {
				withholdingRows: [{ taxBase: "1000", taxRate: "2", taxWithheld: "19.99" }],
			})
		).toThrow(/does not equal/)
	})
	it("requires consistent withholding and treaty answers for treaty-only final withholding tax", () => {
		const form = {
			regularTaxRows: [],
			treatyScheduleRows: [
				{
					treatyCodeCountry: "US",
					atc: "WI010",
					natureOfIncome: "Fees",
					incomePayment: "1000.00",
					taxRate: "10",
				},
			],
			taxesWithheld: "no",
			taxTreatyPayees: "no",
		}
		expect(() => validatePersistedBirData("1601-FQ", form)).toThrow(/tax-treaty schedule/)
		expect(() => validatePersistedBirData("1601-FQ", { ...form, taxTreatyPayees: "yes" })).toThrow(
			/taxes were withheld/
		)
		expect(() =>
			validatePersistedBirData("1601-FQ", {
				...form,
				taxTreatyPayees: "yes",
				taxesWithheld: "yes",
			})
		).not.toThrow()
	})
	it("allows empty final withholding drafts but requires each populated treaty row to be complete", () => {
		expect(() =>
			validatePersistedBirData("1601-FQ", {
				treatyScheduleRows: [{ treatyCodeCountry: "", atc: "", incomePayment: "", taxRate: "" }],
				taxesWithheld: "no",
				taxTreatyPayees: "no",
			})
		).not.toThrow()
		expect(() =>
			validatePersistedBirData("1601-FQ", {
				treatyScheduleRows: [{ incomePayment: "1000", taxRate: "10" }],
				taxesWithheld: "yes",
				taxTreatyPayees: "yes",
			})
		).toThrow(/must include.*country\/code, ATC/)
		expect(() => validatePersistedBirData("1601-FQ", { treatyScheduleRows: "invalid" })).toThrow(
			/must be an array/
		)
		expect(() => validatePersistedBirData("1601-FQ", { treatyScheduleRows: [null] })).toThrow(
			/is invalid/
		)
	})
	it.each([
		{ label: "numeric", value: 123 },
		{ label: "zero", value: 0 },
		{ label: "boolean", value: false },
		{ label: "array", value: [] },
		{ label: "object", value: {} },
	])("rejects a $label treaty identity value instead of treating the row as empty", ({ value }) => {
		expect(() =>
			validatePersistedBirData("1601-FQ", { treatyScheduleRows: [{ atc: value }] })
		).toThrow(/must include.*country\/code, ATC/)
	})
	it("keeps whitespace-only and nullish treaty identity placeholders empty", () => {
		expect(() =>
			validatePersistedBirData("1601-FQ", {
				treatyScheduleRows: [{ treatyCodeCountry: "  ", atc: null, natureOfIncome: undefined }],
				taxTreatyPayees: "no",
				taxesWithheld: "no",
			})
		).not.toThrow()
	})
	it("checks final-withholding answers after rounding each treaty row to centavos", () => {
		const form = {
			treatyScheduleRows: [
				{
					treatyCodeCountry: "US",
					atc: "WI010",
					natureOfIncome: "Fees",
					incomePayment: "0.10",
					taxRate: "5",
				},
			],
			taxTreatyPayees: "yes",
			taxesWithheld: "no",
		}
		expect(() => validatePersistedBirData("1601-FQ", form)).toThrow(/taxes were withheld/)
		expect(() =>
			validatePersistedBirData("1601-FQ", { ...form, taxesWithheld: "yes" })
		).not.toThrow()
	})
	it("rejects impossible dates and nonfinite numbers even outside known financial fields", () => {
		expect(() => validatePersistedBirData("0605", { returnPeriod: "2026-02-30" })).toThrow(
			/calendar date/
		)
		expect(() => validatePersistedBirData("0605", { custom: Number.POSITIVE_INFINITY })).toThrow(
			/finite/
		)
	})
	it("requires the grossed-up taxable base and the ATC rate for fringe-benefit tax", () => {
		expect(() =>
			validatePersistedBirData("1604-F", {
				schedule5: [
					{
						amountOfFringeBenefit: "1000",
						grossedUpMonetaryValue: "",
						atc: "WF360",
						taxRate: "35",
					},
				],
			})
		).toThrow(/grossed-up/)
		expect(() =>
			validatePersistedBirData("1604-F", {
				schedule5: [
					{
						amountOfFringeBenefit: "1000",
						grossedUpMonetaryValue: "1538.46",
						atc: "WF360",
						taxRate: "35",
					},
				],
			})
		).not.toThrow()
		expect(() =>
			validatePersistedBirData("1604-F", {
				schedule5: [
					{
						amountOfFringeBenefit: "1000",
						grossedUpMonetaryValue: "1538.46",
						atc: "WF360",
						taxRate: "25",
					},
				],
			})
		).toThrow(/ATC/)
	})
})
