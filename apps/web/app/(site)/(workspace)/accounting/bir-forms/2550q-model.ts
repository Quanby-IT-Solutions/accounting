import {
	calculateVatReturn,
	normalizeVatReturn,
	vatReturnIssues,
	type VatPurchaseReview,
} from "@repo/contracts/bir-2550q"

import {
	birAmountValue,
	manilaFilingDate,
	normalizeBirAmount,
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
	monthsInUse?: string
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
	vatReviewVersion?: number
	purchaseReviewRows?: VatPurchaseReview[]
	adjustmentsReviewed?: boolean
	nilReturn?: boolean
	nilReturnConfirmed?: boolean
	sourceReportLinked?: boolean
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

export function calculateBir2550Q(data: Bir2550QFormData) {
	return calculateVatReturn(data)
}

export { normalizeVatReturn, vatReturnIssues }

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
		errors.taxpayerName = "The taxpayer name must fit the 40 characters on the printed form."
	if (data.registeredAddress.trim().length > 71)
		errors.registeredAddress =
			"The registered address must fit the 71 characters on the printed form."
	if (data.emailAddress.trim().length > 27)
		errors.emailAddress = "The email address must fit the 27 characters on the printed form."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "2550q"),
		...vatReturnIssues(data),
	}
}
