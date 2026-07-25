export type YesNo = "yes" | "no"
export type PeriodType = "calendar" | "fiscal"
export type Quarter = "first" | "second" | "third"
export type DeductionMethod = "itemized" | "osd"

export type DeclarationScheduleInput = {
	sales: string
	costOfSales: string
	nonOperatingIncome: string
	deductions: string
	previousQuarterTaxableIncome: string
	applicableRate: string
	shareOtherAgencies: string
}

export type RegularScheduleInput = {
	sales: string
	costOfSales: string
	nonOperatingIncome: string
	itemizedDeductions: string
	previousQuarterTaxableIncome: string
	applicableRate: string
}

export type McitScheduleInput = {
	firstQuarterGrossIncome: string
	secondQuarterGrossIncome: string
	thirdQuarterGrossIncome: string
	rate: string
}

export type CreditScheduleInput = {
	priorYearExcessCredits: string
	previousQuarterTaxPayments: string
	previousQuarterMcitPayments: string
	previousQuarterWithheld: string
	currentQuarterWithheld: string
	previouslyFiledPayment: string
	otherCreditADescription: string
	otherCreditAAmount: string
	otherCreditBDescription: string
	otherCreditBAmount: string
}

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

export type Bir1702QFormData = {
	periodType: PeriodType
	yearEndedMonth: string
	yearEndedYear: string
	quarter: Quarter
	amendedReturn: YesNo
	atc: string
	taxpayerTin: string
	rdoCode: string
	registeredName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	emailAddress: string
	deductionMethod: DeductionMethod
	availingTaxRelief: YesNo
	taxReliefBasis: string
	unexpiredPriorYearMcit: string
	surcharge: string
	interest: string
	compromise: string
	numberOfAttachments: string
	president: Signatory
	treasurer: Signatory
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
	schedule1Exempt: DeclarationScheduleInput
	schedule1Special: DeclarationScheduleInput
	schedule2Regular: RegularScheduleInput
	schedule3Mcit: McitScheduleInput
	schedule4Credits: CreditScheduleInput
}

export type ComputedDeclarationSchedule = {
	grossIncomeFromOperation: number
	totalGrossIncome: number
	taxableIncomeThisQuarter: number
	totalTaxableIncomeToDate: number
	incomeTaxDue: number
	netIncomeTaxDue: number
}

export type ComputedRegularSchedule = {
	grossIncomeFromOperation: number
	totalGrossIncome: number
	optionalStandardDeduction: number
	selectedDeductions: number
	taxableIncomeThisQuarter: number
	totalTaxableIncomeToDate: number
	incomeTaxDueOtherThanMcit: number
	incomeTaxDue: number
}

export type ComputedMcitSchedule = {
	totalGrossIncome: number
	minimumCorporateIncomeTax: number
}

export type Bir1702QComputation = {
	exempt: ComputedDeclarationSchedule
	special: ComputedDeclarationSchedule
	regular: ComputedRegularSchedule
	mcit: ComputedMcitSchedule
	totalCredits: number
	incomeTaxDueRegular: number
	balanceRegularIncomeTax: number
	incomeTaxDueSpecial: number
	aggregateIncomeTaxDue: number
	netTaxPayable: number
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

export function calculateDeclarationSchedule(
	input: DeclarationScheduleInput
): ComputedDeclarationSchedule {
	const grossIncomeFromOperation = amountValue(input.sales) - amountValue(input.costOfSales)
	const totalGrossIncome = grossIncomeFromOperation + amountValue(input.nonOperatingIncome)
	const taxableIncomeThisQuarter = totalGrossIncome - amountValue(input.deductions)
	const totalTaxableIncomeToDate =
		taxableIncomeThisQuarter + amountValue(input.previousQuarterTaxableIncome)
	const incomeTaxDue =
		Math.max(0, totalTaxableIncomeToDate) * (amountValue(input.applicableRate) / 100)
	return {
		grossIncomeFromOperation,
		totalGrossIncome,
		taxableIncomeThisQuarter,
		totalTaxableIncomeToDate,
		incomeTaxDue,
		netIncomeTaxDue: incomeTaxDue - amountValue(input.shareOtherAgencies),
	}
}

export function calculateMcitSchedule(input: McitScheduleInput): ComputedMcitSchedule {
	const totalGrossIncome =
		amountValue(input.firstQuarterGrossIncome) +
		amountValue(input.secondQuarterGrossIncome) +
		amountValue(input.thirdQuarterGrossIncome)
	return {
		totalGrossIncome,
		minimumCorporateIncomeTax: totalGrossIncome * (amountValue(input.rate) / 100),
	}
}

export function calculateRegularSchedule(
	input: RegularScheduleInput,
	deductionMethod: DeductionMethod,
	minimumCorporateIncomeTax: number
): ComputedRegularSchedule {
	const grossIncomeFromOperation = amountValue(input.sales) - amountValue(input.costOfSales)
	const totalGrossIncome = grossIncomeFromOperation + amountValue(input.nonOperatingIncome)
	const optionalStandardDeduction = Math.max(0, totalGrossIncome) * 0.4
	const selectedDeductions =
		deductionMethod === "osd" ? optionalStandardDeduction : amountValue(input.itemizedDeductions)
	const taxableIncomeThisQuarter = totalGrossIncome - selectedDeductions
	const totalTaxableIncomeToDate =
		taxableIncomeThisQuarter + amountValue(input.previousQuarterTaxableIncome)
	const incomeTaxDueOtherThanMcit =
		Math.max(0, totalTaxableIncomeToDate) * (amountValue(input.applicableRate) / 100)
	return {
		grossIncomeFromOperation,
		totalGrossIncome,
		optionalStandardDeduction,
		selectedDeductions,
		taxableIncomeThisQuarter,
		totalTaxableIncomeToDate,
		incomeTaxDueOtherThanMcit,
		incomeTaxDue: Math.max(incomeTaxDueOtherThanMcit, minimumCorporateIncomeTax),
	}
}

export function calculateCredits(input: CreditScheduleInput) {
	return (
		amountValue(input.priorYearExcessCredits) +
		amountValue(input.previousQuarterTaxPayments) +
		amountValue(input.previousQuarterMcitPayments) +
		amountValue(input.previousQuarterWithheld) +
		amountValue(input.currentQuarterWithheld) +
		amountValue(input.previouslyFiledPayment) +
		amountValue(input.otherCreditAAmount) +
		amountValue(input.otherCreditBAmount)
	)
}

export function calculateBir1702Q(data: Bir1702QFormData): Bir1702QComputation {
	const exempt = calculateDeclarationSchedule(data.schedule1Exempt)
	const special = calculateDeclarationSchedule(data.schedule1Special)
	const mcit = calculateMcitSchedule(data.schedule3Mcit)
	const regular = calculateRegularSchedule(
		data.schedule2Regular,
		data.deductionMethod,
		mcit.minimumCorporateIncomeTax
	)
	const totalCredits = calculateCredits(data.schedule4Credits)
	const incomeTaxDueRegular = regular.incomeTaxDue
	const balanceRegularIncomeTax = incomeTaxDueRegular - amountValue(data.unexpiredPriorYearMcit)
	const incomeTaxDueSpecial = special.netIncomeTaxDue
	const aggregateIncomeTaxDue = balanceRegularIncomeTax + incomeTaxDueSpecial
	const netTaxPayable = aggregateIncomeTaxDue - totalCredits
	const totalPenalties =
		amountValue(data.surcharge) + amountValue(data.interest) + amountValue(data.compromise)
	return {
		exempt,
		special,
		regular,
		mcit,
		totalCredits,
		incomeTaxDueRegular,
		balanceRegularIncomeTax,
		incomeTaxDueSpecial,
		aggregateIncomeTaxDue,
		netTaxPayable,
		totalPenalties,
		totalAmountPayable: netTaxPayable + totalPenalties,
	}
}

export function calculateTotalAmountPayable(data: Bir1702QFormData) {
	return calculateBir1702Q(data).totalAmountPayable
}

export function createBlankBir1702QForm(): Bir1702QFormData {
	return {
		periodType: "fiscal",
		yearEndedMonth: "09",
		yearEndedYear: "2026",
		quarter: "third",
		amendedReturn: "no",
		atc: "IC010 - DOMESTIC CORPORATION IN GENERAL",
		taxpayerTin: "12345678900000",
		rdoCode: "045",
		registeredName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		deductionMethod: "osd",
		availingTaxRelief: "yes",
		taxReliefBasis: "CREATE LAW INCENTIVE",
		unexpiredPriorYearMcit: "30000",
		surcharge: "10000",
		interest: "5000",
		compromise: "2500",
		numberOfAttachments: "08",
		president: {
			name: "AUTHORIZED PRESIDENT",
			title: "PRESIDENT",
			tin: "11122233300000",
		},
		treasurer: {
			name: "AUTHORIZED TREASURER",
			title: "TREASURER",
			tin: "44455566600000",
		},
		paymentRows: [
			{
				particulars: "CASH / BANK DEBIT MEMO",
				draweeBank: "QUANBY TEST BANK",
				number: "BDM-1702Q-001",
				date: "2026-11-29",
				amount: "100000",
			},
			{
				particulars: "CHECK",
				draweeBank: "QUANBY TEST BANK",
				number: "CHK-1702Q-002",
				date: "2026-11-29",
				amount: "50000",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "BIR TAX DEBIT",
				number: "TDM-1702Q-003",
				date: "2026-11-29",
				amount: "25000",
			},
			{
				particulars: "OTHER ELECTRONIC PAYMENT",
				draweeBank: "AUTHORIZED AGENT BANK",
				number: "OTH-1702Q-004",
				date: "2026-11-29",
				amount: "19500",
			},
		],
		machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1702Q-2026-001",
		receivingOfficeDetails: "MAKATI RDO RECEIVED 11/29/2026",
		schedule1Exempt: {
			sales: "200000",
			costOfSales: "50000",
			nonOperatingIncome: "10000",
			deductions: "40000",
			previousQuarterTaxableIncome: "50000",
			applicableRate: "0",
			shareOtherAgencies: "0",
		},
		schedule1Special: {
			sales: "600000",
			costOfSales: "100000",
			nonOperatingIncome: "50000",
			deductions: "150000",
			previousQuarterTaxableIncome: "200000",
			applicableRate: "5",
			shareOtherAgencies: "5000",
		},
		schedule2Regular: {
			sales: "3000000",
			costOfSales: "800000",
			nonOperatingIncome: "200000",
			itemizedDeductions: "700000",
			previousQuarterTaxableIncome: "500000",
			applicableRate: "30",
		},
		schedule3Mcit: {
			firstQuarterGrossIncome: "1200000",
			secondQuarterGrossIncome: "1500000",
			thirdQuarterGrossIncome: "2400000",
			rate: "2",
		},
		schedule4Credits: {
			priorYearExcessCredits: "50000",
			previousQuarterTaxPayments: "100000",
			previousQuarterMcitPayments: "20000",
			previousQuarterWithheld: "80000",
			currentQuarterWithheld: "120000",
			previouslyFiledPayment: "10000",
			otherCreditADescription: "INDUSTRY CREDIT",
			otherCreditAAmount: "15000",
			otherCreditBDescription: "FOREIGN TAX CREDIT",
			otherCreditBAmount: "5000",
		},
	}
}

export function validateBir1702QForm(data: Bir1702QFormData) {
	const errors: Record<string, string> = {}
	if (!/^\d{2}$/.test(data.yearEndedMonth)) errors.yearEndedMonth = "Enter a two-digit month."
	if (!/^\d{4}$/.test(data.yearEndedYear)) errors.yearEndedYear = "Enter a four-digit year."
	if (!/^\d{9,14}$/.test(data.taxpayerTin)) errors.taxpayerTin = "Enter a valid TIN."
	if (!/^\d{3}$/.test(data.rdoCode)) errors.rdoCode = "Enter a three-digit RDO code."
	if (!data.registeredName.trim()) errors.registeredName = "Registered name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (!data.president.name.trim()) errors.presidentName = "President name is required."
	if (!data.treasurer.name.trim()) errors.treasurerName = "Treasurer name is required."
	if (data.availingTaxRelief === "yes" && !data.taxReliefBasis.trim()) {
		errors.taxReliefBasis = "Specify the special law or treaty."
	}
	for (const [index, row] of data.paymentRows.entries()) {
		if (!row.particulars.trim()) errors[`payment-${index}-particulars`] = "Required."
		if (!row.draweeBank.trim()) errors[`payment-${index}-bank`] = "Required."
		if (!row.number.trim()) errors[`payment-${index}-number`] = "Required."
		if (!row.date) errors[`payment-${index}-date`] = "Required."
	}
	return errors
}
