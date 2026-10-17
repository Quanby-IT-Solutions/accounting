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
	type OverpaymentDisposition,
	type PaymentRow,
	type PeriodType,
	type ReconciliationRow,
	type Signatory,
	type YesNo,
} from "./1702-ex-model"
import { type McitRow, type NolcoRow } from "./1702-rt-model"

export { ORDINARY_DEDUCTION_FIELDS, amountValue, formatWhole }

export const REGIMES = ["exempt", "special", "regular"] as const
export type Regime = (typeof REGIMES)[number]
export type ActivityInstruction = "single" | "multiple"
export type RegimeAmounts = Record<Regime, string>

export type TaxReliefBasis = {
	agency: string
	legalBasis: string
	registeredActivity: string
	specialTaxRate: string
	effectivityFrom: string
	effectivityTo: string
}

export type SpecialDeductionMatrixRow = {
	description: string
	legalBasis: string
	amounts: RegimeAmounts
}

export type ReconciliationMatrixRow = {
	description: string
	amounts: RegimeAmounts
}

export type Bir1702MxFormData = {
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
	specialTaxBase?: "net-sales" | "gross-income"
	activityInstruction: ActivityInstruction
	taxReliefBasis: Record<Regime, TaxReliefBasis>
	sales: RegimeAmounts
	salesReturns: RegimeAmounts
	costOfSales: RegimeAmounts
	otherTaxableIncome: RegimeAmounts
	ordinaryDeductions: Record<string, RegimeAmounts>
	specialDeductions: SpecialDeductionMatrixRow[]
	nolcoRegularRows: NolcoRow[]
	nolcoSpecialRows: NolcoRow[]
	incomeTaxRates: RegimeAmounts
	shareOtherGovernmentAgency: RegimeAmounts
	taxCredits: RegimeAmounts[]
	otherTaxCreditADescription: string
	otherTaxCreditBDescription: string
	mcitRows: McitRow[]
	reconciliationNetIncome: RegimeAmounts
	reconciliationAdditions: ReconciliationMatrixRow[]
	reconciliationNonTaxable: ReconciliationMatrixRow[]
	reconciliationSpecialDeductions: ReconciliationMatrixRow[]
}

export type RegimeComputation = {
	netSales: number
	grossIncomeFromOperation: number
	totalTaxableIncome: number
	totalOrdinaryDeductions: number
	totalSpecialDeductions: number
	totalNolcoApplied: number
	totalItemizedDeductions: number
	optionalStandardDeduction: number
	netTaxableIncome: number
	incomeTaxDue: number
	shareOtherGovernmentAgency: number
	netIncomeTaxDue: number
	mcit: number
	totalIncomeTaxDue: number
	totalTaxCredits: number
	netTaxPayable: number
}

export function normalizeWholeAmount(value: string) {
	return normalizeBirAmount(value, true)
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

export function regimeAmounts(exempt: string, special: string, regular: string): RegimeAmounts {
	return { exempt, special, regular }
}

function sum(values: readonly string[]) {
	return values.reduce((total, value) => addTaxAmounts(total, amountValue(value)), 0)
}

function sumRegimes(values: Record<Regime, number>) {
	return REGIMES.reduce((total, regime) => addTaxAmounts(total, values[regime]), 0)
}

function mapRegimes<T>(callback: (regime: Regime) => T): Record<Regime, T> {
	return {
		exempt: callback("exempt"),
		special: callback("special"),
		regular: callback("regular"),
	}
}

export function calculateBir1702Mx(data: Bir1702MxFormData) {
	const excessMcitAppliedCurrentYear = sum(data.mcitRows.map(row => row.appliedCurrentYear))
	const computations = mapRegimes<RegimeComputation>(regime => {
		const netSales = subtractTaxAmounts(
			amountValue(data.sales[regime]),
			amountValue(data.salesReturns[regime])
		)
		const grossIncomeFromOperation = subtractTaxAmounts(
			netSales,
			amountValue(data.costOfSales[regime])
		)
		const totalTaxableIncome = addTaxAmounts(
			grossIncomeFromOperation,
			amountValue(data.otherTaxableIncome[regime])
		)
		const totalOrdinaryDeductions = sum(
			ORDINARY_DEDUCTION_FIELDS.map(([key]) => data.ordinaryDeductions[key]![regime])
		)
		const totalSpecialDeductions = sum(data.specialDeductions.map(row => row.amounts[regime]))
		const totalNolcoApplied =
			regime === "regular"
				? sum(data.nolcoRegularRows.map(row => row.appliedCurrentYear))
				: regime === "special"
					? sum(data.nolcoSpecialRows.map(row => row.appliedCurrentYear))
					: 0
		const totalItemizedDeductions = addTaxAmounts(
			totalOrdinaryDeductions,
			totalSpecialDeductions,
			totalNolcoApplied
		)
		const optionalStandardDeduction = multiplyTaxAmounts(Math.max(0, totalTaxableIncome), 0.4, 0)
		const selectedDeductions =
			data.deductionMethod === "osd" ? optionalStandardDeduction : totalItemizedDeductions
		const netTaxableIncome = subtractTaxAmounts(totalTaxableIncome, selectedDeductions)
		const rate = birRateValue(data.incomeTaxRates[regime]) / 100
		const specialBase = data.specialTaxBase === "net-sales" ? netSales : totalTaxableIncome
		const incomeTaxDue =
			regime === "exempt"
				? 0
				: multiplyTaxAmounts(
						Math.max(0, regime === "special" ? specialBase : netTaxableIncome),
						rate,
						0
					)
		const shareOtherGovernmentAgency = amountValue(data.shareOtherGovernmentAgency[regime])
		const netIncomeTaxDue = Math.max(
			0,
			subtractTaxAmounts(incomeTaxDue, shareOtherGovernmentAgency)
		)
		const mcit =
			regime === "regular" && data.mcitApplicable !== "no"
				? annualMcitTax(totalTaxableIncome, data.yearEndedYear, data.yearEndedMonth)
				: 0
		const totalIncomeTaxDue =
			regime === "regular" ? Math.max(netIncomeTaxDue, mcit) : netIncomeTaxDue
		const totalTaxCredits = data.taxCredits.reduce(
			(total, row, index) =>
				addTaxAmounts(
					total,
					index === 3 && regime === "regular"
						? excessMcitAppliedCurrentYear
						: amountValue(row[regime])
				),
			0
		)
		const netTaxPayable = subtractTaxAmounts(totalIncomeTaxDue, totalTaxCredits)
		return {
			netSales,
			grossIncomeFromOperation,
			totalTaxableIncome,
			totalOrdinaryDeductions,
			totalSpecialDeductions,
			totalNolcoApplied,
			totalItemizedDeductions,
			optionalStandardDeduction,
			netTaxableIncome,
			incomeTaxDue,
			shareOtherGovernmentAgency,
			netIncomeTaxDue,
			mcit,
			totalIncomeTaxDue,
			totalTaxCredits,
			netTaxPayable,
		}
	})
	const totalTaxDue = sumRegimes(mapRegimes(regime => computations[regime].totalIncomeTaxDue))
	const totalTaxCredits = sumRegimes(mapRegimes(regime => computations[regime].totalTaxCredits))
	const netTaxPayable = subtractTaxAmounts(totalTaxDue, totalTaxCredits)
	const totalPenalties = sum([data.surcharge, data.interest, data.compromise])
	const totalAmountPayable = addTaxAmounts(netTaxPayable, totalPenalties)
	const regularRate = birRateValue(data.incomeTaxRates.regular) / 100
	const taxRelief = mapRegimes(regime => {
		const regularIncomeTaxOtherwiseDue = multiplyTaxAmounts(
			Math.max(0, computations[regime].netTaxableIncome),
			regularRate,
			0
		)
		const specialDeductionRelief = multiplyTaxAmounts(
			computations[regime].totalSpecialDeductions,
			regularRate,
			0
		)
		const subtotal = addTaxAmounts(regularIncomeTaxOtherwiseDue, specialDeductionRelief)
		const lessIncomeTaxDue = regime === "special" ? computations.special.incomeTaxDue : 0
		const beforeSpecialTaxCredit = subtractTaxAmounts(subtotal, lessIncomeTaxDue)
		const specialTaxCredit = amountValue(data.taxCredits[9]![regime])
		return {
			regularIncomeTaxOtherwiseDue,
			specialDeductionRelief,
			subtotal,
			lessIncomeTaxDue,
			beforeSpecialTaxCredit,
			specialTaxCredit,
			total: addTaxAmounts(beforeSpecialTaxCredit, specialTaxCredit),
		}
	})
	const reconciliation = mapRegimes(regime => {
		const totalAdditions = addTaxAmounts(
			amountValue(data.reconciliationNetIncome[regime]),
			sum(data.reconciliationAdditions.map(row => row.amounts[regime]))
		)
		const totalDeductions = addTaxAmounts(
			sum(data.reconciliationNonTaxable.map(row => row.amounts[regime])),
			sum(data.reconciliationSpecialDeductions.map(row => row.amounts[regime]))
		)
		return {
			totalAdditions,
			totalDeductions,
			taxableIncome: subtractTaxAmounts(totalAdditions, totalDeductions),
		}
	})

	return {
		computations,
		excessMcitAppliedCurrentYear,
		totalTaxDue,
		totalTaxCredits,
		netTaxPayable,
		totalPenalties,
		totalAmountPayable,
		taxRelief,
		taxReliefTotals: {
			regularIncomeTaxOtherwiseDue: sumRegimes(
				mapRegimes(regime => taxRelief[regime].regularIncomeTaxOtherwiseDue)
			),
			specialDeductionRelief: sumRegimes(
				mapRegimes(regime => taxRelief[regime].specialDeductionRelief)
			),
			subtotal: sumRegimes(mapRegimes(regime => taxRelief[regime].subtotal)),
			lessIncomeTaxDue: sumRegimes(mapRegimes(regime => taxRelief[regime].lessIncomeTaxDue)),
			beforeSpecialTaxCredit: sumRegimes(
				mapRegimes(regime => taxRelief[regime].beforeSpecialTaxCredit)
			),
			specialTaxCredit: sumRegimes(mapRegimes(regime => taxRelief[regime].specialTaxCredit)),
			total: sumRegimes(mapRegimes(regime => taxRelief[regime].total)),
		},
		regularCurrentNetOperatingLoss: Math.max(
			0,
			subtractTaxAmounts(
				computations.regular.totalOrdinaryDeductions,
				computations.regular.totalTaxableIncome
			)
		),
		specialCurrentNetOperatingLoss: Math.max(
			0,
			subtractTaxAmounts(
				computations.special.totalOrdinaryDeductions,
				computations.special.totalTaxableIncome
			)
		),
		reconciliation,
		reconciliationTotals: {
			totalAdditions: sumRegimes(mapRegimes(regime => reconciliation[regime].totalAdditions)),
			totalDeductions: sumRegimes(mapRegimes(regime => reconciliation[regime].totalDeductions)),
			taxableIncome: sumRegimes(mapRegimes(regime => reconciliation[regime].taxableIncome)),
		},
	}
}

export function calculateTotalAmountPayable(data: Bir1702MxFormData) {
	return calculateBir1702Mx(data).totalAmountPayable
}

export function yearLabel(data: Bir1702MxFormData) {
	return `${data.yearEndedMonth}/${data.yearEndedYear}`
}

function nolcoRows(prefix: "REGULAR" | "SPECIAL"): NolcoRow[] {
	return [
		{
			yearIncurred: "2024",
			amount: prefix === "REGULAR" ? "200000" : "150000",
			appliedPreviousYears: "30000",
			expired: "0",
			appliedCurrentYear: "25000",
		},
		{
			yearIncurred: "2025",
			amount: prefix === "REGULAR" ? "180000" : "130000",
			appliedPreviousYears: "20000",
			expired: "0",
			appliedCurrentYear: "20000",
		},
		{
			yearIncurred: "2026",
			amount: prefix === "REGULAR" ? "160000" : "110000",
			appliedPreviousYears: "10000",
			expired: "0",
			appliedCurrentYear: "15000",
		},
		{
			yearIncurred: "2027",
			amount: prefix === "REGULAR" ? "140000" : "90000",
			appliedPreviousYears: "0",
			expired: "0",
			appliedCurrentYear: "10000",
		},
	]
}

export function createBlankBir1702MxForm(): Bir1702MxFormData {
	const base = createBlankBir1702ExForm()
	const ordinaryDeductions = Object.fromEntries(
		ORDINARY_DEDUCTION_FIELDS.map(([key], index) => {
			const regular = amountValue(base.ordinaryDeductions[key])
			return [
				key,
				regimeAmounts(
					String(Math.max(1000, Math.round(regular * 0.15))),
					String(Math.max(1500, Math.round(regular * 0.25))),
					String(regular)
				),
			]
		})
	)
	const taxCredits = [
		regimeAmounts("10000", "15000", "75000"),
		regimeAmounts("1000", "2000", "40000"),
		regimeAmounts("2000", "5000", "100000"),
		regimeAmounts("1000", "3000", "0"),
		regimeAmounts("5000", "10000", "120000"),
		regimeAmounts("4000", "8000", "80000"),
		regimeAmounts("2000", "5000", "30000"),
		regimeAmounts("1000", "3000", "10000"),
		regimeAmounts("2000", "50000", "5000"),
		regimeAmounts("5000", "25000", "10000"),
		regimeAmounts("1000", "2000", "20000"),
		regimeAmounts("1000", "1500", "15000"),
	]
	return blankBirReturn<Bir1702MxFormData>(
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
			numberOfAttachments: "18",
			president: { ...base.president, name: "AUTHORIZED PRESIDENT" },
			treasurer: { ...base.treasurer, name: "AUTHORIZED TREASURER" },
			paymentRows: base.paymentRows.map((row, index) => ({
				...row,
				number: `MX000${index + 1}`,
				amount: String(30000 * (index + 1)),
			})),
			machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-1702MX-2027-001",
			receivingOfficeDetails: "RDO 045 RECEIVED 04/15/2028",
			activityInstruction: "single",
			taxReliefBasis: {
				exempt: {
					agency: "BOARD OF INVESTMENTS",
					legalBasis: "EXECUTIVE ORDER 226",
					registeredActivity: "REGISTERED SOFTWARE EXPORT",
					specialTaxRate: "0",
					effectivityFrom: "2024-01-01",
					effectivityTo: "2030-12-31",
				},
				special: {
					agency: "PHILIPPINE ECONOMIC ZONE AUTHORITY",
					legalBasis: "REPUBLIC ACT 7916",
					registeredActivity: "IT EXPORT ENTERPRISE",
					specialTaxRate: "5",
					effectivityFrom: "2024-01-01",
					effectivityTo: "2030-12-31",
				},
				regular: {
					agency: "BUREAU OF INTERNAL REVENUE",
					legalBasis: "NATIONAL INTERNAL REVENUE CODE",
					registeredActivity: "DOMESTIC SOFTWARE SERVICES",
					specialTaxRate: "25",
					effectivityFrom: "2024-01-01",
					effectivityTo: "2030-12-31",
				},
			},
			sales: regimeAmounts("2500000", "3500000", "8500000"),
			salesReturns: regimeAmounts("50000", "100000", "250000"),
			costOfSales: regimeAmounts("800000", "1200000", "2800000"),
			otherTaxableIncome: regimeAmounts("100000", "200000", "450000"),
			ordinaryDeductions,
			specialDeductions: [
				{
					description: "TRAINING AND SCHOLARSHIP EXPENSE",
					legalBasis: "RA 7916",
					amounts: regimeAmounts("15000", "35000", "50000"),
				},
				{
					description: "POWER SUBSIDY EXPENSE",
					legalBasis: "EO 226",
					amounts: regimeAmounts("12000", "30000", "45000"),
				},
				{
					description: "EXPORT DEVELOPMENT EXPENSE",
					legalBasis: "RA 7844",
					amounts: regimeAmounts("10000", "25000", "40000"),
				},
				{
					description: "RESEARCH INCENTIVE EXPENSE",
					legalBasis: "RA 11534",
					amounts: regimeAmounts("8000", "20000", "35000"),
				},
			],
			nolcoRegularRows: nolcoRows("REGULAR"),
			nolcoSpecialRows: nolcoRows("SPECIAL"),
			incomeTaxRates: regimeAmounts("0", "5", "25"),
			shareOtherGovernmentAgency: regimeAmounts("0", "15000", "0"),
			taxCredits,
			otherTaxCreditADescription: "INPUT TAX ADJUSTMENT",
			otherTaxCreditBDescription: "PRIOR PERIOD CREDIT",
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
			reconciliationNetIncome: regimeAmounts("250000", "450000", "1200000"),
			reconciliationAdditions: [
				{
					description: "NON-DEDUCTIBLE REPRESENTATION EXPENSE",
					amounts: regimeAmounts("10000", "15000", "50000"),
				},
				{
					description: "UNREALIZED FOREIGN EXCHANGE GAIN",
					amounts: regimeAmounts("8000", "12000", "40000"),
				},
			],
			reconciliationNonTaxable: [
				{
					description: "INCOME SUBJECT TO FINAL TAX",
					amounts: regimeAmounts("5000", "10000", "30000"),
				},
				{
					description: "NON-TAXABLE DIVIDEND INCOME",
					amounts: regimeAmounts("4000", "8000", "25000"),
				},
			],
			reconciliationSpecialDeductions: [
				{
					description: "REGULAR NOLCO",
					amounts: regimeAmounts("1000", "3000", "70000"),
				},
				{
					description: "SPECIAL NOLCO",
					amounts: regimeAmounts("1000", "65000", "5000"),
				},
			],
		},
		{ periodType: "calendar", yearEndedMonth: "12", yearEndedYear: manilaFilingDate().year }
	)
}

export function validateBir1702MxForm(data: Bir1702MxFormData) {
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
	const computed = calculateBir1702Mx(data)
	if (
		computed.computations.regular.totalTaxableIncome > 0 &&
		data.mcitApplicable !== "yes" &&
		data.mcitApplicable !== "no"
	)
		errors.mcitApplicable =
			"Confirm whether MCIT applies based on the corporation's commencement year and tax eligibility."
	if (
		computed.excessMcitAppliedCurrentYear > 0 &&
		(computed.computations.regular.incomeTaxDue <= computed.computations.regular.mcit ||
			computed.excessMcitAppliedCurrentYear > computed.computations.regular.incomeTaxDue)
	)
		errors.mcitRows =
			"Prior-year excess MCIT can offset only normal income tax, and cannot exceed that tax."
	const hasSpecialIncome =
		amountValue(data.sales.special) > 0 || amountValue(data.otherTaxableIncome.special) > 0
	if (
		hasSpecialIncome &&
		data.specialTaxBase !== "net-sales" &&
		data.specialTaxBase !== "gross-income"
	)
		errors.specialTaxBase =
			"Confirm the special-rate tax base required by the applicable incentive: net sales or gross income."
	if (
		data.activityInstruction === "multiple" &&
		(hasSpecialIncome || amountValue(data.sales.exempt) > 0)
	)
		errors.activities =
			"Multiple exempt/special activities require the mandatory per-activity schedules. This workspace cannot export that return until those schedules are supported."
	for (const regime of ["regular", "special"] as const)
		if (amountValue(data.sales[regime]) > 0 && !data.incomeTaxRates[regime].trim())
			errors[`incomeTaxRates.${regime}`] = "Confirm the applicable income tax rate."

	return {
		...errors,
		...validateBirAmounts(data, true),
		...validateBirRelationships(data, "1702-mx"),
	}
}

export type { McitRow, NolcoRow, ReconciliationRow }
