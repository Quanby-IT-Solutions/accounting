export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"

export type Bir0619FFormData = {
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
	return {
		monthOf: "2027-12",
		dueDate: "2028-01-10",
		amendedForm: "no",
		taxesWithheld: "yes",
		taxTypeCode: "WF",
		tin: "123456789000",
		rdoCode: "045",
		withholdingAgentName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		category: "private",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		wmf10Amount: "6000",
		wmf20Amount: "4000",
		previouslyRemittedAmount: "1000",
		surcharge: "250",
		interest: "125",
		compromise: "75",
		individualSignatoryName: "JUAN DELA CRUZ",
		individualTitle: "AUTHORIZED REPRESENTATIVE",
		individualTin: "321654987000",
		nonIndividualSignatoryName: "MARIA SANTOS",
		nonIndividualTitle: "VICE PRESIDENT",
		nonIndividualTin: "987654321000",
		taxAgentAccreditationNo: "BIR-ACC-0619F-001",
		accreditationDateOfIssue: "2027-01-15",
		accreditationDateOfExpiry: "2030-01-15",
		cashBankAgency: "TEST BANK",
		cashNumber: "BDM0619F",
		cashDate: "2028-01-08",
		cashAmount: "9450",
		checkBankAgency: "TEST BANK",
		checkNumber: "CHK0619F",
		checkDate: "2028-01-08",
		checkAmount: "9450",
		taxDebitMemoBankAgency: "BUREAU OF TREASURY",
		taxDebitMemoNumber: "TDM0619F",
		taxDebitMemoDate: "2028-01-09",
		taxDebitMemoAmount: "9450",
		othersParticulars: "ONLINE PAYMENT",
		othersBankAgency: "OTHER BANK",
		othersNumber: "OTH0619F",
		othersDate: "2028-01-10",
		othersAmount: "9450",
		machineValidationDetails: "TEST BANK BRANCH 001 2028-01-10 PHP 9,450.00 TXN0619F",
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

export function calculateNetRemittance(data: Bir0619FFormData) {
	return Math.max(0, calculateAtcTotal(data) - moneyValue(data.previouslyRemittedAmount))
}

export function calculateAtcTotal(data: Bir0619FFormData) {
	return moneyValue(data.wmf10Amount) + moneyValue(data.wmf20Amount)
}

export function calculateTotalPenalties(data: Bir0619FFormData) {
	return moneyValue(data.surcharge) + moneyValue(data.interest) + moneyValue(data.compromise)
}

export function calculateTotalRemittance(data: Bir0619FFormData) {
	return calculateNetRemittance(data) + calculateTotalPenalties(data)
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
