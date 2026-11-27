import { birContactCapacity, birContactNumberIssue } from "./contact-number"

/** BIR calculations use integer minor units and round half up at each printed line. */
export const MAX_BIR_AMOUNT = 999_999_999_999.99

type DecimalInput = string | number

function decimal(value: DecimalInput): { units: bigint; scale: bigint } | null {
	const raw = String(value).trim().replaceAll(",", "")
	if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return null
	const negative = raw.startsWith("-")
	const [whole = "0", fraction = ""] = raw.replace(/^-/, "").split(".")
	if (whole.length > 15 || fraction.length > 20) return null
	return {
		units: BigInt(whole + fraction) * (negative ? -1n : 1n),
		scale: 10n ** BigInt(fraction.length),
	}
}

function roundedDivision(numerator: bigint, denominator: bigint) {
	if (denominator === 0n) return 0n
	const negative = numerator < 0n !== denominator < 0n
	const n = numerator < 0n ? -numerator : numerator
	const d = denominator < 0n ? -denominator : denominator
	const quotient = (n * 2n + d) / (d * 2n)
	return negative ? -quotient : quotient
}

function minor(value: DecimalInput, places = 2) {
	const parsed = decimal(value)
	return parsed ? roundedDivision(parsed.units * 10n ** BigInt(places), parsed.scale) : 0n
}

export function roundedTaxAmount(value: DecimalInput, places = 2) {
	return Number(minor(value, places)) / 10 ** places
}

export function birAmountValue(value: string, places = 2) {
	const parsed = decimal(value)
	if (!parsed || Math.abs(Number(value.replaceAll(",", ""))) > MAX_BIR_AMOUNT) return 0
	return roundedTaxAmount(value, places)
}

export function birRateValue(value: string) {
	return birAmountValue(value, 4)
}

export function addTaxAmounts(...values: DecimalInput[]) {
	return Number(values.reduce<bigint>((total, value) => total + minor(value), 0n)) / 100
}

export function subtractTaxAmounts(first: DecimalInput, second: DecimalInput) {
	return Number(minor(first) - minor(second)) / 100
}

export function multiplyTaxAmounts(first: DecimalInput, second: DecimalInput, places = 2) {
	const a = decimal(first)
	const b = decimal(second)
	if (!a || !b) return 0
	return (
		Number(roundedDivision(a.units * b.units * 10n ** BigInt(places), a.scale * b.scale)) /
		10 ** places
	)
}

export function percentageTax(base: DecimalInput, rate: DecimalInput, places = 2) {
	const a = decimal(base)
	const b = decimal(rate)
	if (!a || !b) return 0
	return (
		Number(roundedDivision(a.units * b.units * 10n ** BigInt(places), a.scale * b.scale * 100n)) /
		10 ** places
	)
}

/** Preserve invalid input for validation, instead of silently changing its sign or magnitude. */
export function normalizeBirAmount(value: string, wholePesos = false, places = 2) {
	const raw = value
		.trim()
		.replaceAll(",", "")
		.replace(/^(-?)\./, "$10.")
	if (!raw || raw === "-") return raw
	if (!/^-?\d*(?:\.\d*)?$/.test(raw)) return raw
	if (wholePesos) {
		if (raw === "." || raw === "-.") return ""
		return String(roundedTaxAmount(raw.endsWith(".") ? raw.slice(0, -1) : raw, 0))
	}
	const [integer = "", fraction] = raw.split(".")
	if (fraction !== undefined && fraction.length > places) return raw
	return fraction === undefined ? integer : `${integer}.${fraction}`
}

export function graduatedIncomeTax(taxableIncome: number, year: string, places = 0) {
	const income = Math.max(0, taxableIncome)
	const modern = Number(year) >= 2023
	const bands = modern
		? [
				[250_000, 0, 0],
				[400_000, 250_000, 15],
				[800_000, 400_000, 20],
				[2_000_000, 800_000, 25],
				[8_000_000, 2_000_000, 30],
				[Infinity, 8_000_000, 35],
			]
		: [
				[250_000, 0, 0],
				[400_000, 250_000, 20],
				[800_000, 400_000, 25],
				[2_000_000, 800_000, 30],
				[8_000_000, 2_000_000, 32],
				[Infinity, 8_000_000, 35],
			]
	const fixed = modern
		? [0, 0, 22_500, 102_500, 402_500, 2_202_500]
		: [0, 0, 30_000, 130_000, 490_000, 2_410_000]
	const index = bands.findIndex(([limit]) => income <= limit!)
	const [, floor, rate] = bands[index]!
	return addTaxAmounts(
		fixed[index]!,
		percentageTax(subtractTaxAmounts(income, floor!), rate!, places)
	)
}

/** CREATE's temporary MCIT reduction is weighted by months in the taxable year (RR 5-2021). */
export function annualMcitRate(year: string, endMonth: string) {
	const y = Number(year)
	const month = Number(endMonth)
	if (!Number.isInteger(y) || !Number.isInteger(month) || month < 1 || month > 12) return 2
	let total = 0
	for (let offset = 0; offset < 12; offset++) {
		const absolute = y * 12 + month - 1 - offset
		const currentYear = Math.floor(absolute / 12)
		const currentMonth = (absolute % 12) + 1
		const reduced =
			(currentYear > 2020 || (currentYear === 2020 && currentMonth >= 7)) &&
			(currentYear < 2023 || (currentYear === 2023 && currentMonth <= 6))
		total += reduced ? 1 : 2
	}
	return total / 12
}

const amountKeys = new Set([
	"adjustment",
	"allowableInputTax",
	"allowableReduction",
	"amount",
	"amountOfFringeBenefit",
	"amountOfIncomePayment",
	"amountOfRemittance",
	"amountPaid",
	"amountRemitted",
	"applicableIncomeTaxRate",
	"applicableRate",
	"appliedCurrent",
	"appliedCurrentYear",
	"appliedPrevious",
	"appliedPreviousYears",
	"balanceCarriedOver",
	"basicTax",
	"capitalGoodsDeferredCurrent",
	"carryoverAmount",
	"cashAmount",
	"checkAmount",
	"commonInputTax",
	"compensationFlat",
	"compensationIncome",
	"compensationRegular",
	"compromise",
	"compromisePenalty",
	"costOfSales",
	"creditablePercentageTaxWithheld",
	"currentQuarterWithheld",
	"deMinimisBenefits",
	"deductions",
	"domesticPurchases",
	"domesticPurchasesInputTax",
	"domesticPurchasesNoInputTax",
	"exemptDeductionTaxRelief",
	"exemptDirectInputTax",
	"exemptRegularTaxOtherwiseDue",
	"exemptSales",
	"exemptSalesForAllocation",
	"expired",
	"firstMonthRemittance",
	"firstQuarterGrossIncome",
	"firstThreeQuarterPayments",
	"firstThreeQuarterWithheld",
	"foreignTaxCredits",
	"form2316Withheld",
	"fourthQuarterWithheld",
	"gppShare",
	"grossIncome",
	"grossedUpMonetaryValue",
	"holidayAndHazardPay",
	"importations",
	"importationsInputTax",
	"incomePayment",
	"inputTaxCarriedOver",
	"inputTaxDeferredPrevious",
	"inputVatUnpaidPayables",
	"interest",
	"itemizedDeductions",
	"mandatoryContributions",
	"mcit",
	"netIncomePerBooks",
	"nextPeriodBalance",
	"nolco",
	"nonOperatingIncome",
	"nonResidentServices",
	"nonResidentServicesInputTax",
	"nonTaxableFlat",
	"nonTaxableIncome",
	"nonTaxableRegular",
	"normalIncomeTax",
	"ordinaryDeductions",
	"other1Amount",
	"other2Amount",
	"otherAgencyShare",
	"otherAmount",
	"otherCreditAAmount",
	"otherCreditBAmount",
	"otherCreditsAmount",
	"otherCurrentInputTax",
	"otherCurrentPurchases",
	"otherIncome",
	"otherInputDeduction",
	"otherNonTaxableAmount",
	"otherPaymentAmount",
	"otherPayments",
	"otherPreviousInputTax",
	"otherRemittanceAmount",
	"otherTaxCreditAmount",
	"otherTaxCredits",
	"otherTaxableFlat",
	"otherTaxableIncome",
	"otherTaxableRegular",
	"othersAmount",
	"outputVatRecovered",
	"outputVatUncollected",
	"penalties",
	"presumptiveInputTax",
	"previousInputTaxBalance",
	"previousQuarterMcitPayments",
	"previousQuarterOverRemittance",
	"previousQuarterPayments",
	"previousQuarterTaxPayments",
	"previousQuarterTaxableIncome",
	"previousQuarterWithheld",
	"previouslyFiled",
	"previouslyFiledPayment",
	"previouslyFiledRemittance",
	"previouslyRemittedAmount",
	"priorYearExcess",
	"priorYearExcessCredits",
	"purchaseAmount",
	"rate",
	"reconciliationNetIncome",
	"refundAmount",
	"regularIncomeTaxRate",
	"returns",
	"sales",
	"salesReturns",
	"secondInstallment",
	"secondMonthRemittance",
	"secondQuarterGrossIncome",
	"settledUnpaidInputVat",
	"shareOtherAgencies",
	"shouldBeTaxDue",
	"specialDeductionTaxRelief",
	"specialDeductions",
	"specialIncomeTaxDue",
	"specialRate",
	"specialRegularTaxOtherwiseDue",
	"specialTaxCredit",
	"specialTaxCredits",
	"spouseGovernmentAgencyShare",
	"spouseNonTaxableCompensation",
	"spouseSpecialRateTaxDue",
	"spouseSpecialTaxRelief",
	"spouseTaxRelief",
	"statutoryMinimumWage",
	"surcharge",
	"taxBase",
	"taxDebitMemoAmount",
	"taxDue",
	"taxPaid",
	"taxPaidPreviously",
	"specialTaxRate",
	"taxRate",
	"taxWithheld",
	"taxableAmount",
	"taxableNotSubjectToWithholding",
	"taxesWithheld",
	"taxpayerGovernmentAgencyShare",
	"taxpayerNonTaxableCompensation",
	"taxpayerSpecialRateTaxDue",
	"taxpayerSpecialTaxRelief",
	"taxpayerTaxRelief",
	"tccAmount",
	"thirdQuarterGrossIncome",
	"thirteenthMonthPay",
	"totalCompensation",
	"totalSalesForAllocation",
	"totalTaxesWithheld",
	"transitionalInputTax",
	"unexpiredPriorYearMcit",
	"vatExemptImportations",
	"vatPaidPreviously",
	"vatRefundClaimed",
	"vatableOutputTax",
	"vatableSales",
	"wmf10Amount",
	"wmf20Amount",
	"zeroRatedSales",
])
const rateKeys = new Set([
	"specialTaxRate",
	"taxRate",
	"rate",
	"applicableRate",
	"specialRate",
	"applicableIncomeTaxRate",
	"regularIncomeTaxRate",
])
const signedKeys = new Set([
	"adjustment",
	"netIncomePerBooks",
	"reconciliationNetIncome",
	"previousQuarterTaxableIncome",
])

/** All populated tax amounts must be ordinary bounded decimals; nested errors block save/export. */
export function validateBirAmounts(data: object, wholePesos = false) {
	const errors: Record<string, string> = {}
	const visit = (value: unknown, path: string) => {
		if (Array.isArray(value)) {
			value.forEach((entry, index) => visit(entry, `${path}[${index}]`))
			return
		}
		if (value && typeof value === "object") {
			for (const [key, entry] of Object.entries(value)) visit(entry, path ? `${path}.${key}` : key)
			return
		}
		const key = path.split(".").at(-1) ?? ""
		const regimeAmount = ["exempt", "special", "regular"].includes(key)
		if (
			key === "taxRate" &&
			["graduated", "eight-percent", "eightPercent", "exempt", "special"].includes(String(value))
		)
			return
		if (path === "taxesWithheld" && (value === "yes" || value === "no")) return
		const isRate = rateKeys.has(key) || (regimeAmount && path.startsWith("incomeTaxRates."))
		if (!amountKeys.has(key) && !regimeAmount && !path.includes("ordinaryDeductions.")) return
		if (value === "" || value === null || value === undefined) return
		if (typeof value !== "string") {
			errors[path] = "Enter a numeric amount."
			return
		}
		const raw = value.trim()
		const validGrouping = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw)
		const places = isRate ? 4 : wholePesos ? 0 : 2
		const fraction = raw.split(".")[1] ?? ""
		const parsed = validGrouping ? decimal(raw) : null
		const amount = Number(raw.replaceAll(",", ""))
		const signed =
			signedKeys.has(key) || (regimeAmount && path.startsWith("reconciliationNetIncome."))
		if (
			!parsed ||
			!Number.isFinite(amount) ||
			fraction.length > places ||
			Math.abs(amount) > MAX_BIR_AMOUNT
		) {
			errors[path] = isRate
				? "Enter a valid percentage with at most four decimals."
				: wholePesos
					? "Enter whole pesos within the form's supported range."
					: "Enter an amount with at most two decimals within the form's supported range."
		} else if (amount < 0 && !signed) errors[path] = "This amount cannot be negative."
		else if (isRate && amount > 100) errors[path] = "The percentage must be between 0 and 100."
	}
	visit(data, "")
	return errors
}

/** Create empty return data while retaining only structural selectors and current filing period. */
export function blankBirReturn<T extends object>(template: T, overrides: Partial<T>): T {
	const selectorKeys = new Set([
		"periodType",
		"quarter",
		"classification",
		"category",
		"type",
		"owner",
		"taxRate",
		"taxpayerTaxRate",
		"spouseTaxRate",
		"deductionMethod",
		"taxpayerDeductionMethod",
		"spouseDeductionMethod",
		"sourceOfIncome",
		"taxpayerType",
		"spouseType",
		"filingStatus",
		"filingOption",
		"filingMethod",
		"civilStatus",
		"citizenship",
		"nationality",
		"residenceStatus",
		"overpaymentOption",
		"overpaymentChoice",
		"overpaymentDisposition",
		"incomeTaxRate",
		"overRemittanceDisposition",
	])
	const clean = (value: unknown, key = ""): unknown => {
		if (Array.isArray(value)) return value.map(entry => clean(entry))
		if (value && typeof value === "object")
			return Object.fromEntries(
				Object.entries(value).map(([child, entry]) => [child, clean(entry, child)])
			)
		if (typeof value === "boolean") return false
		if (typeof value !== "string") return value
		if (selectorKeys.has(key) && !/^-?\d/.test(value)) return value
		if (value === "yes" || value === "no") return "no"
		return ""
	}
	return { ...(clean(template) as T), ...overrides }
}

export function manilaFilingDate() {
	const parts = new Intl.DateTimeFormat("en", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date())
	const part = (type: string) => parts.find(value => value.type === type)?.value ?? ""
	return {
		year: part("year"),
		month: part("month"),
		day: part("day"),
		quarter: Math.floor((Number(part("month")) - 1) / 3),
	}
}

/** Cross-field checks are kept independent from rendering and run for drafts and PDFs. */
export function validateBirRelationships(data: object, formCode: string) {
	const errors: Record<string, string> = {}
	const record = data as Record<string, unknown>
	const text = (key: string) => (typeof record[key] === "string" ? (record[key] as string) : "")
	const validateContact = (
		key: string,
		value: string,
		party: "taxpayer" | "spouse" = "taxpayer"
	) => {
		const issue = birContactNumberIssue(
			value,
			birContactCapacity(formCode, party),
			party === "spouse" ? "Spouse contact number" : "Contact number"
		)
		if (issue) errors[key] = issue
	}
	for (const key of ["contactNumber", "telephone", "taxpayerContactNumber"])
		if (key in record) validateContact(key, text(key))
	if ("spouseContactNumber" in record)
		validateContact("spouseContactNumber", text("spouseContactNumber"), "spouse")
	if (formCode === "1701-ms") {
		for (const party of ["taxpayer", "spouse"] as const) {
			const info = record[party] as Record<string, unknown> | undefined
			if (typeof info?.contactNumber === "string")
				validateContact(`${party}.contactNumber`, info.contactNumber, party)
		}
	}
	const amount = (key: string) => birAmountValue(text(key))
	const rows = (key: string) =>
		Array.isArray(record[key]) ? (record[key] as Record<string, string>[]) : []
	const populated = (row: Record<string, string>) =>
		Object.values(row).some(value => typeof value === "string" && value.trim() !== "")
	const year = Number(text("year") || text("yearEndedYear"))
	if (formCode.startsWith("170") && year && year < (formCode === "1701-ms" ? 2024 : 2018))
		errors.year = "Choose a tax year supported by this version of the return."
	if ("withholdingAgentName" in record) {
		if (!text("tin")) errors.tin = "Taxpayer identification number is required."
		if (!text("withholdingAgentName").trim())
			errors.withholdingAgentName = "Withholding agent name is required."
		if (!text("registeredAddress").trim())
			errors.registeredAddress = "Registered address is required."
		if (!text("rdoCode")) errors.rdoCode = "RDO code is required."
	}
	for (const key of ["taxpayerName", "registeredName", "registeredAddress", "signatoryName"])
		if (key in record && !text(key).trim())
			errors[key] =
				`${key === "registeredAddress" ? "Registered address" : key === "signatoryName" ? "Signatory name" : "Taxpayer name"} is required.`

	const amended = text("amendedReturn") || text("amendedForm")
	for (const key of [
		"previouslyRemittedAmount",
		"previouslyFiledRemittance",
		"taxPaidPreviously",
		"vatPaidPreviously",
		"previouslyFiledPayment",
	]) {
		if (amended === "no" && amount(key) > 0)
			errors[key] = "Previously filed payment applies only to an amended return."
	}
	if (formCode === "0619-e" && amount("previouslyRemittedAmount") > amount("amountOfRemittance"))
		errors.previouslyRemittedAmount =
			"The previous remittance exceeds this monthly amount. Review the amended return."
	if (
		formCode === "0619-f" &&
		amount("previouslyRemittedAmount") > addTaxAmounts(amount("wmf10Amount"), amount("wmf20Amount"))
	)
		errors.previouslyRemittedAmount =
			"The previous remittance exceeds this monthly amount. Review the amended return."
	if (formCode === "1601-c") {
		const nonTaxable = addTaxAmounts(
			...[
				"statutoryMinimumWage",
				"holidayAndHazardPay",
				"thirteenthMonthPay",
				"deMinimisBenefits",
				"mandatoryContributions",
				"otherNonTaxableAmount",
			].map(amount)
		)
		if (nonTaxable > amount("totalCompensation"))
			errors.nonTaxableCompensation = "Non-taxable compensation cannot exceed total compensation."
		if (
			amount("taxableNotSubjectToWithholding") >
			subtractTaxAmounts(amount("totalCompensation"), nonTaxable)
		)
			errors.taxableNotSubjectToWithholding = "This amount cannot exceed taxable compensation."
		if (text("taxesWithheld") === "no" && amount("totalTaxesWithheld") > 0)
			errors.taxesWithheld = "Select Yes when taxes were withheld."
	}
	const withholdingKey =
		formCode === "1601-eq" ? "withholdingRows" : formCode === "1601-fq" ? "regularTaxRows" : ""
	if (withholdingKey) {
		rows(withholdingKey).forEach((row, index) => {
			if (!populated(row)) return
			const path = `${withholdingKey}[${index}]`
			if (
				!["atc", "taxBase", "taxRate", "taxWithheld"].every(
					key => typeof row[key] === "string" && row[key]!.trim()
				)
			)
				errors[path] = "Complete the ATC, tax base, rate and tax withheld for this row."
			else if (
				birAmountValue(row.taxWithheld!) !==
				percentageTax(birAmountValue(row.taxBase!), birAmountValue(row.taxRate!, 4))
			)
				errors[`${path}.taxWithheld`] =
					formCode === "1601-eq"
						? `Line ${13 + index}: Tax withheld must equal the tax base multiplied by the rate, rounded to centavos.`
						: `Row ${index + 1}: Tax withheld must equal the tax base multiplied by the rate, rounded to centavos.`
		})
		const taxes = rows(withholdingKey).reduce(
			(total, row) => addTaxAmounts(total, birAmountValue(row.taxWithheld ?? "")),
			0
		)
		if (taxes > 0 && text("taxesWithheld") === "no")
			errors.taxesWithheld = "Select Yes when taxes were withheld."
	}
	if (formCode === "1601-fq") {
		const treatyRows = rows("treatyScheduleRows").filter(populated)
		rows("treatyScheduleRows").forEach((row, index) => {
			if (!populated(row)) return
			if (
				!["treatyCodeCountry", "atc", "natureOfIncome", "incomePayment", "taxRate"].every(
					key => typeof row[key] === "string" && row[key]!.trim()
				)
			)
				errors[`treatyScheduleRows[${index}]`] =
					"Complete the treaty country/code, ATC, nature of income, income payment and tax rate."
		})
		if (treatyRows.length && text("taxTreatyPayees") !== "yes")
			errors.taxTreatyPayees = "Select Yes when the tax-treaty schedule contains payees."
		const totalTaxes = addTaxAmounts(
			...rows("regularTaxRows").map(row => birAmountValue(row.taxWithheld ?? "")),
			...treatyRows.map(row =>
				percentageTax(birAmountValue(row.incomePayment ?? ""), birRateValue(row.taxRate ?? ""))
			)
		)
		if (totalTaxes > 0 && text("taxesWithheld") !== "yes")
			errors.taxesWithheld = "Select Yes when taxes were withheld, including tax-treaty amounts."
	}
	if (formCode === "1604-f") {
		rows("schedule5").forEach((row, index) => {
			if (!populated(row)) return
			const path = `schedule5[${index}]`
			if (
				birAmountValue(row.amountOfFringeBenefit ?? "") > 0 &&
				!row.grossedUpMonetaryValue?.trim()
			)
				errors[`${path}.grossedUpMonetaryValue`] =
					"Enter the taxable grossed-up monetary value; fringe-benefit tax is computed on that base."
			const rate = birRateValue(row.taxRate ?? "")
			if (birAmountValue(row.grossedUpMonetaryValue ?? "") > 0 && !row.taxRate?.trim())
				errors[`${path}.taxRate`] = "Enter the applicable fringe-benefit tax rate."
			if ((row.atc === "WF360" && rate !== 35) || (row.atc === "WF330" && rate !== 25))
				errors[`${path}.taxRate`] = "Confirm the rate for this ATC: WF360 is 35%; WF330 is 25%."
		})
	}

	if (formCode === "2551q") {
		rows("scheduleRows").forEach((row, index) => {
			if (!populated(row)) return
			const path = `scheduleRows[${index}]`
			const computed = percentageTax(
				birAmountValue(row.taxableAmount ?? ""),
				birAmountValue(row.taxRate ?? "", 4)
			)
			if (row.taxDue?.trim() && birAmountValue(row.taxDue) !== computed)
				errors[`${path}.taxDue`] =
					"Tax due must equal the taxable amount multiplied by the rate, rounded to centavos."
			if (text("incomeTaxRate") === "eightPercent" && computed > 0)
				errors[path] =
					"Review percentage-tax applicability when the 8% income-tax option is selected."
			if (/^PT\s*010$/i.test(row.atc ?? "") && text("taxRelief") !== "yes") {
				const q = ["first", "second", "third", "fourth"].indexOf(text("quarter"))
				const endMonth = text("periodType") === "fiscal" ? Number(text("yearEndedMonth")) : 12
				const startMonth = endMonth % 12
				const startYear = text("periodType") === "fiscal" && endMonth < 12 ? year - 1 : year
				const absolute = startYear * 12 + startMonth + q * 3
				const expected = absolute >= 2020 * 12 + 6 && absolute < 2023 * 12 + 6 ? 1 : 3
				if (birAmountValue(row.taxRate ?? "", 4) !== expected)
					errors[`${path}.taxRate`] =
						`PT010 uses ${expected}% for this return period. Verify any special tax relief.`
			}
		})
	}
	if (formCode === "2550q") {
		if (amount("exemptSalesForAllocation") > amount("totalSalesForAllocation"))
			errors.exemptSalesForAllocation = "Exempt sales used in allocation cannot exceed total sales."
		if (amount("commonInputTax") > 0 && amount("totalSalesForAllocation") <= 0)
			errors.totalSalesForAllocation =
				"Enter positive total sales before allocating common input VAT."
	}
	if (
		(formCode === "1702-rt" || formCode === "1702-mx") &&
		text("shortPeriodReturn") === "yes" &&
		text("mcitApplicable") === "yes"
	) {
		const rate = annualMcitRate(text("yearEndedYear"), text("yearEndedMonth"))
		if (rate !== 1 && rate !== 2)
			errors.shortPeriodMcit =
				"A short taxable period crossing an MCIT rate change requires the actual period start and a reviewed computation; a full-year weighted rate cannot be used."
	}

	if (formCode === "1701q") {
		for (const party of ["taxpayer", "spouse"]) {
			const input = record[`${party}EightPercent`] as Record<string, string> | undefined
			if (input && birAmountValue(input.allowableReduction ?? "") > 250_000)
				errors[`${party}EightPercent.allowableReduction`] =
					"The annual allowable reduction cannot exceed PHP250,000."
		}
	}
	const checkCarryforward = (key: string, isMcit = false) => {
		rows(key).forEach((row, index) => {
			const applied = birAmountValue(row.appliedCurrentYear ?? row.appliedCurrent ?? "")
			if (!populated(row) || applied <= 0) return
			const incurred = Number(row.yearIncurred ?? row.year ?? "")
			const duration = !isMcit && (incurred === 2020 || incurred === 2021) ? 5 : 3
			const path = `${key}[${index}]`
			if (!Number.isInteger(incurred) || incurred >= year || year > incurred + duration)
				errors[path] = `The carryforward is outside its ${duration}-year usable period.`
			const original = isMcit
				? Math.max(
						0,
						subtractTaxAmounts(
							birAmountValue(row.mcit ?? ""),
							birAmountValue(row.normalIncomeTax ?? "")
						)
					)
				: birAmountValue(row.amount ?? "")
			const used = addTaxAmounts(
				birAmountValue(row.appliedPreviousYears ?? row.appliedPrevious ?? ""),
				birAmountValue(row.expired ?? ""),
				applied
			)
			if (used > original)
				errors[path] = "Applied and expired amounts cannot exceed the original available balance."
		})
	}
	for (const key of [
		"nolcoRows",
		"nolcoRegularRows",
		"nolcoSpecialRows",
		"taxpayerNolco",
		"spouseNolco",
	])
		checkCarryforward(key)
	checkCarryforward("mcitRows", true)
	const visitAmendments = (value: unknown, path = "") => {
		if (!value || typeof value !== "object" || amended !== "no") return
		for (const [key, entry] of Object.entries(value)) {
			const next = path ? `${path}.${key}` : key
			if (entry && typeof entry === "object") visitAmendments(entry, next)
			else if (
				["previouslyFiled", "taxPaidPreviously", "previouslyFiledPayment"].includes(key) &&
				typeof entry === "string" &&
				birAmountValue(entry) > 0
			)
				errors[next] = "Previously filed payment applies only to an amended return."
		}
	}
	visitAmendments(data)

	const visitDates = (value: unknown, path = "") => {
		if (!value || typeof value !== "object") return
		for (const [key, entry] of Object.entries(value)) {
			const next = path ? `${path}.${key}` : key
			if (entry && typeof entry === "object") {
				visitDates(entry, next)
				continue
			}
			if (typeof entry !== "string" || !entry || !/date|periodFrom|periodTo|effectivity/i.test(key))
				continue
			if (/^\d{4}-\d{2}-\d{2}$/.test(entry)) {
				const parsed = new Date(`${entry}T00:00:00Z`)
				if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== entry)
					errors[next] = "Enter a valid calendar date."
			} else if (
				/date|periodFrom|periodTo|effectivity/i.test(key) &&
				!/dateOfIssue|dateOfExpiry|dateOfBirth|checkDate|dueDate|cashDate|othersDate|periodFrom|periodTo|effectivity/i.test(
					key
				)
			)
				continue
			else errors[next] = "Enter a valid date in YYYY-MM-DD format."
		}
	}
	visitDates(data)
	return errors
}

/** Allocate a tax amount with an exact ratio, including ratios too small for decimal notation. */
export function proratedTaxAmount(
	numerator: DecimalInput,
	denominator: DecimalInput,
	amount: DecimalInput
) {
	const top = decimal(numerator)
	const bottom = decimal(denominator)
	const tax = decimal(amount)
	if (!top || !bottom || !tax || bottom.units === 0n) return 0
	return (
		Number(
			roundedDivision(
				top.units * bottom.scale * tax.units * 100n,
				top.scale * bottom.units * tax.scale
			)
		) / 100
	)
}

/** Weighted annual MCIT is a rational rate; avoid rounding that rate before computing tax. */
export function annualMcitTax(grossIncome: number, year: string, endMonth: string) {
	const gross = decimal(Math.max(0, grossIncome))
	if (!gross) return 0
	const monthlyRateTotal = BigInt(Math.round(annualMcitRate(year, endMonth) * 12))
	return Number(roundedDivision(gross.units * monthlyRateTotal, gross.scale * 1_200n))
}

/** Percentage fields keep four decimals independently of the form's monetary precision. */
export function normalizeBirRate(value: string) {
	return normalizeBirAmount(value, false, 4)
}

export function assertValidBirAmounts(data: object, wholePesos = false) {
	const errors = validateBirAmounts(data, wholePesos)
	const first = Object.entries(errors)[0]
	if (first) throw new Error(`Cannot generate PDF: ${first[0]}: ${first[1]}`)
}
