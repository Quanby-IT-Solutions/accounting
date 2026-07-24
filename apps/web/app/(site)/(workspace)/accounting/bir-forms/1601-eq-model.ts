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
	Record<"year" | "tin" | "rdoCode" | "zipCode", string>
>

export function moneyValue(value: string) {
	const amount = Number(value.replaceAll(",", ""))
	return Number.isFinite(amount) && amount >= 0 ? amount : 0
}

export function normalizeAmount(value: string) {
	const normalized = value.replace(/[^\d.]/g, "")
	const [integer = "", ...decimalParts] = normalized.split(".")
	const decimal = decimalParts.join("").slice(0, 2)
	return decimalParts.length ? `${integer}.${decimal}` : integer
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
	return data.withholdingRows.reduce((sum, row) => sum + moneyValue(row.taxWithheld), 0)
}

export function calculateTotalRemittances(data: Bir1601EQFormData) {
	return (
		moneyValue(data.firstMonthRemittance) +
		moneyValue(data.secondMonthRemittance) +
		moneyValue(data.previouslyFiledRemittance) +
		moneyValue(data.previousQuarterOverRemittance) +
		moneyValue(data.otherPayments)
	)
}

export function calculateTaxDue(data: Bir1601EQFormData) {
	return calculateTotalTaxesWithheld(data) - calculateTotalRemittances(data)
}

export function calculateTotalPenalties(data: Bir1601EQFormData) {
	return moneyValue(data.surcharge) + moneyValue(data.interest) + moneyValue(data.compromise)
}

export function calculateTotalAmountDue(data: Bir1601EQFormData) {
	return calculateTaxDue(data) + calculateTotalPenalties(data)
}

export function createBlankBir1601EQForm(): Bir1601EQFormData {
	return {
		year: "2027",
		quarter: "4",
		amendedReturn: "no",
		taxesWithheld: "yes",
		sheetsAttached: "2",
		tin: "123456789000",
		rdoCode: "045",
		withholdingAgentName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		category: "private",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		withholdingRows: [
			{ atc: "WI010", taxBase: "200000", taxRate: "5", taxWithheld: "10000" },
			{ atc: "WI120", taxBase: "250000", taxRate: "2", taxWithheld: "5000" },
			{ atc: "WC100", taxBase: "50000", taxRate: "5", taxWithheld: "2500" },
			{ atc: "WI158", taxBase: "300000", taxRate: "1", taxWithheld: "3000" },
			{ atc: "WC157", taxBase: "40000", taxRate: "2", taxWithheld: "800" },
			{ atc: "WC160", taxBase: "350000", taxRate: "2", taxWithheld: "7000" },
		],
		firstMonthRemittance: "10000",
		secondMonthRemittance: "5000",
		previouslyFiledRemittance: "1000",
		previousQuarterOverRemittance: "2000",
		otherPayments: "1000",
		surcharge: "250",
		interest: "125",
		compromise: "75",
		overRemittanceDisposition: "carryover",
		individualSignatoryName: "JUAN DELA CRUZ",
		individualTitle: "AUTHORIZED REPRESENTATIVE",
		individualTin: "321654987000",
		nonIndividualSignatoryName: "MARIA SANTOS",
		nonIndividualTitle: "VICE PRESIDENT",
		nonIndividualTin: "987654321000",
		taxAgentAccreditationNo: "BIR-ACC-1601EQ-001",
		accreditationDateOfIssue: "2027-01-15",
		accreditationDateOfExpiry: "2030-01-15",
		cashBankAgency: "TEST BANK",
		cashNumber: "BDM1601EQ",
		cashDate: "2028-01-20",
		cashAmount: "9750",
		checkBankAgency: "TEST BANK",
		checkNumber: "CHK1601EQ",
		checkDate: "2028-01-20",
		checkAmount: "9750",
		taxDebitMemoBankAgency: "BUREAU OF TREASURY",
		taxDebitMemoNumber: "TDM1601EQ",
		taxDebitMemoDate: "2028-01-21",
		taxDebitMemoAmount: "9750",
		othersParticulars: "ONLINE PAYMENT",
		othersBankAgency: "OTHER BANK",
		othersNumber: "OTH1601EQ",
		othersDate: "2028-01-22",
		othersAmount: "9750",
		machineValidationDetails: "TEST BANK BRANCH 001 2028-01-22 PHP 9,750.00 TXN1601EQ",
	}
}

export function validateBir1601EQForm(data: Bir1601EQFormData): Bir1601EQValidationErrors {
	const errors: Bir1601EQValidationErrors = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (data.tin && !/^(?:\d{12}|\d{14})$/.test(data.tin)) {
		errors.tin = "Enter a 12- or 14-digit TIN."
	}
	if (data.rdoCode && !/^\d{3}$/.test(data.rdoCode)) {
		errors.rdoCode = "Enter the three-digit RDO code."
	}
	if (data.zipCode && !/^\d{4}$/.test(data.zipCode)) {
		errors.zipCode = "Enter the four-digit ZIP code."
	}
	return errors
}

export function quarterLabel(data: Bir1601EQFormData) {
	return `Q${data.quarter} ${data.year}`
}
