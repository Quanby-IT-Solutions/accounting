import { BadRequestException } from "@nestjs/common"

import {
	normalizeCompanyCorTaxDetails,
	parseCompanyRegisteredTaxTypes,
} from "./company-cor-tax-details"

const obligation = {
	id: "row-synthetic-1",
	taxType: "Client registered tax",
	formType: "FORM-EXAMPLE",
	filingStartDate: "2024-02-29",
	filingFrequency: "As printed on the COR",
	filingDueDate: "Deadline text supplied by the taxpayer",
}

describe("COR tax details", () => {
	it("leaves optional certificate facts blank without inferring tax eligibility", () => {
		expect(normalizeCompanyCorTaxDetails({})).toEqual({
			dtiPsicDescriptor: null,
			taxpayerType: null,
			psicCode: null,
			businessRegistrationCategory: null,
			businessRegistrationDate: null,
			registeredTaxTypes: [],
		})
	})
	it("accepts entered facts and trims them without modifying the source", () => {
		const input = Object.freeze({
			taxpayerType: "  Registered entity  ",
			psicCode: "  12345  ",
			businessRegistrationCategory: "  Corporation  ",
			businessRegistrationDate: "2024-02-29",
			registeredTaxTypes: JSON.stringify([obligation]),
		})
		expect(normalizeCompanyCorTaxDetails(input)).toEqual({
			dtiPsicDescriptor: null,
			taxpayerType: "Registered entity",
			psicCode: "12345",
			businessRegistrationCategory: "Corporation",
			businessRegistrationDate: "2024-02-29",
			registeredTaxTypes: [obligation],
		})
		expect(input.taxpayerType).toBe("  Registered entity  ")
	})
	it.each([undefined, null, "", "[]", []])(
		"supports empty or cleared registered tax types %p",
		value => {
			expect(parseCompanyRegisteredTaxTypes(value)).toEqual([])
		}
	)
	it("accepts stored JSON arrays and returns independent row objects", () => {
		const rows = Object.freeze([Object.freeze(obligation)])
		const normalized = parseCompanyRegisteredTaxTypes(rows)
		expect(normalized).toEqual(rows)
		expect(normalized[0]).not.toBe(rows[0])
	})
	it.each(["{", "{}", "null", "42", {}, 42, true, [null], [[]]])(
		"rejects malformed JSON or a non-row array %p",
		value => {
			expect(() => parseCompanyRegisteredTaxTypes(value)).toThrow(BadRequestException)
		}
	)
	it.each(["taxType", "formType", "filingStartDate", "filingFrequency", "filingDueDate"])(
		"preserves partial rows with an optional %s",
		key => {
			for (const value of [undefined, null, "", "  "]) {
				expect(parseCompanyRegisteredTaxTypes([{ ...obligation, [key]: value }])).toEqual([
					{ ...obligation, [key]: "" },
				])
			}
			expect(() => parseCompanyRegisteredTaxTypes([{ ...obligation, [key]: 42 }])).toThrow(
				BadRequestException
			)
		}
	)
	it("omits untouched rows while keeping entered facts and their stable IDs", () => {
		expect(
			parseCompanyRegisteredTaxTypes([
				{ id: "untouched" },
				{
					id: "also-empty",
					taxType: null,
					formType: "  ",
					filingStartDate: "",
					filingFrequency: null,
				},
				{ id: "partially-entered", formType: "EXAMPLE-1" },
			])
		).toEqual([
			{
				id: "partially-entered",
				taxType: "",
				formType: "EXAMPLE-1",
				filingStartDate: "",
				filingFrequency: "",
				filingDueDate: "",
			},
		])
	})
	it.each([undefined, null, "", "  ", 42])("rejects a row missing a valid ID %p", id => {
		expect(() => parseCompanyRegisteredTaxTypes([{ ...obligation, id }])).toThrow(
			BadRequestException
		)
	})
	it("rejects duplicate or malformed row IDs", () => {
		expect(() => parseCompanyRegisteredTaxTypes([obligation, obligation])).toThrow(
			"unique valid ID"
		)
		for (const id of ["invalid id", "<script>", "x".repeat(81)]) {
			expect(() => parseCompanyRegisteredTaxTypes([{ ...obligation, id }])).toThrow(
				BadRequestException
			)
		}
	})
	it("accepts 50 obligations but rejects an oversized array", () => {
		const rows = Array.from({ length: 50 }, (_, index) => ({ ...obligation, id: `row-${index}` }))
		expect(parseCompanyRegisteredTaxTypes(JSON.stringify(rows))).toHaveLength(50)
		expect(() => parseCompanyRegisteredTaxTypes([...rows, { ...obligation, id: "extra" }])).toThrow(
			"at most 50"
		)
	})
	it.each([
		["taxType", 160],
		["formType", 80],
		["filingFrequency", 120],
		["filingDueDate", 500],
	] as const)("bounds obligation text for %s", (key, maxLength) => {
		expect(() =>
			parseCompanyRegisteredTaxTypes([{ ...obligation, [key]: "x".repeat(maxLength) }])
		).not.toThrow()
		expect(() =>
			parseCompanyRegisteredTaxTypes([{ ...obligation, [key]: "x".repeat(maxLength + 1) }])
		).toThrow("at most")
	})
	it.each(["2023-02-29", "2024-04-31", "0000-01-01", "02/29/2024", "invalid"])(
		"rejects non-real certificate dates %s",
		date => {
			expect(() =>
				parseCompanyRegisteredTaxTypes([{ ...obligation, filingStartDate: date }])
			).toThrow("valid date")
			expect(() => normalizeCompanyCorTaxDetails({ businessRegistrationDate: date })).toThrow(
				"valid date"
			)
		}
	)
	it.each([
		["dtiPsicDescriptor", 2000],
		["taxpayerType", 160],
		["psicCode", 50],
		["businessRegistrationCategory", 160],
	] as const)("bounds optional metadata %s", (key, maxLength) => {
		for (const value of [42, {}, true, "x".repeat(maxLength + 1)]) {
			expect(() => normalizeCompanyCorTaxDetails({ [key]: value })).toThrow(BadRequestException)
		}
		expect(normalizeCompanyCorTaxDetails({ [key]: "x".repeat(maxLength) })[key]).toHaveLength(
			maxLength
		)
	})
})
