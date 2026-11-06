import {
	addTaxAmounts,
	birAmountValue,
	graduatedIncomeTax,
	manilaFilingDate,
	multiplyTaxAmounts,
	normalizeBirAmount,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

import type { Bir1701SourceReview } from "./1701-prefill"

export type YesNo = "" | "yes" | "no"
export type Party = "taxpayer" | "spouse"
export type TaxpayerType =
	"" | "single-proprietor" | "professional" | "estate" | "trust" | "compensation-earner"
export type AtcCode = "" | "II011" | "II012" | "II013" | "II014" | "II015" | "II016" | "II017"
export type TaxRate = "" | "graduated" | "eight-percent"
export type DeductionMethod = "" | "itemized" | "osd"
export type CivilStatus = "" | "single" | "married" | "legally-separated" | "widowed"
export type FilingStatus = "" | "joint" | "separate"
export type OverpaymentChoice = "" | "refund" | "tcc" | "carryover"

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
	systemPrefill?: Bir1701SourceReview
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

export function calculateCompensation(data: Bir1701FormData, party: Party) {
	const gross = data.employers
		.filter(row => row.owner === party)
		.reduce((sum, row) => addTaxAmounts(sum, amountValue(row.compensationIncome)), 0)
	const withheld = data.employers
		.filter(row => row.owner === party)
		.reduce((sum, row) => addTaxAmounts(sum, amountValue(row.taxWithheld)), 0)
	const nonTaxable = amountValue(
		party === "taxpayer" ? data.taxpayerNonTaxableCompensation : data.spouseNonTaxableCompensation
	)
	const taxable = subtractTaxAmounts(gross, nonTaxable)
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
	return ORDINARY_DEDUCTION_LABELS.reduce(
		(sum, [key]) => addTaxAmounts(sum, amountValue(deductions[key])),
		0
	)
}

export function calculateSpecialDeductions(data: Bir1701FormData, party: Party) {
	const rows = party === "taxpayer" ? data.taxpayerSpecialDeductions : data.spouseSpecialDeductions
	return rows.reduce((sum, row) => addTaxAmounts(sum, amountValue(row.amount)), 0)
}

export function calculateNolco(data: Bir1701FormData, party: Party) {
	const rows = party === "taxpayer" ? data.taxpayerNolco : data.spouseNolco
	return rows.map(row => {
		const amount = amountValue(row.amount)
		const appliedPrevious = amountValue(row.appliedPrevious)
		const expired = amountValue(row.expired)
		const appliedCurrent = amountValue(row.appliedCurrent)
		return {
			remaining: subtractTaxAmounts(
				subtractTaxAmounts(subtractTaxAmounts(amount, appliedPrevious), expired),
				appliedCurrent
			),
			appliedCurrent,
		}
	})
}

export function calculateGraduatedBusiness(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerGraduated : data.spouseGraduated
	const deductionMethod =
		party === "taxpayer" ? data.taxpayerDeductionMethod : data.spouseDeductionMethod
	const compensation = calculateCompensation(data, party)
	const netSales = subtractTaxAmounts(amountValue(input.sales), amountValue(input.returns))
	const grossIncome = subtractTaxAmounts(netSales, amountValue(input.costOfSales))
	const ordinaryDeductions = calculateOrdinaryDeductions(data, party)
	const specialDeductions = calculateSpecialDeductions(data, party)
	const nolco = calculateNolco(data, party).reduce(
		(sum, row) => addTaxAmounts(sum, row.appliedCurrent),
		0
	)
	const totalItemizedDeductions = addTaxAmounts(ordinaryDeductions, specialDeductions, nolco)
	const osd = multiplyTaxAmounts(Math.max(0, netSales), 0.4, 0)
	const netIncome =
		deductionMethod === "itemized"
			? subtractTaxAmounts(grossIncome, totalItemizedDeductions)
			: deductionMethod === "osd"
				? subtractTaxAmounts(netSales, osd)
				: 0
	const totalOtherIncome = addTaxAmounts(
		amountValue(input.other1Amount),
		amountValue(input.other2Amount),
		amountValue(input.gppShare)
	)
	const taxableBusinessIncome = addTaxAmounts(netIncome, totalOtherIncome)
	const totalTaxableIncome = addTaxAmounts(compensation.taxable, taxableBusinessIncome)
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
	const totalIncome = addTaxAmounts(amountValue(input.sales), amountValue(input.otherAmount))
	const atc = party === "taxpayer" ? data.taxpayerAtc : data.spouseAtc
	const mixedIncome = atc === "II013" || atc === "II016"
	const elected =
		(party === "taxpayer" ? data.taxpayerTaxRate : data.spouseTaxRate) === "eight-percent"
	const reduction = !elected || mixedIncome || compensation.gross > 0 ? 0 : 250_000
	const taxableIncome = subtractTaxAmounts(totalIncome, reduction)
	const businessTaxDue = multiplyTaxAmounts(Math.max(0, taxableIncome), 0.08, 0)
	return {
		totalIncome,
		reduction,
		taxableIncome,
		businessTaxDue,
		totalTaxDue: addTaxAmounts(compensation.taxDue, businessTaxDue),
	}
}

export function calculateCredits(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const compensation = calculateCompensation(data, party)
	return addTaxAmounts(
		amountValue(input.priorYearExcess),
		amountValue(input.firstThreeQuarterPayments),
		amountValue(input.firstThreeQuarterWithheld),
		amountValue(input.fourthQuarterWithheld),
		compensation.withheld,
		amountValue(input.previouslyFiled),
		amountValue(input.foreignTaxCredits),
		amountValue(input.specialTaxCredit),
		amountValue(input.otherAmount)
	)
}

export function calculateSummary(data: Bir1701FormData, party: Party) {
	const taxRate = party === "taxpayer" ? data.taxpayerTaxRate : data.spouseTaxRate
	const regularTaxDue =
		taxRate === "graduated"
			? calculateGraduatedBusiness(data, party).taxDue
			: taxRate === "eight-percent"
				? calculateEightPercentBusiness(data, party).totalTaxDue
				: 0
	const specialTaxDue = amountValue(
		party === "taxpayer" ? data.taxpayerSpecialRateTaxDue : data.spouseSpecialRateTaxDue
	)
	const governmentAgencyShare = amountValue(
		party === "taxpayer" ? data.taxpayerGovernmentAgencyShare : data.spouseGovernmentAgencyShare
	)
	const netSpecialRateTaxDue = subtractTaxAmounts(specialTaxDue, governmentAgencyShare)
	return {
		regularTaxDue,
		specialTaxDue,
		governmentAgencyShare,
		netSpecialRateTaxDue,
		totalIncomeTaxDue: addTaxAmounts(regularTaxDue, netSpecialRateTaxDue),
	}
}

export function calculatePayable(data: Bir1701FormData, party: Party) {
	const summary = calculateSummary(data, party)
	const credits = calculateCredits(data, party)
	const payable = party === "taxpayer" ? data.taxpayerPayable : data.spousePayable
	const taxPayable = subtractTaxAmounts(summary.totalIncomeTaxDue, credits)
	const secondInstallment = amountValue(payable.secondInstallment)
	const amountTaxPayable = subtractTaxAmounts(taxPayable, secondInstallment)
	const interest = amountValue(payable.interest)
	const surcharge = amountValue(payable.surcharge)
	const compromise = amountValue(payable.compromise)
	const penalties = addTaxAmounts(interest, surcharge, compromise)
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
		totalAmountPayable: addTaxAmounts(amountTaxPayable, penalties),
	}
}

export function calculateAggregatePayable(data: Bir1701FormData) {
	return addTaxAmounts(
		calculatePayable(data, "taxpayer").totalAmountPayable,
		calculatePayable(data, "spouse").totalAmountPayable
	)
}

export function calculateTaxRelief(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerTaxRelief : data.spouseTaxRelief
	const credits = party === "taxpayer" ? data.taxpayerCredits : data.spouseCredits
	const specialSubtotal = addTaxAmounts(
		amountValue(input.specialRegularTaxOtherwiseDue),
		amountValue(input.specialDeductionTaxRelief)
	)
	const specialBeforeCredit = subtractTaxAmounts(
		specialSubtotal,
		amountValue(input.specialIncomeTaxDue)
	)
	const specialCredit = amountValue(credits.specialTaxCredit)
	return {
		specialSubtotal,
		specialBeforeCredit,
		specialCredit,
		specialTotal: addTaxAmounts(specialBeforeCredit, specialCredit),
		exemptTotal: addTaxAmounts(
			amountValue(input.exemptRegularTaxOtherwiseDue),
			amountValue(input.exemptDeductionTaxRelief)
		),
	}
}

export function calculateReconciliation(data: Bir1701FormData, party: Party) {
	const input = party === "taxpayer" ? data.taxpayerReconciliation : data.spouseReconciliation
	const additions = input.nonDeductible.reduce(
		(sum, row) => addTaxAmounts(sum, amountValue(row.amount)),
		0
	)
	const totalBeforeDeductions = addTaxAmounts(amountValue(input.netIncomePerBooks), additions)
	const deductions = [...input.nonTaxable, ...input.specialDeductions].reduce(
		(sum, row) => addTaxAmounts(sum, amountValue(row.amount)),
		0
	)
	return {
		additions,
		totalBeforeDeductions,
		deductions,
		netTaxableIncome: subtractTaxAmounts(totalBeforeDeductions, deductions),
	}
}

function ordinaryDefaults(): OrdinaryDeductions {
	return {
		...Object.fromEntries(ORDINARY_DEDUCTION_LABELS.map(([key]) => [key, ""])),
		otherDescription: "",
	} as OrdinaryDeductions
}

function reconciliationDefaults(): ReconciliationInput {
	return {
		netIncomePerBooks: "",
		nonDeductible: Array.from({ length: 3 }, () => ({
			description: "",
			amount: "",
		})) as ReconciliationInput["nonDeductible"],
		nonTaxable: [
			{ description: "", amount: "" },
			{ description: "", amount: "" },
		],
		specialDeductions: [
			{ description: "", amount: "" },
			{ description: "", amount: "" },
		],
	}
}

/** A new return contains no assumed personal facts, tax elections or financial figures. */
export function createBlankBir1701Form(): Bir1701FormData {
	const graduated = (): GraduatedBusinessInput => ({
		sales: "",
		returns: "",
		costOfSales: "",
		other1Description: "",
		other1Amount: "",
		other2Description: "",
		other2Amount: "",
		gppShare: "",
	})
	const eightPercent = (): EightPercentBusinessInput => ({
		sales: "",
		otherDescription: "",
		otherAmount: "",
	})
	const special = (): [SpecialDeductionRow, SpecialDeductionRow] => [
		{ description: "", legalBasis: "", amount: "" },
		{ description: "", legalBasis: "", amount: "" },
	]
	const nolco = () =>
		Array.from({ length: 4 }, () => ({
			yearIncurred: "",
			amount: "",
			appliedPrevious: "",
			expired: "",
			appliedCurrent: "",
		})) as Bir1701FormData["taxpayerNolco"]
	const credits = (): CreditsInput => ({
		priorYearExcess: "",
		firstThreeQuarterPayments: "",
		firstThreeQuarterWithheld: "",
		fourthQuarterWithheld: "",
		previouslyFiled: "",
		foreignTaxCredits: "",
		specialTaxCredit: "",
		otherDescription: "",
		otherAmount: "",
	})
	const relief = (): TaxReliefInput => ({
		specialRegularTaxOtherwiseDue: "",
		specialDeductionTaxRelief: "",
		specialIncomeTaxDue: "",
		exemptRegularTaxOtherwiseDue: "",
		exemptDeductionTaxRelief: "",
	})
	const payable = (): PayableInput => ({
		secondInstallment: "",
		interest: "",
		surcharge: "",
		compromise: "",
	})
	return {
		year: manilaFilingDate().year,
		amendedReturn: "",
		shortPeriodReturn: "",
		taxpayerTin: "",
		taxpayerRdoCode: "",
		taxpayerType: "",
		taxpayerAtc: "",
		taxpayerName: "",
		taxpayerLastName: "",
		registeredAddress: "",
		zipCode: "",
		dateOfBirth: "",
		emailAddress: "",
		taxpayerCitizenship: "",
		taxpayerClaimsForeignTaxCredits: "",
		taxpayerForeignTaxNumber: "",
		taxpayerContactNumber: "",
		civilStatus: "",
		spouseHasIncome: "",
		filingStatus: "",
		taxpayerExemptIncome: "",
		taxpayerSpecialRateIncome: "",
		taxpayerTaxRate: "",
		taxpayerDeductionMethod: "",
		spouseTin: "",
		spouseRdoCode: "",
		spouseType: "",
		spouseAtc: "",
		spouseName: "",
		spouseContactNumber: "",
		spouseCitizenship: "",
		spouseClaimsForeignTaxCredits: "",
		spouseForeignTaxNumber: "",
		spouseExemptIncome: "",
		spouseSpecialRateIncome: "",
		spouseTaxRate: "",
		spouseDeductionMethod: "",
		employers: [
			{ owner: "taxpayer", name: "", tin: "", compensationIncome: "", taxWithheld: "" },
			{ owner: "spouse", name: "", tin: "", compensationIncome: "", taxWithheld: "" },
		],
		taxpayerNonTaxableCompensation: "",
		spouseNonTaxableCompensation: "",
		taxpayerGraduated: graduated(),
		spouseGraduated: graduated(),
		taxpayerEightPercent: eightPercent(),
		spouseEightPercent: eightPercent(),
		taxpayerOrdinaryDeductions: ordinaryDefaults(),
		spouseOrdinaryDeductions: ordinaryDefaults(),
		taxpayerSpecialDeductions: special(),
		spouseSpecialDeductions: special(),
		taxpayerNolco: nolco(),
		spouseNolco: nolco(),
		taxpayerSpecialRateTaxDue: "",
		spouseSpecialRateTaxDue: "",
		taxpayerGovernmentAgencyShare: "",
		spouseGovernmentAgencyShare: "",
		taxpayerCredits: credits(),
		spouseCredits: credits(),
		taxpayerTaxRelief: relief(),
		spouseTaxRelief: relief(),
		taxpayerReconciliation: reconciliationDefaults(),
		spouseReconciliation: reconciliationDefaults(),
		taxpayerPayable: payable(),
		spousePayable: payable(),
		overpaymentChoice: "",
		signatoryName: "",
		numberOfAttachments: "",
		paymentRows: [
			{ draweeBank: "", number: "", date: "", amount: "" },
			{ draweeBank: "", number: "", date: "", amount: "" },
			{ draweeBank: "", number: "", date: "", amount: "" },
		],
		otherPaymentParticulars: "",
		otherPaymentDraweeBank: "",
		otherPaymentNumber: "",
		otherPaymentDate: "",
		otherPaymentAmount: "",
		machineValidationDetails: "",
		receivingOfficeDetails: "",
	}
}

export function validateBir1701Form(data: Bir1701FormData, completion = false) {
	const errors: Record<string, string> = {}
	if (!/^\d{4}$/.test(data.year)) errors.year = "Enter a four-digit year."
	if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.taxpayerTin))
		errors.taxpayerTin = "Enter a 9-digit TIN with an optional 3- or 5-digit branch code."
	if (!/^\d{3}$/.test(data.taxpayerRdoCode)) {
		errors.taxpayerRdoCode = "Enter a three-digit RDO code."
	}
	if (!/^\d{4}$/.test(data.zipCode)) errors.zipCode = "Enter a four-digit ZIP code."
	if (data.spouseType === "estate" || data.spouseType === "trust")
		errors.spouseType =
			"Choose a spouse classification printed on Form 1701: Single Proprietor, Professional or Compensation Earner."
	for (const [key, value, maximum] of [
		["taxpayerName", data.taxpayerName, 40],
		["taxpayerLastName", data.taxpayerLastName, 26],
		["spouseName", data.spouseName, 40],
		["taxpayerCitizenship", data.taxpayerCitizenship, 15],
		["spouseCitizenship", data.spouseCitizenship, 18],
		["taxpayerForeignTaxNumber", data.taxpayerForeignTaxNumber, 16],
		["spouseForeignTaxNumber", data.spouseForeignTaxNumber, 17],
		...data.employers.map((row, index) => [`employers.${index}.name`, row.name, 35] as const),
	] as const) {
		if (value.trim().toUpperCase().length > maximum)
			errors[key] =
				`The printed Form 1701 field holds ${maximum} characters. Review this value or use a supporting attachment; it will not be truncated.`
	}
	if (data.spouseTin && !/^(?:\d{9}|\d{12}|\d{14})$/.test(data.spouseTin))
		errors.spouseTin = "Enter a 9-digit spouse TIN with an optional 3- or 5-digit branch code."
	if (data.spouseRdoCode && !/^\d{3}$/.test(data.spouseRdoCode))
		errors.spouseRdoCode = "Enter a three-digit spouse RDO code."
	for (const [index, employer] of data.employers.entries())
		if (employer.tin && !/^(?:\d{9}|\d{12}|\d{14})$/.test(employer.tin))
			errors[`employers.${index}.tin`] =
				"Enter a 9-digit employer TIN with an optional 3- or 5-digit branch code."
	for (const party of ["taxpayer", "spouse"] as const) {
		if (
			data[`${party}TaxRate`] === "eight-percent" &&
			amountValue(data[`${party}Graduated`].gppShare) > 0
		)
			errors[`${party}Graduated.gppShare`] =
				"The 8% option is unavailable for a partner's income from a General Professional Partnership. Review the GPP income and applicable tax treatment."
		if (
			amountValue(data[`${party}GovernmentAgencyShare`]) >
			amountValue(data[`${party}SpecialRateTaxDue`])
		)
			errors[`${party}GovernmentAgencyShare`] =
				"The government agency share cannot exceed this party's special-rate tax due."
		if (
			amountValue(data[`${party}Credits`].foreignTaxCredits) > 0 &&
			data[`${party}ClaimsForeignTaxCredits`] !== "yes"
		)
			errors[`${party}Credits.foreignTaxCredits`] =
				"A positive foreign tax credit requires an explicit Yes for the foreign tax credit choice and supporting records."
		const compensation = calculateCompensation(data, party)
		if (compensation.nonTaxable > compensation.gross)
			errors[`${party}NonTaxableCompensation`] =
				"Non-taxable compensation cannot exceed the gross compensation recorded for this party."
		if (data[`${party}TaxRate`] === "eight-percent" && Number(data.year) > 2026)
			errors[`${party}TaxRate`] =
				"Verify the updated 8% eligibility threshold and rules for the selected year. The PHP 3,000,000 threshold is verified only for 2018–2026."
		if (
			data[`${party}TaxRate`] === "eight-percent" &&
			Number(data.year) >= 2018 &&
			Number(data.year) <= 2026 &&
			addTaxAmounts(
				amountValue(data[`${party}EightPercent`].sales),
				amountValue(data[`${party}EightPercent`].otherAmount)
			) > 3_000_000
		)
			errors[`${party}EightPercent.sales`] =
				"The 8% option is unavailable when gross sales / receipts plus other non-operating income exceed PHP 3,000,000. Review the applicable tax regime."
		const computed = calculatePayable(data, party)
		const installment = amountValue(data[`${party}Payable`].secondInstallment)
		if (installment > 0 && computed.taxDue <= 2_000)
			errors[`${party}Payable.secondInstallment`] =
				"A second installment is available only when income tax due exceeds PHP 2,000."
		else if (installment > Math.max(0, Math.min(computed.taxPayable, computed.taxDue / 2)))
			errors[`${party}Payable.secondInstallment`] =
				"The second installment cannot exceed the unpaid tax or 50% of income tax due."
	}

	if (completion) {
		const require = (key: string, value: string, label: string) => {
			if (!value.trim())
				errors[key] = `${label} must be confirmed before downloading the filled return.`
		}
		for (const [key, label] of [
			["taxpayerName", "Registered taxpayer name"],
			["registeredAddress", "Registered address"],
			["taxpayerType", "Taxpayer classification"],
			["taxpayerAtc", "Taxpayer ATC"],
			["taxpayerTaxRate", "Tax rate election"],
			["civilStatus", "Civil status"],
			["amendedReturn", "Amended return choice"],
			["shortPeriodReturn", "Short period choice"],
			["taxpayerExemptIncome", "Exempt income choice"],
			["taxpayerSpecialRateIncome", "Special rate income choice"],
		] as const)
			require(key, data[key], label)
		if (data.taxpayerTaxRate === "graduated")
			require("taxpayerDeductionMethod", data.taxpayerDeductionMethod, "Deduction method")
		if (data.civilStatus === "married") {
			require("spouseHasIncome", data.spouseHasIncome, "Spouse income choice")
			require("filingStatus", data.filingStatus, "Filing status")
		}
		for (const [key, label] of [
			["taxpayerLastName", "Taxpayer last name"],
			["taxpayerCitizenship", "Taxpayer citizenship"],
			["taxpayerClaimsForeignTaxCredits", "Foreign tax credit choice"],
		] as const)
			require(key, data[key], label)
		if (!["estate", "trust"].includes(data.taxpayerType))
			require("dateOfBirth", data.dateOfBirth, "Date of birth")
		if (data.taxpayerClaimsForeignTaxCredits === "yes")
			require("taxpayerForeignTaxNumber", data.taxpayerForeignTaxNumber, "Foreign tax number")
		if (data.spouseHasIncome === "yes" && data.filingStatus === "joint") {
			for (const [key, label] of [
				["spouseTin", "Spouse TIN"],
				["spouseName", "Spouse name"],
				["spouseRdoCode", "Spouse RDO"],
				["spouseType", "Spouse classification"],
				["spouseAtc", "Spouse ATC"],
				["spouseTaxRate", "Spouse tax election"],
				["spouseCitizenship", "Spouse citizenship"],
				["spouseClaimsForeignTaxCredits", "Spouse foreign credit choice"],
				["spouseExemptIncome", "Spouse exempt income choice"],
				["spouseSpecialRateIncome", "Spouse special rate choice"],
			] as const)
				require(key, data[key], label)
			if (data.spouseTaxRate === "graduated")
				require("spouseDeductionMethod", data.spouseDeductionMethod, "Spouse deduction method")
			if (data.spouseClaimsForeignTaxCredits === "yes")
				require("spouseForeignTaxNumber", data.spouseForeignTaxNumber, "Spouse foreign tax number")
		}
		for (const party of [
			"taxpayer",
			...(data.spouseHasIncome === "yes" ? ["spouse"] : []),
		] as Party[]) {
			if (["II013", "II016"].includes(data[`${party}Atc`])) {
				const employers = data.employers.filter(row => row.owner === party)
				if (
					!employers.some(
						row =>
							row.name.trim() &&
							row.tin.trim() &&
							row.compensationIncome.trim() &&
							row.taxWithheld.trim()
					)
				)
					errors.employers = `${party} mixed-income employer, compensation and withholding facts must be supplied before downloading.`
				require(`${party}NonTaxableCompensation`, data[
					`${party}NonTaxableCompensation`
				], `${party} non-taxable compensation (enter 0 only if confirmed)`)
			}
			if (data[`${party}Type`] === "compensation-earner") continue
			const rate = data[`${party}TaxRate`]
			if (rate === "graduated") {
				require(`${party}Graduated.sales`, data[`${party}Graduated`]
					.sales, `${party} sales / receipts (enter 0 only if confirmed)`)
				require(`${party}Graduated.returns`, data[`${party}Graduated`]
					.returns, `${party} returns / allowances (enter 0 only if confirmed)`)
				if (data[`${party}DeductionMethod`] === "itemized")
					require(`${party}Graduated.costOfSales`, data[`${party}Graduated`]
						.costOfSales, `${party} cost of sales / services (enter 0 only if confirmed)`)
			} else if (rate === "eight-percent")
				require(`${party}EightPercent.sales`, data[`${party}EightPercent`]
					.sales, `${party} sales / receipts (enter 0 only if confirmed)`)
		}
		if (
			data.systemPrefill &&
			(data.systemPrefill.filingYear !== Number(data.year) ||
				data.systemPrefill.status === "blocked")
		)
			errors.systemPrefill =
				"Review the blocked or different-year book source before downloading this return."
		if (data.shortPeriodReturn === "yes")
			errors.shortPeriodReturn =
				"The actual short-period dates and source review must be established before downloading; annual source figures cannot be used."
	}
	return { ...errors, ...validateBirAmounts(data, true), ...validateBirRelationships(data, "1701") }
}
