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

export type RemittanceRow = {
	dateOfRemittance: string
	bankAgency: string
	referenceNumber: string
	taxesWithheld: string
	penalties: string
}

export type ExpandedWithholdingPayee = {
	sequenceNumber: string
	tin: string
	name: string
	atc: string
	amountOfIncomePayment: string
	taxRate: string
}

export type ExemptWithholdingPayee = {
	sequenceNumber: string
	tin: string
	name: string
	atc: string
	natureOfIncome: string
	amountOfIncomePayment: string
}

export type Bir1604EFormData = {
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
	schedule1: RemittanceRow[]
	schedule2: RemittanceRow[]
	individualSignatoryName: string
	individualTitle: string
	individualTin: string
	nonIndividualSignatoryName: string
	nonIndividualTitle: string
	nonIndividualTin: string
	taxAgentAccreditationNo: string
	accreditationDateOfIssue: string
	accreditationDateOfExpiry: string
	schedule3: ExpandedWithholdingPayee[]
	schedule4: ExemptWithholdingPayee[]
}

export type Bir1604EValidationErrors = Partial<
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

export function calculateRowAmountRemitted(row: RemittanceRow) {
	return addTaxAmounts(moneyValue(row.taxesWithheld), moneyValue(row.penalties))
}

export function calculateRemittanceTaxes(rows: RemittanceRow[]) {
	return rows.reduce((sum, row) => addTaxAmounts(sum, moneyValue(row.taxesWithheld)), 0)
}

export function calculateRemittancePenalties(rows: RemittanceRow[]) {
	return rows.reduce((sum, row) => addTaxAmounts(sum, moneyValue(row.penalties)), 0)
}

export function calculateRemittanceTotal(rows: RemittanceRow[]) {
	return rows.reduce((sum, row) => addTaxAmounts(sum, calculateRowAmountRemitted(row)), 0)
}

export function calculateExpandedTaxWithheld(row: ExpandedWithholdingPayee) {
	return multiplyTaxAmounts(
		moneyValue(row.amountOfIncomePayment),
		birRateValue(row.taxRate) / 100,
		2
	)
}

export function calculateSchedule3Total(data: Bir1604EFormData) {
	return data.schedule3.reduce(
		(sum, row) => addTaxAmounts(sum, calculateExpandedTaxWithheld(row)),
		0
	)
}

export function calculateSchedule4Total(data: Bir1604EFormData) {
	return data.schedule4.reduce(
		(sum, row) => addTaxAmounts(sum, moneyValue(row.amountOfIncomePayment)),
		0
	)
}

export function calculateGrandRemittanceTotal(data: Bir1604EFormData) {
	return addTaxAmounts(
		calculateRemittanceTotal(data.schedule1),
		calculateRemittanceTotal(data.schedule2)
	)
}

export function createBlankBir1604EForm(): Bir1604EFormData {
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
		schedule1: Array.from({ length: 4 }, () => ({
			dateOfRemittance: "",
			bankAgency: "",
			referenceNumber: "",
			taxesWithheld: "",
			penalties: "",
		})),
		schedule2: Array.from({ length: 12 }, () => ({
			dateOfRemittance: "",
			bankAgency: "",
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
		schedule3: Array.from({ length: 3 }, () => ({
			sequenceNumber: "",
			tin: "",
			name: "",
			atc: "",
			amountOfIncomePayment: "",
			taxRate: "",
		})),
		schedule4: Array.from({ length: 4 }, () => ({
			sequenceNumber: "",
			tin: "",
			name: "",
			atc: "",
			natureOfIncome: "",
			amountOfIncomePayment: "",
		})),
	}
}

export function validateBir1604EForm(data: Bir1604EFormData): Bir1604EValidationErrors {
	const errors: Bir1604EValidationErrors = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.tin))
		errors.tin = "Enter a 9-digit TIN with an optional 3- or 5-digit branch code."
	if (!/^\d{3}$/.test(data.rdoCode)) errors.rdoCode = "Enter a three-digit RDO code."
	if (!/^\d{4}$/.test(data.zipCode)) errors.zipCode = "Enter a four-digit ZIP code."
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
		...validateBirRelationships(data, "1604-e"),
	}
}

export function yearLabel(data: Bir1604EFormData) {
	return data.year
}

/** Quarterly 1601-EQ data returned by the annual preview, consumed by Schedule 1. */
export type QuarterlyRemittance1604E = {
	quarter: number
	hasRecord: boolean
	firstMonthRemittance: number
	secondMonthRemittance: number
	previouslyFiledRemittance: number
	previousQuarterOverRemittance: number
	otherPayments: number
	totalRemittances: number
	penalties: number
	thirdMonth: {
		totalInvoices: number
		totalIncome: number
		totalTaxWithheld: number
	} | null
}

/**
 * Fills Schedule 1 (remittance per 1601-EQ) from the annual preview's saved
 * quarterly data. Only quarters with a saved 1601-EQ are touched; missing
 * quarters stay manual.
 */
export function applyPreviewRemittances1604E(
	data: Bir1604EFormData,
	quarters: QuarterlyRemittance1604E[]
): Bir1604EFormData {
	if (!quarters.length) return data
	let changed = false
	const schedule1 = data.schedule1.map((row, index) => {
		const quarter = quarters[index]
		if (!quarter?.hasRecord) return row
		const taxesWithheld = quarter.totalRemittances.toFixed(2)
		const penalties = quarter.penalties.toFixed(2)
		if (row.taxesWithheld === taxesWithheld && row.penalties === penalties) return row
		changed = true
		return { ...row, taxesWithheld, penalties }
	})
	return changed ? { ...data, schedule1 } : data
}
