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

// The 3rd month of a quarter has no monthly 0619-E return, so it is calculated
// with the quarterly form and stored here for the annual 1604-E.
export type Bir1601EQThirdMonth = {
	period: string
	totalIncome: string
	totalTaxWithheld: string
	rows: WithholdingRow[]
}

export type Bir1601EQFormData = {
	year: string
	quarter: Quarter
	dueDate: string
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
	thirdMonth: Bir1601EQThirdMonth
	firstMonthRemittance: string
	secondMonthRemittance: string
	previouslyFiledRemittance: string
	previousQuarterOverRemittance: string
	otherPayments: string
	surcharge: string
	interest: string
	compromise: string
	willfulNeglectOrFraud: boolean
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
		| "dueDate"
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
		dueDate: "",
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
		thirdMonth: {
			period: "",
			totalIncome: "",
			totalTaxWithheld: "",
			rows: Array.from({ length: 6 }, () => ({
				atc: "",
				taxBase: "",
				taxRate: "",
				taxWithheld: "",
			})),
		},
		firstMonthRemittance: "",
		secondMonthRemittance: "",
		previouslyFiledRemittance: "",
		previousQuarterOverRemittance: "",
		otherPayments: "",
		surcharge: "",
		interest: "",
		compromise: "",
		willfulNeglectOrFraud: false,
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
	if (data.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(data.dueDate)) {
		errors.dueDate = "Choose a valid due date."
	} else if (data.dueDate && /^[1-4]$/.test(data.quarter) && /^\d{4}$/.test(data.year)) {
		const q = Number(data.quarter)
		let y = Number(data.year)
		let m = q * 3 // quarter end month (1-indexed); next month = m+1
		if (m === 12) {
			y += 1
			m = 1
		} else {
			m += 1
		}
		const minDate = `${y}-${String(m).padStart(2, "0")}-01`
		if (data.dueDate < minDate) {
		errors.dueDate = "Due date cannot be before the quarter's filing window."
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
	if (data.registeredAddress.trim().length > 71)
		errors.registeredAddress =
			"The registered address must fit the 71 characters on the printed form."
	if (data.emailAddress.trim().length > 34)
		errors.emailAddress = "The email address must fit the 34 characters on the printed form."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "1601-eq"),
	}
}

export function quarterLabel(data: Bir1601EQFormData) {
	return `Q${data.quarter} ${data.year}`
}

/** Splits the form's year/quarter into the backend preview's input. */
export function previewInputFromQuarter(
	year: string,
	quarter: string,
	willfulNeglectOrFraud = false,
	dueDate = ""
) {
	if (!/^\d{4}$/.test(year)) return null
	if (!/^[1-4]$/.test(quarter)) return null
	return {
		formType: "1601EQ" as const,
		taxableYear: Number(year),
		taxablePeriod: `Q${quarter}`,
		willfulNeglectOrFraud,
		dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : undefined,
	}
}

/** Copies the preview's computed amounts into the editable form fields. */
export function applyPreviewAmounts1601EQ(
	data: Bir1601EQFormData,
	amounts: {
		firstMonthRemittance: number | null
		secondMonthRemittance: number | null
		previouslyFiledRemittance: number | null
		compromise: number | null
		surcharge: number | null
		interest: number | null
		statutoryDueDate?: string | null
		details: { atc: string; taxRate: number; incomeAmount: number; taxWithheld: number }[]
		thirdMonth: {
			period: string
			totalIncome: number
			totalTaxWithheld: number
			details: { atc: string; taxRate: number; incomeAmount: number; taxWithheld: number }[]
		}
		taxesWithheld: boolean
	}
): Bir1601EQFormData {
	const firstMonthRemittance =
		amounts.firstMonthRemittance === null ? "" : amounts.firstMonthRemittance.toFixed(2)
	const secondMonthRemittance =
		amounts.secondMonthRemittance === null ? "" : amounts.secondMonthRemittance.toFixed(2)
	const previouslyFiledRemittance =
		amounts.previouslyFiledRemittance === null
			? ""
			: amounts.previouslyFiledRemittance.toFixed(2)
	const compromise = amounts.compromise === null ? "" : amounts.compromise.toFixed(2)
	const surcharge = amounts.surcharge === null ? "" : amounts.surcharge.toFixed(2)
	const interest = amounts.interest === null ? "" : amounts.interest.toFixed(2)

	// Build withholding rows from the preview's per-ATC details, padded to 6 rows.
	const toRows = (
		details: { atc: string; taxRate: number; incomeAmount: number; taxWithheld: number }[]
	) =>
		Array.from({ length: Math.max(6, details.length) }, (_, i) => {
			const d = details[i]
			if (!d) return { atc: "", taxBase: "", taxRate: "", taxWithheld: "" }
			return {
				atc: d.atc,
				taxBase: d.incomeAmount.toFixed(2),
				// Backend ATC rates are decimals (e.g. 0.10); the form stores the
				// rate as a percentage (e.g. 10) so validation/PDF stay consistent.
				taxRate: String(Number((d.taxRate * 100).toFixed(4))),
				taxWithheld: d.taxWithheld.toFixed(2),
			}
		})
	const rows = toRows(amounts.details)
	const thirdMonth = {
		period: amounts.thirdMonth.period,
		totalIncome: amounts.thirdMonth.totalIncome.toFixed(2),
		totalTaxWithheld: amounts.thirdMonth.totalTaxWithheld.toFixed(2),
		rows: toRows(amounts.thirdMonth.details),
	}

	if (
		data.firstMonthRemittance === firstMonthRemittance &&
		data.secondMonthRemittance === secondMonthRemittance &&
		data.previouslyFiledRemittance === previouslyFiledRemittance &&
		data.compromise === compromise &&
		data.surcharge === surcharge &&
		data.interest === interest &&
		data.thirdMonth?.period === thirdMonth.period &&
		data.thirdMonth?.totalIncome === thirdMonth.totalIncome &&
		data.thirdMonth?.totalTaxWithheld === thirdMonth.totalTaxWithheld &&
		JSON.stringify(data.withholdingRows) === JSON.stringify(rows) &&
		JSON.stringify(data.thirdMonth?.rows) === JSON.stringify(thirdMonth.rows) &&
		data.taxesWithheld === (amounts.taxesWithheld ? "yes" : "no") &&
		data.dueDate === (amounts.statutoryDueDate ?? data.dueDate)
	)
		return data

	return {
		...data,
		firstMonthRemittance,
		secondMonthRemittance,
		previouslyFiledRemittance,
		compromise,
		surcharge,
		interest,
		dueDate: amounts.statutoryDueDate ?? data.dueDate,
		withholdingRows: rows,
		thirdMonth,
		taxesWithheld: amounts.taxesWithheld ? "yes" : "no",
	}
}
