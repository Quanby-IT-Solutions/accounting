export type YesNo = "yes" | "no"
export type Party = "taxpayer" | "spouse"
export type Quarter = "first" | "second" | "third"
export type TaxRate = "graduated" | "eight-percent"
export type DeductionMethod = "itemized" | "osd"
export type TaxpayerType = "single-proprietor" | "professional" | "estate" | "trust"
export type SpouseType = "single-proprietor" | "professional" | "compensation-earner"
export type AtcCode = "II011" | "II012" | "II013" | "II014" | "II015" | "II016" | "II017"

export type TaxpayerInformation = {
	tin: string
	rdoCode: string
	type: TaxpayerType
	atc: AtcCode
	name: string
	registeredAddress: string
	zipCode: string
	dateOfBirth: string
	emailAddress: string
	citizenship: string
	foreignTaxNumber: string
	claimsForeignTaxCredits: YesNo
	taxRate: TaxRate
	deductionMethod: DeductionMethod
}

export type SpouseInformation = {
	tin: string
	rdoCode: string
	type: SpouseType
	atc: AtcCode
	name: string
	citizenship: string
	foreignTaxNumber: string
	claimsForeignTaxCredits: YesNo
	taxRate: TaxRate
	deductionMethod: DeductionMethod
}

export type GraduatedIncomeInput = {
	sales: string
	costOfSales: string
	itemizedDeductions: string
	previousQuarterTaxableIncome: string
	nonOperatingDescription: string
	nonOperatingIncome: string
	gppShare: string
}

export type EightPercentIncomeInput = {
	sales: string
	nonOperatingDescription: string
	nonOperatingIncome: string
	previousQuarterTaxableIncome: string
	allowableReduction: string
}

export type CreditsInput = {
	priorYearExcess: string
	previousQuarterPayments: string
	previousQuarterWithheld: string
	currentQuarterWithheld: string
	previouslyFiled: string
	foreignTaxCredits: string
	otherDescription: string
	otherAmount: string
}

export type PenaltiesInput = {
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

export type Bir1701QFormData = {
	year: string
	quarter: Quarter
	amendedReturn: YesNo
	numberOfAttachments: string
	taxpayer: TaxpayerInformation
	spouse: SpouseInformation
	taxpayerGraduated: GraduatedIncomeInput
	spouseGraduated: GraduatedIncomeInput
	taxpayerEightPercent: EightPercentIncomeInput
	spouseEightPercent: EightPercentIncomeInput
	taxpayerCredits: CreditsInput
	spouseCredits: CreditsInput
	taxpayerPenalties: PenaltiesInput
	spousePenalties: PenaltiesInput
	signatoryName: string
	authorizedRepresentativeTin: string
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
}

export type ComputedGraduatedIncome = {
	grossIncome: number
	itemizedDeductions: number
	osd: number
	selectedDeductions: number
	netIncome: number
	totalTaxableIncome: number
	taxDue: number
}

export type ComputedEightPercentIncome = {
	currentQuarterIncome: number
	cumulativeTaxableIncome: number
	allowableReduction: number
	taxableIncome: number
	taxDue: number
}

export type ComputedPartyTax = {
	graduated: ComputedGraduatedIncome
	eightPercent: ComputedEightPercentIncome
	selectedTaxDue: number
	totalCredits: number
	taxPayable: number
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
	return Math.round(value).toLocaleString("en-PH", { maximumFractionDigits: 0 })
}

export function calculateGraduatedTax(taxableIncome: number, year: string) {
	const income = Math.max(0, taxableIncome)
	if (Number(year) >= 2023) {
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

export function calculateGraduatedIncome(
	input: GraduatedIncomeInput,
	deductionMethod: DeductionMethod,
	year: string
): ComputedGraduatedIncome {
	const sales = amountValue(input.sales)
	const grossIncome = sales - amountValue(input.costOfSales)
	const itemizedDeductions = amountValue(input.itemizedDeductions)
	const osd = Math.max(0, sales) * 0.4
	const selectedDeductions = deductionMethod === "itemized" ? itemizedDeductions : osd
	const netIncome = grossIncome - selectedDeductions
	const totalTaxableIncome =
		netIncome +
		amountValue(input.previousQuarterTaxableIncome) +
		amountValue(input.nonOperatingIncome) +
		amountValue(input.gppShare)
	return {
		grossIncome,
		itemizedDeductions,
		osd,
		selectedDeductions,
		netIncome,
		totalTaxableIncome,
		taxDue: calculateGraduatedTax(totalTaxableIncome, year),
	}
}

export function calculateEightPercentIncome(
	input: EightPercentIncomeInput
): ComputedEightPercentIncome {
	const currentQuarterIncome = amountValue(input.sales) + amountValue(input.nonOperatingIncome)
	const cumulativeTaxableIncome =
		currentQuarterIncome + amountValue(input.previousQuarterTaxableIncome)
	const allowableReduction = amountValue(input.allowableReduction)
	const taxableIncome = cumulativeTaxableIncome - allowableReduction
	return {
		currentQuarterIncome,
		cumulativeTaxableIncome,
		allowableReduction,
		taxableIncome,
		taxDue: Math.max(0, taxableIncome) * 0.08,
	}
}

export function calculateCredits(input: CreditsInput) {
	return (
		amountValue(input.priorYearExcess) +
		amountValue(input.previousQuarterPayments) +
		amountValue(input.previousQuarterWithheld) +
		amountValue(input.currentQuarterWithheld) +
		amountValue(input.previouslyFiled) +
		amountValue(input.foreignTaxCredits) +
		amountValue(input.otherAmount)
	)
}

export function calculatePartyTax(data: Bir1701QFormData, party: Party): ComputedPartyTax {
	const information = party === "taxpayer" ? data.taxpayer : data.spouse
	const graduatedInput = party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated
	const eightPercentInput =
		party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
	const creditsInput = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const penaltiesInput = party === "taxpayer" ? data.taxpayerPenalties : data.spousePenalties
	const graduated = calculateGraduatedIncome(graduatedInput, information.deductionMethod, data.year)
	const eightPercent = calculateEightPercentIncome(eightPercentInput)
	const selectedTaxDue =
		information.taxRate === "graduated" ? graduated.taxDue : eightPercent.taxDue
	const totalCredits = calculateCredits(creditsInput)
	const taxPayable = selectedTaxDue - totalCredits
	const surcharge = amountValue(penaltiesInput.surcharge)
	const interest = amountValue(penaltiesInput.interest)
	const compromise = amountValue(penaltiesInput.compromise)
	const totalPenalties = surcharge + interest + compromise
	return {
		graduated,
		eightPercent,
		selectedTaxDue,
		totalCredits,
		taxPayable,
		surcharge,
		interest,
		compromise,
		totalPenalties,
		totalAmountPayable: taxPayable + totalPenalties,
	}
}

export function calculateAggregatePayable(data: Bir1701QFormData) {
	return (
		calculatePartyTax(data, "taxpayer").totalAmountPayable +
		calculatePartyTax(data, "spouse").totalAmountPayable
	)
}

function graduated(spouse: boolean): GraduatedIncomeInput {
	return {
		sales: spouse ? "800000" : "1500000",
		costOfSales: spouse ? "150000" : "250000",
		itemizedDeductions: spouse ? "180000" : "350000",
		previousQuarterTaxableIncome: spouse ? "150000" : "300000",
		nonOperatingDescription: spouse
			? "SPOUSE CONSULTING RETAINER"
			: "QUARTERLY CONSULTING RETAINER",
		nonOperatingIncome: spouse ? "30000" : "75000",
		gppShare: spouse ? "25000" : "50000",
	}
}

function eightPercent(spouse: boolean): EightPercentIncomeInput {
	return {
		sales: spouse ? "900000" : "1200000",
		nonOperatingDescription: spouse
			? "SPOUSE ONLINE PROFESSIONAL FEES"
			: "TAXPAYER ONLINE PROFESSIONAL FEES",
		nonOperatingIncome: "100000",
		previousQuarterTaxableIncome: spouse ? "200000" : "300000",
		allowableReduction: "250000",
	}
}

function credits(spouse: boolean): CreditsInput {
	return {
		priorYearExcess: spouse ? "10000" : "20000",
		previousQuarterPayments: spouse ? "15000" : "30000",
		previousQuarterWithheld: spouse ? "20000" : "40000",
		currentQuarterWithheld: spouse ? "25000" : "50000",
		previouslyFiled: spouse ? "5000" : "10000",
		foreignTaxCredits: spouse ? "2500" : "5000",
		otherDescription: "SPECIAL QUARTERLY CREDIT",
		otherAmount: spouse ? "2500" : "5000",
	}
}

export function createBlankBir1701QForm(): Bir1701QFormData {
	return {
		year: "2026",
		quarter: "second",
		amendedReturn: "no",
		numberOfAttachments: "08",
		taxpayer: {
			tin: "12345678900000",
			rdoCode: "045",
			type: "single-proprietor",
			atc: "II012",
			name: "JUAN QUANBY DELA CRUZ",
			registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
			zipCode: "1200",
			dateOfBirth: "1990-01-15",
			emailAddress: "ACCOUNTING@QUANBY.COM",
			citizenship: "FILIPINO",
			foreignTaxNumber: "FOREIGN-TAX-1701Q",
			claimsForeignTaxCredits: "yes",
			taxRate: "graduated",
			deductionMethod: "osd",
		},
		spouse: {
			tin: "98765432100000",
			rdoCode: "045",
			type: "professional",
			atc: "II017",
			name: "MARIA QUANBY DELA CRUZ",
			citizenship: "FILIPINO",
			foreignTaxNumber: "FOREIGN-TAX-1701Q-SPOUSE",
			claimsForeignTaxCredits: "yes",
			taxRate: "eight-percent",
			deductionMethod: "itemized",
		},
		taxpayerGraduated: graduated(false),
		spouseGraduated: graduated(true),
		taxpayerEightPercent: eightPercent(false),
		spouseEightPercent: eightPercent(true),
		taxpayerCredits: credits(false),
		spouseCredits: credits(true),
		taxpayerPenalties: { surcharge: "1000", interest: "500", compromise: "250" },
		spousePenalties: { surcharge: "500", interest: "250", compromise: "125" },
		signatoryName: "AUTHORIZED TAXPAYER",
		authorizedRepresentativeTin: "11122233300000",
		paymentRows: [
			{
				particulars: "CASH / BANK DEBIT MEMO",
				draweeBank: "QUANBY TEST BANK",
				number: "BDM-1701Q-001",
				date: "2026-08-15",
				amount: "50000",
			},
			{
				particulars: "CHECK",
				draweeBank: "QUANBY TEST BANK",
				number: "CHK-1701Q-002",
				date: "2026-08-15",
				amount: "25000",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "BIR TAX DEBIT",
				number: "TDM-1701Q-003",
				date: "2026-08-15",
				amount: "15000",
			},
			{
				particulars: "OTHER ELECTRONIC PAYMENT",
				draweeBank: "AUTHORIZED AGENT BANK",
				number: "OTH-1701Q-004",
				date: "2026-08-15",
				amount: "10000",
			},
		],
		machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1701Q-2026-001",
		receivingOfficeDetails: "MAKATI RDO RECEIVED 08/15/2026",
	}
}

export function validateBir1701QForm(data: Bir1701QFormData) {
	const errors: Record<string, string> = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^\d{9,14}$/.test(data.taxpayer.tin)) errors.taxpayerTin = "Enter a valid TIN."
	if (!data.taxpayer.name.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.taxpayer.registeredAddress.trim())
		errors.registeredAddress = "Registered address is required."
	if (!/^\d{9,14}$/.test(data.spouse.tin)) errors.spouseTin = "Enter a valid spouse TIN."
	if (!data.spouse.name.trim()) errors.spouseName = "Spouse name is required."
	if (!data.signatoryName.trim()) errors.signatoryName = "Printed signatory name is required."
	for (const [index, row] of data.paymentRows.entries()) {
		if (!row.particulars.trim()) errors[`payment-${index}-particulars`] = "Required."
		if (!row.draweeBank.trim()) errors[`payment-${index}-bank`] = "Required."
		if (!row.number.trim()) errors[`payment-${index}-number`] = "Required."
		if (!row.date) errors[`payment-${index}-date`] = "Required."
	}
	return errors
}
