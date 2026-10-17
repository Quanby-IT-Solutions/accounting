import {
	addTaxAmounts,
	annualMcitTax,
	birRateValue,
	blankBirReturn,
	manilaFilingDate,
	multiplyTaxAmounts,
	normalizeBirAmount,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	createBlankBir1702ExForm,
	formatWhole,
	ORDINARY_DEDUCTION_FIELDS,
	type DeductionMethod,
	type OrdinaryDeductions,
	type OverpaymentDisposition,
	type PaymentRow,
	type PeriodType,
	type ReconciliationRow,
	type Signatory,
	type SpecialDeductionRow,
	type YesNo,
} from "./1702-ex-model"

export { ORDINARY_DEDUCTION_FIELDS, amountValue, formatWhole }

export type NolcoRow = {
	yearIncurred: string
	amount: string
	appliedPreviousYears: string
	expired: string
	appliedCurrentYear: string
}

export type McitRow = {
	year: string
	normalIncomeTax: string
	mcit: string
	appliedPreviousYears: string
	expired: string
	appliedCurrentYear: string
}

export type Bir1702RtFormData = {
	mcitApplicable?: "yes" | "no"
	periodType: PeriodType
	yearEndedMonth: string
	yearEndedYear: string
	amendedReturn: YesNo
	shortPeriodReturn: YesNo
	taxpayerTin: string
	rdoCode: string
	registeredName: string
	registeredAddress: string
	zipCode: string
	dateOfIncorporation: string
	contactNumber: string
	emailAddress: string
	deductionMethod: DeductionMethod
	surcharge: string
	interest: string
	compromise: string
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
	otherTaxableIncome: string
	ordinaryDeductions: OrdinaryDeductions
	specialDeductions: SpecialDeductionRow[]
	applicableIncomeTaxRate: string
	priorYearExcessCredits: string
	previousQuarterMcitPayments: string
	previousQuarterRegularPayments: string
	previousQuarterWithheld: string
	fourthQuarterWithheld: string
	foreignTaxCredits: string
	previouslyFiledPayment: string
	specialTaxCredits: string
	otherTaxCreditADescription: string
	otherTaxCreditAAmount: string
	otherTaxCreditBDescription: string
	otherTaxCreditBAmount: string
	nolcoRows: NolcoRow[]
	mcitRows: McitRow[]
	reconciliationNetIncome: string
	reconciliationAdditions: ReconciliationRow[]
	reconciliationNonTaxable: ReconciliationRow[]
	reconciliationSpecialDeductions: ReconciliationRow[]
}

export function normalizeWholeAmount(value: string) {
	return normalizeBirAmount(value, true)
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

function sum(values: readonly string[]) {
	return values.reduce((total, value) => addTaxAmounts(total, amountValue(value)), 0)
}

export function calculateBir1702Rt(data: Bir1702RtFormData) {
	const netSales = subtractTaxAmounts(amountValue(data.sales), amountValue(data.salesReturns))
	const grossIncomeFromOperation = subtractTaxAmounts(netSales, amountValue(data.costOfSales))
	const totalTaxableIncome = addTaxAmounts(
		grossIncomeFromOperation,
		amountValue(data.otherTaxableIncome)
	)
	const totalOrdinaryDeductions = sum(Object.values(data.ordinaryDeductions))
	const totalSpecialDeductions = sum(data.specialDeductions.map(row => row.amount))
	const totalNolcoApplied = sum(data.nolcoRows.map(row => row.appliedCurrentYear))
	const totalItemizedDeductions = addTaxAmounts(
		totalOrdinaryDeductions,
		totalSpecialDeductions,
		totalNolcoApplied
	)
	const optionalStandardDeduction = multiplyTaxAmounts(Math.max(0, totalTaxableIncome), 0.4, 0)
	const selectedDeductions =
		data.deductionMethod === "osd" ? optionalStandardDeduction : totalItemizedDeductions
	const netTaxableIncome = subtractTaxAmounts(totalTaxableIncome, selectedDeductions)
	const rate = birRateValue(data.applicableIncomeTaxRate) / 100
	const normalIncomeTax = multiplyTaxAmounts(Math.max(0, netTaxableIncome), rate, 0)
	const mcitDue =
		data.mcitApplicable === "no"
			? 0
			: annualMcitTax(totalTaxableIncome, data.yearEndedYear, data.yearEndedMonth)
	const taxDue = Math.max(normalIncomeTax, mcitDue)
	const excessMcitAppliedCurrentYear = sum(data.mcitRows.map(row => row.appliedCurrentYear))
	const totalTaxCredits = sum([
		data.priorYearExcessCredits,
		data.previousQuarterMcitPayments,
		data.previousQuarterRegularPayments,
		String(excessMcitAppliedCurrentYear),
		data.previousQuarterWithheld,
		data.fourthQuarterWithheld,
		data.foreignTaxCredits,
		data.previouslyFiledPayment,
		data.specialTaxCredits,
		data.otherTaxCreditAAmount,
		data.otherTaxCreditBAmount,
	])
	const netTaxPayable = subtractTaxAmounts(taxDue, totalTaxCredits)
	const totalPenalties = sum([data.surcharge, data.interest, data.compromise])
	const totalAmountPayable = addTaxAmounts(netTaxPayable, totalPenalties)
	const specialDeductionTaxRelief = multiplyTaxAmounts(totalSpecialDeductions, rate, 0)
	const totalTaxRelief = addTaxAmounts(
		specialDeductionTaxRelief,
		amountValue(data.specialTaxCredits)
	)
	const currentNetOperatingLoss = Math.max(
		0,
		subtractTaxAmounts(totalOrdinaryDeductions, totalTaxableIncome)
	)
	const reconciliationTotalAdditions = addTaxAmounts(
		amountValue(data.reconciliationNetIncome),
		sum(data.reconciliationAdditions.map(row => row.amount))
	)
	const reconciliationTotalDeductions = addTaxAmounts(
		sum(data.reconciliationNonTaxable.map(row => row.amount)),
		sum(data.reconciliationSpecialDeductions.map(row => row.amount))
	)

	return {
		netSales,
		grossIncomeFromOperation,
		totalTaxableIncome,
		totalOrdinaryDeductions,
		totalSpecialDeductions,
		totalNolcoApplied,
		totalItemizedDeductions,
		optionalStandardDeduction,
		selectedDeductions,
		netTaxableIncome,
		normalIncomeTax,
		mcitDue,
		taxDue,
		excessMcitAppliedCurrentYear,
		totalTaxCredits,
		netTaxPayable,
		totalPenalties,
		totalAmountPayable,
		specialDeductionTaxRelief,
		totalTaxRelief,
		currentNetOperatingLoss,
		reconciliationTotalAdditions,
		reconciliationTotalDeductions,
		reconciliationTaxableIncome: subtractTaxAmounts(
			reconciliationTotalAdditions,
			reconciliationTotalDeductions
		),
	}
}

export function calculateTotalAmountPayable(data: Bir1702RtFormData) {
	return calculateBir1702Rt(data).totalAmountPayable
}

export function yearLabel(data: Bir1702RtFormData) {
	return `${data.yearEndedMonth}/${data.yearEndedYear}`
}

export function createBlankBir1702RtForm(): Bir1702RtFormData {
	const base = createBlankBir1702ExForm()
	return blankBirReturn<Bir1702RtFormData>(
		{
			periodType: "calendar",
			yearEndedMonth: "12",
			yearEndedYear: "2027",
			amendedReturn: "no",
			shortPeriodReturn: "no",
			taxpayerTin: base.taxpayerTin,
			rdoCode: base.rdoCode,
			registeredName: "QUANBY TECHNOLOGIES INC.",
			registeredAddress: base.registeredAddress,
			zipCode: base.zipCode,
			dateOfIncorporation: base.dateOfIncorporation,
			contactNumber: base.contactNumber,
			emailAddress: "ACCOUNTING@QUANBY.COM",
			deductionMethod: "itemized",
			surcharge: "10000",
			interest: "5000",
			compromise: "2500",
			overpaymentDisposition: "carryover",
			numberOfAttachments: "12",
			president: { ...base.president, name: "AUTHORIZED PRESIDENT" },
			treasurer: { ...base.treasurer, name: "AUTHORIZED TREASURER" },
			paymentRows: base.paymentRows.map((row, index) => ({
				...row,
				number: `RT000${index + 1}`,
				amount: String(25000 * (index + 1)),
			})),
			machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1702RT-2027-001",
			receivingOfficeDetails: "RDO 045 RECEIVED 04/15/2028",
			sales: "8500000",
			salesReturns: "250000",
			costOfSales: "2800000",
			otherTaxableIncome: "450000",
			ordinaryDeductions: base.ordinaryDeductions,
			specialDeductions: base.specialDeductions,
			applicableIncomeTaxRate: "25",
			priorYearExcessCredits: "75000",
			previousQuarterMcitPayments: "40000",
			previousQuarterRegularPayments: "100000",
			previousQuarterWithheld: "120000",
			fourthQuarterWithheld: "80000",
			foreignTaxCredits: "30000",
			previouslyFiledPayment: "10000",
			specialTaxCredits: "50000",
			otherTaxCreditADescription: "INPUT TAX ADJUSTMENT",
			otherTaxCreditAAmount: "20000",
			otherTaxCreditBDescription: "PRIOR PERIOD CREDIT",
			otherTaxCreditBAmount: "15000",
			nolcoRows: [
				{
					yearIncurred: "2024",
					amount: "200000",
					appliedPreviousYears: "50000",
					expired: "0",
					appliedCurrentYear: "50000",
				},
				{
					yearIncurred: "2025",
					amount: "180000",
					appliedPreviousYears: "30000",
					expired: "0",
					appliedCurrentYear: "40000",
				},
				{
					yearIncurred: "2026",
					amount: "150000",
					appliedPreviousYears: "0",
					expired: "0",
					appliedCurrentYear: "30000",
				},
				{
					yearIncurred: "2027",
					amount: "120000",
					appliedPreviousYears: "0",
					expired: "0",
					appliedCurrentYear: "20000",
				},
			],
			mcitRows: [
				{
					year: "2024",
					normalIncomeTax: "300000",
					mcit: "350000",
					appliedPreviousYears: "10000",
					expired: "0",
					appliedCurrentYear: "15000",
				},
				{
					year: "2025",
					normalIncomeTax: "320000",
					mcit: "360000",
					appliedPreviousYears: "5000",
					expired: "0",
					appliedCurrentYear: "10000",
				},
				{
					year: "2026",
					normalIncomeTax: "340000",
					mcit: "375000",
					appliedPreviousYears: "0",
					expired: "0",
					appliedCurrentYear: "5000",
				},
			],
			reconciliationNetIncome: base.reconciliationNetIncome,
			reconciliationAdditions: base.reconciliationAdditions,
			reconciliationNonTaxable: base.reconciliationNonTaxable,
			reconciliationSpecialDeductions: base.reconciliationSpecialDeductions,
		},
		{ periodType: "calendar", yearEndedMonth: "12", yearEndedYear: manilaFilingDate().year }
	)
}

export function validateBir1702RtForm(data: Bir1702RtFormData) {
	const errors: Record<string, string> = {}
	if (!/^(0[1-9]|1[0-2])$/.test(data.yearEndedMonth))
		errors.yearEndedMonth = "Enter a two-digit month."
	if (!/^\d{4}$/.test(data.yearEndedYear)) errors.yearEndedYear = "Enter a four-digit year."
	if (!/^(?:\d{9}|\d{12}|\d{14})$/.test(data.taxpayerTin)) errors.taxpayerTin = "Enter a valid TIN."
	if (!/^\d{3}$/.test(data.rdoCode)) errors.rdoCode = "Enter a three-digit RDO code."
	if (!data.registeredName.trim()) errors.registeredName = "Registered name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (!data.president.name.trim()) errors.presidentName = "President name is required."
	if (!data.treasurer.name.trim()) errors.treasurerName = "Treasurer name is required."
	const computed = calculateBir1702Rt(data)
	if (
		computed.totalTaxableIncome > 0 &&
		data.mcitApplicable !== "yes" &&
		data.mcitApplicable !== "no"
	)
		errors.mcitApplicable =
			"Confirm whether MCIT applies based on the corporation's commencement year and tax eligibility."
	if (
		computed.excessMcitAppliedCurrentYear > 0 &&
		(computed.normalIncomeTax <= computed.mcitDue ||
			computed.excessMcitAppliedCurrentYear > computed.normalIncomeTax)
	)
		errors.mcitRows =
			"Prior-year excess MCIT can offset only normal income tax, and cannot exceed that tax."
	if (computed.totalTaxableIncome > 0 && !data.applicableIncomeTaxRate.trim())
		errors.applicableIncomeTaxRate = "Confirm the applicable corporate income tax rate."

	return {
		...errors,
		...validateBirAmounts(data, true),
		...validateBirRelationships(data, "1702-rt"),
	}
}
