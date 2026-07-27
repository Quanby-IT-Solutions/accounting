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
	Record<"month" | "tin" | "rdoCode" | "zipCode", string>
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

export function calculateTotalNonTaxable(data: Bir1601CFormData) {
	return (
		moneyValue(data.statutoryMinimumWage) +
		moneyValue(data.holidayAndHazardPay) +
		moneyValue(data.thirteenthMonthPay) +
		moneyValue(data.deMinimisBenefits) +
		moneyValue(data.mandatoryContributions) +
		moneyValue(data.otherNonTaxableAmount)
	)
}

export function calculateTotalTaxable(data: Bir1601CFormData) {
	return moneyValue(data.totalCompensation) - calculateTotalNonTaxable(data)
}

export function calculateNetTaxable(data: Bir1601CFormData) {
	return calculateTotalTaxable(data) - moneyValue(data.taxableNotSubjectToWithholding)
}

export function calculateScheduleRowAdjustment(row: AdjustmentScheduleRow) {
	return moneyValue(row.shouldBeTaxDue) - moneyValue(row.taxPaid)
}

export function calculateTotalAdjustment(data: Bir1601CFormData) {
	return data.adjustmentRows.reduce((sum, row) => sum + calculateScheduleRowAdjustment(row), 0)
}

export function calculateTaxesForRemittance(data: Bir1601CFormData) {
	return moneyValue(data.totalTaxesWithheld) + calculateTotalAdjustment(data)
}

export function calculateTotalRemittances(data: Bir1601CFormData) {
	return moneyValue(data.previouslyFiledRemittance) + moneyValue(data.otherRemittanceAmount)
}

export function calculateTaxDue(data: Bir1601CFormData) {
	return calculateTaxesForRemittance(data) - calculateTotalRemittances(data)
}

export function calculateTotalPenalties(data: Bir1601CFormData) {
	return moneyValue(data.surcharge) + moneyValue(data.interest) + moneyValue(data.compromise)
}

export function calculateTotalAmountDue(data: Bir1601CFormData) {
	return calculateTaxDue(data) + calculateTotalPenalties(data)
}

export function createBlankBir1601CForm(): Bir1601CFormData {
	return {
		month: "2027-12",
		taxTypeCode: "WW010",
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
		taxTreatyPayees: "yes",
		taxReliefSpecification: "PAYROLL RELIEF PROGRAM",
		totalCompensation: "500000",
		statutoryMinimumWage: "50000",
		holidayAndHazardPay: "25000",
		thirteenthMonthPay: "40000",
		deMinimisBenefits: "15000",
		mandatoryContributions: "10000",
		otherNonTaxableSpecification: "OTHER NON-TAXABLE BENEFIT",
		otherNonTaxableAmount: "5000",
		taxableNotSubjectToWithholding: "10000",
		totalTaxesWithheld: "30000",
		previouslyFiledRemittance: "1000",
		otherRemittanceSpecification: "PRIOR ONLINE REMITTANCE",
		otherRemittanceAmount: "500",
		surcharge: "250",
		interest: "125",
		compromise: "75",
		individualSignatoryName: "JUAN DELA CRUZ",
		individualTitle: "AUTHORIZED REPRESENTATIVE",
		individualTin: "321654987000",
		nonIndividualSignatoryName: "MARIA SANTOS",
		nonIndividualTitle: "VICE PRESIDENT",
		nonIndividualTin: "987654321000",
		taxAgentAccreditationNo: "BIR-ACC-1601C-001",
		accreditationDateOfIssue: "2027-01-15",
		accreditationDateOfExpiry: "2030-01-15",
		cashBankAgency: "TEST BANK",
		cashNumber: "BDM1601C",
		cashDate: "2028-01-10",
		cashAmount: "30450",
		checkBankAgency: "TEST BANK",
		checkNumber: "CHK1601C",
		checkDate: "2028-01-10",
		checkAmount: "30450",
		taxDebitMemoBankAgency: "BUREAU OF TREASURY",
		taxDebitMemoNumber: "TDM1601C",
		taxDebitMemoDate: "2028-01-11",
		taxDebitMemoAmount: "30450",
		othersParticulars: "ONLINE PAYMENT",
		othersBankAgency: "OTHER BANK",
		othersNumber: "OTH1601C",
		othersDate: "2028-01-12",
		othersAmount: "30450",
		machineValidationDetails: "TEST BANK BRANCH 001 2028-01-12 PHP 30,450.00 TXN1601C",
		adjustmentRows: [
			{
				previousMonth: "2026-11",
				datePaid: "2026-12-10",
				bankCodeAgency: "TEST BANK / 001",
				number: "ADJ1601C01",
				taxPaid: "8000",
				shouldBeTaxDue: "8500",
			},
			{
				previousMonth: "2026-10",
				datePaid: "2026-11-10",
				bankCodeAgency: "TEST BANK / 001",
				number: "ADJ1601C02",
				taxPaid: "7000",
				shouldBeTaxDue: "7250",
			},
			{
				previousMonth: "2026-09",
				datePaid: "2026-10-10",
				bankCodeAgency: "TEST BANK / 001",
				number: "ADJ1601C03",
				taxPaid: "6000",
				shouldBeTaxDue: "6250",
			},
		],
	}
}

export function validateBir1601CForm(data: Bir1601CFormData): Bir1601CValidationErrors {
	const errors: Bir1601CValidationErrors = {}
	if (!/^\d{4}-\d{2}$/.test(data.month)) errors.month = "Select a valid month."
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

export function monthLabel(data: Bir1601CFormData) {
	const match = data.month.match(/^(\d{4})-(\d{2})$/)
	return match ? `${match[2]}/${match[1]}` : data.month
}
