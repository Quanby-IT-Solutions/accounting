import {
	addTaxAmounts,
	birAmountValue,
	manilaFilingDate,
	normalizeBirAmount,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"

export type Bir0619EFormData = {
	monthOf: string
	dueDate: string
	amendedForm: YesNo
	taxesWithheld: YesNo
	atc: string
	taxTypeCode: string
	tin: string
	rdoCode: string
	withholdingAgentName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	category: WithholdingAgentCategory
	emailAddress: string
	amountOfRemittance: string
	previouslyRemittedAmount: string
	surcharge: string
	interest: string
	compromise: string
	willfulNeglectOrFraud: boolean
	individualSignatoryName: string
	individualTitle: string
	individualTin: string
	nonIndividualSignatoryName: string
	nonIndividualTitle: string
	nonIndividualTin: string
	taxAgentAccreditationNo: string
	accreditationDateOfIssue: string
	accreditationDateOfExpiry: string
	cashBankAgency: string
	cashNumber: string
	cashDate: string
	cashAmount: string
	checkBankAgency: string
	checkNumber: string
	checkDate: string
	checkAmount: string
	taxDebitMemoBankAgency: string
	taxDebitMemoNumber: string
	taxDebitMemoDate: string
	taxDebitMemoAmount: string
	othersParticulars: string
	othersBankAgency: string
	othersNumber: string
	othersDate: string
	othersAmount: string
	machineValidationDetails: string
}

export type Bir0619EValidationErrors = Partial<Record<keyof Bir0619EFormData, string>>

export function createBlankBir0619EForm(): Bir0619EFormData {
	const filingDate = manilaFilingDate()
	return {
		monthOf: `${Number(filingDate.year)}-${String(Number(filingDate.month) - 1 + 1).padStart(2, "0")}`,
		dueDate: "",
		amendedForm: "no",
		taxesWithheld: "no",
		atc: "WME10",
		taxTypeCode: "WE",
		tin: "",
		rdoCode: "",
		withholdingAgentName: "",
		registeredAddress: "",
		zipCode: "",
		contactNumber: "",
		category: "private",
		emailAddress: "",
		amountOfRemittance: "",
		previouslyRemittedAmount: "",
		surcharge: "",
		interest: "",
		compromise: "",
		willfulNeglectOrFraud: false,
		individualSignatoryName: "",
		individualTitle: "",
		individualTin: "",
		nonIndividualSignatoryName: "",
		nonIndividualTitle: "",
		nonIndividualTin: "",
		taxAgentAccreditationNo: "",
		accreditationDateOfIssue: "",
		accreditationDateOfExpiry: "",
		cashBankAgency: "",
		cashNumber: "",
		cashDate: "",
		cashAmount: "",
		checkBankAgency: "",
		checkNumber: "",
		checkDate: "",
		checkAmount: "",
		taxDebitMemoBankAgency: "",
		taxDebitMemoNumber: "",
		taxDebitMemoDate: "",
		taxDebitMemoAmount: "",
		othersParticulars: "",
		othersBankAgency: "",
		othersNumber: "",
		othersDate: "",
		othersAmount: "",
		machineValidationDetails: "",
	}
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

export function normalizeAmount(value: string) {
	return normalizeBirAmount(value, false)
}

export function moneyValue(value: string) {
	return birAmountValue(value, 2)
}

export function calculateNetRemittance(data: Bir0619EFormData) {
	return subtractTaxAmounts(
		moneyValue(data.amountOfRemittance),
		moneyValue(data.previouslyRemittedAmount)
	)
}

export function calculateTotalPenalties(data: Bir0619EFormData) {
	return addTaxAmounts(
		moneyValue(data.surcharge),
		moneyValue(data.interest),
		moneyValue(data.compromise)
	)
}

export function calculateTotalRemittance(data: Bir0619EFormData) {
	return addTaxAmounts(calculateNetRemittance(data), calculateTotalPenalties(data))
}

export function formatMoney(value: number) {
	return value.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export function monthOfLabel(data: Bir0619EFormData) {
	const match = data.monthOf.match(/^(\d{4})-(\d{2})$/)
	return match ? `${match[2]}/${match[1]}` : data.monthOf
}

/** Splits the form's YYYY-MM month into the backend preview's year/period input. */
export function previewInputFromMonthOf(
	monthOf: string,
	willfulNeglectOrFraud = false,
	dueDate = ""
) {
	const match = monthOf.match(/^(\d{4})-(\d{2})$/)
	const year = Number(match?.[1])
	const period = match?.[2]
	if (!period || !Number.isFinite(year)) return null
	return {
		formType: "0619E" as const,
		taxableYear: year,
		taxablePeriod: period,
		willfulNeglectOrFraud,
		// Forward the entered intended filing/payment date when it is a valid date;
		// an empty/invalid value is omitted so the backend falls back to today.
		dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : undefined,
	}
}

export type Bir0619EPreviewAmounts = {
	amendedForm: YesNo
	taxesWithheld: YesNo
	amountOfRemittance: number | null
	previouslyRemittedAmount: number | null
	compromise: number | null
	surcharge: number | null
	interest: number | null
	statutoryDueDate?: string | null
}

function amountField(value: number | null) {
	return value === null ? "" : value.toFixed(2)
}

/** Copies the preview's computed amounts into the editable form fields. */
export function applyPreviewAmounts(
	data: Bir0619EFormData,
	amounts: Bir0619EPreviewAmounts
): Bir0619EFormData {
	const { amendedForm, taxesWithheld } = amounts
	const amountOfRemittance = amountField(amounts.amountOfRemittance)
	const previouslyRemittedAmount = amountField(amounts.previouslyRemittedAmount)
	const compromise = amountField(amounts.compromise)
	const surcharge = amountField(amounts.surcharge)
	const interest = amountField(amounts.interest)
	// Fill the due date from the statutory deadline only when the field is empty or
	// still holds a date that is invalid for the chosen month. A date the taxpayer
	// deliberately entered (e.g. an extension) is left alone.
	const dueDate =
		amounts.statutoryDueDate &&
		(!data.dueDate || !isBir0619EDueDateAfterPeriod(data.monthOf, data.dueDate))
			? amounts.statutoryDueDate
			: data.dueDate
	if (
		data.amendedForm === amendedForm &&
		data.taxesWithheld === taxesWithheld &&
		data.amountOfRemittance === amountOfRemittance &&
		data.previouslyRemittedAmount === previouslyRemittedAmount &&
		data.compromise === compromise &&
		data.surcharge === surcharge &&
		data.interest === interest &&
		data.dueDate === dueDate
	)
		return data
	return {
		...data,
		amendedForm,
		taxesWithheld,
		amountOfRemittance,
		previouslyRemittedAmount,
		compromise,
		surcharge,
		interest,
		dueDate,
	}
}

/**
 * A 0619-E due date is valid only after the covered month. For a January
 * period the earliest valid date is February 1, and any date inside (or before)
 * the period month keeps the form inactive.
 */
export function isBir0619EDueDateAfterPeriod(monthOf: string, dueDate: string): boolean {
	const match = monthOf.match(/^(\d{4})-(\d{2})$/)
	if (!match || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return false
	let year = Number(match[1])
	let month = Number(match[2]) + 1
	if (month === 13) {
		year += 1
		month = 1
	}
	return dueDate >= `${year}-${String(month).padStart(2, "0")}-01`
}

export function validateBir0619EForm(data: Bir0619EFormData): Bir0619EValidationErrors {
	const errors: Bir0619EValidationErrors = {}
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.monthOf)) {
		errors.monthOf = "Choose a valid month."
	}
	if (!/^\d{4}-\d{2}-\d{2}$/.test(data.dueDate)) {
		errors.dueDate = "Choose a valid due date."
	} else if (/^\d{4}-(0[1-9]|1[0-2])$/.test(data.monthOf)) {
		if (!isBir0619EDueDateAfterPeriod(data.monthOf, data.dueDate)) {
			errors.dueDate = "Due date must be after the selected month."
		}
	}
	if (data.tin && !/^(?:\d{9}|\d{12}|\d{14})$/.test(data.tin)) {
		errors.tin = "Enter a 9-digit TIN with an optional 3- or 5-digit branch code."
	}
	if (data.rdoCode && !/^\d{3}$/.test(data.rdoCode)) {
		errors.rdoCode = "Enter the three-digit RDO code."
	}
	if (data.zipCode && !/^\d{4}$/.test(data.zipCode)) {
		errors.zipCode = "Enter the four-digit ZIP code."
	}
	if (data.withholdingAgentName.trim().length > 40)
		errors.withholdingAgentName =
			"The withholding agent's name must fit the 40 characters on the printed form."
	if (data.registeredAddress.trim().length > 68)
		errors.registeredAddress =
			"The registered address must fit the 68 characters on the printed form."
	if (data.emailAddress.trim().length > 40)
		errors.emailAddress = "The email address must fit the 40 characters on the printed form."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "0619-e"),
	}
}
