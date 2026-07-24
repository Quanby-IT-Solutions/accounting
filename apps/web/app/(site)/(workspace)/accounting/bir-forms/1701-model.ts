export type YesNo = "yes" | "no"
export type Party = "taxpayer" | "spouse"
export type TaxpayerType =
	| "single-proprietor"
	| "professional"
	| "estate"
	| "trust"
	| "compensation-earner"
export type AtcCode = "II011" | "II012" | "II013" | "II014" | "II015" | "II016" | "II017"
export type TaxRate = "graduated" | "eight-percent"
export type DeductionMethod = "itemized" | "osd"
export type CivilStatus = "single" | "married" | "legally-separated" | "widowed"
export type FilingStatus = "joint" | "separate"
export type OverpaymentChoice = "refund" | "tcc" | "carryover"

export const ORDINARY_DEDUCTION_LABELS = [
	["amortizations", "Amortizations"],
	["badDebts", "Bad Debts"],
	["charitableContributions", "Charitable and Other Contributions"],
	["depletion", "Depletion"],
	["depreciation", "Depreciation"],
	["entertainment", "Entertainment, Amusement and Recreation"],
	["fringeBenefits", "Fringe Benefits"],
	["interest", "Interest"],
	["losses", "Losses"],
	["pensionTrusts", "Pension Trusts"],
	["rental", "Rental"],
	["researchDevelopment", "Research and Development"],
	["salaries", "Salaries, Wages and Allowances"],
	["contributions", "SSS, GSIS, Philhealth, HDMF and Other Contributions"],
	["taxesLicenses", "Taxes and Licenses"],
	["transportation", "Transportation and Travel"],
	["janitorial", "Janitorial and Messengerial Services"],
	["professionalFees", "Professional Fees"],
	["securityServices", "Security Services"],
	["other", "Other Deduction"],
] as const

export type OrdinaryDeductionKey = (typeof ORDINARY_DEDUCTION_LABELS)[number][0]
export type OrdinaryDeductions = Record<OrdinaryDeductionKey, string> & {
	otherDescription: string
}

export type EmployerRow = {
	owner: Party
	name: string
	tin: string
	compensationIncome: string
	taxWithheld: string
}

export type GraduatedBusinessInput = {
	sales: string
	returns: string
	costOfSales: string
	other1Description: string
	other1Amount: string
	other2Description: string
	other2Amount: string
	gppShare: string
}

export type EightPercentBusinessInput = {
	sales: string
	otherDescription: string
	otherAmount: string
}

export type SpecialDeductionRow = {
	description: string
	legalBasis: string
	amount: string
}

export type NolcoRow = {
	yearIncurred: string
	amount: string
	appliedPrevious: string
	expired: string
	appliedCurrent: string
}

export type CreditsInput = {
	priorYearExcess: string
	firstThreeQuarterPayments: string
	firstThreeQuarterWithheld: string
	fourthQuarterWithheld: string
	previouslyFiled: string
	foreignTaxCredits: string
	specialTaxCredit: string
	otherDescription: string
	otherAmount: string
}

export type TaxReliefInput = {
	specialRegularTaxOtherwiseDue: string
	specialDeductionTaxRelief: string
	specialIncomeTaxDue: string
	exemptRegularTaxOtherwiseDue: string
	exemptDeductionTaxRelief: string
}

export type ReconciliationRow = {
	description: string
	amount: string
}

export type ReconciliationInput = {
	netIncomePerBooks: string
	nonDeductible: [ReconciliationRow, ReconciliationRow, ReconciliationRow]
	nonTaxable: [ReconciliationRow, ReconciliationRow]
	specialDeductions: [ReconciliationRow, ReconciliationRow]
}

export type PayableInput = {
	secondInstallment: string
	interest: string
	surcharge: string
	compromise: string
}

export type PaymentRow = {
	draweeBank: string
	number: string
	date: string
	amount: string
}

export type Bir1701FormData = {
	year: string
	amendedReturn: YesNo
	shortPeriodReturn: YesNo
	taxpayerTin: string
	taxpayerRdoCode: string
	taxpayerType: TaxpayerType
	taxpayerAtc: AtcCode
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
	taxpayerExemptIncome: YesNo
	taxpayerSpecialRateIncome: YesNo
	taxpayerTaxRate: TaxRate
	taxpayerDeductionMethod: DeductionMethod
	spouseTin: string
	spouseRdoCode: string
	spouseType: TaxpayerType
	spouseAtc: AtcCode
	spouseName: string
	spouseContactNumber: string
	spouseCitizenship: string
	spouseClaimsForeignTaxCredits: YesNo
	spouseForeignTaxNumber: string
	spouseExemptIncome: YesNo
	spouseSpecialRateIncome: YesNo
	spouseTaxRate: TaxRate
	spouseDeductionMethod: DeductionMethod
	employers: [EmployerRow, EmployerRow]
	taxpayerNonTaxableCompensation: string
	spouseNonTaxableCompensation: string
	taxpayerGraduated: GraduatedBusinessInput
	spouseGraduated: GraduatedBusinessInput
	taxpayerEightPercent: EightPercentBusinessInput
	spouseEightPercent: EightPercentBusinessInput
	taxpayerOrdinaryDeductions: OrdinaryDeductions
	spouseOrdinaryDeductions: OrdinaryDeductions
	taxpayerSpecialDeductions: [SpecialDeductionRow, SpecialDeductionRow]
	spouseSpecialDeductions: [SpecialDeductionRow, SpecialDeductionRow]
	taxpayerNolco: [NolcoRow, NolcoRow, NolcoRow, NolcoRow]
	spouseNolco: [NolcoRow, NolcoRow, NolcoRow, NolcoRow]
	taxpayerSpecialRateTaxDue: string
	spouseSpecialRateTaxDue: string
	taxpayerGovernmentAgencyShare: string
	spouseGovernmentAgencyShare: string
	taxpayerCredits: CreditsInput
	spouseCredits: CreditsInput
	taxpayerTaxRelief: TaxReliefInput
	spouseTaxRelief: TaxReliefInput
	taxpayerReconciliation: ReconciliationInput
	spouseReconciliation: ReconciliationInput
	taxpayerPayable: PayableInput
	spousePayable: PayableInput
	overpaymentChoice: OverpaymentChoice
	signatoryName: string
	numberOfAttachments: string
	paymentRows: [PaymentRow, PaymentRow, PaymentRow]
	otherPaymentParticulars: string
	otherPaymentDraweeBank: string
	otherPaymentNumber: string
	otherPaymentDate: string
	otherPaymentAmount: string
	machineValidationDetails: string
	receivingOfficeDetails: string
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

export function calculateCompensation(data: Bir1701FormData, party: Party) {
	const gross = data.employers
		.filter(row => row.owner === party)
		.reduce((sum, row) => sum + amountValue(row.compensationIncome), 0)
	const withheld = data.employers
		.filter(row => row.owner === party)
		.reduce((sum, row) => sum + amountValue(row.taxWithheld), 0)
	const nonTaxable = amountValue(
		party === "taxpayer" ? data.taxpayerNonTaxableCompensation : data.spouseNonTaxableCompensation
	)
	const taxable = gross - nonTaxable
	return {
		gross,
		withheld,
		nonTaxable,
		taxable,
		taxDue: calculateGraduatedTax(taxable, data.year),
	}
}

export function calculateOrdinaryDeductions(data: Bir1701FormData, party: Party) {
	const deductions =
		party === "taxpayer" ? data.taxpayerOrdinaryDeductions : data.spouseOrdinaryDeductions
	return ORDINARY_DEDUCTION_LABELS.reduce((sum, [key]) => sum + amountValue(deductions[key]), 0)
}

export function calculateSpecialDeductions(data: Bir1701FormData, party: Party) {
	const rows = party === "taxpayer" ? data.taxpayerSpecialDeductions : data.spouseSpecialDeductions
	return rows.reduce((sum, row) => sum + amountValue(row.amount), 0)
}

export function calculateNolco(data: Bir1701FormData, party: Party) {
	const rows = party === "taxpayer" ? data.taxpayerNolco : data.spouseNolco
	return rows.map(row => {
		const amount = amountValue(row.amount)
		const appliedPrevious = amountValue(row.appliedPrevious)
		const expired = amountValue(row.expired)
		const appliedCurrent = amountValue(row.appliedCurrent)
		return {
			remaining: amount - appliedPrevious - expired - appliedCurrent,
			appliedCurrent,
		}
	})
}

export function calculateGraduatedBusiness(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated
	const deductionMethod =
		party === "taxpayer" ? data.taxpayerDeductionMethod : data.spouseDeductionMethod
	const compensation = calculateCompensation(data, party)
	const netSales = amountValue(input.sales) - amountValue(input.returns)
	const grossIncome = netSales - amountValue(input.costOfSales)
	const ordinaryDeductions = calculateOrdinaryDeductions(data, party)
	const specialDeductions = calculateSpecialDeductions(data, party)
	const nolco = calculateNolco(data, party).reduce((sum, row) => sum + row.appliedCurrent, 0)
	const totalItemizedDeductions = ordinaryDeductions + specialDeductions + nolco
	const osd = Math.max(0, netSales) * 0.4
	const netIncome =
		deductionMethod === "itemized" ? grossIncome - totalItemizedDeductions : netSales - osd
	const totalOtherIncome =
		amountValue(input.other1Amount) + amountValue(input.other2Amount) + amountValue(input.gppShare)
	const taxableBusinessIncome = netIncome + totalOtherIncome
	const totalTaxableIncome = compensation.taxable + taxableBusinessIncome
	return {
		netSales,
		grossIncome,
		ordinaryDeductions,
		specialDeductions,
		nolco,
		totalItemizedDeductions,
		osd,
		netIncome,
		totalOtherIncome,
		taxableBusinessIncome,
		totalTaxableIncome,
		taxDue: calculateGraduatedTax(totalTaxableIncome, data.year),
	}
}

export function calculateEightPercentBusiness(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
	const compensation = calculateCompensation(data, party)
	const totalIncome = amountValue(input.sales) + amountValue(input.otherAmount)
	const reduction = compensation.gross > 0 ? 0 : 250_000
	const taxableIncome = totalIncome - reduction
	const businessTaxDue = Math.max(0, taxableIncome) * 0.08
	return {
		totalIncome,
		reduction,
		taxableIncome,
		businessTaxDue,
		totalTaxDue: compensation.taxDue + businessTaxDue,
	}
}

export function calculateCredits(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const compensation = calculateCompensation(data, party)
	return (
		amountValue(input.priorYearExcess) +
		amountValue(input.firstThreeQuarterPayments) +
		amountValue(input.firstThreeQuarterWithheld) +
		amountValue(input.fourthQuarterWithheld) +
		compensation.withheld +
		amountValue(input.previouslyFiled) +
		amountValue(input.foreignTaxCredits) +
		amountValue(input.specialTaxCredit) +
		amountValue(input.otherAmount)
	)
}

export function calculateSummary(data: Bir1701FormData, party: Party) {
	const taxRate = party === "taxpayer" ? data.taxpayerTaxRate : data.spouseTaxRate
	const regularTaxDue =
		taxRate === "graduated"
			? calculateGraduatedBusiness(data, party).taxDue
			: calculateEightPercentBusiness(data, party).totalTaxDue
	const specialTaxDue = amountValue(
		party === "taxpayer" ? data.taxpayerSpecialRateTaxDue : data.spouseSpecialRateTaxDue
	)
	const governmentAgencyShare = amountValue(
		party === "taxpayer" ? data.taxpayerGovernmentAgencyShare : data.spouseGovernmentAgencyShare
	)
	const netSpecialRateTaxDue = specialTaxDue - governmentAgencyShare
	return {
		regularTaxDue,
		specialTaxDue,
		governmentAgencyShare,
		netSpecialRateTaxDue,
		totalIncomeTaxDue: regularTaxDue + netSpecialRateTaxDue,
	}
}

export function calculatePayable(data: Bir1701FormData, party: Party) {
	const summary = calculateSummary(data, party)
	const credits = calculateCredits(data, party)
	const payable = party === "taxpayer" ? data.taxpayerPayable : data.spousePayable
	const taxPayable = summary.totalIncomeTaxDue - credits
	const secondInstallment = amountValue(payable.secondInstallment)
	const amountTaxPayable = taxPayable - secondInstallment
	const interest = amountValue(payable.interest)
	const surcharge = amountValue(payable.surcharge)
	const compromise = amountValue(payable.compromise)
	const penalties = interest + surcharge + compromise
	return {
		taxDue: summary.totalIncomeTaxDue,
		credits,
		taxPayable,
		secondInstallment,
		amountTaxPayable,
		interest,
		surcharge,
		compromise,
		penalties,
		totalAmountPayable: amountTaxPayable + penalties,
	}
}

export function calculateAggregatePayable(data: Bir1701FormData) {
	return (
		calculatePayable(data, "taxpayer").totalAmountPayable +
		calculatePayable(data, "spouse").totalAmountPayable
	)
}

export function calculateTaxRelief(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerTaxRelief : data.spouseTaxRelief
	const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const specialSubtotal =
		amountValue(input.specialRegularTaxOtherwiseDue) + amountValue(input.specialDeductionTaxRelief)
	const specialBeforeCredit = specialSubtotal - amountValue(input.specialIncomeTaxDue)
	const specialCredit = amountValue(credits.specialTaxCredit)
	return {
		specialSubtotal,
		specialBeforeCredit,
		specialCredit,
		specialTotal: specialBeforeCredit + specialCredit,
		exemptTotal:
			amountValue(input.exemptRegularTaxOtherwiseDue) + amountValue(input.exemptDeductionTaxRelief),
	}
}

export function calculateReconciliation(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerReconciliation : data.spouseReconciliation
	const additions = input.nonDeductible.reduce((sum, row) => sum + amountValue(row.amount), 0)
	const totalBeforeDeductions = amountValue(input.netIncomePerBooks) + additions
	const deductions = [...input.nonTaxable, ...input.specialDeductions].reduce(
		(sum, row) => sum + amountValue(row.amount),
		0
	)
	return {
		additions,
		totalBeforeDeductions,
		deductions,
		netTaxableIncome: totalBeforeDeductions - deductions,
	}
}

function ordinaryDefaults(spouse: boolean): OrdinaryDeductions {
	const base = spouse ? 500 : 1000
	return {
		amortizations: String(base),
		badDebts: String(base),
		charitableContributions: String(base),
		depletion: String(base),
		depreciation: String(base * 5),
		entertainment: String(base * 2),
		fringeBenefits: String(base),
		interest: String(base * 2),
		losses: String(base),
		pensionTrusts: String(base),
		rental: String(base * 6),
		researchDevelopment: String(base * 2),
		salaries: String(base * 10),
		contributions: String(base * 3),
		taxesLicenses: String(base * 2),
		transportation: String(base * 3),
		janitorial: String(base),
		professionalFees: String(base * 2),
		securityServices: String(base),
		other: String(base),
		otherDescription: spouse ? "SPOUSE OTHER DEDUCTION" : "JANITORIAL SERVICES",
	}
}

function nolcoDefaults(spouse: boolean): [NolcoRow, NolcoRow, NolcoRow, NolcoRow] {
	return [2023, 2024, 2025, 2026].map((year, index) => ({
		yearIncurred: String(year),
		amount: String((spouse ? 10000 : 20000) + index * 1000),
		appliedPrevious: String((spouse ? 1000 : 2000) + index * 100),
		expired: "0",
		appliedCurrent: String((spouse ? 500 : 1000) + index * 100),
	})) as [NolcoRow, NolcoRow, NolcoRow, NolcoRow]
}

function reconciliationDefaults(spouse: boolean): ReconciliationInput {
	const prefix = spouse ? "SPOUSE" : "TAXPAYER"
	return {
		netIncomePerBooks: spouse ? "400000" : "700000",
		nonDeductible: [
			{ description: "NON-DEDUCTIBLE REPRESENTATION", amount: "10000" },
			{ description: `${prefix} PROVISION EXPENSE`, amount: "5000" },
			{ description: `${prefix} TAXABLE OTHER INCOME`, amount: "3000" },
		],
		nonTaxable: [
			{ description: `${prefix} NON-TAXABLE INCOME`, amount: "2000" },
			{ description: `${prefix} FINAL TAX INCOME`, amount: "1000" },
		],
		specialDeductions: [
			{ description: `${prefix} SPECIAL DEDUCTION`, amount: "2500" },
			{ description: `${prefix} OTHER ALLOWABLE DEDUCTION`, amount: "1500" },
		],
	}
}

export function createBlankBir1701Form(): Bir1701FormData {
	return {
		year: "2027",
		amendedReturn: "no",
		shortPeriodReturn: "no",
		taxpayerTin: "12345678900000",
		taxpayerRdoCode: "045",
		taxpayerType: "single-proprietor",
		taxpayerAtc: "II012",
		taxpayerName: "JUAN QUANBY DELA CRUZ",
		taxpayerLastName: "DELA CRUZ",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		dateOfBirth: "1990-01-15",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		taxpayerCitizenship: "FILIPINO",
		taxpayerClaimsForeignTaxCredits: "no",
		taxpayerForeignTaxNumber: "FTN-PH-1701-001",
		taxpayerContactNumber: "09171234567",
		civilStatus: "married",
		spouseHasIncome: "yes",
		filingStatus: "joint",
		taxpayerExemptIncome: "no",
		taxpayerSpecialRateIncome: "no",
		taxpayerTaxRate: "graduated",
		taxpayerDeductionMethod: "osd",
		spouseTin: "98765432100000",
		spouseRdoCode: "045",
		spouseType: "professional",
		spouseAtc: "II014",
		spouseName: "MARIA QUANBY DELA CRUZ",
		spouseContactNumber: "09179876543",
		spouseCitizenship: "FILIPINO",
		spouseClaimsForeignTaxCredits: "no",
		spouseForeignTaxNumber: "FTN-PH-1701-002",
		spouseExemptIncome: "no",
		spouseSpecialRateIncome: "no",
		spouseTaxRate: "graduated",
		spouseDeductionMethod: "osd",
		employers: [
			{
				owner: "taxpayer",
				name: "EMPLOYER ALPHA CORPORATION",
				tin: "11122233300000",
				compensationIncome: "700000",
				taxWithheld: "70000",
			},
			{
				owner: "spouse",
				name: "EMPLOYER BETA CORPORATION",
				tin: "22233344400000",
				compensationIncome: "500000",
				taxWithheld: "50000",
			},
		],
		taxpayerNonTaxableCompensation: "100000",
		spouseNonTaxableCompensation: "50000",
		taxpayerGraduated: {
			sales: "1200000",
			returns: "100000",
			costOfSales: "200000",
			other1Description: "CONSULTING RETAINER",
			other1Amount: "50000",
			other2Description: "OTHER PROFESSIONAL FEES",
			other2Amount: "25000",
			gppShare: "35000",
		},
		spouseGraduated: {
			sales: "800000",
			returns: "50000",
			costOfSales: "100000",
			other1Description: "SPOUSE CONSULTING RETAINER",
			other1Amount: "30000",
			other2Description: "SPOUSE PROFESSIONAL FEES",
			other2Amount: "15000",
			gppShare: "20000",
		},
		taxpayerEightPercent: {
			sales: "1000000",
			otherDescription: "ONLINE PROFESSIONAL SERVICES",
			otherAmount: "50000",
		},
		spouseEightPercent: {
			sales: "900000",
			otherDescription: "SPOUSE ONLINE SERVICES",
			otherAmount: "50000",
		},
		taxpayerOrdinaryDeductions: ordinaryDefaults(false),
		spouseOrdinaryDeductions: ordinaryDefaults(true),
		taxpayerSpecialDeductions: [
			{ description: "INVESTMENT INCENTIVE", legalBasis: "RA 11534", amount: "10000" },
			{ description: "TRAINING INCENTIVE", legalBasis: "NIRC SEC 34", amount: "5000" },
		],
		spouseSpecialDeductions: [
			{ description: "SPOUSE INVESTMENT INCENTIVE", legalBasis: "RA 11534", amount: "6000" },
			{ description: "SPOUSE TRAINING INCENTIVE", legalBasis: "NIRC SEC 34", amount: "3000" },
		],
		taxpayerNolco: nolcoDefaults(false),
		spouseNolco: nolcoDefaults(true),
		taxpayerSpecialRateTaxDue: "0",
		spouseSpecialRateTaxDue: "0",
		taxpayerGovernmentAgencyShare: "0",
		spouseGovernmentAgencyShare: "0",
		taxpayerCredits: {
			priorYearExcess: "10000",
			firstThreeQuarterPayments: "20000",
			firstThreeQuarterWithheld: "30000",
			fourthQuarterWithheld: "40000",
			previouslyFiled: "5000",
			foreignTaxCredits: "2500",
			specialTaxCredit: "1500",
			otherDescription: "CREDITABLE TAX CERTIFICATE",
			otherAmount: "1000",
		},
		spouseCredits: {
			priorYearExcess: "5000",
			firstThreeQuarterPayments: "10000",
			firstThreeQuarterWithheld: "15000",
			fourthQuarterWithheld: "20000",
			previouslyFiled: "2500",
			foreignTaxCredits: "1000",
			specialTaxCredit: "500",
			otherDescription: "SPOUSE CREDITABLE TAX CERTIFICATE",
			otherAmount: "500",
		},
		taxpayerTaxRelief: {
			specialRegularTaxOtherwiseDue: "10000",
			specialDeductionTaxRelief: "5000",
			specialIncomeTaxDue: "3000",
			exemptRegularTaxOtherwiseDue: "8000",
			exemptDeductionTaxRelief: "2000",
		},
		spouseTaxRelief: {
			specialRegularTaxOtherwiseDue: "5000",
			specialDeductionTaxRelief: "2500",
			specialIncomeTaxDue: "1500",
			exemptRegularTaxOtherwiseDue: "4000",
			exemptDeductionTaxRelief: "1000",
		},
		taxpayerReconciliation: reconciliationDefaults(false),
		spouseReconciliation: reconciliationDefaults(true),
		taxpayerPayable: {
			secondInstallment: "10000",
			interest: "250",
			surcharge: "500",
			compromise: "1000",
		},
		spousePayable: {
			secondInstallment: "5000",
			interest: "150",
			surcharge: "300",
			compromise: "500",
		},
		overpaymentChoice: "refund",
		signatoryName: "AUTHORIZED TAXPAYER",
		numberOfAttachments: "12",
		paymentRows: [
			{
				draweeBank: "TEST BANK CASH",
				number: "PAY-1701-CASH",
				date: "2028-04-15",
				amount: "50000",
			},
			{
				draweeBank: "TEST BANK CHECK",
				number: "PAY-1701-CHECK",
				date: "2028-04-15",
				amount: "25000",
			},
			{
				draweeBank: "BIR TAX DEBIT",
				number: "PAY-1701-TDM",
				date: "2028-04-15",
				amount: "15000",
			},
		],
		otherPaymentParticulars: "OTHER ELECTRONIC PAYMENT",
		otherPaymentDraweeBank: "OTHER TEST BANK",
		otherPaymentNumber: "PAY-1701-OTHER",
		otherPaymentDate: "2028-04-15",
		otherPaymentAmount: "10000",
		machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1701-2027-001",
		receivingOfficeDetails: "MAKATI RDO RECEIVED 04/15/2028",
	}
}

export function validateBir1701Form(data: Bir1701FormData) {
	const errors: Partial<Record<"year" | "taxpayerTin" | "taxpayerRdoCode" | "zipCode", string>> = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^\d{9,14}$/.test(data.taxpayerTin)) errors.taxpayerTin = "Enter a 9 to 14 digit TIN."
	if (!/^\d{3}$/.test(data.taxpayerRdoCode)) {
		errors.taxpayerRdoCode = "Enter a three-digit RDO code."
	}
	if (!/^\d{4}$/.test(data.zipCode)) errors.zipCode = "Enter a four-digit ZIP code."
	return errors
}
