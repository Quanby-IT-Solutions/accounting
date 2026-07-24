export type YesNo = "yes" | "no"
export type Party = "taxpayer" | "spouse"
export type CivilStatus = "single" | "married" | "legally-separated" | "widowed"
export type FilingStatus = "joint" | "separate" | "not-applicable"
export type SourceOfIncome = "business" | "profession" | "mixed" | "compensation"
export type TaxRate = "graduated" | "eight-percent" | "exempt" | "special"
export type DeductionMethod = "itemized" | "osd"
export type OverpaymentChoice = "refund" | "tcc" | "carryover"

export type PartyInformation = {
	tin: string
	rdoCode: string
	name: string
	emailAddress: string
	contactNumber: string
	sourceOfIncome: SourceOfIncome
	taxRate: TaxRate
	legalBasis: string
	agency: string
	registeredActivity: string
	effectivityFrom: string
	effectivityTo: string
	deductionMethod: DeductionMethod
	atc: string
	atcDescription: string
}

export type CompensationInput = {
	grossIncome: string
	nonTaxableIncome: string
}

export type BusinessInput = {
	sales: string
	returns: string
	costOfSales: string
	ordinaryDeductions: string
	specialDeductions: string
	nolco: string
	otherIncome: string
	specialRate: string
}

export type EightPercentInput = {
	sales: string
	otherIncome: string
}

export type CreditsInput = {
	priorYearExcess: string
	firstThreeQuarterPayments: string
	firstThreeQuarterWithheld: string
	fourthQuarterWithheld: string
	form2316Withheld: string
	previouslyFiled: string
	foreignTaxNumber: string
	foreignTaxCredits: string
	specialTaxCredits: string
	otherDescription: string
	otherAmount: string
}

export type PayableInput = {
	otherAgencyShare: string
	secondInstallment: string
	surcharge: string
	interest: string
	compromise: string
}

export type PaymentRow = {
	particulars: string
	draweeBank: string
	number: string
	date: string
	amount: string
}

export type Bir1701MsFormData = {
	filingMonth: string
	year: string
	amendedReturn: YesNo
	shortPeriodReturn: YesNo
	civilStatus: CivilStatus
	filingStatus: FilingStatus
	taxpayer: PartyInformation
	spouse: PartyInformation
	taxpayerCompensation: CompensationInput
	spouseCompensation: CompensationInput
	taxpayerBusiness: BusinessInput
	spouseBusiness: BusinessInput
	taxpayerEightPercent: EightPercentInput
	spouseEightPercent: EightPercentInput
	taxpayerCredits: CreditsInput
	spouseCredits: CreditsInput
	taxpayerPayable: PayableInput
	spousePayable: PayableInput
	overpaymentChoice: OverpaymentChoice
	refundAmount: string
	tccAmount: string
	carryoverAmount: string
	agreed: boolean
	signatoryName: string
	authorizedRepresentativeTin: string
	numberOfAttachments: string
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
	taxpayerTaxRelief: string
	spouseTaxRelief: string
}

export type ComputedParty = {
	taxableCompensation: number
	compensationTaxDue: number
	netSales: number
	grossIncome: number
	totalItemizedDeductions: number
	osd: number
	netIncome: number
	taxableBusinessIncome: number
	totalTaxableIncome: number
	specialTaxDue: number
	regularTaxDue: number
	eightPercentTotalIncome: number
	eightPercentReduction: number
	eightPercentTaxableIncome: number
	eightPercentTaxDue: number
	selectedRegularTaxDue: number
	totalTaxDue: number
	totalCredits: number
	taxPayable: number
	amountAfterInstallment: number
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
	return Math.round(value).toLocaleString("en-PH", { maximumFractionDigits: 0 })
}

export function calculateGraduatedTax(taxableIncome: number) {
	const income = Math.max(0, taxableIncome)
	if (income <= 250_000) return 0
	if (income <= 400_000) return (income - 250_000) * 0.15
	if (income <= 800_000) return 22_500 + (income - 400_000) * 0.2
	if (income <= 2_000_000) return 102_500 + (income - 800_000) * 0.25
	if (income <= 8_000_000) return 402_500 + (income - 2_000_000) * 0.3
	return 2_202_500 + (income - 8_000_000) * 0.35
}

export function calculateCredits(input: CreditsInput) {
	return (
		amountValue(input.priorYearExcess) +
		amountValue(input.firstThreeQuarterPayments) +
		amountValue(input.firstThreeQuarterWithheld) +
		amountValue(input.fourthQuarterWithheld) +
		amountValue(input.form2316Withheld) +
		amountValue(input.previouslyFiled) +
		amountValue(input.foreignTaxCredits) +
		amountValue(input.specialTaxCredits) +
		amountValue(input.otherAmount)
	)
}

export function calculateParty(data: Bir1701MsFormData, party: Party): ComputedParty {
	const information = data[party]
	const compensation = party === "taxpayer" ? data.taxpayerCompensation : data.spouseCompensation
	const business = party === "taxpayer" ? data.taxpayerBusiness : data.spouseBusiness
	const eightPercent = party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
	const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const payable = party === "taxpayer" ? data.taxpayerPayable : data.spousePayable

	const taxableCompensation = Math.max(
		0,
		amountValue(compensation.grossIncome) - amountValue(compensation.nonTaxableIncome)
	)
	const compensationTaxDue = calculateGraduatedTax(taxableCompensation)
	const netSales = amountValue(business.sales) - amountValue(business.returns)
	const grossIncome = netSales - amountValue(business.costOfSales)
	const totalItemizedDeductions =
		amountValue(business.ordinaryDeductions) +
		amountValue(business.specialDeductions) +
		amountValue(business.nolco)
	const osd = Math.max(0, netSales) * 0.4
	const deduction = information.deductionMethod === "itemized" ? totalItemizedDeductions : osd
	const netIncome = grossIncome - deduction
	const taxableBusinessIncome = netIncome + amountValue(business.otherIncome)
	const totalTaxableIncome = taxableCompensation + taxableBusinessIncome
	const specialTaxDue =
		information.taxRate === "special"
			? Math.max(0, grossIncome) * (amountValue(business.specialRate) / 100)
			: 0
	const regularTaxDue =
		information.taxRate === "graduated" ? calculateGraduatedTax(totalTaxableIncome) : 0

	const eightPercentTotalIncome =
		amountValue(eightPercent.sales) + amountValue(eightPercent.otherIncome)
	const hasCompensation = information.sourceOfIncome === "mixed"
	const eightPercentReduction = hasCompensation ? 0 : 250_000
	const eightPercentTaxableIncome = Math.max(0, eightPercentTotalIncome - eightPercentReduction)
	const eightPercentTaxDue = eightPercentTaxableIncome * 0.08
	const selectedRegularTaxDue =
		information.taxRate === "eight-percent"
			? compensationTaxDue + eightPercentTaxDue
			: regularTaxDue
	const netSpecialTaxDue = Math.max(0, specialTaxDue - amountValue(payable.otherAgencyShare))
	const totalTaxDue = netSpecialTaxDue + selectedRegularTaxDue
	const totalCredits = calculateCredits(credits)
	const taxPayable = totalTaxDue - totalCredits
	const amountAfterInstallment = taxPayable - amountValue(payable.secondInstallment)
	const totalPenalties =
		amountValue(payable.surcharge) + amountValue(payable.interest) + amountValue(payable.compromise)
	const totalAmountPayable = amountAfterInstallment + totalPenalties

	return {
		taxableCompensation,
		compensationTaxDue,
		netSales,
		grossIncome,
		totalItemizedDeductions,
		osd,
		netIncome,
		taxableBusinessIncome,
		totalTaxableIncome,
		specialTaxDue,
		regularTaxDue,
		eightPercentTotalIncome,
		eightPercentReduction,
		eightPercentTaxableIncome,
		eightPercentTaxDue,
		selectedRegularTaxDue,
		totalTaxDue,
		totalCredits,
		taxPayable,
		amountAfterInstallment,
		totalPenalties,
		totalAmountPayable,
	}
}

export function calculateAggregatePayable(data: Bir1701MsFormData) {
	return (
		calculateParty(data, "taxpayer").totalAmountPayable +
		calculateParty(data, "spouse").totalAmountPayable
	)
}

function partyInformation(spouse: boolean): PartyInformation {
	return {
		tin: spouse ? "98765432100000" : "12345678900000",
		rdoCode: "045",
		name: spouse ? "MARIA QUANBY DELA CRUZ" : "JUAN QUANBY DELA CRUZ",
		emailAddress: spouse ? "MARIA@QUANBY.COM" : "ACCOUNTING@QUANBY.COM",
		contactNumber: spouse ? "09179876543" : "09171234567",
		sourceOfIncome: "mixed",
		taxRate: "graduated",
		legalBasis: "CREATE LAW TAX INCENTIVE",
		agency: "BOARD OF INVESTMENTS",
		registeredActivity: "SOFTWARE CONSULTING SERVICES",
		effectivityFrom: "2024-01-01",
		effectivityTo: "2028-12-31",
		deductionMethod: "osd",
		atc: spouse ? "II013" : "II013",
		atcDescription: "MIXED INCOME - GRADUATED IT RATES",
	}
}

function business(spouse: boolean): BusinessInput {
	return {
		sales: spouse ? "700000" : "1500000",
		returns: spouse ? "50000" : "100000",
		costOfSales: spouse ? "100000" : "250000",
		ordinaryDeductions: spouse ? "120000" : "250000",
		specialDeductions: spouse ? "20000" : "50000",
		nolco: spouse ? "15000" : "30000",
		otherIncome: spouse ? "35000" : "75000",
		specialRate: spouse ? "5" : "5",
	}
}

function credits(spouse: boolean): CreditsInput {
	return {
		priorYearExcess: spouse ? "10000" : "20000",
		firstThreeQuarterPayments: spouse ? "15000" : "30000",
		firstThreeQuarterWithheld: spouse ? "20000" : "40000",
		fourthQuarterWithheld: spouse ? "25000" : "50000",
		form2316Withheld: spouse ? "15000" : "30000",
		previouslyFiled: spouse ? "5000" : "10000",
		foreignTaxNumber: "FOREIGN-TAX-1701MS",
		foreignTaxCredits: spouse ? "2500" : "5000",
		specialTaxCredits: spouse ? "3000" : "6000",
		otherDescription: "SPECIAL CREDIT INCENTIVE",
		otherAmount: spouse ? "2500" : "5000",
	}
}

export function createBlankBir1701MsForm(): Bir1701MsFormData {
	return {
		filingMonth: "12",
		year: "2026",
		amendedReturn: "no",
		shortPeriodReturn: "no",
		civilStatus: "married",
		filingStatus: "joint",
		taxpayer: partyInformation(false),
		spouse: partyInformation(true),
		taxpayerCompensation: { grossIncome: "900000", nonTaxableIncome: "100000" },
		spouseCompensation: { grossIncome: "600000", nonTaxableIncome: "50000" },
		taxpayerBusiness: business(false),
		spouseBusiness: business(true),
		taxpayerEightPercent: { sales: "1100000", otherIncome: "100000" },
		spouseEightPercent: { sales: "900000", otherIncome: "100000" },
		taxpayerCredits: credits(false),
		spouseCredits: credits(true),
		taxpayerPayable: {
			otherAgencyShare: "2500",
			secondInstallment: "10000",
			surcharge: "1000",
			interest: "500",
			compromise: "250",
		},
		spousePayable: {
			otherAgencyShare: "1500",
			secondInstallment: "5000",
			surcharge: "500",
			interest: "250",
			compromise: "125",
		},
		overpaymentChoice: "refund",
		refundAmount: "10000",
		tccAmount: "5000",
		carryoverAmount: "2500",
		agreed: true,
		signatoryName: "AUTHORIZED TAXPAYER",
		authorizedRepresentativeTin: "11122233300000",
		numberOfAttachments: "8",
		paymentRows: [
			{
				particulars: "CASH / BANK DEBIT ADVICE",
				draweeBank: "QUANBY TEST BANK",
				number: "BDA-1701MS-001",
				date: "2027-04-15",
				amount: "50000",
			},
			{
				particulars: "CHECK",
				draweeBank: "QUANBY TEST BANK",
				number: "CHK-1701MS-002",
				date: "2027-04-15",
				amount: "25000",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "BIR TAX DEBIT",
				number: "TDM-1701MS-003",
				date: "2027-04-15",
				amount: "15000",
			},
			{
				particulars: "OTHER ELECTRONIC PAYMENT",
				draweeBank: "AUTHORIZED AGENT BANK",
				number: "OTH-1701MS-004",
				date: "2027-04-15",
				amount: "10000",
			},
		],
		machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1701MS-2026-001",
		receivingOfficeDetails: "MAKATI RDO RECEIVED 04/15/2027",
		taxpayerTaxRelief: "15000",
		spouseTaxRelief: "7500",
	}
}

export function validateBir1701MsForm(data: Bir1701MsFormData) {
	const errors: Partial<Record<string, string>> = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^(0[1-9]|1[0-2])$/.test(data.filingMonth)) errors.filingMonth = "Enter MM."
	if (data.taxpayer.tin.replace(/\D/g, "").length < 9) errors.taxpayerTin = "Enter a valid TIN."
	if (!data.taxpayer.name.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.signatoryName.trim()) errors.signatoryName = "Signatory name is required."
	return errors
}
