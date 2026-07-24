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
	Record<"year" | "tin" | "rdoCode" | "zipCode", string>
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

export function calculateRowAmountRemitted(row: RemittanceRow) {
	return moneyValue(row.taxesWithheld) + moneyValue(row.penalties)
}

export function calculateRemittanceTaxes(rows: RemittanceRow[]) {
	return rows.reduce((sum, row) => sum + moneyValue(row.taxesWithheld), 0)
}

export function calculateRemittancePenalties(rows: RemittanceRow[]) {
	return rows.reduce((sum, row) => sum + moneyValue(row.penalties), 0)
}

export function calculateRemittanceTotal(rows: RemittanceRow[]) {
	return rows.reduce((sum, row) => sum + calculateRowAmountRemitted(row), 0)
}

export function calculateExpandedTaxWithheld(row: ExpandedWithholdingPayee) {
	return moneyValue(row.amountOfIncomePayment) * (moneyValue(row.taxRate) / 100)
}

export function calculateSchedule3Total(data: Bir1604EFormData) {
	return data.schedule3.reduce((sum, row) => sum + calculateExpandedTaxWithheld(row), 0)
}

export function calculateSchedule4Total(data: Bir1604EFormData) {
	return data.schedule4.reduce((sum, row) => sum + moneyValue(row.amountOfIncomePayment), 0)
}

export function calculateGrandRemittanceTotal(data: Bir1604EFormData) {
	return calculateRemittanceTotal(data.schedule1) + calculateRemittanceTotal(data.schedule2)
}

function createQuarterRows(): RemittanceRow[] {
	return QUARTER_NAMES.map((_, index) => ({
		dateOfRemittance: `2027-${String((index + 1) * 3).padStart(2, "0")}-25`,
		bankAgency: `TEST BANK Q${index + 1}`,
		referenceNumber: `S1-Q${index + 1}-1604E`,
		taxesWithheld: String(12_000 + index * 2_000),
		penalties: String((index + 1) * 100),
	}))
}

function createMonthRows(): RemittanceRow[] {
	return MONTH_NAMES.map((month, index) => ({
		dateOfRemittance: `2027-${String(index + 1).padStart(2, "0")}-20`,
		bankAgency: `TEST BANK ${month.slice(0, 3).toUpperCase()}`,
		referenceNumber: `S2-${month.slice(0, 3).toUpperCase()}-1604E`,
		taxesWithheld: String(5_000 + index * 500),
		penalties: String((index + 1) * 25),
	}))
}

export function createBlankBir1604EForm(): Bir1604EFormData {
	return {
		year: "2027",
		amendedReturn: "no",
		sheetsAttached: "7",
		tin: "123456789000",
		rdoCode: "045",
		withholdingAgentName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		category: "private",
		topWithholdingAgent: "yes",
		contactNumber: "09171234567",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		schedule1: createQuarterRows(),
		schedule2: createMonthRows(),
		individualSignatoryName: "JUAN DELA CRUZ",
		individualTitle: "AUTHORIZED REPRESENTATIVE",
		individualTin: "321654987000",
		nonIndividualSignatoryName: "MARIA SANTOS",
		nonIndividualTitle: "VICE PRESIDENT",
		nonIndividualTin: "987654321000",
		taxAgentAccreditationNo: "BIR-ACC-1604E-001",
		accreditationDateOfIssue: "2027-01-15",
		accreditationDateOfExpiry: "2030-01-15",
		schedule3: [
			{
				sequenceNumber: "1",
				tin: "111222333000",
				name: "EXPANDED PAYEE ONE",
				atc: "WI010",
				amountOfIncomePayment: "100000",
				taxRate: "10",
			},
			{
				sequenceNumber: "2",
				tin: "222333444000",
				name: "EXPANDED PAYEE TWO",
				atc: "WC010",
				amountOfIncomePayment: "80000",
				taxRate: "5",
			},
			{
				sequenceNumber: "3",
				tin: "333444555000",
				name: "EXPANDED PAYEE THREE",
				atc: "WI020",
				amountOfIncomePayment: "60000",
				taxRate: "2",
			},
		],
		schedule4: [
			{
				sequenceNumber: "1",
				tin: "444555666000",
				name: "EXEMPT PAYEE ONE",
				atc: "WI100",
				natureOfIncome: "EXEMPT PROFESSIONAL FEES",
				amountOfIncomePayment: "50000",
			},
			{
				sequenceNumber: "2",
				tin: "555666777000",
				name: "EXEMPT PAYEE TWO",
				atc: "WI110",
				natureOfIncome: "EXEMPT RENTAL INCOME",
				amountOfIncomePayment: "40000",
			},
			{
				sequenceNumber: "3",
				tin: "666777888000",
				name: "EXEMPT PAYEE THREE",
				atc: "WI120",
				natureOfIncome: "EXEMPT SERVICE INCOME",
				amountOfIncomePayment: "30000",
			},
			{
				sequenceNumber: "4",
				tin: "777888999000",
				name: "EXEMPT PAYEE FOUR",
				atc: "WI130",
				natureOfIncome: "OTHER EXEMPT INCOME",
				amountOfIncomePayment: "20000",
			},
		],
	}
}

export function validateBir1604EForm(data: Bir1604EFormData): Bir1604EValidationErrors {
	const errors: Bir1604EValidationErrors = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^\d{12,14}$/.test(data.tin)) errors.tin = "Enter a 12 to 14 digit TIN."
	if (!/^\d{3}$/.test(data.rdoCode)) errors.rdoCode = "Enter a three-digit RDO code."
	if (!/^\d{4}$/.test(data.zipCode)) errors.zipCode = "Enter a four-digit ZIP code."
	return errors
}

export function yearLabel(data: Bir1604EFormData) {
	return data.year
}
