import {
	addTaxAmounts,
	birAmountValue,
	birRateValue,
	manilaFilingDate,
	normalizeBirAmount,
	percentageTax,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

export type YesNo = "yes" | "no"
export type PeriodType = "calendar" | "fiscal"
export type Quarter = "first" | "second" | "third" | "fourth"
export type IncomeTaxRate = "graduated" | "eightPercent"
export type OverpaymentOption = "refund" | "taxCreditCertificate"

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

export type PercentageTaxRow = {
	atc: string
	taxableAmount: string
	taxRate: string
	taxDue: string
}

export type Bir2551QFormData = {
	periodType: PeriodType
	yearEndedMonth: string
	yearEndedYear: string
	quarter: Quarter
	amendedReturn: YesNo
	numberOfSheets: string
	taxpayerTin: string
	rdoCode: string
	taxpayerName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	emailAddress: string
	taxRelief: YesNo
	taxReliefDetails: string
	incomeTaxRate: IncomeTaxRate
	creditablePercentageTaxWithheld: string
	taxPaidPreviously: string
	otherTaxCreditDescription: string
	otherTaxCreditAmount: string
	surcharge: string
	interest: string
	compromise: string
	overpaymentOption: OverpaymentOption
	individualSignatory: Signatory
	nonIndividualSignatory: Signatory
	taxAgentAccreditationNo: string
	accreditationDateIssued: string
	accreditationDateExpiry: string
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
	scheduleRows: PercentageTaxRow[]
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

export function calculatePercentageRowTax(row: PercentageTaxRow) {
	return percentageTax(amountValue(row.taxableAmount), birRateValue(row.taxRate))
}

export function calculateBir2551Q(data: Bir2551QFormData) {
	const totalTaxDue = data.scheduleRows.reduce(
		(sum, row) => addTaxAmounts(sum, calculatePercentageRowTax(row)),
		0
	)
	const totalTaxCredits = addTaxAmounts(
		amountValue(data.creditablePercentageTaxWithheld),
		amountValue(data.taxPaidPreviously),
		amountValue(data.otherTaxCreditAmount)
	)
	const taxStillPayable = subtractTaxAmounts(totalTaxDue, totalTaxCredits)
	const totalPenalties = addTaxAmounts(
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise)
	)
	const totalAmountPayable = addTaxAmounts(taxStillPayable, totalPenalties)
	return { totalTaxDue, totalTaxCredits, taxStillPayable, totalPenalties, totalAmountPayable }
}

export function quarterLabel(value: Quarter) {
	return `${value[0]!.toUpperCase()}${value.slice(1)} Quarter`
}

export function createBlankBir2551QForm(): Bir2551QFormData {
	const filingDate = manilaFilingDate()
	return {
		periodType: "calendar",
		yearEndedMonth: "12",
		yearEndedYear: String(Number(filingDate.year)),
		quarter: (["first", "second", "third", "fourth"] as const)[
			Math.floor((Number(filingDate.month) - 1) / 3)
		]!,
		amendedReturn: "no",
		numberOfSheets: "0",
		taxpayerTin: "",
		rdoCode: "",
		taxpayerName: "",
		registeredAddress: "",
		zipCode: "",
		contactNumber: "",
		emailAddress: "",
		taxRelief: "no",
		taxReliefDetails: "",
		incomeTaxRate: "graduated",
		creditablePercentageTaxWithheld: "",
		taxPaidPreviously: "",
		otherTaxCreditDescription: "",
		otherTaxCreditAmount: "",
		surcharge: "",
		interest: "",
		compromise: "",
		overpaymentOption: "taxCreditCertificate",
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
		scheduleRows: Array.from({ length: 6 }, () => ({
			atc: "",
			taxableAmount: "",
			taxRate: "",
			taxDue: "",
		})),
	}
}

export function validateBir2551QForm(data: Bir2551QFormData) {
	const errors: Record<string, string> = {}
	if (!/^(0[1-9]|1[0-2])$/.test(data.yearEndedMonth))
		errors.yearEndedMonth = "Enter a two-digit month."
	else if (data.periodType === "calendar" && data.yearEndedMonth !== "12")
		errors.yearEndedMonth = "Calendar-year returns must end in December (12)."
	if (!/^\d{4}$/.test(data.yearEndedYear)) errors.yearEndedYear = "Enter a four-digit year."
	if (!/^\d{14}$/.test(data.taxpayerTin))
		errors.taxpayerTin = "Enter the 14-digit TIN and branch code."
	if (!/^\d{3}$/.test(data.rdoCode)) errors.rdoCode = "Enter the three-digit RDO code."
	if (!data.taxpayerName.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (!/^\d{4}$/.test(data.zipCode)) errors.zipCode = "Enter the four-digit ZIP code."
	if (!data.contactNumber.trim()) errors.contactNumber = "Contact number is required."
	if (!data.emailAddress.trim()) errors.emailAddress = "Email address is required."
	if (
		data.scheduleRows.some(
			row =>
				Object.values(row).some(value => value.trim()) &&
				Object.values(row).some(value => !value.trim())
		)
	) {
		errors.scheduleRows = "Complete each Schedule 1 row you use; unused rows may stay blank."
	}
	if (data.taxpayerName.trim().length > 40)
		errors.taxpayerName = "The taxpayer name must fit the 40 characters on the printed form."
	if (data.registeredAddress.trim().length > 70)
		errors.registeredAddress =
			"The registered address must fit the 70 characters on the printed form."
	if (data.emailAddress.trim().length > 28)
		errors.emailAddress = "The email address must fit the 28 characters on the printed form."
	if (data.numberOfSheets && !/^\d{1,2}$/.test(data.numberOfSheets))
		errors.numberOfSheets = "Enter at most two digits for attached sheets."
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "2551q"),
	}
}
