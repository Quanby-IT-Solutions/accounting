export type Quarter = "" | "1st" | "2nd" | "3rd" | "4th"
export type TaxpayerClassification = "individual" | "non-individual"

export type Bir0605FormData = {
	dln: string
	psic: string
	psoc: string
	calendar: boolean
	fiscal: boolean
	yearEndedMonth: string
	yearEndedYear: string
	quarter: Quarter
	dueDate: string
	sheetsAttached: string
	atc: string
	returnPeriod: string
	taxTypeCode: string
	bcsNo: string
	tin: string
	rdoCode: string
	classification: TaxpayerClassification
	lineOfBusiness: string
	taxpayerName: string
	telephone: string
	registeredAddress: string
	zipCode: string
	voluntarySelfAssessment: boolean
	voluntaryPenalties: boolean
	voluntaryTaxDeposit: boolean
	voluntaryIncomeTaxSecondInstallment: boolean
	voluntaryOthers: boolean
	voluntaryOthersSpecify: string
	auditPreliminaryFinalAssessment: boolean
	auditAccountsReceivable: boolean
	installment: boolean
	installmentNo: string
	partialPayment: boolean
	fullPayment: boolean
	basicTax: string
	surcharge: string
	interest: string
	compromise: string
	signatoryName: string
	signatoryTitle: string
	headOfficeName: string
	cashAmount: string
	checkBank: string
	checkNumber: string
	checkDate: string
	checkAmount: string
	taxDebitMemoNumber: string
	taxDebitMemoDate: string
	taxDebitMemoAmount: string
	othersBankAgency: string
	othersNumber: string
	othersDate: string
	othersAmount: string
	machineValidationDetails: string
}

export type Bir0605ValidationErrors = Partial<Record<keyof Bir0605FormData, string>>

export const MONTH_OPTIONS = [
	["01", "January"],
	["02", "February"],
	["03", "March"],
	["04", "April"],
	["05", "May"],
	["06", "June"],
	["07", "July"],
	["08", "August"],
	["09", "September"],
	["10", "October"],
	["11", "November"],
	["12", "December"],
] as const

export function createBlankBir0605Form(): Bir0605FormData {
	return {
		dln: "",
		psic: "",
		psoc: "",
		calendar: true,
		fiscal: false,
		yearEndedMonth: "01",
		yearEndedYear: "2026",
		quarter: "",
		dueDate: "",
		sheetsAttached: "",
		atc: "",
		returnPeriod: "",
		taxTypeCode: "",
		bcsNo: "",
		tin: "",
		rdoCode: "",
		classification: "individual",
		lineOfBusiness: "",
		taxpayerName: "",
		telephone: "",
		registeredAddress: "",
		zipCode: "",
		voluntarySelfAssessment: true,
		voluntaryPenalties: false,
		voluntaryTaxDeposit: false,
		voluntaryIncomeTaxSecondInstallment: false,
		voluntaryOthers: false,
		voluntaryOthersSpecify: "",
		auditPreliminaryFinalAssessment: false,
		auditAccountsReceivable: false,
		installment: false,
		installmentNo: "",
		partialPayment: false,
		fullPayment: true,
		basicTax: "",
		surcharge: "",
		interest: "",
		compromise: "",
		signatoryName: "",
		signatoryTitle: "",
		headOfficeName: "",
		cashAmount: "",
		checkBank: "",
		checkNumber: "",
		checkDate: "",
		checkAmount: "",
		taxDebitMemoNumber: "",
		taxDebitMemoDate: "",
		taxDebitMemoAmount: "",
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
	const normalized = value.replace(/[^\d.]/g, "")
	const [integer = "", ...decimalParts] = normalized.split(".")
	const decimal = decimalParts.join("").slice(0, 2)
	return decimalParts.length ? `${integer}.${decimal}` : integer
}

export function moneyValue(value: string) {
	const amount = Number(value.replaceAll(",", ""))
	return Number.isFinite(amount) && amount >= 0 ? amount : 0
}

export function calculateTotalPenalties(data: Bir0605FormData) {
	return moneyValue(data.surcharge) + moneyValue(data.interest) + moneyValue(data.compromise)
}

export function calculateTotalAmount(data: Bir0605FormData) {
	return moneyValue(data.basicTax) + calculateTotalPenalties(data)
}

export function formatMoney(value: number) {
	return value.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

export function yearEndedLabel(data: Bir0605FormData) {
	return data.yearEndedMonth && data.yearEndedYear
		? `${data.yearEndedMonth}/${data.yearEndedYear}`
		: data.yearEndedYear
}

export function validateBir0605Form(data: Bir0605FormData): Bir0605ValidationErrors {
	const errors: Bir0605ValidationErrors = {}
	const hasMonth = data.yearEndedMonth.length > 0
	const hasYear = data.yearEndedYear.length > 0

	if (hasMonth !== hasYear) {
		errors.yearEndedMonth = "Enter both the month and year."
		errors.yearEndedYear = "Enter both the month and year."
	}
	if (hasMonth && !/^(0[1-9]|1[0-2])$/.test(data.yearEndedMonth)) {
		errors.yearEndedMonth = "Choose a valid month."
	}
	if (hasYear && !/^\d{4}$/.test(data.yearEndedYear)) {
		errors.yearEndedYear = "Enter a four-digit year."
	}

	return errors
}
