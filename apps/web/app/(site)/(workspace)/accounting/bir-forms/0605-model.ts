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
		dln: "DLN-0605-DEMO",
		psic: "620100",
		psoc: "692000",
		calendar: true,
		fiscal: false,
		yearEndedMonth: "12",
		yearEndedYear: "2027",
		quarter: "1st",
		dueDate: "2027-12-31",
		sheetsAttached: "02",
		atc: "MC200",
		returnPeriod: "2027-12-01",
		taxTypeCode: "IT",
		bcsNo: "BCS-0605-DEMO",
		tin: "123456789000",
		rdoCode: "045",
		classification: "individual",
		lineOfBusiness: "SOFTWARE DEVELOPMENT",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		telephone: "09171234567",
		registeredAddress: "123 TEST STREET, MAKATI CITY",
		zipCode: "1200",
		voluntarySelfAssessment: true,
		voluntaryPenalties: true,
		voluntaryTaxDeposit: true,
		voluntaryIncomeTaxSecondInstallment: true,
		voluntaryOthers: true,
		voluntaryOthersSpecify: "OTHER VOLUNTARY PAYMENT",
		auditPreliminaryFinalAssessment: true,
		auditAccountsReceivable: true,
		installment: true,
		installmentNo: "2",
		partialPayment: false,
		fullPayment: true,
		basicTax: "1000",
		surcharge: "250",
		interest: "125",
		compromise: "75",
		signatoryName: "JUAN DELA CRUZ",
		signatoryTitle: "TREASURER",
		headOfficeName: "MARIA SANTOS",
		cashAmount: "1450",
		checkBank: "TEST BANK",
		checkNumber: "CHK001",
		checkDate: "2027-12-15",
		checkAmount: "1450",
		taxDebitMemoNumber: "TDM001",
		taxDebitMemoDate: "2027-12-16",
		taxDebitMemoAmount: "1450",
		othersBankAgency: "OTHER BANK",
		othersNumber: "OTH001",
		othersDate: "2027-12-17",
		othersAmount: "1450",
		machineValidationDetails: "TEST BANK BRANCH 001 2027-12-18 PHP 1,450.00 TXN0605",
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
