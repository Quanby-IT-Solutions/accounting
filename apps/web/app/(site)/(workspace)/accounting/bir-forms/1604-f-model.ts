export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"

export const QUARTER_NAMES = ["1st", "2nd", "3rd", "4th"] as const

export type QuarterlyRemittanceRow = {
	dateOfRemittance: string
	referenceNumber: string
	taxesWithheld: string
	penalties: string
}

export type FinalWithholdingPayee = {
	sequenceNumber: string
	tin: string
	name: string
	address: string
	status: string
	atc: string
	natureOfIncome: string
	amountOfIncomePayment: string
	taxRate: string
}

export type FringeBenefitEmployee = {
	sequenceNumber: string
	tin: string
	name: string
	atc: string
	natureOfFringeBenefit: string
	amountOfFringeBenefit: string
	grossedUpMonetaryValue: string
	taxRate: string
}

export type ExemptIncomePayee = {
	sequenceNumber: string
	tin: string
	name: string
	address: string
	status: string
	atc: string
	natureOfIncome: string
	amountOfIncomePayment: string
}

export type Bir1604FFormData = {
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
	hasTaxRelief: YesNo
	taxReliefDetails: string
	schedule1: QuarterlyRemittanceRow[]
	schedule2: QuarterlyRemittanceRow[]
	schedule3: QuarterlyRemittanceRow[]
	individualSignatoryName: string
	individualTitle: string
	individualTin: string
	nonIndividualSignatoryName: string
	nonIndividualTitle: string
	nonIndividualTin: string
	taxAgentAccreditationNo: string
	accreditationDateOfIssue: string
	accreditationDateOfExpiry: string
	schedule4: FinalWithholdingPayee[]
	schedule5: FringeBenefitEmployee[]
	schedule6: ExemptIncomePayee[]
}

export type Bir1604FValidationErrors = Partial<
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

export function calculateQuarterAmountRemitted(row: QuarterlyRemittanceRow) {
	return moneyValue(row.taxesWithheld) + moneyValue(row.penalties)
}

export function calculateRemittanceTaxes(rows: QuarterlyRemittanceRow[]) {
	return rows.reduce((sum, row) => sum + moneyValue(row.taxesWithheld), 0)
}

export function calculateRemittancePenalties(rows: QuarterlyRemittanceRow[]) {
	return rows.reduce((sum, row) => sum + moneyValue(row.penalties), 0)
}

export function calculateRemittanceTotal(rows: QuarterlyRemittanceRow[]) {
	return rows.reduce((sum, row) => sum + calculateQuarterAmountRemitted(row), 0)
}

export function calculateFinalTaxWithheld(row: FinalWithholdingPayee) {
	return moneyValue(row.amountOfIncomePayment) * (moneyValue(row.taxRate) / 100)
}

export function calculateFringeTaxWithheld(row: FringeBenefitEmployee) {
	return moneyValue(row.amountOfFringeBenefit) * (moneyValue(row.taxRate) / 100)
}

export function calculateSchedule4Total(data: Bir1604FFormData) {
	return data.schedule4.reduce((sum, row) => sum + calculateFinalTaxWithheld(row), 0)
}

export function calculateSchedule5Total(data: Bir1604FFormData) {
	return data.schedule5.reduce((sum, row) => sum + calculateFringeTaxWithheld(row), 0)
}

export function calculateSchedule6Total(data: Bir1604FFormData) {
	return data.schedule6.reduce((sum, row) => sum + moneyValue(row.amountOfIncomePayment), 0)
}

export function calculateGrandRemittanceTotal(data: Bir1604FFormData) {
	return (
		calculateRemittanceTotal(data.schedule1) +
		calculateRemittanceTotal(data.schedule2) +
		calculateRemittanceTotal(data.schedule3)
	)
}

function createQuarterRows(schedule: number, baseAmount: number): QuarterlyRemittanceRow[] {
	return QUARTER_NAMES.map((quarter, index) => ({
		dateOfRemittance: `2027-${String((index + 1) * 3).padStart(2, "0")}-25`,
		referenceNumber: `S${schedule}-Q${index + 1}-1604F`,
		taxesWithheld: String(baseAmount + index * 2_000),
		penalties: String((index + 1) * 100),
	}))
}

export function createBlankBir1604FForm(): Bir1604FFormData {
	return {
		year: "2027",
		amendedReturn: "no",
		sheetsAttached: "9",
		tin: "123456789000",
		rdoCode: "045",
		withholdingAgentName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		category: "private",
		topWithholdingAgent: "yes",
		contactNumber: "09171234567",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		hasTaxRelief: "yes",
		taxReliefDetails: "PHILIPPINES-SINGAPORE TAX TREATY",
		schedule1: createQuarterRows(1, 10_000),
		schedule2: createQuarterRows(2, 6_000),
		schedule3: createQuarterRows(3, 8_000),
		individualSignatoryName: "JUAN DELA CRUZ",
		individualTitle: "AUTHORIZED REPRESENTATIVE",
		individualTin: "321654987000",
		nonIndividualSignatoryName: "MARIA SANTOS",
		nonIndividualTitle: "VICE PRESIDENT",
		nonIndividualTin: "987654321000",
		taxAgentAccreditationNo: "BIR-ACC-1604F-001",
		accreditationDateOfIssue: "2027-01-15",
		accreditationDateOfExpiry: "2030-01-15",
		schedule4: [
			{
				sequenceNumber: "1",
				tin: "111222333000",
				name: "ALPHA PAYEE ONE",
				address: "MAKATI CITY",
				status: "E",
				atc: "WI160",
				natureOfIncome: "DIVIDENDS",
				amountOfIncomePayment: "100000",
				taxRate: "10",
			},
			{
				sequenceNumber: "2",
				tin: "222333444000",
				name: "ALPHA PAYEE TWO",
				address: "TAGUIG CITY",
				status: "E",
				atc: "WI161",
				natureOfIncome: "ROYALTIES",
				amountOfIncomePayment: "80000",
				taxRate: "20",
			},
			{
				sequenceNumber: "3",
				tin: "333444555000",
				name: "ALPHA PAYEE THREE",
				address: "PASIG CITY",
				status: "F",
				atc: "WC160",
				natureOfIncome: "INTEREST",
				amountOfIncomePayment: "60000",
				taxRate: "15",
			},
		],
		schedule5: [
			{
				sequenceNumber: "1",
				tin: "444555666000",
				name: "FRINGE EMPLOYEE ONE",
				atc: "WC660",
				natureOfFringeBenefit: "COMPANY VEHICLE",
				amountOfFringeBenefit: "50000",
				grossedUpMonetaryValue: "76923.08",
				taxRate: "35",
			},
			{
				sequenceNumber: "2",
				tin: "555666777000",
				name: "FRINGE EMPLOYEE TWO",
				atc: "WC660",
				natureOfFringeBenefit: "HOUSING BENEFIT",
				amountOfFringeBenefit: "40000",
				grossedUpMonetaryValue: "61538.46",
				taxRate: "35",
			},
			{
				sequenceNumber: "3",
				tin: "666777888000",
				name: "FRINGE EMPLOYEE THREE",
				atc: "WC660",
				natureOfFringeBenefit: "CLUB MEMBERSHIP",
				amountOfFringeBenefit: "30000",
				grossedUpMonetaryValue: "46153.85",
				taxRate: "35",
			},
		],
		schedule6: [
			{
				sequenceNumber: "1",
				tin: "777888999000",
				name: "EXEMPT PAYEE ONE",
				address: "QUEZON CITY",
				status: "E",
				atc: "WI990",
				natureOfIncome: "EXEMPT INTEREST",
				amountOfIncomePayment: "25000",
			},
			{
				sequenceNumber: "2",
				tin: "888999000000",
				name: "EXEMPT PAYEE TWO",
				address: "MANILA CITY",
				status: "E",
				atc: "WI991",
				natureOfIncome: "EXEMPT DIVIDEND",
				amountOfIncomePayment: "20000",
			},
			{
				sequenceNumber: "3",
				tin: "999000111000",
				name: "EXEMPT PAYEE THREE",
				address: "MANDALUYONG CITY",
				status: "F",
				atc: "WC990",
				natureOfIncome: "EXEMPT ROYALTY",
				amountOfIncomePayment: "15000",
			},
		],
	}
}

export function validateBir1604FForm(data: Bir1604FFormData): Bir1604FValidationErrors {
	const errors: Bir1604FValidationErrors = {}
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

export function yearLabel(data: Bir1604FFormData) {
	return data.year
}
