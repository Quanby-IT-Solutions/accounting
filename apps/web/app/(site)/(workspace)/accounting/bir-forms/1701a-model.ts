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
export type TaxpayerType = "single-proprietor" | "professional"
export type AtcCode = "II012" | "II014" | "II015" | "II017"
export type TaxRate = "graduated" | "eight-percent"
export type CivilStatus = "single" | "married" | "legally-separated" | "widowed"
export type FilingStatus = "joint" | "separate"
export type OverpaymentChoice = "refund" | "tcc" | "carryover"

export const PAYMENT_NAMES = ["Cash / Bank Debit Memo", "Check", "Tax Debit Memo"] as const

export type GraduatedIncomeInput = {
	sales: string
	returns: string
	other1Description: string
	other1Amount: string
	other2Description: string
	other2Amount: string
	gppShare: string
}

export type EightPercentIncomeInput = {
	sales: string
	returns: string
	other1Description: string
	other1Amount: string
	other2Description: string
	other2Amount: string
}

export type CreditsInput = {
	priorYearExcess: string
	firstThreeQuarterPayments: string
	firstThreeQuarterWithheld: string
	fourthQuarterWithheld: string
	previouslyFiled: string
	foreignTaxCredits: string
	otherDescription: string
	otherAmount: string
}

export type PayableInput = {
	secondInstallment: string
	surcharge: string
	interest: string
	compromise: string
}

export type PaymentRow = {
	draweeBank: string
	number: string
	date: string
	amount: string
}

export type Bir1701AFormData = {
	filingMonth: string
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
	taxpayerTaxRate: TaxRate
	spouseTin: string
	spouseRdoCode: string
	spouseType: TaxpayerType
	spouseAtc: AtcCode
	spouseName: string
	spouseContactNumber: string
	spouseCitizenship: string
	spouseClaimsForeignTaxCredits: YesNo
	spouseForeignTaxNumber: string
	spouseTaxRate: TaxRate
	taxpayerGraduated: GraduatedIncomeInput
	spouseGraduated: GraduatedIncomeInput
	taxpayerEightPercent: EightPercentIncomeInput
	spouseEightPercent: EightPercentIncomeInput
	taxpayerCredits: CreditsInput
	spouseCredits: CreditsInput
	taxpayerPayable: PayableInput
	spousePayable: PayableInput
	overpaymentChoice: OverpaymentChoice
	signatoryName: string
	numberOfAttachments: string
	paymentRows: PaymentRow[]
	otherPaymentParticulars: string
	otherPaymentDraweeBank: string
	otherPaymentNumber: string
	otherPaymentDate: string
	otherPaymentAmount: string
	machineValidationDetails: string
	receivingOfficeDetails: string
}

export type ComputedGraduatedIncome = {
	netSales: number
	osd: number
	netIncome: number
	totalOtherIncome: number
	totalTaxableIncome: number
	taxDue: number
}

export type ComputedEightPercentIncome = {
	netSales: number
	totalOtherIncome: number
	totalTaxableIncome: number
	reduction: number
	taxableIncome: number
	taxDue: number
}

export type ComputedPartyTax = {
	graduated: ComputedGraduatedIncome
	eightPercent: ComputedEightPercentIncome
	totalCredits: number
	selectedTaxDue: number
	netTaxPayable: number
	secondInstallment: number
	amountTaxPayable: number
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
	year: string
): ComputedGraduatedIncome {
	const netSales = subtractTaxAmounts(amountValue(input.sales), amountValue(input.returns))
	const osd = multiplyTaxAmounts(Math.max(0, netSales), 0.4, 0)
	const netIncome = subtractTaxAmounts(netSales, osd)
	const totalOtherIncome = addTaxAmounts(
		amountValue(input.other1Amount),
		amountValue(input.other2Amount),
		amountValue(input.gppShare)
	)
	const totalTaxableIncome = addTaxAmounts(netIncome, totalOtherIncome)
	return {
		netSales,
		osd,
		netIncome,
		totalOtherIncome,
		totalTaxableIncome,
		taxDue: calculateGraduatedTax(totalTaxableIncome, year),
	}
}

export function calculateEightPercentIncome(
	input: EightPercentIncomeInput
): ComputedEightPercentIncome {
	const netSales = subtractTaxAmounts(amountValue(input.sales), amountValue(input.returns))
	const totalOtherIncome = addTaxAmounts(
		amountValue(input.other1Amount),
		amountValue(input.other2Amount)
	)
	const totalTaxableIncome = addTaxAmounts(netSales, totalOtherIncome)
	const reduction = 250_000
	const taxableIncome = subtractTaxAmounts(totalTaxableIncome, reduction)
	return {
		netSales,
		totalOtherIncome,
		totalTaxableIncome,
		reduction,
		taxableIncome,
		taxDue: multiplyTaxAmounts(Math.max(0, taxableIncome), 0.08, 0),
	}
}

export function calculateCredits(input: CreditsInput) {
	return addTaxAmounts(
		amountValue(input.priorYearExcess),
		amountValue(input.firstThreeQuarterPayments),
		amountValue(input.firstThreeQuarterWithheld),
		amountValue(input.fourthQuarterWithheld),
		amountValue(input.previouslyFiled),
		amountValue(input.foreignTaxCredits),
		amountValue(input.otherAmount)
	)
}

export function calculatePartyTax(data: Bir1701AFormData, party: Party): ComputedPartyTax {
	const graduated = calculateGraduatedIncome(
		party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated,
		data.year
	)
	const eightPercent = calculateEightPercentIncome(
		party === "taxpayer" ? data.taxpayerEightPercent : data.spouseEightPercent
	)
	const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const payable = party === "taxpayer" ? data.taxpayerPayable : data.spousePayable
	const taxRate = party === "taxpayer" ? data.taxpayerTaxRate : data.spouseTaxRate
	const totalCredits = calculateCredits(credits)
	const selectedTaxDue = taxRate === "graduated" ? graduated.taxDue : eightPercent.taxDue
	const netTaxPayable = subtractTaxAmounts(selectedTaxDue, totalCredits)
	const secondInstallment = amountValue(payable.secondInstallment)
	const amountTaxPayable = subtractTaxAmounts(netTaxPayable, secondInstallment)
	const surcharge = amountValue(payable.surcharge)
	const interest = amountValue(payable.interest)
	const compromise = amountValue(payable.compromise)
	const totalPenalties = addTaxAmounts(surcharge, interest, compromise)
	return {
		graduated,
		eightPercent,
		totalCredits,
		selectedTaxDue,
		netTaxPayable,
		secondInstallment,
		amountTaxPayable,
		surcharge,
		interest,
		compromise,
		totalPenalties,
		totalAmountPayable: addTaxAmounts(amountTaxPayable, totalPenalties),
	}
}

export function calculateAggregatePayable(data: Bir1701AFormData) {
	return addTaxAmounts(
		calculatePartyTax(data, "taxpayer").totalAmountPayable,
		calculatePartyTax(data, "spouse").totalAmountPayable
	)
}

function graduatedDefaults(prefix: string): GraduatedIncomeInput {
	return {
		sales: prefix === "TAXPAYER" ? "1000000" : "650000",
		returns: prefix === "TAXPAYER" ? "100000" : "50000",
		other1Description: prefix === "TAXPAYER" ? "CONSULTING RETAINER" : "SPOUSE CONSULTING RETAINER",
		other1Amount: prefix === "TAXPAYER" ? "50000" : "30000",
		other2Description:
			prefix === "TAXPAYER" ? "PROFESSIONAL SPEAKING FEE" : "SPOUSE PROFESSIONAL FEE",
		other2Amount: prefix === "TAXPAYER" ? "25000" : "15000",
		gppShare: prefix === "TAXPAYER" ? "35000" : "20000",
	}
}

function eightPercentDefaults(prefix: string): EightPercentIncomeInput {
	return {
		sales: prefix === "TAXPAYER" ? "900000" : "700000",
		returns: prefix === "TAXPAYER" ? "100000" : "50000",
		other1Description: `${prefix} ONLINE SERVICES`,
		other1Amount: prefix === "TAXPAYER" ? "50000" : "30000",
		other2Description: `${prefix} OTHER PROFESSIONAL FEES`,
		other2Amount: prefix === "TAXPAYER" ? "25000" : "20000",
	}
}

function creditsDefaults(prefix: string): CreditsInput {
	return {
		priorYearExcess: prefix === "TAXPAYER" ? "20000" : "10000",
		firstThreeQuarterPayments: prefix === "TAXPAYER" ? "30000" : "15000",
		firstThreeQuarterWithheld: prefix === "TAXPAYER" ? "40000" : "20000",
		fourthQuarterWithheld: prefix === "TAXPAYER" ? "50000" : "25000",
		previouslyFiled: prefix === "TAXPAYER" ? "10000" : "5000",
		foreignTaxCredits: prefix === "TAXPAYER" ? "5000" : "2500",
		otherDescription: "CREDITABLE TAX CERTIFICATE",
		otherAmount: prefix === "TAXPAYER" ? "5000" : "2500",
	}
}

export function createBlankBir1701AForm(): Bir1701AFormData {
	return blankBirReturn<Bir1701AFormData>(
		{
			filingMonth: "12",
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
			taxpayerForeignTaxNumber: "FTN-PH-1701A-001",
			taxpayerContactNumber: "09171234567",
			civilStatus: "married",
			spouseHasIncome: "yes",
			filingStatus: "joint",
			taxpayerTaxRate: "graduated",
			spouseTin: "98765432100000",
			spouseRdoCode: "045",
			spouseType: "professional",
			spouseAtc: "II014",
			spouseName: "MARIA QUANBY DELA CRUZ",
			spouseContactNumber: "09179876543",
			spouseCitizenship: "FILIPINO",
			spouseClaimsForeignTaxCredits: "no",
			spouseForeignTaxNumber: "FTN-PH-1701A-002",
			spouseTaxRate: "graduated",
			taxpayerGraduated: graduatedDefaults("TAXPAYER"),
			spouseGraduated: graduatedDefaults("SPOUSE"),
			taxpayerEightPercent: eightPercentDefaults("TAXPAYER"),
			spouseEightPercent: eightPercentDefaults("SPOUSE"),
			taxpayerCredits: creditsDefaults("TAXPAYER"),
			spouseCredits: creditsDefaults("SPOUSE"),
			taxpayerPayable: {
				secondInstallment: "10000",
				surcharge: "500",
				interest: "250",
				compromise: "1000",
			},
			spousePayable: {
				secondInstallment: "5000",
				surcharge: "300",
				interest: "150",
				compromise: "500",
			},
			overpaymentChoice: "refund",
			signatoryName: "AUTHORIZED TAXPAYER",
			numberOfAttachments: "8",
			paymentRows: [
				{
					draweeBank: "BANK01",
					number: "1701ACASH001",
					date: "2027-04-15",
					amount: "50000",
				},
				{
					draweeBank: "BANK02",
					number: "1701ACHK0001",
					date: "2027-04-15",
					amount: "25000",
				},
				{
					draweeBank: "BIRTDM",
					number: "1701ATDM001",
					date: "2027-04-15",
					amount: "15000",
				},
			],
			otherPaymentParticulars: "ONLINE1",
			otherPaymentDraweeBank: "BANK04",
			otherPaymentNumber: "1701AOTH0001",
			otherPaymentDate: "2027-04-15",
			otherPaymentAmount: "10000",
			machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1701A-2027-001",
			receivingOfficeDetails: "MAKATI RDO RECEIVED 04/15/2027",
		},
		{ year: manilaFilingDate().year, filingMonth: "12", civilStatus: "single" }
	)
}

export function validateBir1701AForm(data: Bir1701AFormData) {
	const errors: Record<string, string> = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.taxpayerTin))
		errors.taxpayerTin = "Enter a 9-digit TIN with an optional 3- or 5-digit branch code."
	if (!/^\d{3}$/.test(data.taxpayerRdoCode)) {
		errors.taxpayerRdoCode = "Enter a three-digit RDO code."
	}
	if (!/^\d{4}$/.test(data.zipCode)) errors.zipCode = "Enter a four-digit ZIP code."
	for (const party of ["taxpayer", "spouse"] as const) {
		const computed = calculatePartyTax(data, party)
		const installment = amountValue(data[`${party}Payable`].secondInstallment)
		if (installment > Math.max(0, Math.min(computed.netTaxPayable, computed.selectedTaxDue / 2)))
			errors[`${party}Payable.secondInstallment`] =
				"The second installment cannot exceed the unpaid tax or 50% of income tax due."
	}

	return {
		...errors,
		...validateBirAmounts(data, true),
		...validateBirRelationships(data, "1701a"),
	}
}
