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

export type AdjustmentScheduleRow = {
	previousMonth: string
	datePaid: string
	bankCodeAgency: string
	number: string
	taxPaid: string
	shouldBeTaxDue: string
}

export type Bir1601CFormData = {
	month: string
	taxTypeCode: string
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
	totalCompensation: string
	statutoryMinimumWage: string
	holidayAndHazardPay: string
	thirteenthMonthPay: string
	deMinimisBenefits: string
	mandatoryContributions: string
	otherNonTaxableSpecification: string
	otherNonTaxableAmount: string
	taxableNotSubjectToWithholding: string
	totalTaxesWithheld: string
	previouslyFiledRemittance: string
	otherRemittanceSpecification: string
	otherRemittanceAmount: string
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
	adjustmentRows: AdjustmentScheduleRow[]
}

export type Bir1601CValidationErrors = Partial<
	Record<
		| "month"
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

export function calculateTotalNonTaxable(data: Bir1601CFormData) {
	return addTaxAmounts(
		moneyValue(data.statutoryMinimumWage),
		moneyValue(data.holidayAndHazardPay),
		moneyValue(data.thirteenthMonthPay),
		moneyValue(data.deMinimisBenefits),
		moneyValue(data.mandatoryContributions),
		moneyValue(data.otherNonTaxableAmount)
	)
}

export function calculateTotalTaxable(data: Bir1601CFormData) {
	return subtractTaxAmounts(moneyValue(data.totalCompensation), calculateTotalNonTaxable(data))
}

export function calculateNetTaxable(data: Bir1601CFormData) {
	return subtractTaxAmounts(
		calculateTotalTaxable(data),
		moneyValue(data.taxableNotSubjectToWithholding)
	)
}

export function calculateScheduleRowAdjustment(row: AdjustmentScheduleRow) {
	return subtractTaxAmounts(moneyValue(row.shouldBeTaxDue), moneyValue(row.taxPaid))
}

export function calculateTotalAdjustment(data: Bir1601CFormData) {
	return data.adjustmentRows.reduce(
		(sum, row) => addTaxAmounts(sum, calculateScheduleRowAdjustment(row)),
		0
	)
}

export function calculateTaxesForRemittance(data: Bir1601CFormData) {
	return addTaxAmounts(moneyValue(data.totalTaxesWithheld), calculateTotalAdjustment(data))
}

export function calculateTotalRemittances(data: Bir1601CFormData) {
	return addTaxAmounts(
		moneyValue(data.previouslyFiledRemittance),
		moneyValue(data.otherRemittanceAmount)
	)
}

export function calculateTaxDue(data: Bir1601CFormData) {
	return subtractTaxAmounts(calculateTaxesForRemittance(data), calculateTotalRemittances(data))
}

export function calculateTotalPenalties(data: Bir1601CFormData) {
	return addTaxAmounts(
		moneyValue(data.surcharge),
		moneyValue(data.interest),
		moneyValue(data.compromise)
	)
}

export function calculateTotalAmountDue(data: Bir1601CFormData) {
	return addTaxAmounts(calculateTaxDue(data), calculateTotalPenalties(data))
}

export function createBlankBir1601CForm(): Bir1601CFormData {
	const filingDate = manilaFilingDate()
	return {
		month: `${Number(filingDate.year)}-${String(Number(filingDate.month) - 1 + 1).padStart(2, "0")}`,
		taxTypeCode: "WW010",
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
		totalCompensation: "",
		statutoryMinimumWage: "",
		holidayAndHazardPay: "",
		thirteenthMonthPay: "",
		deMinimisBenefits: "",
		mandatoryContributions: "",
		otherNonTaxableSpecification: "",
		otherNonTaxableAmount: "",
		taxableNotSubjectToWithholding: "",
		totalTaxesWithheld: "",
		previouslyFiledRemittance: "",
		otherRemittanceSpecification: "",
		otherRemittanceAmount: "",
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
		adjustmentRows: Array.from({ length: 3 }, () => ({
			previousMonth: "",
			datePaid: "",
			bankCodeAgency: "",
			number: "",
			taxPaid: "",
			shouldBeTaxDue: "",
		})),
	}
}

export function validateBir1601CForm(data: Bir1601CFormData): Bir1601CValidationErrors {
	const errors: Bir1601CValidationErrors = {}
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month)) errors.month = "Select a valid month."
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
		...validateBirRelationships(data, "1601-c"),
	}
}

export function monthLabel(data: Bir1601CFormData) {
	const match = data.month.match(/^(\d{4})-(\d{2})$/)
	return match ? `${match[2]}/${match[1]}` : data.month
}
