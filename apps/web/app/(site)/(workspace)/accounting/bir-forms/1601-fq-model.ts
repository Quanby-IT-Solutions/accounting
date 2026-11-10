import type { FwtBooksReview } from "@repo/contracts/bir-0619f"

import {
	addTaxAmounts,
	birAmountValue,
	birRateValue,
	manilaFilingDate,
	normalizeBirAmount,
	percentageTax,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"
export type Quarter = "1" | "2" | "3" | "4"

export type RegularTaxRow = {
	atc: string
	taxBase: string
	taxRate: string
	taxWithheld: string
}

export type TreatyScheduleRow = {
	treatyCodeCountry: string
	atc: string
	natureOfIncome: string
	incomePayment: string
	taxRate: string
}

export type Bir1601FQFormData = {
	autoFillPreview?: boolean
	fqBooks?: FwtBooksReview[]
	fqVersion?: number
	fqSourceHash?: string
	fqSources?: Record<string, unknown>[]
	fqExcluded?: Record<string, unknown>[]
	fqRemittances?: Record<string, unknown>[]
	originalFormId?: number | null
	completenessConfirmed?: boolean
	filingDetailsConfirmed?: boolean
	pageTwoLastName?: string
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
	taxTreatyPayees: YesNo
	taxReliefSpecification: string
	regularTaxRows: RegularTaxRow[]
	firstMonthRemittance: string
	secondMonthRemittance: string
	previouslyFiledRemittance: string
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
	treatyScheduleRows: TreatyScheduleRow[]
}

export type Bir1601FQValidationErrors = Partial<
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

export function calculateRegularTaxes(data: Bir1601FQFormData) {
	return data.regularTaxRows.reduce(
		(sum, row) => addTaxAmounts(sum, moneyValue(row.taxWithheld)),
		0
	)
}

export function calculateTreatyRowTax(row: TreatyScheduleRow) {
	return percentageTax(moneyValue(row.incomePayment), birRateValue(row.taxRate))
}

export function calculateTreatyTaxes(data: Bir1601FQFormData) {
	return data.treatyScheduleRows.reduce(
		(sum, row) => addTaxAmounts(sum, calculateTreatyRowTax(row)),
		0
	)
}

export function calculateTotalTaxes(data: Bir1601FQFormData) {
	return addTaxAmounts(calculateRegularTaxes(data), calculateTreatyTaxes(data))
}

export function calculateTotalRemittances(data: Bir1601FQFormData) {
	return addTaxAmounts(
		moneyValue(data.firstMonthRemittance),
		moneyValue(data.secondMonthRemittance),
		moneyValue(data.previouslyFiledRemittance)
	)
}

export function calculateTaxDue(data: Bir1601FQFormData) {
	return subtractTaxAmounts(calculateTotalTaxes(data), calculateTotalRemittances(data))
}

export function calculateTotalPenalties(data: Bir1601FQFormData) {
	return addTaxAmounts(
		moneyValue(data.surcharge),
		moneyValue(data.interest),
		moneyValue(data.compromise)
	)
}

export function calculateTotalAmountDue(data: Bir1601FQFormData) {
	return addTaxAmounts(calculateTaxDue(data), calculateTotalPenalties(data))
}

export function createBlankBir1601FQForm(): Bir1601FQFormData {
	const filingDate = manilaFilingDate()
	return {
		year: String(Number(filingDate.year)),
		quarter: String(
			Math.floor((Number(filingDate.month) - 1) / 3) + 1
		) as Bir1601FQFormData["quarter"],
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
		taxTreatyPayees: "no",
		taxReliefSpecification: "",
		regularTaxRows: Array.from({ length: 6 }, () => ({
			atc: "",
			taxBase: "",
			taxRate: "",
			taxWithheld: "",
		})),
		firstMonthRemittance: "",
		secondMonthRemittance: "",
		previouslyFiledRemittance: "",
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
		treatyScheduleRows: Array.from({ length: 5 }, () => ({
			treatyCodeCountry: "",
			atc: "",
			natureOfIncome: "",
			incomePayment: "",
			taxRate: "",
		})),
	}
}

export function validateBir1601FQForm(data: Bir1601FQFormData): Bir1601FQValidationErrors {
	const errors: Bir1601FQValidationErrors = {}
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
			"The withholding agent's name must fit the 40 characters on the printed form."
	if (data.registeredAddress.trim().length > 71)
		errors.registeredAddress =
			"The registered address must fit the 71 characters on the printed form."
	if (data.emailAddress.trim().length > 34)
		errors.emailAddress = "The email address must fit the 34 characters on the printed form."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "1601-fq"),
	}
}

export function quarterLabel(data: Bir1601FQFormData) {
	return `Q${data.quarter} ${data.year}`
}
