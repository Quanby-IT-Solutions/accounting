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
export type Quarter = "1" | "2" | "3" | "4"
export type WithholdingAgentCategory = "private" | "government"
export type OverRemittanceDisposition = "refund" | "tax-credit" | "carryover"

export type WithholdingRow = {
	atc: string
	taxBase: string
	taxRate: string
	taxWithheld: string
}

export type Bir1601EQFormData = {
	year: string
	quarter: Quarter
	amendedReturn: YesNo
	taxesWithheld: YesNo
	sheetsAttached: string
	tin: string
	rdoCode: string
	withholdingAgentName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	category: WithholdingAgentCategory
	emailAddress: string
	withholdingRows: WithholdingRow[]
	firstMonthRemittance: string
	secondMonthRemittance: string
	previouslyFiledRemittance: string
	previousQuarterOverRemittance: string
	otherPayments: string
	surcharge: string
	interest: string
	compromise: string
	overRemittanceDisposition: OverRemittanceDisposition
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

export type Bir1601EQValidationErrors = Partial<
	Record<
		| "year"
		| "tin"
		| "rdoCode"
		| "zipCode"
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

export function calculateTotalTaxesWithheld(data: Bir1601EQFormData) {
	return data.withholdingRows.reduce(
		(sum, row) => addTaxAmounts(sum, moneyValue(row.taxWithheld)),
		0
	)
}

export function calculateTotalRemittances(data: Bir1601EQFormData) {
	return addTaxAmounts(
		moneyValue(data.firstMonthRemittance),
		moneyValue(data.secondMonthRemittance),
		moneyValue(data.previouslyFiledRemittance),
		moneyValue(data.previousQuarterOverRemittance),
		moneyValue(data.otherPayments)
	)
}

export function calculateTaxDue(data: Bir1601EQFormData) {
	return subtractTaxAmounts(calculateTotalTaxesWithheld(data), calculateTotalRemittances(data))
}

export function calculateTotalPenalties(data: Bir1601EQFormData) {
	return addTaxAmounts(
		moneyValue(data.surcharge),
		moneyValue(data.interest),
		moneyValue(data.compromise)
	)
}

export function calculateTotalAmountDue(data: Bir1601EQFormData) {
	return addTaxAmounts(calculateTaxDue(data), calculateTotalPenalties(data))
}

export function createBlankBir1601EQForm(): Bir1601EQFormData {
	const filingDate = manilaFilingDate()
	return {
		year: String(Number(filingDate.year)),
		quarter: String(
			Math.floor((Number(filingDate.month) - 1) / 3) + 1
		) as Bir1601EQFormData["quarter"],
		amendedReturn: "no",
		taxesWithheld: "no",
		sheetsAttached: "0",
		tin: "",
		rdoCode: "",
		withholdingAgentName: "",
		registeredAddress: "",
		zipCode: "",
		contactNumber: "",
		category: "private",
		emailAddress: "",
		withholdingRows: Array.from({ length: 6 }, () => ({
			atc: "",
			taxBase: "",
			taxRate: "",
			taxWithheld: "",
		})),
		firstMonthRemittance: "",
		secondMonthRemittance: "",
		previouslyFiledRemittance: "",
		previousQuarterOverRemittance: "",
		otherPayments: "",
		surcharge: "",
		interest: "",
		compromise: "",
		overRemittanceDisposition: "carryover",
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

export function validateBir1601EQForm(data: Bir1601EQFormData): Bir1601EQValidationErrors {
	const errors: Bir1601EQValidationErrors = {}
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
	if (data.withholdingAgentName.trim().length > 40)
		errors.withholdingAgentName =
			"Withholding agent name is too long for this form box (40 characters maximum)."
	if (data.registeredAddress.trim().length > 71)
		errors.registeredAddress =
			"Registered address is too long for this form box (71 characters maximum)."
	if (data.emailAddress.trim().length > 34)
		errors.emailAddress = "Email address is too long for this form box (34 characters maximum)."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "1601-eq"),
	}
}

export function quarterLabel(data: Bir1601EQFormData) {
	return `Q${data.quarter} ${data.year}`
}
