import {
	addTaxAmounts,
	birAmountValue,
	birRateValue,
	blankBirReturn,
	graduatedIncomeTax,
	manilaFilingDate,
	multiplyTaxAmounts,
	normalizeBirAmount,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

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
	specialAndCompensationTaxDue: number
	netSpecialTaxDue: number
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
	return birAmountValue(value, 0)
}

export function normalizeWholeAmount(value: string) {
	return normalizeBirAmount(value, true)
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

export function formatWhole(value: number) {
	return Math.round(value).toLocaleString("en-PH", { maximumFractionDigits: 0 })
}

export function calculateGraduatedTax(taxableIncome: number) {
	return graduatedIncomeTax(taxableIncome, "2023", 0)
}

export function calculateCredits(input: CreditsInput) {
	return addTaxAmounts(
		amountValue(input.priorYearExcess),
		amountValue(input.firstThreeQuarterPayments),
		amountValue(input.firstThreeQuarterWithheld),
		amountValue(input.fourthQuarterWithheld),
		amountValue(input.form2316Withheld),
		amountValue(input.previouslyFiled),
		amountValue(input.foreignTaxCredits),
		amountValue(input.specialTaxCredits),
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
		subtractTaxAmounts(
			amountValue(compensation.grossIncome),
			amountValue(compensation.nonTaxableIncome)
		)
	)
	const compensationTaxDue = calculateGraduatedTax(taxableCompensation)
	const netSales = subtractTaxAmounts(amountValue(business.sales), amountValue(business.returns))
	const grossIncome = subtractTaxAmounts(
		netSales,
		information.deductionMethod === "itemized" ? amountValue(business.costOfSales) : 0
	)
	const totalItemizedDeductions = addTaxAmounts(
		amountValue(business.ordinaryDeductions),
		amountValue(business.specialDeductions),
		amountValue(business.nolco)
	)
	const osd = multiplyTaxAmounts(Math.max(0, netSales), 0.4, 0)
	const deduction = information.deductionMethod === "itemized" ? totalItemizedDeductions : osd
	const netIncome = subtractTaxAmounts(grossIncome, deduction)
	const taxableBusinessIncome = addTaxAmounts(netIncome, amountValue(business.otherIncome))
	const totalTaxableIncome = addTaxAmounts(taxableCompensation, taxableBusinessIncome)
	const specialTaxDue =
		information.taxRate === "special"
			? multiplyTaxAmounts(Math.max(0, grossIncome), birRateValue(business.specialRate) / 100, 0)
			: 0
	const regularTaxDue =
		information.taxRate === "graduated" ? calculateGraduatedTax(totalTaxableIncome) : 0

	const eightPercentTotalIncome = addTaxAmounts(
		amountValue(eightPercent.sales),
		amountValue(eightPercent.otherIncome)
	)
	const hasCompensation =
		information.sourceOfIncome === "mixed" ||
		information.sourceOfIncome === "compensation" ||
		amountValue(compensation.grossIncome) > 0
	const eightPercentReduction = hasCompensation ? 0 : 250_000
	const eightPercentTaxableIncome = Math.max(
		0,
		subtractTaxAmounts(eightPercentTotalIncome, eightPercentReduction)
	)
	const eightPercentTaxDue = multiplyTaxAmounts(eightPercentTaxableIncome, 0.08, 0)
	const selectedRegularTaxDue =
		information.taxRate === "eight-percent"
			? addTaxAmounts(compensationTaxDue, eightPercentTaxDue)
			: regularTaxDue
	const specialAndCompensationTaxDue =
		information.taxRate === "special" || information.taxRate === "exempt"
			? addTaxAmounts(compensationTaxDue, specialTaxDue)
			: 0
	const netSpecialTaxDue = subtractTaxAmounts(
		specialAndCompensationTaxDue,
		amountValue(payable.otherAgencyShare)
	)
	const totalTaxDue = addTaxAmounts(netSpecialTaxDue, selectedRegularTaxDue)
	const totalCredits = calculateCredits(credits)
	const taxPayable = subtractTaxAmounts(totalTaxDue, totalCredits)
	const amountAfterInstallment = subtractTaxAmounts(
		taxPayable,
		amountValue(payable.secondInstallment)
	)
	const totalPenalties = addTaxAmounts(
		amountValue(payable.surcharge),
		amountValue(payable.interest),
		amountValue(payable.compromise)
	)
	const totalAmountPayable = addTaxAmounts(amountAfterInstallment, totalPenalties)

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
		specialAndCompensationTaxDue,
		netSpecialTaxDue,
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
	return addTaxAmounts(
		calculateParty(data, "taxpayer").totalAmountPayable,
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
	return blankBirReturn<Bir1701MsFormData>(
		{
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
					draweeBank: "BDO1",
					number: "17MS0001",
					date: "2027-04-15",
					amount: "50000",
				},
				{
					particulars: "CHECK",
					draweeBank: "BPI1",
					number: "17MS0002",
					date: "2027-04-15",
					amount: "25000",
				},
				{
					particulars: "TAX DEBIT MEMO",
					draweeBank: "BIR1",
					number: "17MS0003",
					date: "2027-04-15",
					amount: "15000",
				},
				{
					particulars: "ONLINE",
					draweeBank: "AAB1",
					number: "17MS0004",
					date: "2027-04-15",
					amount: "10000",
				},
			],
			machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1701MS-2026-001",
			receivingOfficeDetails: "MAKATI RDO RECEIVED 04/15/2027",
			taxpayerTaxRelief: "15000",
			spouseTaxRelief: "7500",
		},
		{
			year: manilaFilingDate().year,
			filingMonth: "12",
			civilStatus: "single",
			filingStatus: "not-applicable",
			agreed: false,
		}
	)
}

export function validateBir1701MsForm(data: Bir1701MsFormData) {
	const errors: Partial<Record<string, string>> = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^(0[1-9]|1[0-2])$/.test(data.filingMonth)) errors.filingMonth = "Enter MM."
	if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.taxpayer.tin))
		errors.taxpayerTin = "Enter a valid TIN."
	if (!data.taxpayer.name.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.signatoryName.trim()) errors.signatoryName = "Signatory name is required."
	for (const party of ["taxpayer", "spouse"] as const) {
		const computed = calculateParty(data, party)
		const payable = data[`${party}Payable`]
		if (amountValue(payable.otherAgencyShare) > computed.specialAndCompensationTaxDue)
			errors[`${party}Payable.otherAgencyShare`] =
				"The agency share cannot exceed the special/preferential income tax due."
		if (
			amountValue(payable.secondInstallment) >
			Math.max(0, Math.min(computed.taxPayable, computed.totalTaxDue / 2))
		)
			errors[`${party}Payable.secondInstallment`] =
				"The second installment cannot exceed the unpaid tax or 50% of income tax due."
	}

	return {
		...errors,
		...validateBirAmounts(data, true),
		...validateBirRelationships(data, "1701-ms"),
	}
}
