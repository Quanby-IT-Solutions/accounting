import type { FwtBooksReview } from "@repo/contracts/bir-0619f"
import type { AfIncome, AfPayment, AfReview } from "@repo/contracts/bir-1604f"

import {
	addTaxAmounts,
	birAmountValue,
	birRateValue,
	manilaFilingDate,
	multiplyTaxAmounts,
	normalizeBirAmount,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"

export const QUARTER_NAMES = ["1st", "2nd", "3rd", "4th"] as const

export type QuarterlyRemittanceRow = {
	dateOfRemittance: string
	referenceNumber: string
	taxesWithheld: string
	penalties: string
}

export type FinalWithholdingPayee = {
	actualTaxWithheld?: string
	sequenceNumber: string
	tin: string
	name: string
	address: string
	status: string
	atc: string
	natureOfIncome: string
	amountOfIncomePayment: string
	taxRate: string
}

export type FringeBenefitEmployee = {
	actualTaxWithheld?: string
	sequenceNumber: string
	tin: string
	name: string
	atc: string
	natureOfFringeBenefit: string
	amountOfFringeBenefit: string
	grossedUpMonetaryValue: string
	taxRate: string
}

export type ExemptIncomePayee = {
	sequenceNumber: string
	tin: string
	name: string
	address: string
	status: string
	atc: string
	natureOfIncome: string
	amountOfIncomePayment: string
}

export type Bir1604FFormData = {
	autoFillPreview?: boolean
	afBooks?: FwtBooksReview
	afVersion?: 1
	afReview?: AfReview
	afIncome?: AfIncome[]
	afPayments?: AfPayment[]
	afSourceHash?: string
	afReconciliation?: {
		stream: string
		quarter: number
		status: string
		tax: string
		basic: string
		difference: string
		explanation: string
	}[]
	originalFormId?: number | null
	agentKind?: "individual" | "entity"
	agentLastName?: string
	filingDetailsConfirmed?: boolean
	alphalistValidationEvidence?: string
	filingAcknowledgement?: string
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
	hasTaxRelief: YesNo
	taxReliefDetails: string
	schedule1: QuarterlyRemittanceRow[]
	schedule2: QuarterlyRemittanceRow[]
	schedule3: QuarterlyRemittanceRow[]
	individualSignatoryName: string
	individualTitle: string
	individualTin: string
	nonIndividualSignatoryName: string
	nonIndividualTitle: string
	nonIndividualTin: string
	taxAgentAccreditationNo: string
	accreditationDateOfIssue: string
	accreditationDateOfExpiry: string
	schedule4: FinalWithholdingPayee[]
	schedule5: FringeBenefitEmployee[]
	schedule6: ExemptIncomePayee[]
}

export type Bir1604FValidationErrors = Partial<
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

export function calculateQuarterAmountRemitted(row: QuarterlyRemittanceRow) {
	return addTaxAmounts(moneyValue(row.taxesWithheld), moneyValue(row.penalties))
}

export function calculateRemittanceTaxes(rows: QuarterlyRemittanceRow[]) {
	return rows.reduce((sum, row) => addTaxAmounts(sum, moneyValue(row.taxesWithheld)), 0)
}

export function calculateRemittancePenalties(rows: QuarterlyRemittanceRow[]) {
	return rows.reduce((sum, row) => addTaxAmounts(sum, moneyValue(row.penalties)), 0)
}

export function calculateRemittanceTotal(rows: QuarterlyRemittanceRow[]) {
	return rows.reduce((sum, row) => addTaxAmounts(sum, calculateQuarterAmountRemitted(row)), 0)
}

export function calculateFinalTaxWithheld(row: FinalWithholdingPayee) {
	if (row.actualTaxWithheld !== undefined) return moneyValue(row.actualTaxWithheld)
	return multiplyTaxAmounts(
		moneyValue(row.amountOfIncomePayment),
		birRateValue(row.taxRate) / 100,
		2
	)
}

export function calculateFringeTaxWithheld(row: FringeBenefitEmployee) {
	if (row.actualTaxWithheld !== undefined) return moneyValue(row.actualTaxWithheld)
	return multiplyTaxAmounts(
		moneyValue(row.grossedUpMonetaryValue),
		birRateValue(row.taxRate) / 100,
		2
	)
}

export function calculateSchedule4Total(data: Bir1604FFormData) {
	return data.schedule4.reduce((sum, row) => addTaxAmounts(sum, calculateFinalTaxWithheld(row)), 0)
}

export function calculateSchedule5Total(data: Bir1604FFormData) {
	return data.schedule5.reduce((sum, row) => addTaxAmounts(sum, calculateFringeTaxWithheld(row)), 0)
}

export function calculateSchedule6Total(data: Bir1604FFormData) {
	return data.schedule6.reduce(
		(sum, row) => addTaxAmounts(sum, moneyValue(row.amountOfIncomePayment)),
		0
	)
}

export function calculateGrandRemittanceTotal(data: Bir1604FFormData) {
	return addTaxAmounts(
		calculateRemittanceTotal(data.schedule1),
		calculateRemittanceTotal(data.schedule2),
		calculateRemittanceTotal(data.schedule3)
	)
}

export function createBlankBir1604FForm(): Bir1604FFormData {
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
		hasTaxRelief: "no",
		taxReliefDetails: "",
		schedule1: Array.from({ length: 4 }, () => ({
			dateOfRemittance: "",
			referenceNumber: "",
			taxesWithheld: "",
			penalties: "",
		})),
		schedule2: Array.from({ length: 4 }, () => ({
			dateOfRemittance: "",
			referenceNumber: "",
			taxesWithheld: "",
			penalties: "",
		})),
		schedule3: Array.from({ length: 4 }, () => ({
			dateOfRemittance: "",
			referenceNumber: "",
			taxesWithheld: "",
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
		schedule4: Array.from({ length: 3 }, () => ({
			sequenceNumber: "",
			tin: "",
			name: "",
			address: "",
			status: "",
			atc: "",
			natureOfIncome: "",
			amountOfIncomePayment: "",
			taxRate: "",
		})),
		schedule5: Array.from({ length: 3 }, () => ({
			sequenceNumber: "",
			tin: "",
			name: "",
			atc: "",
			natureOfFringeBenefit: "",
			amountOfFringeBenefit: "",
			grossedUpMonetaryValue: "",
			taxRate: "",
		})),
		schedule6: Array.from({ length: 3 }, () => ({
			sequenceNumber: "",
			tin: "",
			name: "",
			address: "",
			status: "",
			atc: "",
			natureOfIncome: "",
			amountOfIncomePayment: "",
		})),
	}
}

export function validateBir1604FForm(data: Bir1604FFormData): Bir1604FValidationErrors {
	const errors: Bir1604FValidationErrors = {}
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
	if (data.emailAddress.trim().length > 29)
		errors.emailAddress = "The email address must fit the 29 characters on the printed form."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "1604-f"),
	}
}

export function yearLabel(data: Bir1604FFormData) {
	return data.year
}
