export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"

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

export type MonthlyRemittanceRow = {
	dateOfRemittance: string
	bankAgency: string
	referenceNumber: string
	taxesWithheld: string
	adjustment: string
	penalties: string
}

export type Bir1604CFormData = {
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
	releasedRefunds: YesNo
	refundDate: string
	overRemittanceAmount: string
	firstCreditingMonth: string
	monthlyRemittances: MonthlyRemittanceRow[]
	individualSignatoryName: string
	individualTitle: string
	individualTin: string
	nonIndividualSignatoryName: string
	nonIndividualTitle: string
	nonIndividualTin: string
	taxAgentAccreditationNo: string
	accreditationDateOfIssue: string
	accreditationDateOfExpiry: string
}

export type Bir1604CValidationErrors = Partial<
	Record<"year" | "tin" | "rdoCode" | "zipCode" | "firstCreditingMonth", string>
>

export function moneyValue(value: string) {
	const amount = Number(value.replaceAll(",", ""))
	return Number.isFinite(amount) ? amount : 0
}

export function normalizeAmount(value: string) {
	const negative = value.trimStart().startsWith("-")
	const normalized = value.replace(/[^\d.]/g, "")
	const [integer = "", ...decimalParts] = normalized.split(".")
	const decimal = decimalParts.join("").slice(0, 2)
	const unsigned = decimalParts.length ? `${integer}.${decimal}` : integer
	return negative && unsigned ? `-${unsigned}` : unsigned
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

export function calculateMonthlyAmountRemitted(row: MonthlyRemittanceRow) {
	return moneyValue(row.taxesWithheld) + moneyValue(row.adjustment) + moneyValue(row.penalties)
}

export function calculateTotalTaxesWithheld(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce((sum, row) => sum + moneyValue(row.taxesWithheld), 0)
}

export function calculateTotalAdjustment(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce((sum, row) => sum + moneyValue(row.adjustment), 0)
}

export function calculateTotalPenalties(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce((sum, row) => sum + moneyValue(row.penalties), 0)
}

export function calculateTotalAmountRemitted(data: Bir1604CFormData) {
	return data.monthlyRemittances.reduce((sum, row) => sum + calculateMonthlyAmountRemitted(row), 0)
}

export function createBlankBir1604CForm(): Bir1604CFormData {
	const monthlyRemittances = MONTH_NAMES.map((month, index) => ({
		dateOfRemittance: `2027-${String(index + 1).padStart(2, "0")}-15`,
		bankAgency: `TEST BANK ${String(index + 1).padStart(2, "0")}`,
		referenceNumber: `${month.slice(0, 3).toUpperCase()}-TRA-1604C`,
		taxesWithheld: String(10_000 + index * 1_000),
		adjustment: String((index + 1) * 100),
		penalties: String((index + 1) * 50),
	}))

	return {
		year: "2027",
		amendedReturn: "no",
		sheetsAttached: "12",
		tin: "123456789000",
		rdoCode: "045",
		withholdingAgentName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		category: "private",
		topWithholdingAgent: "yes",
		contactNumber: "09171234567",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		releasedRefunds: "yes",
		refundDate: "2028-01-31",
		overRemittanceAmount: "5000",
		firstCreditingMonth: "01",
		monthlyRemittances,
		individualSignatoryName: "JUAN DELA CRUZ",
		individualTitle: "AUTHORIZED REPRESENTATIVE",
		individualTin: "321654987000",
		nonIndividualSignatoryName: "MARIA SANTOS",
		nonIndividualTitle: "VICE PRESIDENT",
		nonIndividualTin: "987654321000",
		taxAgentAccreditationNo: "BIR-ACC-1604C-001",
		accreditationDateOfIssue: "2027-01-15",
		accreditationDateOfExpiry: "2030-01-15",
	}
}

export function validateBir1604CForm(data: Bir1604CFormData): Bir1604CValidationErrors {
	const errors: Bir1604CValidationErrors = {}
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
	if (!/^(?:0[1-9]|1[0-2])$/.test(data.firstCreditingMonth)) {
		errors.firstCreditingMonth = "Enter a month from 01 to 12."
	}
	return errors
}

export function yearLabel(data: Bir1604CFormData) {
	return data.year
}
