import { BadRequestException } from "@nestjs/common"

import { validateCompanyProfileDraft } from "./company-profile-validation"

// SET-1: a refused Company Profile field names its draft key, the message is
// unchanged, and a registration date cannot be after today (Asia/Manila).
const valid = {
	legalName: "Example Trading Corp.",
	tradeName: "Example Trading",
	tin: "123-456-789-00000",
	branchCode: "00000",
	tinIssuanceDate: "2020-01-15",
	registeringOffice: "Head office",
	businessAddress: "1 Example St, Legazpi City",
	zipCode: "4500",
	registeredEmail: "owner@example.com",
	registeredPhone: "09170000000",
	issuingScope: "Goods and Services",
	businessTaxRegime: "vat",
	vatTaxpayerClassification: "small",
	taxRelief: "no",
}

function refusal(draft: Record<string, unknown>) {
	try {
		validateCompanyProfileDraft(draft)
	} catch (error) {
		expect(error).toBeInstanceOf(BadRequestException)
		return (error as BadRequestException).getResponse()
	}
	throw new Error("expected a refusal")
}

const manilaDay = (offset: number) =>
	new Date(Date.now() + 8 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10)

describe("Company Profile field errors (SET-1)", () => {
	it("accepts a complete profile, including registration dated today", () => {
		expect(() => validateCompanyProfileDraft(valid)).not.toThrow()
		expect(() =>
			validateCompanyProfileDraft({ ...valid, businessRegistrationDate: manilaDay(0) })
		).not.toThrow()
	})

	it.each([
		[{ tin: "123-456-789-0000" }, "tin", "TIN must be in the format 000-000-000-00000."],
		[{ branchCode: "1234" }, "branchCode", "Branch Code must contain exactly five digits."],
		[{ legalName: "" }, "legalName", "Name of Taxpayer is required."],
		[
			{ businessRegistrationDate: manilaDay(1) },
			"businessRegistrationDate",
			"Business Registration Date cannot be in the future.",
		],
		[
			{ tinIssuanceDate: manilaDay(1) },
			"tinIssuanceDate",
			"TIN Issuance Date cannot be in the future.",
		],
		[
			{ businessRegistrationDate: "2024-02-30" },
			"businessRegistrationDate",
			"Business Registration Date must be a valid date in YYYY-MM-DD format.",
		],
	])("%o is refused on %s", (edits, field, message) => {
		expect(refusal({ ...valid, ...edits })).toEqual({ message, field })
	})
})
