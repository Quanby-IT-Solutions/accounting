export type YesNo = "yes" | "no"
export type TaxpayerType = "employee" | "nranetb"
export type CivilStatus = "single" | "married" | "legally-separated" | "widowed"
export type FilingStatus = "joint" | "separate"
export type EmployerOwner = "taxpayer" | "spouse"

export const PAYMENT_NAMES = [
	"Cash / Bank Debit Memo",
	"Check",
	"Tax Debit Memo",
	"Others",
] as const

export type TaxPartyInput = {
	nonTaxableRegular: string
	otherTaxableRegular: string
	nonTaxableFlat: string
	otherTaxableFlat: string
	taxPaidPreviously: string
	foreignTaxCredits: string
	otherTaxCredits: string
}

export type PayableInput = {
	secondInstallment: string
	surcharge: string
	interest: string
	compromise: string
}

export type PaymentRow = {
	draweeBank: string
	number: string
	date: string
	amount: string
}

export type EmployerRow = {
	owner: EmployerOwner
	name: string
	tin: string
	compensationRegular: string
	compensationFlat: string
	taxWithheld: string
}

export type Bir1700FormData = {
	year: string
	amendedReturn: YesNo
	atc: string
	taxpayerTin: string
	taxpayerRdoCode: string
	taxpayerType: TaxpayerType
	taxpayerName: string
	taxpayerLastName: string
	registeredAddress: string
	zipCode: string
	dateOfBirth: string
	emailAddress: string
	taxpayerCitizenship: string
	taxpayerClaimsForeignTaxCredits: YesNo
	taxpayerForeignTaxNumber: string
	taxpayerContactNumber: string
	civilStatus: CivilStatus
	spouseHasIncome: YesNo
	filingStatus: FilingStatus
	spouseTin: string
	spouseRdoCode: string
	spouseType: TaxpayerType
	spouseName: string
	spouseContactNumber: string
	spouseCitizenship: string
	spouseClaimsForeignTaxCredits: YesNo
	spouseForeignTaxNumber: string
	taxpayerPayable: PayableInput
	spousePayable: PayableInput
	signatoryName: string
	numberOfAttachments: string
	paymentRows: PaymentRow[]
	otherPaymentParticulars: string
	machineValidationDetails: string
	receivingOfficeDetails: string
	otherTaxableRegularDescription: string
	nonTaxableFlatDescription: string
	otherTaxableFlatDescription: string
	otherTaxCreditsDescription: string
	taxpayerTax: TaxPartyInput
	spouseTax: TaxPartyInput
	employers: EmployerRow[]
}

export type Bir1700ValidationErrors = Partial<
	Record<
		"year" | "taxpayerTin" | "taxpayerRdoCode" | "zipCode" | "spouseTin" | "spouseRdoCode",
		string
	>
>

export type ComputedPartyTax = {
	grossRegular: number
	nonTaxableRegular: number
	taxableRegular: number
	otherTaxableRegular: number
	totalTaxableRegular: number
	taxDueRegular: number
	grossFlat: number
	nonTaxableFlat: number
	taxableFlat: number
	otherTaxableFlat: number
	totalTaxableFlat: number
	taxDueFlat: number
	taxWithheld: number
	taxPaidPreviously: number
	foreignTaxCredits: number
	otherTaxCredits: number
	totalTaxCredits: number
	selectedTaxDue: number
	netTaxPayable: number
	secondInstallment: number
	amountTaxPayable: number
	surcharge: number
	interest: number
	compromise: number
	totalPenalties: number
	totalAmountPayable: number
}

export function amountValue(value: string) {
	const amount = Number(value.replaceAll(",", ""))
	return Number.isFinite(amount) ? amount : 0
}

export function normalizeWholeAmount(value: string) {
	const negative = value.trimStart().startsWith("-")
	const digits = value.replace(/\D/g, "")
	return negative && digits ? `-${digits}` : digits
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

export function formatWhole(value: number) {
	return Math.round(value).toLocaleString("en-PH", {
		maximumFractionDigits: 0,
	})
}

export function calculateGraduatedTax(taxableIncome: number, year: string) {
	const income = Math.max(0, taxableIncome)
	const returnYear = Number(year)
	if (returnYear >= 2023) {
		if (income <= 250_000) return 0
		if (income <= 400_000) return (income - 250_000) * 0.15
		if (income <= 800_000) return 22_500 + (income - 400_000) * 0.2
		if (income <= 2_000_000) return 102_500 + (income - 800_000) * 0.25
		if (income <= 8_000_000) return 402_500 + (income - 2_000_000) * 0.3
		return 2_202_500 + (income - 8_000_000) * 0.35
	}
	if (income <= 250_000) return 0
	if (income <= 400_000) return (income - 250_000) * 0.2
	if (income <= 800_000) return 30_000 + (income - 400_000) * 0.25
	if (income <= 2_000_000) return 130_000 + (income - 800_000) * 0.3
	if (income <= 8_000_000) return 490_000 + (income - 2_000_000) * 0.32
	return 2_410_000 + (income - 8_000_000) * 0.35
}

export function calculateScheduleTotals(data: Bir1700FormData, owner: EmployerOwner) {
	return data.employers
		.filter(row => row.owner === owner)
		.reduce(
			(totals, row) => ({
				grossRegular: totals.grossRegular + amountValue(row.compensationRegular),
				grossFlat: totals.grossFlat + amountValue(row.compensationFlat),
				taxWithheld: totals.taxWithheld + amountValue(row.taxWithheld),
			}),
			{ grossRegular: 0, grossFlat: 0, taxWithheld: 0 }
		)
}

export function calculatePartyTax(data: Bir1700FormData, owner: EmployerOwner): ComputedPartyTax {
	const inputs = owner === "taxpayer" ? data.taxpayerTax : data.spouseTax
	const payable = owner === "taxpayer" ? data.taxpayerPayable : data.spousePayable
	const taxpayerType = owner === "taxpayer" ? data.taxpayerType : data.spouseType
	const schedule = calculateScheduleTotals(data, owner)
	const nonTaxableRegular = amountValue(inputs.nonTaxableRegular)
	const taxableRegular = schedule.grossRegular - nonTaxableRegular
	const otherTaxableRegular = amountValue(inputs.otherTaxableRegular)
	const totalTaxableRegular = taxableRegular + otherTaxableRegular
	const taxDueRegular = calculateGraduatedTax(totalTaxableRegular, data.year)
	const nonTaxableFlat = amountValue(inputs.nonTaxableFlat)
	const taxableFlat = schedule.grossFlat - nonTaxableFlat
	const otherTaxableFlat = amountValue(inputs.otherTaxableFlat)
	const totalTaxableFlat = taxableFlat + otherTaxableFlat
	const taxDueFlat = Math.max(0, totalTaxableFlat) * 0.25
	const taxPaidPreviously = amountValue(inputs.taxPaidPreviously)
	const foreignTaxCredits = amountValue(inputs.foreignTaxCredits)
	const otherTaxCredits = amountValue(inputs.otherTaxCredits)
	const totalTaxCredits =
		schedule.taxWithheld + taxPaidPreviously + foreignTaxCredits + otherTaxCredits
	const selectedTaxDue = taxpayerType === "nranetb" ? taxDueFlat : taxDueRegular
	const netTaxPayable = selectedTaxDue - totalTaxCredits
	const secondInstallment = amountValue(payable.secondInstallment)
	const amountTaxPayable = netTaxPayable - secondInstallment
	const surcharge = amountValue(payable.surcharge)
	const interest = amountValue(payable.interest)
	const compromise = amountValue(payable.compromise)
	const totalPenalties = surcharge + interest + compromise

	return {
		grossRegular: schedule.grossRegular,
		nonTaxableRegular,
		taxableRegular,
		otherTaxableRegular,
		totalTaxableRegular,
		taxDueRegular,
		grossFlat: schedule.grossFlat,
		nonTaxableFlat,
		taxableFlat,
		otherTaxableFlat,
		totalTaxableFlat,
		taxDueFlat,
		taxWithheld: schedule.taxWithheld,
		taxPaidPreviously,
		foreignTaxCredits,
		otherTaxCredits,
		totalTaxCredits,
		selectedTaxDue,
		netTaxPayable,
		secondInstallment,
		amountTaxPayable,
		surcharge,
		interest,
		compromise,
		totalPenalties,
		totalAmountPayable: amountTaxPayable + totalPenalties,
	}
}

export function calculateAggregatePayable(data: Bir1700FormData) {
	return (
		calculatePartyTax(data, "taxpayer").totalAmountPayable +
		calculatePartyTax(data, "spouse").totalAmountPayable
	)
}

export function calculateTotalPayments(data: Bir1700FormData) {
	return data.paymentRows.reduce((sum, row) => sum + amountValue(row.amount), 0)
}

export function createBlankBir1700Form(): Bir1700FormData {
	return {
		year: "2027",
		amendedReturn: "no",
		atc: "II011",
		taxpayerTin: "12345678900000",
		taxpayerRdoCode: "045",
		taxpayerType: "employee",
		taxpayerName: "JUAN QUANBY DELA CRUZ",
		taxpayerLastName: "DELA CRUZ",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		dateOfBirth: "1990-01-15",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		taxpayerCitizenship: "FILIPINO",
		taxpayerClaimsForeignTaxCredits: "no",
		taxpayerForeignTaxNumber: "FTN-PH-1700-001",
		taxpayerContactNumber: "09171234567",
		civilStatus: "married",
		spouseHasIncome: "yes",
		filingStatus: "joint",
		spouseTin: "98765432100000",
		spouseRdoCode: "045",
		spouseType: "employee",
		spouseName: "MARIA QUANBY DELA CRUZ",
		spouseContactNumber: "09179876543",
		spouseCitizenship: "FILIPINO",
		spouseClaimsForeignTaxCredits: "no",
		spouseForeignTaxNumber: "FTN-PH-1700-002",
		taxpayerPayable: {
			secondInstallment: "10000",
			surcharge: "500",
			interest: "250",
			compromise: "1000",
		},
		spousePayable: {
			secondInstallment: "5000",
			surcharge: "300",
			interest: "150",
			compromise: "500",
		},
		signatoryName: "AUTHORIZED TAXPAYER",
		numberOfAttachments: "8",
		paymentRows: [
			{
				draweeBank: "TEST BANK CASH",
				number: "PAY-1700-CASH",
				date: "2027-04-15",
				amount: "50000",
			},
			{
				draweeBank: "TEST BANK CHECK",
				number: "PAY-1700-CHECK",
				date: "2027-04-15",
				amount: "25000",
			},
			{
				draweeBank: "BIR TAX DEBIT",
				number: "PAY-1700-TDM",
				date: "2027-04-15",
				amount: "15000",
			},
			{
				draweeBank: "OTHER BANK",
				number: "PAY-1700-OTHER",
				date: "2027-04-15",
				amount: "10000",
			},
		],
		otherPaymentParticulars: "OTHER EMPLOYER BONUS",
		machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1700-2027-001",
		receivingOfficeDetails: "MAKATI RDO RECEIVED 04/15/2027",
		otherTaxableRegularDescription: "OTHER EMPLOYER BONUS",
		nonTaxableFlatDescription: "STATUTORY EXEMPT COMPENSATION",
		otherTaxableFlatDescription: "OTHER COMPENSATION INCOME",
		otherTaxCreditsDescription: "CREDITABLE TAX CERTIFICATE",
		taxpayerTax: {
			nonTaxableRegular: "100000",
			otherTaxableRegular: "50000",
			nonTaxableFlat: "0",
			otherTaxableFlat: "10000",
			taxPaidPreviously: "5000",
			foreignTaxCredits: "2500",
			otherTaxCredits: "2500",
		},
		spouseTax: {
			nonTaxableRegular: "50000",
			otherTaxableRegular: "20000",
			nonTaxableFlat: "0",
			otherTaxableFlat: "5000",
			taxPaidPreviously: "3000",
			foreignTaxCredits: "1000",
			otherTaxCredits: "1000",
		},
		employers: [
			{
				owner: "taxpayer",
				name: "EMPLOYER ALPHA CORPORATION",
				tin: "11122233300000",
				compensationRegular: "600000",
				compensationFlat: "0",
				taxWithheld: "70000",
			},
			{
				owner: "taxpayer",
				name: "EMPLOYER BETA CORPORATION",
				tin: "22233344400000",
				compensationRegular: "200000",
				compensationFlat: "0",
				taxWithheld: "25000",
			},
			{
				owner: "spouse",
				name: "EMPLOYER GAMMA CORPORATION",
				tin: "33344455500000",
				compensationRegular: "450000",
				compensationFlat: "0",
				taxWithheld: "45000",
			},
			{
				owner: "spouse",
				name: "EMPLOYER DELTA CORPORATION",
				tin: "44455566600000",
				compensationRegular: "150000",
				compensationFlat: "0",
				taxWithheld: "15000",
			},
		],
	}
}

export function validateBir1700Form(data: Bir1700FormData): Bir1700ValidationErrors {
	const errors: Bir1700ValidationErrors = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^\d{9,14}$/.test(data.taxpayerTin)) {
		errors.taxpayerTin = "Enter a 9 to 14 digit taxpayer TIN."
	}
	if (!/^\d{3}$/.test(data.taxpayerRdoCode)) {
		errors.taxpayerRdoCode = "Enter a three-digit RDO code."
	}
	if (!/^\d{4}$/.test(data.zipCode)) errors.zipCode = "Enter a four-digit ZIP code."
	if (!/^\d{9,14}$/.test(data.spouseTin)) errors.spouseTin = "Enter a 9 to 14 digit spouse TIN."
	if (!/^\d{3}$/.test(data.spouseRdoCode)) {
		errors.spouseRdoCode = "Enter a three-digit RDO code."
	}
	return errors
}

export function yearLabel(data: Bir1700FormData) {
	return data.year
}
