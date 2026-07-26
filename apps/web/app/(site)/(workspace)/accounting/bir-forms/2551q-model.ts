export type YesNo = "yes" | "no"
export type PeriodType = "calendar" | "fiscal"
export type Quarter = "first" | "second" | "third" | "fourth"
export type IncomeTaxRate = "graduated" | "eightPercent"
export type OverpaymentOption = "refund" | "taxCreditCertificate"

export type Signatory = {
	name: string
	title: string
	tin: string
}

export type PaymentRow = {
	particulars: string
	draweeBank: string
	number: string
	date: string
	amount: string
}

export type PercentageTaxRow = {
	atc: string
	taxableAmount: string
	taxRate: string
	taxDue: string
}

export type Bir2551QFormData = {
	periodType: PeriodType
	yearEndedMonth: string
	yearEndedYear: string
	quarter: Quarter
	amendedReturn: YesNo
	numberOfSheets: string
	taxpayerTin: string
	rdoCode: string
	taxpayerName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	emailAddress: string
	taxRelief: YesNo
	taxReliefDetails: string
	incomeTaxRate: IncomeTaxRate
	creditablePercentageTaxWithheld: string
	taxPaidPreviously: string
	otherTaxCreditDescription: string
	otherTaxCreditAmount: string
	surcharge: string
	interest: string
	compromise: string
	overpaymentOption: OverpaymentOption
	individualSignatory: Signatory
	nonIndividualSignatory: Signatory
	taxAgentAccreditationNo: string
	accreditationDateIssued: string
	accreditationDateExpiry: string
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
	scheduleRows: PercentageTaxRow[]
}

export function amountValue(value: string) {
	const amount = Number(value.replaceAll(",", ""))
	return Number.isFinite(amount) ? amount : 0
}

export function normalizeAmount(value: string) {
	const negative = value.trimStart().startsWith("-")
	const cleaned = value.replace(/[^\d.]/g, "")
	const [whole = "", ...decimals] = cleaned.split(".")
	const normalized = decimals.length ? `${whole}.${decimals.join("").slice(0, 2)}` : whole
	return negative && normalized ? `-${normalized}` : normalized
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

export function calculateBir2551Q(data: Bir2551QFormData) {
	const totalTaxDue = data.scheduleRows.reduce((sum, row) => sum + amountValue(row.taxDue), 0)
	const totalTaxCredits =
		amountValue(data.creditablePercentageTaxWithheld) +
		amountValue(data.taxPaidPreviously) +
		amountValue(data.otherTaxCreditAmount)
	const taxStillPayable = totalTaxDue - totalTaxCredits
	const totalPenalties =
		amountValue(data.surcharge) + amountValue(data.interest) + amountValue(data.compromise)
	const totalAmountPayable = taxStillPayable + totalPenalties
	return { totalTaxDue, totalTaxCredits, taxStillPayable, totalPenalties, totalAmountPayable }
}

export function quarterLabel(value: Quarter) {
	return `${value[0]!.toUpperCase()}${value.slice(1)} Quarter`
}

export function createBlankBir2551QForm(): Bir2551QFormData {
	return {
		periodType: "calendar",
		yearEndedMonth: "12",
		yearEndedYear: "2027",
		quarter: "first",
		amendedReturn: "no",
		numberOfSheets: "02",
		taxpayerTin: "12345678900000",
		rdoCode: "045",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		emailAddress: "PERCENTAGE-TAX@QUANBY.COM",
		taxRelief: "yes",
		taxReliefDetails: "CREATE LAW - SMALL BUSINESS TAX RELIEF",
		incomeTaxRate: "graduated",
		creditablePercentageTaxWithheld: "15000.00",
		taxPaidPreviously: "5000.00",
		otherTaxCreditDescription: "QUARTERLY PERCENTAGE TAX CREDIT",
		otherTaxCreditAmount: "2500.00",
		surcharge: "1000.00",
		interest: "500.00",
		compromise: "250.00",
		overpaymentOption: "taxCreditCertificate",
		individualSignatory: {
			name: "JUAN DELA CRUZ",
			title: "AUTHORIZED REPRESENTATIVE",
			tin: "11122233300000",
		},
		nonIndividualSignatory: {
			name: "MARIA SANTOS",
			title: "PRESIDENT",
			tin: "44455566600000",
		},
		taxAgentAccreditationNo: "BIR-AN-2027-2551Q",
		accreditationDateIssued: "2025-01-15",
		accreditationDateExpiry: "2028-01-15",
		paymentRows: [
			{
				particulars: "CASH/BANK DEBIT MEMO",
				draweeBank: "BDO",
				number: "BDA-2551Q-001",
				date: "2027-04-25",
				amount: "25000.00",
			},
			{
				particulars: "CHECK",
				draweeBank: "BPI",
				number: "CHK-2551Q-002",
				date: "2027-04-25",
				amount: "20000.00",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "LANDBANK",
				number: "TDM-2551Q-003",
				date: "2027-04-25",
				amount: "15000.00",
			},
			{
				particulars: "ONLINE BANK TRANSFER",
				draweeBank: "UNIONBANK",
				number: "EFT-2551Q-004",
				date: "2027-04-25",
				amount: "10000.00",
			},
		],
		machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-2551Q-2027-001",
		receivingOfficeDetails: "RDO 045 RECEIVED 04/25/2027",
		scheduleRows: [
			{ atc: "PT 010", taxableAmount: "500000.00", taxRate: "3", taxDue: "15000.00" },
			{ atc: "PT 040", taxableAmount: "300000.00", taxRate: "3", taxDue: "9000.00" },
			{ atc: "PT 060", taxableAmount: "200000.00", taxRate: "2", taxDue: "4000.00" },
			{ atc: "PT 090", taxableAmount: "100000.00", taxRate: "10", taxDue: "10000.00" },
			{ atc: "PT 140", taxableAmount: "50000.00", taxRate: "18", taxDue: "9000.00" },
			{ atc: "PT 160", taxableAmount: "25000.00", taxRate: "10", taxDue: "2500.00" },
		],
	}
}

export function validateBir2551QForm(data: Bir2551QFormData) {
	const errors: Record<string, string> = {}
	if (data.yearEndedMonth.length !== 2) errors.yearEndedMonth = "Enter a two-digit month."
	if (data.yearEndedYear.length !== 4) errors.yearEndedYear = "Enter a four-digit year."
	if (data.taxpayerTin.length !== 14) errors.taxpayerTin = "Enter the 14-digit TIN and branch code."
	if (data.rdoCode.length !== 3) errors.rdoCode = "Enter the three-digit RDO code."
	if (!data.taxpayerName.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (data.zipCode.length !== 4) errors.zipCode = "Enter the four-digit ZIP code."
	if (!data.contactNumber.trim()) errors.contactNumber = "Contact number is required."
	if (!data.emailAddress.trim()) errors.emailAddress = "Email address is required."
	if (data.scheduleRows.some(row => Object.values(row).some(value => !value.trim()))) {
		errors.scheduleRows = "Complete every Schedule 1 row."
	}
	return errors
}
