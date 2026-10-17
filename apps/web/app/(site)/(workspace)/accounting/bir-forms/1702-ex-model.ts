import {
	addTaxAmounts,
	birAmountValue,
	birRateValue,
	blankBirReturn,
	manilaFilingDate,
	multiplyTaxAmounts,
	normalizeBirAmount,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

export type YesNo = "yes" | "no"
export type PeriodType = "calendar" | "fiscal"
export type DeductionMethod = "itemized" | "osd"
export type OverpaymentDisposition = "refund" | "tcc" | "carryover"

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

export type SpecialDeductionRow = {
	description: string
	legalBasis: string
	amount: string
}

export type ReconciliationRow = {
	description: string
	amount: string
}

export const ORDINARY_DEDUCTION_FIELDS = [
	["amortizations", "Amortizations"],
	["badDebts", "Bad Debts"],
	["charitableContributions", "Charitable and Contributions"],
	["depletion", "Depletion"],
	["depreciation", "Depreciation"],
	["entertainment", "Entertainment, Amusement and Recreation"],
	["fringeBenefits", "Fringe Benefits"],
	["interest", "Interest"],
	["losses", "Losses"],
	["pensionTrusts", "Pension Trusts"],
	["rental", "Rental"],
	["researchDevelopment", "Research and Development"],
	["salariesWages", "Salaries, Wages and Allowances"],
	["contributions", "SSS, GSIS, PhilHealth, HDMF and Other Contributions"],
	["taxesLicenses", "Taxes and Licenses"],
	["transportationTravel", "Transportation and Travel"],
	["janitorial", "Janitorial and Messengerial Services"],
	["professionalFees", "Professional Fees"],
	["securityServices", "Security Services"],
	["otherD", "Other Deduction D"],
	["otherE", "Other Deduction E"],
	["otherF", "Other Deduction F"],
	["otherG", "Other Deduction G"],
	["otherH", "Other Deduction H"],
	["otherI", "Other Deduction I"],
] as const

export type OrdinaryDeductionKey = (typeof ORDINARY_DEDUCTION_FIELDS)[number][0]
export type OrdinaryDeductions = Record<OrdinaryDeductionKey, string>

export type Bir1702ExFormData = {
	periodType: PeriodType
	yearEndedMonth: string
	yearEndedYear: string
	amendedReturn: YesNo
	shortPeriodReturn: YesNo
	atc: "IC011" | "IC021"
	taxpayerTin: string
	rdoCode: string
	registeredName: string
	registeredAddress: string
	zipCode: string
	dateOfIncorporation: string
	contactNumber: string
	emailAddress: string
	deductionMethod: DeductionMethod
	legalBasisOfExemption: string
	investmentPromotionAgency: string
	registeredActivity: string
	reliefEffectivityFrom: string
	reliefEffectivityTo: string
	compromisePenalty: string
	overpaymentDisposition: OverpaymentDisposition
	numberOfAttachments: string
	president: Signatory
	treasurer: Signatory
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
	sales: string
	salesReturns: string
	costOfSales: string
	otherIncome: string
	ordinaryDeductions: OrdinaryDeductions
	specialDeductions: SpecialDeductionRow[]
	priorYearExcessCredits: string
	previousQuarterPayments: string
	previousQuarterWithheld: string
	fourthQuarterWithheld: string
	foreignTaxCredits: string
	previouslyFiledPayment: string
	otherTaxCreditADescription: string
	otherTaxCreditAAmount: string
	otherTaxCreditBDescription: string
	otherTaxCreditBAmount: string
	regularIncomeTaxRate: string
	reconciliationNetIncome: string
	reconciliationAdditions: ReconciliationRow[]
	reconciliationNonTaxable: ReconciliationRow[]
	reconciliationSpecialDeductions: ReconciliationRow[]
}

export type Bir1702ExComputation = {
	netSales: number
	grossIncomeFromOperation: number
	totalGrossIncome: number
	totalOrdinaryDeductions: number
	totalSpecialDeductions: number
	totalItemizedDeductions: number
	optionalStandardDeduction: number
	selectedDeductions: number
	netTaxableIncome: number
	taxDue: number
	totalTaxCredits: number
	overpayment: number
	totalAmountPayable: number
	regularIncomeTaxOtherwiseDue: number
	specialDeductionTaxRelief: number
	totalTaxRelief: number
	reconciliationTotalAdditions: number
	reconciliationIncomeBeforeDeductions: number
	reconciliationTotalDeductions: number
	reconciliationTaxableIncome: number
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

export function yearLabel(data: Bir1702ExFormData) {
	return `${data.yearEndedMonth}/${data.yearEndedYear}`
}

function sumAmounts(values: readonly string[]) {
	return values.reduce((total, value) => addTaxAmounts(total, amountValue(value)), 0)
}

export function calculateBir1702Ex(data: Bir1702ExFormData): Bir1702ExComputation {
	const netSales = subtractTaxAmounts(amountValue(data.sales), amountValue(data.salesReturns))
	const grossIncomeFromOperation = subtractTaxAmounts(netSales, amountValue(data.costOfSales))
	const totalGrossIncome = addTaxAmounts(grossIncomeFromOperation, amountValue(data.otherIncome))
	const totalOrdinaryDeductions = sumAmounts(Object.values(data.ordinaryDeductions))
	const totalSpecialDeductions = sumAmounts(data.specialDeductions.map(row => row.amount))
	const totalItemizedDeductions = addTaxAmounts(totalOrdinaryDeductions, totalSpecialDeductions)
	const optionalStandardDeduction = multiplyTaxAmounts(Math.max(0, totalGrossIncome), 0.4, 0)
	const selectedDeductions =
		data.deductionMethod === "osd" ? optionalStandardDeduction : totalItemizedDeductions
	const netTaxableIncome = subtractTaxAmounts(totalGrossIncome, selectedDeductions)
	const taxDue = 0
	const totalTaxCredits = sumAmounts([
		data.priorYearExcessCredits,
		data.previousQuarterPayments,
		data.previousQuarterWithheld,
		data.fourthQuarterWithheld,
		data.foreignTaxCredits,
		data.previouslyFiledPayment,
		data.otherTaxCreditAAmount,
		data.otherTaxCreditBAmount,
	])
	const overpayment = subtractTaxAmounts(taxDue, totalTaxCredits)
	const totalAmountPayable = addTaxAmounts(overpayment, amountValue(data.compromisePenalty))
	const regularRate = birRateValue(data.regularIncomeTaxRate) / 100
	const regularIncomeTaxOtherwiseDue = multiplyTaxAmounts(
		Math.max(0, netTaxableIncome),
		regularRate,
		0
	)
	const specialDeductionTaxRelief = multiplyTaxAmounts(totalSpecialDeductions, regularRate, 0)
	const totalTaxRelief = addTaxAmounts(regularIncomeTaxOtherwiseDue, specialDeductionTaxRelief)
	const reconciliationTotalAdditions = addTaxAmounts(
		amountValue(data.reconciliationNetIncome),
		sumAmounts(data.reconciliationAdditions.map(row => row.amount))
	)
	const reconciliationTotalDeductions = addTaxAmounts(
		sumAmounts(data.reconciliationNonTaxable.map(row => row.amount)),
		sumAmounts(data.reconciliationSpecialDeductions.map(row => row.amount))
	)
	const reconciliationTaxableIncome = subtractTaxAmounts(
		reconciliationTotalAdditions,
		reconciliationTotalDeductions
	)

	return {
		netSales,
		grossIncomeFromOperation,
		totalGrossIncome,
		totalOrdinaryDeductions,
		totalSpecialDeductions,
		totalItemizedDeductions,
		optionalStandardDeduction,
		selectedDeductions,
		netTaxableIncome,
		taxDue,
		totalTaxCredits,
		overpayment,
		totalAmountPayable,
		regularIncomeTaxOtherwiseDue,
		specialDeductionTaxRelief,
		totalTaxRelief,
		reconciliationTotalAdditions,
		reconciliationIncomeBeforeDeductions: reconciliationTotalAdditions,
		reconciliationTotalDeductions,
		reconciliationTaxableIncome,
	}
}

export function calculateTotalAmountPayable(data: Bir1702ExFormData) {
	return calculateBir1702Ex(data).totalAmountPayable
}

export function createBlankBir1702ExForm(): Bir1702ExFormData {
	return blankBirReturn<Bir1702ExFormData>(
		{
			periodType: "calendar",
			yearEndedMonth: "12",
			yearEndedYear: "2027",
			amendedReturn: "no",
			shortPeriodReturn: "no",
			atc: "IC011",
			taxpayerTin: "12345678900000",
			rdoCode: "045",
			registeredName: "QUANBY COMMUNITY FOUNDATION INC.",
			registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
			zipCode: "1200",
			dateOfIncorporation: "2018-01-15",
			contactNumber: "09171234567",
			emailAddress: "FOUNDATION@QUANBY.COM",
			deductionMethod: "itemized",
			legalBasisOfExemption: "SECTION 30(E), NATIONAL INTERNAL REVENUE CODE",
			investmentPromotionAgency: "BUREAU OF INTERNAL REVENUE",
			registeredActivity: "NON-STOCK NON-PROFIT EDUCATIONAL PROGRAM - REG-1702EX-001",
			reliefEffectivityFrom: "2027-01-01",
			reliefEffectivityTo: "2027-12-31",
			compromisePenalty: "0",
			overpaymentDisposition: "carryover",
			numberOfAttachments: "08",
			president: {
				name: "MARIA SANTOS",
				title: "PRESIDENT",
				tin: "11122233300000",
			},
			treasurer: {
				name: "JUAN DELA CRUZ",
				title: "TREASURER",
				tin: "44455566600000",
			},
			paymentRows: [
				{
					particulars: "CASH / BANK DEBIT MEMO",
					draweeBank: "BDO1",
					number: "2E0001",
					date: "2028-04-15",
					amount: "10000",
				},
				{
					particulars: "CHECK",
					draweeBank: "BPI1",
					number: "2E0002",
					date: "2028-04-15",
					amount: "15000",
				},
				{
					particulars: "TAX DEBIT MEMO",
					draweeBank: "BIR1",
					number: "2E0003",
					date: "2028-04-15",
					amount: "5000",
				},
				{
					particulars: "ONLINE1",
					draweeBank: "AAB1",
					number: "2E0004",
					date: "2028-04-15",
					amount: "2500",
				},
			],
			machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1702EX-2027-001",
			receivingOfficeDetails: "RDO 045 RECEIVED 04/15/2028",
			sales: "3500000",
			salesReturns: "100000",
			costOfSales: "900000",
			otherIncome: "250000",
			ordinaryDeductions: {
				amortizations: "25000",
				badDebts: "15000",
				charitableContributions: "20000",
				depletion: "10000",
				depreciation: "175000",
				entertainment: "45000",
				fringeBenefits: "80000",
				interest: "60000",
				losses: "30000",
				pensionTrusts: "50000",
				rental: "180000",
				researchDevelopment: "120000",
				salariesWages: "650000",
				contributions: "85000",
				taxesLicenses: "70000",
				transportationTravel: "55000",
				janitorial: "45000",
				professionalFees: "110000",
				securityServices: "60000",
				otherD: "12000",
				otherE: "13000",
				otherF: "14000",
				otherG: "15000",
				otherH: "16000",
				otherI: "17000",
			},
			specialDeductions: [
				{
					description: "SCHOLARSHIP PROGRAM EXPENSE",
					legalBasis: "SECTION 30(E), NIRC",
					amount: "100000",
				},
				{
					description: "COMMUNITY LIVELIHOOD PROGRAM",
					legalBasis: "RA 8425",
					amount: "80000",
				},
				{
					description: "DISASTER RELIEF PROGRAM",
					legalBasis: "RA 10121",
					amount: "60000",
				},
				{
					description: "EDUCATIONAL FACILITY SUPPORT",
					legalBasis: "RA 10963",
					amount: "40000",
				},
			],
			priorYearExcessCredits: "50000",
			previousQuarterPayments: "25000",
			previousQuarterWithheld: "30000",
			fourthQuarterWithheld: "20000",
			foreignTaxCredits: "10000",
			previouslyFiledPayment: "5000",
			otherTaxCreditADescription: "INPUT TAX ADJUSTMENT",
			otherTaxCreditAAmount: "15000",
			otherTaxCreditBDescription: "PRIOR PERIOD CREDIT",
			otherTaxCreditBAmount: "10000",
			regularIncomeTaxRate: "25",
			reconciliationNetIncome: "550000",
			reconciliationAdditions: [
				{ description: "NON-DEDUCTIBLE REPRESENTATION EXPENSE", amount: "45000" },
				{ description: "UNREALIZED FOREIGN EXCHANGE LOSS", amount: "30000" },
			],
			reconciliationNonTaxable: [
				{ description: "DONATION INCOME - RESTRICTED FUND", amount: "80000" },
				{ description: "INTEREST INCOME SUBJECT TO FINAL TAX", amount: "25000" },
			],
			reconciliationSpecialDeductions: [
				{ description: "SCHOLARSHIP PROGRAM DEDUCTION", amount: "40000" },
				{ description: "DISASTER RELIEF SPECIAL DEDUCTION", amount: "20000" },
			],
		},
		{ periodType: "calendar", yearEndedMonth: "12", yearEndedYear: manilaFilingDate().year }
	)
}

export function validateBir1702ExForm(data: Bir1702ExFormData) {
	const errors: Record<string, string> = {}
	if (!/^(0[1-9]|1[0-2])$/.test(data.yearEndedMonth))
		errors.yearEndedMonth = "Enter a two-digit month."
	if (!/^\d{4}$/.test(data.yearEndedYear)) errors.yearEndedYear = "Enter a four-digit year."
	if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.taxpayerTin)) errors.taxpayerTin = "Enter a valid TIN."
	if (!/^\d{3}$/.test(data.rdoCode)) errors.rdoCode = "Enter a three-digit RDO code."
	if (!data.registeredName.trim()) errors.registeredName = "Registered name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (!data.legalBasisOfExemption.trim()) errors.legalBasis = "Legal basis is required."
	if (!data.president.name.trim()) errors.presidentName = "President name is required."
	if (!data.treasurer.name.trim()) errors.treasurerName = "Treasurer name is required."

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
		...validateBirRelationships(data, "1702-ex"),
	}
}
