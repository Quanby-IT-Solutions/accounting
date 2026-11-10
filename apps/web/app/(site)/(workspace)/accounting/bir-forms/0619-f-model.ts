import { fwtIssues, fwtTotals, type FwtBooksReview } from "@repo/contracts/bir-0619f"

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

export type Bir0619FFormData = {
	autoFillPreview?: boolean
	fwtVersion?: number
	fwtBooks?: FwtBooksReview
	fwtSourceHash?: string
	originalFormId?: number | null
	completenessConfirmed?: boolean
	filingDetailsConfirmed?: boolean
	fwtSources?: Record<string, unknown>[]
	fwtRemittances?: unknown[]
	monthOf: string
	dueDate: string
	amendedForm: YesNo
	taxesWithheld: YesNo
	taxTypeCode: string
	tin: string
	rdoCode: string
	withholdingAgentName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	category: WithholdingAgentCategory
	emailAddress: string
	wmf10Amount: string
	wmf20Amount: string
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

export type Bir0619FValidationErrors = Partial<Record<keyof Bir0619FFormData, string>>

export function createBlankBir0619FForm(): Bir0619FFormData {
	const filingDate = manilaFilingDate()
	return {
		monthOf: `${Number(filingDate.year)}-${String(Number(filingDate.month) - 1 + 1).padStart(2, "0")}`,
		dueDate: "",
		amendedForm: "no",
		taxesWithheld: "no",
		taxTypeCode: "WF",
		tin: "",
		rdoCode: "",
		withholdingAgentName: "",
		registeredAddress: "",
		zipCode: "",
		contactNumber: "",
		category: "private",
		emailAddress: "",
		wmf10Amount: "",
		wmf20Amount: "",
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

// Keep incomplete input (e.g. "1.") editable without throwing during render.
// Validation and PDF/save boundaries still inspect the original strings.
function previewTotals(data: Bir0619FFormData) {
	const keys = [
		"wmf10Amount",
		"wmf20Amount",
		"previouslyRemittedAmount",
		"surcharge",
		"interest",
		"compromise",
	] as const
	return fwtTotals(
		Object.fromEntries(keys.map(key => [key, Math.max(0, moneyValue(data[key])).toFixed(2)]))
	)
}

export function calculateNetRemittance(data: Bir0619FFormData) {
	return Number(previewTotals(data).net)
}

export function calculateAtcTotal(data: Bir0619FFormData) {
	return Number(previewTotals(data).gross)
}

export function calculateTotalPenalties(data: Bir0619FFormData) {
	return addTaxAmounts(
		moneyValue(data.surcharge),
		moneyValue(data.interest),
		moneyValue(data.compromise)
	)
}

export function calculateTotalRemittance(data: Bir0619FFormData) {
	return Number(previewTotals(data).total)
}

export function formatMoney(value: number) {
	return value.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export function monthOfLabel(data: Bir0619FFormData) {
	const match = data.monthOf.match(/^(\d{4})-(\d{2})$/)
	return match ? `${match[2]}/${match[1]}` : data.monthOf
}

export function validateBir0619FForm(data: Bir0619FFormData): Bir0619FValidationErrors {
	const errors: Bir0619FValidationErrors = {}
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
			"The withholding agent's name must fit the 40 characters on the printed form."
	if (data.registeredAddress.trim().length > 68)
		errors.registeredAddress =
			"The registered address must fit the 68 characters on the printed form."
	if (data.emailAddress.trim().length > 40)
		errors.emailAddress = "The email address must fit the 40 characters on the printed form."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "0619-f"),
		...fwtIssues(data),
	}
}
