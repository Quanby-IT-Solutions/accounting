export type YesNo = "yes" | "no"
export type WithholdingAgentCategory = "private" | "government"
export type Quarter = "1" | "2" | "3" | "4"

export type RegularTaxRow = {
	atc: string
	taxBase: string
	taxRate: string
	taxWithheld: string
}

export type TreatyScheduleRow = {
	treatyCodeCountry: string
	atc: string
	natureOfIncome: string
	incomePayment: string
	taxRate: string
}

export type Bir1601FQFormData = {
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
	taxTreatyPayees: YesNo
	taxReliefSpecification: string
	regularTaxRows: RegularTaxRow[]
	firstMonthRemittance: string
	secondMonthRemittance: string
	previouslyFiledRemittance: string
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
	treatyScheduleRows: TreatyScheduleRow[]
}

export type Bir1601FQValidationErrors = Partial<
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

export function calculateRegularTaxes(data: Bir1601FQFormData) {
	return data.regularTaxRows.reduce((sum, row) => sum + moneyValue(row.taxWithheld), 0)
}

export function calculateTreatyRowTax(row: TreatyScheduleRow) {
	return (moneyValue(row.incomePayment) * moneyValue(row.taxRate)) / 100
}

export function calculateTreatyTaxes(data: Bir1601FQFormData) {
	return data.treatyScheduleRows.reduce((sum, row) => sum + calculateTreatyRowTax(row), 0)
}

export function calculateTotalTaxes(data: Bir1601FQFormData) {
	return calculateRegularTaxes(data) + calculateTreatyTaxes(data)
}

export function calculateTotalRemittances(data: Bir1601FQFormData) {
	return (
		moneyValue(data.firstMonthRemittance) +
		moneyValue(data.secondMonthRemittance) +
		moneyValue(data.previouslyFiledRemittance)
	)
}

export function calculateTaxDue(data: Bir1601FQFormData) {
	return calculateTotalTaxes(data) - calculateTotalRemittances(data)
}

export function calculateTotalPenalties(data: Bir1601FQFormData) {
	return moneyValue(data.surcharge) + moneyValue(data.interest) + moneyValue(data.compromise)
}

export function calculateTotalAmountDue(data: Bir1601FQFormData) {
	return calculateTaxDue(data) + calculateTotalPenalties(data)
}

export function createBlankBir1601FQForm(): Bir1601FQFormData {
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
		taxTreatyPayees: "yes",
		taxReliefSpecification: "US - PH TAX TREATY",
		regularTaxRows: [
			{ atc: "WMF10", taxBase: "100000", taxRate: "10", taxWithheld: "10000" },
			{ atc: "WMF20", taxBase: "50000", taxRate: "10", taxWithheld: "5000" },
			{ atc: "WI202", taxBase: "25000", taxRate: "10", taxWithheld: "2500" },
			{ atc: "WC212", taxBase: "10000", taxRate: "30", taxWithheld: "3000" },
			{ atc: "WI203", taxBase: "8000", taxRate: "10", taxWithheld: "800" },
			{ atc: "WC213", taxBase: "5000", taxRate: "30", taxWithheld: "1500" },
		],
		firstMonthRemittance: "10000",
		secondMonthRemittance: "8000",
		previouslyFiledRemittance: "1000",
		surcharge: "250",
		interest: "125",
		compromise: "75",
		individualSignatoryName: "JUAN DELA CRUZ",
		individualTitle: "AUTHORIZED REPRESENTATIVE",
		individualTin: "321654987000",
		nonIndividualSignatoryName: "MARIA SANTOS",
		nonIndividualTitle: "VICE PRESIDENT",
		nonIndividualTin: "987654321000",
		taxAgentAccreditationNo: "BIR-ACC-1601FQ-001",
		accreditationDateOfIssue: "2027-01-15",
		accreditationDateOfExpiry: "2030-01-15",
		cashBankAgency: "TEST BANK",
		cashNumber: "BDM1601FQ",
		cashDate: "2028-01-20",
		cashAmount: "9650",
		checkBankAgency: "TEST BANK",
		checkNumber: "CHK1601FQ",
		checkDate: "2028-01-20",
		checkAmount: "9650",
		taxDebitMemoBankAgency: "BUREAU OF TREASURY",
		taxDebitMemoNumber: "TDM1601FQ",
		taxDebitMemoDate: "2028-01-21",
		taxDebitMemoAmount: "9650",
		othersParticulars: "ONLINE PAYMENT",
		othersBankAgency: "OTHER BANK",
		othersNumber: "OTH1601FQ",
		othersDate: "2028-01-22",
		othersAmount: "9650",
		machineValidationDetails: "TEST BANK BRANCH 001 2028-01-22 PHP 9,650.00 TXN1601FQ",
		treatyScheduleRows: [
			{
				treatyCodeCountry: "US / UNITED STATES",
				atc: "WC180",
				natureOfIncome: "INTEREST INCOME",
				incomePayment: "20000",
				taxRate: "10",
			},
			{
				treatyCodeCountry: "JP / JAPAN",
				atc: "WC222",
				natureOfIncome: "CASH DIVIDEND",
				incomePayment: "10000",
				taxRate: "15",
			},
			{
				treatyCodeCountry: "GB / UNITED KINGDOM",
				atc: "WI250",
				natureOfIncome: "ROYALTY PAYMENT",
				incomePayment: "5000",
				taxRate: "20",
			},
			{
				treatyCodeCountry: "SG / SINGAPORE",
				atc: "WI380",
				natureOfIncome: "BOOK ROYALTIES",
				incomePayment: "3000",
				taxRate: "10",
			},
			{
				treatyCodeCountry: "AU / AUSTRALIA",
				atc: "WC230",
				natureOfIncome: "OTHER FINAL INCOME",
				incomePayment: "2000",
				taxRate: "30",
			},
		],
	}
}

export function validateBir1601FQForm(data: Bir1601FQFormData): Bir1601FQValidationErrors {
	const errors: Bir1601FQValidationErrors = {}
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

export function quarterLabel(data: Bir1601FQFormData) {
	return `Q${data.quarter} ${data.year}`
}
