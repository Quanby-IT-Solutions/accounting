import { fwtIssues } from "@repo/contracts/bir-0619f"
import { vatReturnIssues } from "@repo/contracts/bir-2550q"

import {
	assertBirPeriod,
	cents,
	decimalUnits,
	isBirDate,
	roundDivide,
} from "./bir-compliance.rules"

export const SUPPORTED_BIR_FORMS = new Set([
	"0605",
	"0619-E",
	"0619-F",
	"1601-C",
	"1601-EQ",
	"1601-FQ",
	"1604-C",
	"1604-E",
	"1604-F",
	"2550Q",
	"2551Q",
	"1700",
	"1701",
	"1701A",
	"1701Q",
	"1701-MS",
	"1702Q",
	"1702-RT",
	"1702-EX",
	"1702-MX",
	"2000-DST",
])
const MONEY_KEYS = new Set(
	`adjustment allowableInputTax allowableReduction amount amountOfFringeBenefit amountOfIncomePayment amountOfRemittance amountPaid amountRemitted appliedCurrent appliedCurrentYear appliedPrevious appliedPreviousYears balanceCarriedOver basicTax capitalGoodsDeferredCurrent carryoverAmount cashAmount checkAmount commonInputTax compensation compensationFlat compensationIncome compensationRegular compromise compromisePenalty costOfSales creditablePercentageTaxWithheld currentQuarterWithheld deMinimisBenefits deductions domesticPurchases domesticPurchasesInputTax domesticPurchasesNoInputTax exemptDeductionTaxRelief exemptDirectInputTax exemptRegularTaxOtherwiseDue exemptSales exemptSalesForAllocation expired firstMonthRemittance firstQuarterGrossIncome firstThreeQuarterPayments firstThreeQuarterWithheld foreignTaxCredits form2316Withheld fourthQuarterWithheld gppShare grossIncome grossedUpMonetaryValue holidayAndHazardPay importations importationsInputTax incomePayment inputTaxCarriedOver inputTaxDeferredPrevious inputVatUnpaidPayables interest itemizedDeductions mandatoryContributions mcit netIncomePerBooks nextPeriodBalance nolco nonOperatingIncome nonResidentServices nonResidentServicesInputTax nonTaxableFlat nonTaxableIncome nonTaxableRegular normalIncomeTax ordinaryDeductions other1Amount other2Amount otherAgencyShare otherAmount otherCreditAAmount otherCreditBAmount otherCreditsAmount otherCurrentInputTax otherCurrentPurchases otherIncome otherInputDeduction otherNonTaxableAmount otherPaymentAmount otherPayments otherPreviousInputTax otherRemittanceAmount otherTaxCreditAmount otherTaxCredits otherTaxableFlat otherTaxableIncome otherTaxableRegular othersAmount outputVatRecovered outputVatUncollected penalties presumptiveInputTax previousInputTaxBalance previousQuarterMcitPayments previousQuarterOverRemittance previousQuarterPayments previousQuarterTaxPayments previousQuarterTaxableIncome previousQuarterWithheld previouslyFiled previouslyFiledPayment previouslyFiledRemittance previouslyRemittedAmount priorYearExcess priorYearExcessCredits purchaseAmount reconciliationNetIncome refundAmount returns sales salesReturns secondInstallment secondMonthRemittance secondQuarterGrossIncome settledUnpaidInputVat shareOtherAgencies shouldBeTaxDue specialDeductionTaxRelief specialDeductions specialIncomeTaxDue specialRegularTaxOtherwiseDue specialTaxCredit specialTaxCredits spouseGovernmentAgencyShare spouseNonTaxableCompensation spouseSpecialRateTaxDue spouseSpecialTaxRelief spouseTaxRelief statutoryMinimumWage surcharge taxBase taxDebitMemoAmount taxDue taxPaid taxPaidPreviously taxWithheld taxableAmount taxableNotSubjectToWithholding taxesWithheld taxpayerGovernmentAgencyShare taxpayerNonTaxableCompensation taxpayerSpecialRateTaxDue taxpayerSpecialTaxRelief taxpayerTaxRelief tccAmount thirdQuarterGrossIncome thirteenthMonthPay totalCompensation totalSalesForAllocation totalTaxesWithheld transitionalInputTax unexpiredPriorYearMcit vatExemptImportations vatPaidPreviously vatRefundClaimed vatableOutputTax vatableSales wmf10Amount wmf20Amount zeroRatedSales`.split(
		" "
	)
)
const RATE_KEYS = new Set([
	"applicableIncomeTaxRate",
	"applicableRate",
	"rate",
	"regularIncomeTaxRate",
	"specialRate",
	"specialTaxRate",
	"taxRate",
])
const SIGNED_KEYS = new Set([
	"adjustment",
	"netIncomePerBooks",
	"reconciliationNetIncome",
	"previousQuarterTaxableIncome",
])
const WHOLE_PESO_FORM = /^(1700|1701|1702)/

function cleanDecimal(value: unknown, path: string) {
	if (typeof value !== "string") throw new Error(`${path} must be a decimal amount.`)
	const text = String(value).trim()
	if (!text) return "0"
	if (text.includes(",") && !/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text))
		throw new Error(`${path} has invalid digit grouping.`)
	return text.replaceAll(",", "")
}

/** Validate JSON at the trust boundary, including drafts saved directly by API clients. */
export function validatePersistedBirData(formType: string, data: Record<string, unknown>) {
	if (!SUPPORTED_BIR_FORMS.has(formType)) throw new Error("Unsupported BIR form type.")
	if (data.autoFillPreview === true)
		throw new Error("Review the automatically filled sources before saving this return.")
	if (formType === "0619-F") {
		const issues = fwtIssues(data)
		if (Object.keys(issues).length) throw new Error(Object.values(issues)[0])
	}
	if (formType === "2550Q") {
		const issues = vatReturnIssues(data)
		if (Object.keys(issues).length) throw new Error(Object.values(issues)[0])
	}
	if (JSON.stringify(data).length > 250_000)
		throw new Error("The form data exceeds the supported size.")
	function visit(value: unknown, path: string, key = "", depth = 0) {
		if (depth > 8) throw new Error("The form data is too deeply nested.")
		if (typeof value === "number" && !Number.isFinite(value))
			throw new Error(`${path} must be finite.`)
		if (key === "taxesWithheld" && ["yes", "no"].includes(String(value))) return
		if (
			key === "taxRate" &&
			["graduated", "eight-percent", "eightPercent", "exempt", "special"].includes(String(value))
		)
			return
		const regimeAmount = ["exempt", "special", "regular"].includes(key)
		if (value && typeof value === "object") {
			const container =
				["ordinaryDeductions", "specialDeductions", "reconciliationNetIncome"].includes(key) ||
				path.includes("ordinaryDeductions.") ||
				(formType === "1701" && ["taxpayerTaxRelief", "spouseTaxRelief"].includes(path)) ||
				(formType === "1702-MX" &&
					(["sales", "salesReturns", "costOfSales", "otherTaxableIncome"].includes(path) ||
						/^taxReliefBasis\.(exempt|special|regular)$/.test(path)))
			if ((MONEY_KEYS.has(key) || RATE_KEYS.has(key) || regimeAmount) && !container)
				throw new Error(`${path} must be a numeric amount.`)
			if (Array.isArray(value)) {
				if (value.length > 500) throw new Error(`${path} has too many rows.`)
				value.forEach((item, index) => visit(item, `${path}[${index}]`, "", depth + 1))
			} else
				Object.entries(value).forEach(([child, item]) =>
					visit(item, path ? `${path}.${child}` : child, child, depth + 1)
				)
			return
		}
		if (
			MONEY_KEYS.has(key) ||
			RATE_KEYS.has(key) ||
			regimeAmount ||
			path.includes("ordinaryDeductions.")
		) {
			const raw = cleanDecimal(value, path)
			const isRate = RATE_KEYS.has(key) || (regimeAmount && path.startsWith("incomeTaxRates."))
			const units = decimalUnits(raw, isRate ? 4 : 2, path)
			if (isRate && (units < 0n || units > 1_000_000n))
				throw new Error(`${path} must be between zero and 100 percent.`)
			if (!isRate && WHOLE_PESO_FORM.test(formType) && units % 100n !== 0n)
				throw new Error(`${path} must be in whole pesos for this income-tax form.`)
			const signed =
				SIGNED_KEYS.has(key) || (regimeAmount && path.startsWith("reconciliationNetIncome."))
			if (!signed && units < 0n) throw new Error(`${path} cannot be negative.`)
			return
		}
		if (Array.isArray(value)) {
			if (value.length > 500) throw new Error(`${path} has too many rows.`)
			value.forEach((item, index) => visit(item, `${path}[${index}]`, "", depth + 1))
		} else if (value && typeof value === "object") {
			Object.entries(value).forEach(([child, item]) =>
				visit(item, path ? `${path}.${child}` : child, child, depth + 1)
			)
		}
	}
	visit(data, "")
	for (const key of ["periodFrom", "periodTo", "returnPeriod", "dueDate"]) {
		const value = data[key]
		if (value && (typeof value !== "string" || !isBirDate(value)))
			throw new Error(`${key} must be a valid calendar date.`)
	}
	if (data.periodFrom && data.periodTo && String(data.periodFrom) > String(data.periodTo))
		throw new Error("The return period end must not precede its start.")
	const rowKey =
		formType === "2551Q"
			? "scheduleRows"
			: formType === "1601-EQ"
				? "withholdingRows"
				: formType === "1601-FQ"
					? "regularTaxRows"
					: null
	if (rowKey && data[rowKey] !== undefined) {
		if (!Array.isArray(data[rowKey])) throw new Error(`${rowKey} must be an array.`)
		const rows = data[rowKey] as Array<Record<string, unknown>>
		rows.forEach((row, index) => {
			if (!row || typeof row !== "object" || Array.isArray(row))
				throw new Error(`${rowKey}[${index}] is invalid.`)
			const baseKey = formType === "2551Q" ? "taxableAmount" : "taxBase"
			const taxKey = formType === "2551Q" ? "taxDue" : "taxWithheld"
			if (
				[row[baseKey], row.taxRate, row[taxKey]].every(
					value => value !== undefined && String(value).trim()
				)
			) {
				const expected = roundDivide(
					cents(cleanDecimal(row[baseKey], baseKey)) *
						decimalUnits(cleanDecimal(row.taxRate, "taxRate"), 4),
					1_000_000n
				)
				if (expected !== cents(cleanDecimal(row[taxKey], taxKey)))
					throw new Error(
						`${rowKey}[${index + 1}].${taxKey} does not equal its tax base multiplied by the rate. Recalculate the row before saving.`
					)
			}
		})
	}
	const value = (key: string) => cents(cleanDecimal(data[key] ?? "", key))
	if (formType === "1601-FQ") {
		if (data.treatyScheduleRows !== undefined && !Array.isArray(data.treatyScheduleRows))
			throw new Error("treatyScheduleRows must be an array.")
		let treatyTaxes = 0n
		let hasTreatyPayees = false
		for (const [index, row] of (
			(data.treatyScheduleRows ?? []) as Array<Record<string, unknown>>
		).entries()) {
			if (!row || typeof row !== "object" || Array.isArray(row))
				throw new Error(`treatyScheduleRows[${index}] is invalid.`)
			if (
				!Object.values(row).some(item =>
					typeof item === "string" ? item.trim() !== "" : item !== null && item !== undefined
				)
			)
				continue
			hasTreatyPayees = true
			if (
				!["treatyCodeCountry", "atc", "natureOfIncome", "incomePayment", "taxRate"].every(
					key => typeof row[key] === "string" && row[key].trim()
				)
			)
				throw new Error(
					`treatyScheduleRows[${index + 1}] must include the treaty country/code, ATC, nature of income, income payment and tax rate.`
				)
			treatyTaxes += roundDivide(
				cents(cleanDecimal(row.incomePayment, "incomePayment")) *
					decimalUnits(cleanDecimal(row.taxRate, "taxRate"), 4),
				1_000_000n
			)
		}
		if (hasTreatyPayees && data.taxTreatyPayees !== "yes")
			throw new Error("Select Yes when the tax-treaty schedule contains payees.")
		const regularTaxes = ((data.regularTaxRows ?? []) as Array<Record<string, unknown>>).reduce(
			(sum, row) => sum + cents(cleanDecimal(row.taxWithheld ?? "", "taxWithheld")),
			0n
		)
		if (regularTaxes + treatyTaxes > 0n && data.taxesWithheld !== "yes")
			throw new Error("Select Yes when taxes were withheld, including tax-treaty amounts.")
	}
	if (formType === "1604-F" && Array.isArray(data.schedule5)) {
		for (const row of data.schedule5 as Array<Record<string, unknown>>) {
			if (!row || typeof row !== "object")
				throw new Error("The fringe-benefit employee row is invalid.")
			if (
				cents(cleanDecimal(row.amountOfFringeBenefit ?? "", "amountOfFringeBenefit")) > 0n &&
				!String(row.grossedUpMonetaryValue ?? "").trim()
			)
				throw new Error("Enter the taxable grossed-up monetary value for fringe-benefit tax.")
			const rate = decimalUnits(cleanDecimal(row.taxRate ?? "", "taxRate"), 4)
			if ((row.atc === "WF360" && rate !== 350_000n) || (row.atc === "WF330" && rate !== 250_000n))
				throw new Error(
					"The fringe-benefit tax rate does not match its ATC (WF360: 35%; WF330: 25%)."
				)
		}
	}

	if (formType === "1601-C") {
		const nonTaxable = [
			"statutoryMinimumWage",
			"holidayAndHazardPay",
			"thirteenthMonthPay",
			"deMinimisBenefits",
			"mandatoryContributions",
			"otherNonTaxableAmount",
		].reduce((sum, key) => sum + value(key), 0n)
		if (nonTaxable > value("totalCompensation"))
			throw new Error("Non-taxable compensation cannot exceed total compensation.")
		if (value("taxableNotSubjectToWithholding") > value("totalCompensation") - nonTaxable)
			throw new Error("Compensation not subject to withholding cannot exceed taxable compensation.")
		if (data.taxesWithheld === "no" && value("totalTaxesWithheld") > 0n)
			throw new Error("Select Yes when compensation taxes were withheld.")
	}
	if (formType === "0619-E" && value("previouslyRemittedAmount") > value("amountOfRemittance"))
		throw new Error("Previously remitted tax cannot exceed the monthly remittance amount.")
	if (
		formType === "0619-F" &&
		value("previouslyRemittedAmount") > value("wmf10Amount") + value("wmf20Amount")
	)
		throw new Error("Previously remitted tax cannot exceed the monthly remittance amount.")
	if (
		formType === "2551Q" &&
		data.incomeTaxRate === "eightPercent" &&
		Array.isArray(data.scheduleRows) &&
		data.scheduleRows.some(
			row =>
				row &&
				typeof row === "object" &&
				cents(cleanDecimal((row as Record<string, unknown>).taxDue ?? "", "taxDue")) > 0n
		)
	)
		throw new Error(
			"The 8% income-tax option cannot be combined with a positive Section 116 percentage-tax liability."
		)
}

export function validateBirFormMetadata(
	formType: string,
	data: Record<string, unknown>,
	metadata: { filingYear: number; periodStart?: string; periodEnd?: string }
) {
	const yearText = String(data.year ?? data.yearEndedYear ?? "")
	if (yearText && (!/^\d{4}$/.test(yearText) || Number(yearText) !== metadata.filingYear))
		throw new Error("The filing year must match the year printed on the form.")
	if (/^170/.test(formType) && metadata.filingYear < (formType === "1701-MS" ? 2024 : 2018))
		throw new Error("This form version does not support the selected historical income-tax year.")
	if (metadata.periodStart && metadata.periodEnd)
		assertBirPeriod(metadata.periodStart, metadata.periodEnd)
	if (data.periodType === "calendar" && data.yearEndedMonth && data.yearEndedMonth !== "12")
		throw new Error("Calendar-year returns must use December as their year-end month.")
	if (data.periodFrom && metadata.periodStart && data.periodFrom !== metadata.periodStart)
		throw new Error("The filing period must match the period printed on the form.")
	if (data.periodTo && metadata.periodEnd && data.periodTo !== metadata.periodEnd)
		throw new Error("The filing period must match the period printed on the form.")
	const printedMonth = String(data.month ?? data.monthOf ?? "")
	if (
		formType === "2000-DST" &&
		/^\d{4}-\d{2}-\d{2}$/.test(printedMonth) &&
		!isBirDate(printedMonth)
	)
		throw new Error("The documentary stamp tax month must contain a valid calendar date.")
	const monthText =
		formType === "2000-DST" && isBirDate(printedMonth) ? printedMonth.slice(0, 7) : printedMonth
	if (monthText) {
		if (
			!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthText) ||
			Number(monthText.slice(0, 4)) !== metadata.filingYear
		)
			throw new Error("The filing year must match the valid month printed on the form.")
		const end = new Date(Date.UTC(Number(monthText.slice(0, 4)), Number(monthText.slice(5)), 0))
			.toISOString()
			.slice(0, 10)
		if (
			(metadata.periodStart && metadata.periodStart !== `${monthText}-01`) ||
			(metadata.periodEnd && metadata.periodEnd !== end)
		)
			throw new Error("The saved period must cover the month printed on the form.")
	}
	const quarters: Record<string, number> = {
		"first": 1,
		"second": 2,
		"third": 3,
		"fourth": 4,
		"1": 1,
		"2": 2,
		"3": 3,
		"4": 4,
		"1st": 1,
		"2nd": 2,
		"3rd": 3,
		"4th": 4,
	}
	if (formType === "1701Q") {
		const quarter = quarters[String(data.quarter ?? "")]
		if (typeof quarter !== "number" || quarter < 1 || quarter > 3)
			throw new Error("Select the first, second, or third quarter for Form 1701Q.")
		if (metadata.periodStart || metadata.periodEnd) {
			const start = new Date(Date.UTC(metadata.filingYear, (quarter - 1) * 3, 1))
				.toISOString()
				.slice(0, 10)
			const end = new Date(Date.UTC(metadata.filingYear, quarter * 3, 0)).toISOString().slice(0, 10)
			if (metadata.periodStart !== start || metadata.periodEnd !== end)
				throw new Error(
					"The saved filing period must cover the full calendar quarter printed on Form 1701Q."
				)
		}
	}
	if (["2550Q", "2551Q", "1601-EQ", "1601-FQ", "1702Q"].includes(formType) && data.quarter) {
		const quarter = quarters[String(data.quarter)]
		if (!quarter || (formType === "1702Q" && quarter === 4))
			throw new Error("Select a valid quarter for this form.")
		if (data.shortPeriodReturn !== "yes" && metadata.periodStart && metadata.periodEnd) {
			const yearEndMonth = data.periodType === "fiscal" ? Number(data.yearEndedMonth) : 12
			if (!Number.isInteger(yearEndMonth) || yearEndMonth < 1 || yearEndMonth > 12)
				throw new Error("Select a valid fiscal year-end month.")
			const endMonth = yearEndMonth - (4 - quarter) * 3
			const start = new Date(Date.UTC(metadata.filingYear, endMonth - 3, 1))
				.toISOString()
				.slice(0, 10)
			const end = new Date(Date.UTC(metadata.filingYear, endMonth, 0)).toISOString().slice(0, 10)
			if (metadata.periodStart !== start || metadata.periodEnd !== end)
				throw new Error("The saved filing period must match the quarter printed on the form.")
		}
	}
}
