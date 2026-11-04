import {
	addTaxAmounts,
	birAmountValue,
	manilaFilingDate,
	normalizeBirAmount,
	proratedTaxAmount,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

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
	fieldSources?: Record<string, { autoFilled: boolean; source: string }>
}

export function amountValue(value: string) {
	return birAmountValue(value, 2)
}

export function normalizeAmount(value: string) {
	return normalizeBirAmount(value, false)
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
	return values.reduce((total, value) => addTaxAmounts(total, amountValue(value)), 0)
}

export function calculateBir2550Q(data: Bir2550QFormData) {
	const totalSales = addTaxAmounts(
		amountValue(data.vatableSales),
		amountValue(data.zeroRatedSales),
		amountValue(data.exemptSales)
	)
	const totalOutputTax = amountValue(data.vatableOutputTax)
	const adjustedOutputTax = addTaxAmounts(
		subtractTaxAmounts(totalOutputTax, amountValue(data.outputVatUncollected)),
		amountValue(data.outputVatRecovered)
	)
	const previousInputTax = addTaxAmounts(
		amountValue(data.inputTaxCarriedOver),
		amountValue(data.inputTaxDeferredPrevious),
		amountValue(data.transitionalInputTax),
		amountValue(data.presumptiveInputTax),
		amountValue(data.otherPreviousInputTax)
	)
	const currentPurchases = addTaxAmounts(
		amountValue(data.domesticPurchases),
		amountValue(data.nonResidentServices),
		amountValue(data.importations),
		amountValue(data.otherCurrentPurchases),
		amountValue(data.domesticPurchasesNoInputTax),
		amountValue(data.vatExemptImportations)
	)
	const currentInputTax = addTaxAmounts(
		amountValue(data.domesticPurchasesInputTax),
		amountValue(data.nonResidentServicesInputTax),
		amountValue(data.importationsInputTax),
		amountValue(data.otherCurrentInputTax)
	)
	const availableInputTax = addTaxAmounts(previousInputTax, currentInputTax)
	const ratableExemptInputTax =
		amountValue(data.totalSalesForAllocation) === 0
			? 0
			: proratedTaxAmount(
					data.exemptSalesForAllocation,
					data.totalSalesForAllocation,
					data.commonInputTax
				)
	const exemptInputTax = addTaxAmounts(
		amountValue(data.exemptDirectInputTax),
		ratableExemptInputTax
	)
	const inputTaxDeductions = addTaxAmounts(
		amountValue(data.capitalGoodsDeferredCurrent),
		exemptInputTax,
		amountValue(data.vatRefundClaimed),
		amountValue(data.inputVatUnpaidPayables),
		amountValue(data.otherInputDeduction)
	)
	const adjustedInputTaxDeductions = addTaxAmounts(
		inputTaxDeductions,
		amountValue(data.settledUnpaidInputVat)
	)
	const allowableInputTax = subtractTaxAmounts(availableInputTax, adjustedInputTaxDeductions)
	const netVatPayable = subtractTaxAmounts(adjustedOutputTax, allowableInputTax)
	const creditableVatWithheld = sum(data.withholdingRows.map(row => row.taxWithheld))
	const advanceVatPayments = sum(data.advanceVatRows.map(row => row.amountPaid))
	const totalTaxCredits = addTaxAmounts(
		creditableVatWithheld,
		advanceVatPayments,
		amountValue(data.vatPaidPreviously),
		amountValue(data.otherCreditsAmount)
	)
	const taxStillPayable = subtractTaxAmounts(netVatPayable, totalTaxCredits)
	const totalPenalties = addTaxAmounts(
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise)
	)
	const totalAmountPayable = addTaxAmounts(taxStillPayable, totalPenalties)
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
	const filingDate = manilaFilingDate()
	const quarterStartMonth = Math.floor((Number(filingDate.month) - 1) / 3) * 3
	return {
		periodType: "calendar",
		yearEndedMonth: "12",
		yearEndedYear: String(Number(filingDate.year)),
		quarter: (["first", "second", "third", "fourth"] as const)[
			Math.floor((Number(filingDate.month) - 1) / 3)
		]!,
		periodFrom: new Date(Date.UTC(Number(filingDate.year), quarterStartMonth, 1))
			.toISOString()
			.slice(0, 10),
		periodTo: new Date(Date.UTC(Number(filingDate.year), quarterStartMonth + 3, 0))
			.toISOString()
			.slice(0, 10),
		amendedReturn: "no",
		shortPeriodReturn: "no",
		taxpayerTin: "",
		rdoCode: "",
		taxpayerName: "",
		registeredAddress: "",
		zipCode: "",
		contactNumber: "",
		emailAddress: "",
		classification: "micro",
		taxRelief: "no",
		taxReliefDetails: "",
		vatPaidPreviously: "",
		otherCreditsDescription: "",
		otherCreditsAmount: "",
		surcharge: "",
		interest: "",
		compromise: "",
		individualSignatory: {
			name: "",
			title: "",
			tin: "",
		},
		nonIndividualSignatory: {
			name: "",
			title: "",
			tin: "",
		},
		taxAgentAccreditationNo: "",
		accreditationDateIssued: "",
		accreditationDateExpiry: "",
		paymentRows: Array.from({ length: 4 }, () => ({
			particulars: "",
			draweeBank: "",
			number: "",
			date: "",
			amount: "",
		})),
		machineValidationDetails: "",
		receivingOfficeDetails: "",
		vatableSales: "",
		vatableOutputTax: "",
		zeroRatedSales: "",
		exemptSales: "",
		outputVatUncollected: "",
		outputVatRecovered: "",
		inputTaxCarriedOver: "",
		inputTaxDeferredPrevious: "",
		transitionalInputTax: "",
		presumptiveInputTax: "",
		otherPreviousInputDescription: "",
		otherPreviousInputTax: "",
		domesticPurchases: "",
		domesticPurchasesInputTax: "",
		nonResidentServices: "",
		nonResidentServicesInputTax: "",
		importations: "",
		importationsInputTax: "",
		otherCurrentDescription: "",
		otherCurrentPurchases: "",
		otherCurrentInputTax: "",
		domesticPurchasesNoInputTax: "",
		vatExemptImportations: "",
		capitalGoodsDeferredCurrent: "",
		vatRefundClaimed: "",
		inputVatUnpaidPayables: "",
		otherInputDeductionDescription: "",
		otherInputDeduction: "",
		settledUnpaidInputVat: "",
		capitalGoodRows: Array.from({ length: 3 }, () => ({
			date: "",
			sourceCode: "",
			description: "",
			purchaseAmount: "",
			previousInputTaxBalance: "",
			estimatedLife: "",
			remainingLife: "",
			allowableInputTax: "",
			nextPeriodBalance: "",
		})),
		exemptDirectInputTax: "",
		exemptSalesForAllocation: "",
		totalSalesForAllocation: "",
		commonInputTax: "",
		withholdingRows: Array.from({ length: 2 }, () => ({
			periodCovered: "",
			agentName: "",
			incomePayment: "",
			taxWithheld: "",
		})),
		advanceVatRows: Array.from({ length: 2 }, () => ({
			periodCovered: "",
			millerName: "",
			taxpayerName: "",
			officialReceiptNumber: "",
			amountPaid: "",
		})),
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
	else if (data.periodFrom > data.periodTo)
		errors.returnPeriod = "The period end must be on or after its start."
	if (!/^(0[1-9]|1[0-2])$/.test(data.yearEndedMonth))
		errors.yearEndedMonth = "Enter a 2-digit month."
	if (!/^\d{4}$/.test(data.yearEndedYear)) errors.yearEndedYear = "Enter a 4-digit year."
	if (data.taxpayerTin.replace(/\D/g, "").length !== 14)
		errors.taxpayerTin = "Enter the 14-digit TIN including branch code."
	if (data.rdoCode.replace(/\D/g, "").length !== 3) errors.rdoCode = "Enter a 3-digit RDO code."
	if (!data.taxpayerName.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (data.zipCode.replace(/\D/g, "").length !== 4) errors.zipCode = "Enter a 4-digit ZIP code."
	if (!data.contactNumber.trim()) errors.contactNumber = "Contact number is required."
	if (!data.emailAddress.trim()) errors.emailAddress = "Email address is required."
	if (data.taxpayerName.trim().length > 40)
		errors.taxpayerName = "Taxpayer name is too long for this form box (40 characters maximum)."
	if (data.registeredAddress.trim().length > 71)
		errors.registeredAddress =
			"Registered address is too long for this form box (71 characters maximum)."
	if (data.emailAddress.trim().length > 27)
		errors.emailAddress = "Email address is too long for this form box (27 characters maximum)."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "2550q"),
	}
}
