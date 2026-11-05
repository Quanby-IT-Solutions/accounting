import {
	addTaxAmounts,
	birAmountValue,
	manilaFilingDate,
	normalizeBirAmount,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"

export const MONTH_NAMES = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
] as const

export type MonthlyRemittanceRow = {
	dateOfRemittance: string
	bankAgency: string
	referenceNumber: string
	taxesWithheld: string
	adjustment: string
	penalties: string
}

export type Bir1604CFormData = {
	year: string
	amendedReturn: YesNo
	sheetsAttached: string
	tin: string
	rdoCode: string
	withholdingAgentName: string
	registeredAddress: string
	zipCode: string
	category: WithholdingAgentCategory
	topWithholdingAgent: YesNo
	contactNumber: string
	emailAddress: string
	releasedRefunds: YesNo
	refundDate: string
	overRemittanceAmount: string
	firstCreditingMonth: string
	monthlyRemittances: MonthlyRemittanceRow[]
	individualSignatoryName: string
	individualTitle: string
	individualTin: string
	nonIndividualSignatoryName: string
	nonIndividualTitle: string
	nonIndividualTin: string
	taxAgentAccreditationNo: string
	accreditationDateOfIssue: string
	accreditationDateOfExpiry: string
}

export type Bir1604CValidationErrors = Partial<
	Record<
		| "year"
		| "tin"
		| "rdoCode"
		| "zipCode"
		| "firstCreditingMonth"
		| "withholdingAgentName"
		| "registeredAddress"
		| "emailAddress",
		string
	>
>

export function moneyValue(value: string) {
	return birAmountValue(value, 2)
}

export function normalizeAmount(value: string) {
	return normalizeBirAmount(value, false)
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

export function formatMoney(value: number) {
	return value.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export function calculateMonthlyAmountRemitted(row: MonthlyRemittanceRow) {
	return addTaxAmounts(
		moneyValue(row.taxesWithheld),
		moneyValue(row.adjustment),
		moneyValue(row.penalties)
	)
}

export function calculateTotalTaxesWithheld(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce(
		(sum, row) => addTaxAmounts(sum, moneyValue(row.taxesWithheld)),
		0
	)
}

export function calculateTotalAdjustment(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce(
		(sum, row) => addTaxAmounts(sum, moneyValue(row.adjustment)),
		0
	)
}

export function calculateTotalPenalties(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce(
		(sum, row) => addTaxAmounts(sum, moneyValue(row.penalties)),
		0
	)
}

export function calculateTotalAmountRemitted(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce(
		(sum, row) => addTaxAmounts(sum, calculateMonthlyAmountRemitted(row)),
		0
	)
}

export function createBlankBir1604CForm(): Bir1604CFormData {
	const filingDate = manilaFilingDate()
	return {
		year: String(Number(filingDate.year)),
		amendedReturn: "no",
		sheetsAttached: "0",
		tin: "",
		rdoCode: "",
		withholdingAgentName: "",
		registeredAddress: "",
		zipCode: "",
		category: "private",
		topWithholdingAgent: "no",
		contactNumber: "",
		emailAddress: "",
		releasedRefunds: "no",
		refundDate: "",
		overRemittanceAmount: "",
		firstCreditingMonth: "",
		monthlyRemittances: Array.from({ length: 12 }, () => ({
			dateOfRemittance: "",
			bankAgency: "",
			referenceNumber: "",
			taxesWithheld: "",
			adjustment: "",
			penalties: "",
		})),
		individualSignatoryName: "",
		individualTitle: "",
		individualTin: "",
		nonIndividualSignatoryName: "",
		nonIndividualTitle: "",
		nonIndividualTin: "",
		taxAgentAccreditationNo: "",
		accreditationDateOfIssue: "",
		accreditationDateOfExpiry: "",
	}
}

export function validateBir1604CForm(data: Bir1604CFormData): Bir1604CValidationErrors {
	const errors: Bir1604CValidationErrors = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (data.tin && !/^(?:\d{9}|\d{12}|\d{14})$/.test(data.tin)) {
		errors.tin = "Enter a 9-digit TIN with an optional 3- or 5-digit branch code."
	}
	if (data.rdoCode && !/^\d{3}$/.test(data.rdoCode)) {
		errors.rdoCode = "Enter the three-digit RDO code."
	}
	if (data.zipCode && !/^\d{4}$/.test(data.zipCode)) {
		errors.zipCode = "Enter the four-digit ZIP code."
	}
	if (data.firstCreditingMonth && !/^(?:0[1-9]|1[0-2])$/.test(data.firstCreditingMonth)) {
		errors.firstCreditingMonth = "Enter a month from 01 to 12."
	}
	if (data.withholdingAgentName.trim().length > 40)
		errors.withholdingAgentName =
			"Withholding agent name is too long for this form box (40 characters maximum)."
	if (data.registeredAddress.trim().length > 71)
		errors.registeredAddress =
			"Registered address is too long for this form box (71 characters maximum)."
	if (data.emailAddress.trim().length > 29)
		errors.emailAddress = "Email address is too long for this form box (29 characters maximum)."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "1604-c"),
	}
}

export function yearLabel(data: Bir1604CFormData) {
	return data.year
}
