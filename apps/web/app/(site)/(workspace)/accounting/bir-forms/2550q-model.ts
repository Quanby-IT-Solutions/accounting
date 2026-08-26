export type YesNo = "yes" | "no"
export type PeriodType = "calendar" | "fiscal"
export type Quarter = "first" | "second" | "third" | "fourth"
export type TaxpayerClassification = "micro" | "small" | "medium" | "large"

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

export type CapitalGoodRow = {
	date: string
	sourceCode: string
	description: string
	purchaseAmount: string
	previousInputTaxBalance: string
	estimatedLife: string
	remainingLife: string
	allowableInputTax: string
	nextPeriodBalance: string
}

export type WithholdingRow = {
	periodCovered: string
	agentName: string
	incomePayment: string
	taxWithheld: string
}

export type AdvanceVatRow = {
	periodCovered: string
	millerName: string
	taxpayerName: string
	officialReceiptNumber: string
	amountPaid: string
}

export type Bir2550QFormData = {
	periodType: PeriodType
	yearEndedMonth: string
	yearEndedYear: string
	quarter: Quarter
	periodFrom: string
	periodTo: string
	amendedReturn: YesNo
	shortPeriodReturn: YesNo
	taxpayerTin: string
	rdoCode: string
	taxpayerName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	emailAddress: string
	classification: TaxpayerClassification
	taxRelief: YesNo
	taxReliefDetails: string
	vatPaidPreviously: string
	otherCreditsDescription: string
	otherCreditsAmount: string
	surcharge: string
	interest: string
	compromise: string
	individualSignatory: Signatory
	nonIndividualSignatory: Signatory
	taxAgentAccreditationNo: string
	accreditationDateIssued: string
	accreditationDateExpiry: string
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
	vatableSales: string
	vatableOutputTax: string
	zeroRatedSales: string
	exemptSales: string
	outputVatUncollected: string
	outputVatRecovered: string
	inputTaxCarriedOver: string
	inputTaxDeferredPrevious: string
	transitionalInputTax: string
	presumptiveInputTax: string
	otherPreviousInputDescription: string
	otherPreviousInputTax: string
	domesticPurchases: string
	domesticPurchasesInputTax: string
	nonResidentServices: string
	nonResidentServicesInputTax: string
	importations: string
	importationsInputTax: string
	otherCurrentDescription: string
	otherCurrentPurchases: string
	otherCurrentInputTax: string
	domesticPurchasesNoInputTax: string
	vatExemptImportations: string
	capitalGoodsDeferredCurrent: string
	vatRefundClaimed: string
	inputVatUnpaidPayables: string
	otherInputDeductionDescription: string
	otherInputDeduction: string
	settledUnpaidInputVat: string
	capitalGoodRows: CapitalGoodRow[]
	exemptDirectInputTax: string
	exemptSalesForAllocation: string
	totalSalesForAllocation: string
	commonInputTax: string
	withholdingRows: WithholdingRow[]
	advanceVatRows: AdvanceVatRow[]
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

function sum(values: readonly string[]) {
	return values.reduce((total, value) => total + amountValue(value), 0)
}

export function calculateBir2550Q(data: Bir2550QFormData) {
	const totalSales =
		amountValue(data.vatableSales) +
		amountValue(data.zeroRatedSales) +
		amountValue(data.exemptSales)
	const totalOutputTax = amountValue(data.vatableOutputTax)
	const adjustedOutputTax =
		totalOutputTax - amountValue(data.outputVatUncollected) + amountValue(data.outputVatRecovered)
	const previousInputTax =
		amountValue(data.inputTaxCarriedOver) +
		amountValue(data.inputTaxDeferredPrevious) +
		amountValue(data.transitionalInputTax) +
		amountValue(data.presumptiveInputTax) +
		amountValue(data.otherPreviousInputTax)
	const currentPurchases =
		amountValue(data.domesticPurchases) +
		amountValue(data.nonResidentServices) +
		amountValue(data.importations) +
		amountValue(data.otherCurrentPurchases) +
		amountValue(data.domesticPurchasesNoInputTax) +
		amountValue(data.vatExemptImportations)
	const currentInputTax =
		amountValue(data.domesticPurchasesInputTax) +
		amountValue(data.nonResidentServicesInputTax) +
		amountValue(data.importationsInputTax) +
		amountValue(data.otherCurrentInputTax)
	const availableInputTax = previousInputTax + currentInputTax
	const ratableExemptInputTax =
		amountValue(data.totalSalesForAllocation) === 0
			? 0
			: (amountValue(data.exemptSalesForAllocation) / amountValue(data.totalSalesForAllocation)) *
				amountValue(data.commonInputTax)
	const exemptInputTax = amountValue(data.exemptDirectInputTax) + ratableExemptInputTax
	const inputTaxDeductions =
		amountValue(data.capitalGoodsDeferredCurrent) +
		exemptInputTax +
		amountValue(data.vatRefundClaimed) +
		amountValue(data.inputVatUnpaidPayables) +
		amountValue(data.otherInputDeduction)
	const adjustedInputTaxDeductions = inputTaxDeductions + amountValue(data.settledUnpaidInputVat)
	const allowableInputTax = availableInputTax - adjustedInputTaxDeductions
	const netVatPayable = adjustedOutputTax - allowableInputTax
	const creditableVatWithheld = sum(data.withholdingRows.map(row => row.taxWithheld))
	const advanceVatPayments = sum(data.advanceVatRows.map(row => row.amountPaid))
	const totalTaxCredits =
		creditableVatWithheld +
		advanceVatPayments +
		amountValue(data.vatPaidPreviously) +
		amountValue(data.otherCreditsAmount)
	const taxStillPayable = netVatPayable - totalTaxCredits
	const totalPenalties =
		amountValue(data.surcharge) + amountValue(data.interest) + amountValue(data.compromise)
	const totalAmountPayable = taxStillPayable + totalPenalties
	const scheduleOnePreviousBalance = sum(
		data.capitalGoodRows.map(row => row.previousInputTaxBalance)
	)
	const scheduleOneNextBalance = sum(data.capitalGoodRows.map(row => row.nextPeriodBalance))

	return {
		totalSales,
		totalOutputTax,
		adjustedOutputTax,
		previousInputTax,
		currentPurchases,
		currentInputTax,
		availableInputTax,
		ratableExemptInputTax,
		exemptInputTax,
		inputTaxDeductions,
		adjustedInputTaxDeductions,
		allowableInputTax,
		netVatPayable,
		creditableVatWithheld,
		advanceVatPayments,
		totalTaxCredits,
		taxStillPayable,
		totalPenalties,
		totalAmountPayable,
		scheduleOnePreviousBalance,
		scheduleOneNextBalance,
	}
}

export function quarterLabel(value: Quarter) {
	return `${value[0]!.toUpperCase()}${value.slice(1)} Quarter`
}

export function createBlankBir2550QForm(): Bir2550QFormData {
	return {
		periodType: "calendar",
		yearEndedMonth: "12",
		yearEndedYear: "2027",
		quarter: "first",
		periodFrom: "2027-01-01",
		periodTo: "2027-03-31",
		amendedReturn: "no",
		shortPeriodReturn: "no",
		taxpayerTin: "12345678900000",
		rdoCode: "045",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		emailAddress: "VAT@QUANBY.COM",
		classification: "small",
		taxRelief: "yes",
		taxReliefDetails: "CREATE LAW - REDUCED CORPORATE INCOME TAX",
		vatPaidPreviously: "5000.00",
		otherCreditsDescription: "PRIOR PERIOD TAX CREDIT CERTIFICATE",
		otherCreditsAmount: "2500.00",
		surcharge: "1000.00",
		interest: "500.00",
		compromise: "250.00",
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
		taxAgentAccreditationNo: "BIR-AN-2027-2550Q",
		accreditationDateIssued: "2025-01-15",
		accreditationDateExpiry: "2028-01-15",
		paymentRows: [
			{
				particulars: "CASH/BANK DEBIT ADVICE",
				draweeBank: "BDO",
				number: "5Q0001",
				date: "2027-04-25",
				amount: "25000.00",
			},
			{
				particulars: "CHECK",
				draweeBank: "BPI",
				number: "5Q0002",
				date: "2027-04-25",
				amount: "20000.00",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "LBP01",
				number: "5Q0003",
				date: "2027-04-25",
				amount: "15000.00",
			},
			{
				particulars: "ONLINE",
				draweeBank: "UBP01",
				number: "5Q0004",
				date: "2027-04-25",
				amount: "10000.00",
			},
		],
		machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-2550Q-2027-001",
		receivingOfficeDetails: "RDO 045 RECEIVED 04/25/2027",
		vatableSales: "1250000.00",
		vatableOutputTax: "150000.00",
		zeroRatedSales: "300000.00",
		exemptSales: "200000.00",
		outputVatUncollected: "5000.00",
		outputVatRecovered: "2500.00",
		inputTaxCarriedOver: "10000.00",
		inputTaxDeferredPrevious: "6000.00",
		transitionalInputTax: "4000.00",
		presumptiveInputTax: "3000.00",
		otherPreviousInputDescription: "INPUT TAX ADJUSTMENT",
		otherPreviousInputTax: "2000.00",
		domesticPurchases: "500000.00",
		domesticPurchasesInputTax: "60000.00",
		nonResidentServices: "100000.00",
		nonResidentServicesInputTax: "12000.00",
		importations: "150000.00",
		importationsInputTax: "18000.00",
		otherCurrentDescription: "LOCAL OPERATING PURCHASES",
		otherCurrentPurchases: "50000.00",
		otherCurrentInputTax: "6000.00",
		domesticPurchasesNoInputTax: "25000.00",
		vatExemptImportations: "15000.00",
		capitalGoodsDeferredCurrent: "4000.00",
		vatRefundClaimed: "2000.00",
		inputVatUnpaidPayables: "3000.00",
		otherInputDeductionDescription: "INPUT TAX RECLASSIFICATION",
		otherInputDeduction: "1000.00",
		settledUnpaidInputVat: "1500.00",
		capitalGoodRows: [
			{
				date: "2027-01-10",
				sourceCode: "D",
				description: "CAPITAL SERVER",
				purchaseAmount: "300000.00",
				previousInputTaxBalance: "36000.00",
				estimatedLife: "60",
				remainingLife: "57",
				allowableInputTax: "1800.00",
				nextPeriodBalance: "34200.00",
			},
			{
				date: "2027-02-15",
				sourceCode: "I",
				description: "IMPORTED PRODUCTION EQUIPMENT",
				purchaseAmount: "500000.00",
				previousInputTaxBalance: "60000.00",
				estimatedLife: "60",
				remainingLife: "58",
				allowableInputTax: "3000.00",
				nextPeriodBalance: "57000.00",
			},
			{
				date: "2027-03-05",
				sourceCode: "D",
				description: "DELIVERY VEHICLE",
				purchaseAmount: "250000.00",
				previousInputTaxBalance: "30000.00",
				estimatedLife: "60",
				remainingLife: "59",
				allowableInputTax: "1500.00",
				nextPeriodBalance: "28500.00",
			},
		],
		exemptDirectInputTax: "1000.00",
		exemptSalesForAllocation: "200000.00",
		totalSalesForAllocation: "1750000.00",
		commonInputTax: "35000.00",
		withholdingRows: [
			{
				periodCovered: "01/01/2027-01/31/2027",
				agentName: "QUANBY RETAIL HOLDINGS",
				incomePayment: "250000.00",
				taxWithheld: "12500.00",
			},
			{
				periodCovered: "02/01/2027-02/28/2027",
				agentName: "METRO BUSINESS SOLUTIONS",
				incomePayment: "150000.00",
				taxWithheld: "7500.00",
			},
			{
				periodCovered: "03/01/2027-03/31/2027",
				agentName: "PACIFIC TRADE CORPORATION",
				incomePayment: "100000.00",
				taxWithheld: "5000.00",
			},
		],
		advanceVatRows: [
			{
				periodCovered: "01/01/2027-01/31/2027",
				millerName: "QUANBY MILLING CORPORATION",
				taxpayerName: "QUANBY TECHNOLOGIES INC.",
				officialReceiptNumber: "VAT-WH-2027-Q1",
				amountPaid: "6000.00",
			},
			{
				periodCovered: "02/01/2027-02/28/2027",
				millerName: "CENTRAL MILLING SERVICES",
				taxpayerName: "QUANBY TECHNOLOGIES INC.",
				officialReceiptNumber: "VAT-WH-2027-Q2",
				amountPaid: "4000.00",
			},
			{
				periodCovered: "03/01/2027-03/31/2027",
				millerName: "SOUTHERN MILLING WORKS",
				taxpayerName: "QUANBY TECHNOLOGIES INC.",
				officialReceiptNumber: "VAT-WH-2027-Q3",
				amountPaid: "5000.00",
			},
		],
	}
}

/**
 * Starts a system-generated return without copying the demonstration amounts
 * used by the fully editable PDF workspace. Source-book values are added by
 * the 2550Q prefill endpoint; the remaining filing-only fields stay blank or
 * zero until the finance team provides them during review.
 */
export function createSystemGeneratedBir2550QForm(): Bir2550QFormData {
	const sample = createBlankBir2550QForm()
	return {
		...sample,
		amendedReturn: "no",
		shortPeriodReturn: "no",
		taxpayerTin: "",
		rdoCode: "",
		taxpayerName: "",
		registeredAddress: "",
		zipCode: "",
		contactNumber: "",
		emailAddress: "",
		taxRelief: "no",
		taxReliefDetails: "",
		vatPaidPreviously: "0.00",
		otherCreditsDescription: "",
		otherCreditsAmount: "0.00",
		surcharge: "0.00",
		interest: "0.00",
		compromise: "0.00",
		individualSignatory: { name: "", title: "", tin: "" },
		nonIndividualSignatory: { name: "", title: "", tin: "" },
		taxAgentAccreditationNo: "",
		accreditationDateIssued: "",
		accreditationDateExpiry: "",
		paymentRows: sample.paymentRows.map(() => ({
			particulars: "",
			draweeBank: "",
			number: "",
			date: "",
			amount: "0.00",
		})),
		machineValidationDetails: "",
		receivingOfficeDetails: "",
		vatableSales: "0.00",
		vatableOutputTax: "0.00",
		zeroRatedSales: "0.00",
		exemptSales: "0.00",
		outputVatUncollected: "0.00",
		outputVatRecovered: "0.00",
		inputTaxCarriedOver: "0.00",
		inputTaxDeferredPrevious: "0.00",
		transitionalInputTax: "0.00",
		presumptiveInputTax: "0.00",
		otherPreviousInputDescription: "",
		otherPreviousInputTax: "0.00",
		domesticPurchases: "0.00",
		domesticPurchasesInputTax: "0.00",
		nonResidentServices: "0.00",
		nonResidentServicesInputTax: "0.00",
		importations: "0.00",
		importationsInputTax: "0.00",
		otherCurrentDescription: "",
		otherCurrentPurchases: "0.00",
		otherCurrentInputTax: "0.00",
		domesticPurchasesNoInputTax: "0.00",
		vatExemptImportations: "0.00",
		capitalGoodsDeferredCurrent: "0.00",
		vatRefundClaimed: "0.00",
		inputVatUnpaidPayables: "0.00",
		otherInputDeductionDescription: "",
		otherInputDeduction: "0.00",
		settledUnpaidInputVat: "0.00",
		capitalGoodRows: sample.capitalGoodRows.map(() => ({
			date: "",
			sourceCode: "",
			description: "",
			purchaseAmount: "0.00",
			previousInputTaxBalance: "0.00",
			estimatedLife: "",
			remainingLife: "",
			allowableInputTax: "0.00",
			nextPeriodBalance: "0.00",
		})),
		exemptDirectInputTax: "0.00",
		exemptSalesForAllocation: "0.00",
		totalSalesForAllocation: "0.00",
		commonInputTax: "0.00",
		withholdingRows: sample.withholdingRows.map(() => ({
			periodCovered: "",
			agentName: "",
			incomePayment: "0.00",
			taxWithheld: "0.00",
		})),
		advanceVatRows: sample.advanceVatRows.map(() => ({
			periodCovered: "",
			millerName: "",
			taxpayerName: "",
			officialReceiptNumber: "",
			amountPaid: "0.00",
		})),
	}
}

export function validateBir2550QForm(data: Bir2550QFormData) {
	const errors: Record<string, string> = {}
	if (!data.periodFrom || !data.periodTo) errors.returnPeriod = "Return period is required."
	if (data.yearEndedMonth.length !== 2) errors.yearEndedMonth = "Enter a 2-digit month."
	if (data.yearEndedYear.length !== 4) errors.yearEndedYear = "Enter a 4-digit year."
	if (data.taxpayerTin.replace(/\D/g, "").length !== 14)
		errors.taxpayerTin = "Enter the 14-digit TIN including branch code."
	if (data.rdoCode.replace(/\D/g, "").length !== 3) errors.rdoCode = "Enter a 3-digit RDO code."
	if (!data.taxpayerName.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (data.zipCode.replace(/\D/g, "").length !== 4) errors.zipCode = "Enter a 4-digit ZIP code."
	if (!data.contactNumber.trim()) errors.contactNumber = "Contact number is required."
	if (!data.emailAddress.trim()) errors.emailAddress = "Email address is required."
	return errors
}
