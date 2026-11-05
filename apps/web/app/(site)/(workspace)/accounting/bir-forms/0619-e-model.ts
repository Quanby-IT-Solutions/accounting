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

export function validateBir0619EForm(data: Bir0619EFormData): Bir0619EValidationErrors {
	const errors: Bir0619EValidationErrors = {}
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.monthOf)) {
		errors.monthOf = "Choose a valid month."
	}
	if (!/^\d{4}-\d{2}-\d{2}$/.test(data.dueDate)) {
		errors.dueDate = "Choose a valid due date."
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
			"Withholding agent name is too long for this form box (40 characters maximum)."
	if (data.registeredAddress.trim().length > 68)
		errors.registeredAddress =
			"Registered address is too long for this form box (68 characters maximum)."
	if (data.emailAddress.trim().length > 40)
		errors.emailAddress = "Email address is too long for this form box (40 characters maximum)."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "0619-e"),
	}
}
