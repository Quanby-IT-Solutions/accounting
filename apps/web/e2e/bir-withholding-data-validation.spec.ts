import { expect, test } from "@playwright/test"

import {
	calculateTotalTaxes,
	createBlankBir1601FQForm,
	validateBir1601FQForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/1601-fq-model"
import { hasInvalidDraftFields } from "../features/bir-compliance/lib/form-draft"

function identifiedReturn() {
	return {
		...createBlankBir1601FQForm(),
		tin: "12345678900123",
		rdoCode: "045",
		withholdingAgentName: "REGISTERED COMPANY",
		registeredAddress: "MAKATI CITY",
	}
}

const treatyPayee = {
	treatyCodeCountry: "US",
	atc: "WI010",
	natureOfIncome: "Fees",
	incomePayment: "1000.00",
	taxRate: "10",
}

test("treaty-only final withholding tax requires both matching Yes answers", () => {
	const form = identifiedReturn()
	form.treatyScheduleRows[0] = { ...treatyPayee }
	expect(calculateTotalTaxes(form)).toBe(100)
	let errors = validateBir1601FQForm(form)
	expect(errors).toHaveProperty("taxesWithheld")
	expect(errors).toHaveProperty("taxTreatyPayees")
	expect(hasInvalidDraftFields(form, errors)).toBe(true)
	form.taxTreatyPayees = "yes"
	errors = validateBir1601FQForm(form)
	expect(errors).toHaveProperty("taxesWithheld")
	expect(errors).not.toHaveProperty("taxTreatyPayees")
	form.taxesWithheld = "yes"
	expect(validateBir1601FQForm(form)).toEqual({})
})

test("a populated treaty row requires its identifying fields and keeps its original row index", () => {
	const form = identifiedReturn()
	form.taxTreatyPayees = "yes"
	form.taxesWithheld = "yes"
	form.treatyScheduleRows[2] = {
		...treatyPayee,
		treatyCodeCountry: "",
		atc: "",
		natureOfIncome: "",
	}
	const errors = validateBir1601FQForm(form)
	expect(Object.keys(errors)).toContain("treatyScheduleRows[2]")
	expect(Object.keys(errors)).not.toContain("treatyScheduleRows[0]")
	expect(hasInvalidDraftFields(form, errors)).toBe(true)
	form.treatyScheduleRows[2] = { ...treatyPayee }
	expect(validateBir1601FQForm(form)).toEqual({})
})

test("treaty answer validation follows the same half-cent rounding as the printed tax", () => {
	const form = identifiedReturn()
	form.taxTreatyPayees = "yes"
	form.treatyScheduleRows[0] = { ...treatyPayee, incomePayment: "0.10", taxRate: "5" }
	expect(calculateTotalTaxes(form)).toBe(0.01)
	expect(validateBir1601FQForm(form)).toHaveProperty("taxesWithheld")
	form.taxesWithheld = "yes"
	expect(validateBir1601FQForm(form)).toEqual({})
})

test("empty treaty schedules stay valid and regular withholding does not imply a treaty payee", () => {
	const form = identifiedReturn()
	expect(validateBir1601FQForm(form)).toEqual({})
	form.regularTaxRows[0] = { atc: "WI010", taxBase: "1000", taxRate: "2", taxWithheld: "20" }
	expect(validateBir1601FQForm(form)).toHaveProperty("taxesWithheld")
	form.taxesWithheld = "yes"
	expect(form.taxTreatyPayees).toBe("no")
	expect(validateBir1601FQForm(form)).toEqual({})
})
