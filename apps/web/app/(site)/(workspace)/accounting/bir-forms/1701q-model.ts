import {
	addTaxAmounts,
	birAmountValue,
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

export function calculateGraduatedTax(taxableIncome: number, year: string) {
	return graduatedIncomeTax(taxableIncome, year, 0)
}

export function calculateGraduatedIncome(
	input: GraduatedIncomeInput,
	deductionMethod: DeductionMethod,
	year: string
): ComputedGraduatedIncome {
	const sales = amountValue(input.sales)
	const grossIncome = subtractTaxAmounts(
		sales,
		deductionMethod === "itemized" ? amountValue(input.costOfSales) : 0
	)
	const itemizedDeductions = amountValue(input.itemizedDeductions)
	const osd = multiplyTaxAmounts(Math.max(0, sales), 0.4, 0)
	const selectedDeductions = deductionMethod === "itemized" ? itemizedDeductions : osd
	const netIncome = subtractTaxAmounts(grossIncome, selectedDeductions)
	const totalTaxableIncome = addTaxAmounts(
		netIncome,
		amountValue(input.previousQuarterTaxableIncome),
		amountValue(input.nonOperatingIncome),
		amountValue(input.gppShare)
	)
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
	const currentQuarterIncome = addTaxAmounts(
		amountValue(input.sales),
		amountValue(input.nonOperatingIncome)
	)
	const cumulativeTaxableIncome = addTaxAmounts(
		currentQuarterIncome,
		amountValue(input.previousQuarterTaxableIncome)
	)
	const allowableReduction = amountValue(input.allowableReduction)
	const taxableIncome = subtractTaxAmounts(cumulativeTaxableIncome, allowableReduction)
	return {
		currentQuarterIncome,
		cumulativeTaxableIncome,
		allowableReduction,
		taxableIncome,
		taxDue: multiplyTaxAmounts(Math.max(0, taxableIncome), 0.08, 0),
	}
}

export function calculateCredits(input: CreditsInput) {
	return addTaxAmounts(
		amountValue(input.priorYearExcess),
		amountValue(input.previousQuarterPayments),
		amountValue(input.previousQuarterWithheld),
		amountValue(input.currentQuarterWithheld),
		amountValue(input.previouslyFiled),
		amountValue(input.foreignTaxCredits),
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
	const taxPayable = subtractTaxAmounts(selectedTaxDue, totalCredits)
	const surcharge = amountValue(penaltiesInput.surcharge)
	const interest = amountValue(penaltiesInput.interest)
	const compromise = amountValue(penaltiesInput.compromise)
	const totalPenalties = addTaxAmounts(surcharge, interest, compromise)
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
		totalAmountPayable: addTaxAmounts(taxPayable, totalPenalties),
	}
}

export function calculateAggregatePayable(data: Bir1701QFormData) {
	return addTaxAmounts(
		calculatePartyTax(data, "taxpayer").totalAmountPayable,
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
	return blankBirReturn<Bir1701QFormData>(
		{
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
				emailAddress: "TAX@QUANBY.COM",
				citizenship: "FILIPINO",
				foreignTaxNumber: "FTAX-1701Q",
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
				foreignTaxNumber: "SFTAX-1701Q",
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
					draweeBank: "BDO01",
					number: "1701QBD001",
					date: "2026-08-15",
					amount: "50000",
				},
				{
					particulars: "CHECK",
					draweeBank: "BPI01",
					number: "1701QCK002",
					date: "2026-08-15",
					amount: "25000",
				},
				{
					particulars: "TAX DEBIT MEMO",
					draweeBank: "BIR01",
					number: "1701QTD003",
					date: "2026-08-15",
					amount: "15000",
				},
				{
					particulars: "ONLINE",
					draweeBank: "AAB01",
					number: "1701QOT004",
					date: "2026-08-15",
					amount: "10000",
				},
			],
			machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1701Q-2026-001",
			receivingOfficeDetails: "MAKATI RDO RECEIVED 08/15/2026",
		},
		{
			year: manilaFilingDate().year,
			quarter: (["first", "second", "third"] as const)[Math.min(manilaFilingDate().quarter, 2)]!,
		}
	)
}

/** Default selectors and citizenship alone do not indicate a spouse return. */
export function hasBir1701QSpouse(data: Bir1701QFormData) {
	return (
		[
			data.spouse.tin,
			data.spouse.name,
			data.spouse.rdoCode,
			data.spouse.foreignTaxNumber,
			data.spouseGraduated.nonOperatingDescription,
			data.spouseEightPercent.nonOperatingDescription,
			data.spouseCredits.otherDescription,
		].some(value => Boolean(value.trim())) ||
		[data.spouseGraduated, data.spouseEightPercent, data.spouseCredits, data.spousePenalties].some(
			input => Object.values(input).some(value => /^-?\d/.test(value) && amountValue(value) !== 0)
		)
	)
}

export function validateBir1701QForm(data: Bir1701QFormData) {
	const errors: Record<string, string> = {}
	if (!/^\d{4}$/.test(data.year) || Number(data.year) < 2018 || Number(data.year) > 9999)
		errors.year = "Enter a year between 2018 and 9999."
	if (!["first", "second", "third"].includes(data.quarter))
		errors.quarter = "Select the first, second, or third quarter."
	if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.taxpayer.tin))
		errors.taxpayerTin = "Enter a valid TIN."
	if (!data.taxpayer.name.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.taxpayer.registeredAddress.trim())
		errors.registeredAddress = "Registered address is required."

	if (hasBir1701QSpouse(data)) {
		if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.spouse.tin))
			errors.spouseTin = "Enter a valid spouse TIN."
		if (!data.spouse.name.trim()) errors.spouseName = "Spouse name is required."
	}

	if (!data.signatoryName.trim()) errors.signatoryName = "Printed signatory name is required."

	for (const [index, row] of data.paymentRows.entries()) {
		if (
			![row.draweeBank, row.number, row.date].some(value => value.trim()) &&
			amountValue(row.amount) === 0
		)
			continue
		for (const key of ["particulars", "draweeBank", "number", "date"] as const) {
			if (!row[key].trim())
				errors[`paymentRows[${index}].${key}`] =
					"Complete the payment details for this populated row."
		}
	}

	return {
		...errors,
		...validateBirAmounts(data, true),
		...validateBirRelationships(data, "1701q"),
	}
}
