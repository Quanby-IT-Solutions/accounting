import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFPage } from "pdf-lib"

import * as payment from "../app/(site)/(workspace)/accounting/bir-forms/0605-model"
import { buildFilledBir0605 } from "../app/(site)/(workspace)/accounting/bir-forms/0605-pdf"
import * as monthlyE from "../app/(site)/(workspace)/accounting/bir-forms/0619-e-model"
import * as monthlyF from "../app/(site)/(workspace)/accounting/bir-forms/0619-f-model"
import * as compensation from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-model"
import { buildFilledBir1601C } from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-pdf"
import * as expanded from "../app/(site)/(workspace)/accounting/bir-forms/1601-eq-model"
import * as final from "../app/(site)/(workspace)/accounting/bir-forms/1601-fq-model"
import * as annualC from "../app/(site)/(workspace)/accounting/bir-forms/1604-c-model"
import * as annualE from "../app/(site)/(workspace)/accounting/bir-forms/1604-e-model"
import * as annualF from "../app/(site)/(workspace)/accounting/bir-forms/1604-f-model"
import * as employee from "../app/(site)/(workspace)/accounting/bir-forms/1700-model"
import * as individual from "../app/(site)/(workspace)/accounting/bir-forms/1701-model"
import * as micro from "../app/(site)/(workspace)/accounting/bir-forms/1701-ms-model"
import * as annualIndividual from "../app/(site)/(workspace)/accounting/bir-forms/1701a-model"
import * as quarterlyIndividual from "../app/(site)/(workspace)/accounting/bir-forms/1701q-model"
import { buildFilledBir1701Q } from "../app/(site)/(workspace)/accounting/bir-forms/1701q-pdf"
import * as exemptCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702-ex-model"
import * as mixedCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702-mx-model"
import * as regularCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702-rt-model"
import * as quarterlyCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702q-model"
import * as stamp from "../app/(site)/(workspace)/accounting/bir-forms/2000-dst-model"
import * as vat from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import { buildFilledBir2550Q } from "../app/(site)/(workspace)/accounting/bir-forms/2550q-pdf"
import * as percentage from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"
import { hasInvalidDraftFields } from "../features/bir-compliance/lib/form-draft"
import {
	annualMcitRate,
	percentageTax,
	validateBirAmounts,
} from "../features/bir-compliance/lib/tax-arithmetic"

const blankFactories = [
	payment.createBlankBir0605Form,
	monthlyE.createBlankBir0619EForm,
	monthlyF.createBlankBir0619FForm,
	compensation.createBlankBir1601CForm,
	expanded.createBlankBir1601EQForm,
	final.createBlankBir1601FQForm,
	annualC.createBlankBir1604CForm,
	annualE.createBlankBir1604EForm,
	annualF.createBlankBir1604FForm,
	employee.createBlankBir1700Form,
	individual.createBlankBir1701Form,
	annualIndividual.createBlankBir1701AForm,
	quarterlyIndividual.createBlankBir1701QForm,
	micro.createBlankBir1701MsForm,
	exemptCorp.createBlankBir1702ExForm,
	mixedCorp.createBlankBir1702MxForm,
	regularCorp.createBlankBir1702RtForm,
	quarterlyCorp.createBlankBir1702QForm,
	stamp.createBlankBir2000DstForm,
	vat.createBlankBir2550QForm,
	percentage.createBlankBir2551QForm,
]

test("every new BIR return starts without fictional identities, financial data, dates or bank references", () => {
	for (const create of blankFactories) {
		const data = create()
		const serialized = JSON.stringify(data)
		expect(serialized, create.name).not.toMatch(
			/QUANBY|TEST STREET|AUTHORIZED PRESIDENT|AUTHORIZED TAXPAYER|DELA CRUZ|SANTOS|TEST BANK|BDO1|ROR-|2027-|2028-/
		)
		expect(validateBirAmounts(data, create.name.includes("170")), create.name).toEqual({})
	}
	expect(payment.calculateTotalAmount(payment.createBlankBir0605Form())).toBe(0)
	expect(employee.calculateAggregatePayable(employee.createBlankBir1700Form())).toBe(0)
	expect(individual.calculateAggregatePayable(individual.createBlankBir1701Form())).toBe(0)
	expect(
		annualIndividual.calculateAggregatePayable(annualIndividual.createBlankBir1701AForm())
	).toBe(0)
	expect(
		quarterlyIndividual.calculateAggregatePayable(quarterlyIndividual.createBlankBir1701QForm())
	).toBe(0)
	expect(micro.calculateAggregatePayable(micro.createBlankBir1701MsForm())).toBe(0)
	expect(regularCorp.calculateTotalAmountPayable(regularCorp.createBlankBir1702RtForm())).toBe(0)
	expect(mixedCorp.calculateTotalAmountPayable(mixedCorp.createBlankBir1702MxForm())).toBe(0)
	expect(exemptCorp.calculateTotalAmountPayable(exemptCorp.createBlankBir1702ExForm())).toBe(0)
	expect(
		quarterlyCorp.calculateBir1702Q(quarterlyCorp.createBlankBir1702QForm()).totalAmountPayable
	).toBe(0)
	expect(stamp.calculateBir2000Dst(stamp.createBlankBir2000DstForm()).totalAmountPayable).toBe(0)
})

for (const model of [employee, individual, annualIndividual, quarterlyIndividual]) {
	test(`${Object.keys(model).find(key => key.startsWith("createBlank"))}: TRAIN bands change from 2022 to 2023 and round half up`, () => {
		for (const [income, modern, older] of [
			[250000, 0, 0],
			[400000, 22500, 30000],
			[800000, 102500, 130000],
			[2000000, 402500, 490000],
			[8000000, 2202500, 2410000],
			[9000000, 2552500, 2760000],
		]) {
			expect(model.calculateGraduatedTax(income!, "2023")).toBe(modern)
			expect(model.calculateGraduatedTax(income!, "2022")).toBe(older)
		}
		expect(model.calculateGraduatedTax(250010, "2023")).toBe(2)
	})
}

test("whole-peso inputs are rounded without magnifying pasted centavos", () => {
	expect(employee.normalizeWholeAmount("123.49")).toBe("123")
	expect(employee.normalizeWholeAmount("123.50")).toBe("124")
	expect(employee.normalizeWholeAmount("-123.50")).toBe("-124")
	expect(compensation.normalizeAmount("-12.50")).toBe("-12.50")
	expect(employee.normalizeWholeAmount("1e5")).toBe("1e5")
	const form = employee.createBlankBir1700Form()
	form.taxpayerTax.nonTaxableRegular = "1.50"
	expect(employee.validateBir1700Form(form)["taxpayerTax.nonTaxableRegular"]).toBeDefined()
})

test("malformed, negative, non-finite, excessive amounts and invalid tax rates cannot pass validation", () => {
	for (const value of ["-1", "NaN", "Infinity", "1e4", "1.234", "1,23", "9999999999999.99"]) {
		const form = compensation.createBlankBir1601CForm()
		form.totalCompensation = value
		expect(compensation.validateBir1601CForm(form).totalCompensation, value).toBeDefined()
	}
	expect(validateBirAmounts({ taxRate: "100.0001" })).toHaveProperty("taxRate")
	expect(validateBirAmounts({ taxRate: "0.1234" })).toEqual({})
})

test("centavo summations and treaty line rounding agree with printed money", () => {
	const form = monthlyF.createBlankBir0619FForm()
	Object.assign(form, {
		wmf10Amount: "0.10",
		wmf20Amount: "0.20",
		surcharge: "0.10",
		interest: "0.20",
	})
	expect(monthlyF.calculateTotalRemittance(form)).toBe(0.6)
	const fq = final.createBlankBir1601FQForm()
	fq.treatyScheduleRows[0] = {
		treatyCodeCountry: "US",
		atc: "WI010",
		natureOfIncome: "Fees",
		incomePayment: "0.10",
		taxRate: "5",
	}
	expect(final.calculateTreatyRowTax(fq.treatyScheduleRows[0])).toBe(0.01)
	expect(final.calculateTotalTaxes(fq)).toBe(0.01)
	expect(percentageTax("100000", "0.1234")).toBe(123.4)
	expect(
		annualE.calculateExpandedTaxWithheld({
			tin: "",
			payeeName: "",
			address: "",
			atc: "",
			amountOfIncomePayment: "0.10",
			taxRate: "5",
		} as annualE.ExpandedWithholdingPayee)
	).toBe(0.01)
})

test("monthly amendments preserve the actual subtraction and reject invalid credits", () => {
	const form = monthlyE.createBlankBir0619EForm()
	Object.assign(form, { amountOfRemittance: "10", previouslyRemittedAmount: "20" })
	expect(monthlyE.calculateNetRemittance(form)).toBe(-10)
	expect(monthlyE.validateBir0619EForm(form).previouslyRemittedAmount).toBeDefined()
})

test("individual OSD excludes a separate cost deduction for quarterly and micro/small returns", () => {
	const q = quarterlyIndividual.createBlankBir1701QForm()
	q.year = "2026"
	q.taxpayer.deductionMethod = "osd"
	q.taxpayer.taxRate = "graduated"
	Object.assign(q.taxpayerGraduated, {
		sales: "1000000",
		costOfSales: "500000",
		itemizedDeductions: "200000",
	})
	const values = quarterlyIndividual.calculatePartyTax(q, "taxpayer")
	expect(values.graduated.grossIncome).toBe(1000000)
	expect(values.graduated.osd).toBe(400000)
	expect(values.graduated.netIncome).toBe(600000)
	expect(values.selectedTaxDue).toBe(62500)
	const ms = micro.createBlankBir1701MsForm()
	ms.taxpayer.deductionMethod = "osd"
	ms.taxpayer.taxRate = "graduated"
	Object.assign(ms.taxpayerBusiness, { sales: "1000000", costOfSales: "500000" })
	expect(micro.calculateParty(ms, "taxpayer").netIncome).toBe(600000)
})

test("micro/small special or exempt business still includes compensation income tax", () => {
	const form = micro.createBlankBir1701MsForm()
	form.taxpayer.taxRate = "special"
	form.taxpayer.deductionMethod = "itemized"
	Object.assign(form.taxpayerCompensation, { grossIncome: "800000", nonTaxableIncome: "0" })
	Object.assign(form.taxpayerBusiness, {
		sales: "1000000",
		costOfSales: "400000",
		specialRate: "5",
	})
	expect(micro.calculateParty(form, "taxpayer").totalTaxDue).toBe(132500)
	form.taxpayer.taxRate = "exempt"
	expect(micro.calculateParty(form, "taxpayer").totalTaxDue).toBe(102500)
})

test("percentage tax derives each row and validates rate dates plus altered totals", () => {
	const form = percentage.createBlankBir2551QForm()
	form.yearEndedYear = "2026"
	form.quarter = "first"
	form.scheduleRows[0] = { atc: "PT010", taxableAmount: "10000.50", taxRate: "3", taxDue: "300.02" }
	expect(percentage.calculateBir2551Q(form).totalTaxDue).toBe(300.02)
	expect(percentage.validateBir2551QForm(form)["scheduleRows[0].taxDue"]).toBeUndefined()
	form.scheduleRows[0]!.taxDue = "1"
	expect(percentage.calculateBir2551Q(form).totalTaxDue).toBe(300.02)
	expect(percentage.validateBir2551QForm(form)["scheduleRows[0].taxDue"]).toBeDefined()
	form.yearEndedYear = "2023"
	form.quarter = "second"
	expect(percentage.validateBir2551QForm(form)["scheduleRows[0].taxRate"]).toBeDefined()
	form.scheduleRows[0]!.taxRate = "1"
	form.scheduleRows[0]!.taxDue = "100.01"
	expect(percentage.validateBir2551QForm(form)["scheduleRows[0].taxRate"]).toBeUndefined()
	form.quarter = "third"
	expect(percentage.validateBir2551QForm(form)["scheduleRows[0].taxRate"]).toBeDefined()
})

test("withholding rows reject totals inconsistent with the base and fractional rate", () => {
	const form = expanded.createBlankBir1601EQForm()
	form.withholdingRows[0] = {
		atc: "WI010",
		taxBase: "100000",
		taxRate: "0.1234",
		taxWithheld: "123.40",
	}
	expect(expanded.validateBir1601EQForm(form)["withholdingRows[0].taxWithheld"]).toBeUndefined()
	form.withholdingRows[0]!.taxWithheld = "100"
	expect(expanded.validateBir1601EQForm(form)["withholdingRows[0].taxWithheld"]).toBeDefined()
})

test("VAT allocation keeps an exact ratio, rejects invalid allocations, and preserves printed line formulas", () => {
	const form = vat.createBlankBir2550QForm()
	Object.assign(form, {
		exemptSalesForAllocation: "0.01",
		totalSalesForAllocation: "100000000",
		commonInputTax: "100000000",
		inputTaxCarriedOver: "1.01",
		inputVatUnpaidPayables: "0.10",
		settledUnpaidInputVat: "0.20",
	})
	const totals = vat.calculateBir2550Q(form)
	expect(totals.ratableExemptInputTax).toBe(0.01)
	expect(totals.inputTaxDeductions).toBe(0.11)
	expect(totals.adjustedInputTaxDeductions).toBe(0.31)
	expect(totals.allowableInputTax).toBe(0.7)
	form.totalSalesForAllocation = "0"
	expect(vat.validateBir2550QForm(form).totalSalesForAllocation).toBeDefined()
})

test("annual MCIT uses period rates and requires applicability to be confirmed", () => {
	expect(annualMcitRate("2019", "12")).toBe(2)
	expect(annualMcitRate("2020", "12")).toBe(1.5)
	expect(annualMcitRate("2021", "12")).toBe(1)
	expect(annualMcitRate("2023", "12")).toBe(1.5)
	expect(annualMcitRate("2024", "06")).toBe(2)
	const form = regularCorp.createBlankBir1702RtForm()
	Object.assign(form, { yearEndedYear: "2023", sales: "1000000", applicableIncomeTaxRate: "25" })
	expect(regularCorp.calculateBir1702Rt(form).mcitDue).toBe(15000)
	expect(regularCorp.validateBir1702RtForm(form).mcitApplicable).toBeDefined()
	form.mcitApplicable = "no"
	expect(regularCorp.calculateBir1702Rt(form).mcitDue).toBe(0)
})

test("mixed corporation uses the confirmed special tax base and blocks unsupported activity consolidation", () => {
	const form = mixedCorp.createBlankBir1702MxForm()
	form.sales.special = "1000000"
	form.costOfSales.special = "400000"
	form.incomeTaxRates.special = "5"
	form.ordinaryDeductions[Object.keys(form.ordinaryDeductions)[0]!]!.special = "100000"
	expect(mixedCorp.validateBir1702MxForm(form).specialTaxBase).toBeDefined()
	form.specialTaxBase = "gross-income"
	expect(mixedCorp.calculateBir1702Mx(form).computations.special.incomeTaxDue).toBe(30000)
	form.specialTaxBase = "net-sales"
	expect(mixedCorp.calculateBir1702Mx(form).computations.special.incomeTaxDue).toBe(50000)
	form.activityInstruction = "multiple"
	expect(mixedCorp.validateBir1702MxForm(form).activities).toBeDefined()
})

test("carryforward deductions cannot exceed available balances or their usable periods", () => {
	const form = regularCorp.createBlankBir1702RtForm()
	form.yearEndedYear = "2026"
	form.nolcoRows[0] = {
		yearIncurred: "2020",
		amount: "10000",
		appliedPreviousYears: "0",
		expired: "0",
		appliedCurrentYear: "1",
	}
	expect(regularCorp.validateBir1702RtForm(form)["nolcoRows[0]"]).toBeDefined()
	form.nolcoRows[0]!.yearIncurred = "2021"
	expect(regularCorp.validateBir1702RtForm(form)["nolcoRows[0]"]).toBeUndefined()
	form.nolcoRows[0]!.appliedCurrentYear = "10001"
	expect(regularCorp.validateBir1702RtForm(form)["nolcoRows[0]"]).toBeDefined()
})

test("PDF builders reject invalid monetary inputs before producing or loading a document", async () => {
	const withholding = compensation.createBlankBir1601CForm()
	withholding.totalCompensation = "NaN"
	await expect(buildFilledBir1601C(withholding)).rejects.toThrow(
		/Cannot generate PDF: totalCompensation/
	)
	const income = quarterlyIndividual.createBlankBir1701QForm()
	income.taxpayerGraduated.sales = "123.45"
	await expect(buildFilledBir1701Q(income)).rejects.toThrow(/whole pesos/)
	const quarterlyVat = vat.createBlankBir2550QForm()
	quarterlyVat.vatableSales = "-100"
	await expect(buildFilledBir2550Q(quarterlyVat)).rejects.toThrow(/cannot be negative/)
})

test("annual fringe-benefit tax uses the grossed-up monetary value and the appropriate ATC rate", () => {
	const form = annualF.createBlankBir1604FForm()
	const row = form.schedule5[0]!
	Object.assign(row, {
		amountOfFringeBenefit: "5000",
		grossedUpMonetaryValue: "7692.31",
		taxRate: "35",
		atc: "WF360",
	})
	expect(annualF.calculateFringeTaxWithheld(row)).toBe(2692.31)
	expect(annualF.calculateSchedule5Total(form)).toBe(2692.31)
	expect(annualF.validateBir1604FForm(form)["schedule5[0].taxRate"]).toBeUndefined()
	row.taxRate = "25"
	expect(annualF.validateBir1604FForm(form)["schedule5[0].taxRate"]).toBeDefined()
	row.grossedUpMonetaryValue = ""
	expect(annualF.validateBir1604FForm(form)["schedule5[0].grossedUpMonetaryValue"]).toBeDefined()
})

test("short corporate periods cannot use a full-year weighted MCIT rate across a rate change", () => {
	const form = regularCorp.createBlankBir1702RtForm()
	Object.assign(form, {
		yearEndedYear: "2023",
		yearEndedMonth: "12",
		shortPeriodReturn: "yes",
		mcitApplicable: "yes",
		sales: "1000000",
		applicableIncomeTaxRate: "25",
	})
	expect(regularCorp.validateBir1702RtForm(form).shortPeriodMcit).toBeDefined()
	form.yearEndedYear = "2026"
	expect(regularCorp.validateBir1702RtForm(form).shortPeriodMcit).toBeUndefined()
})

test("all 21 blank factories remain saveable as incomplete drafts", () => {
	const modules = [
		payment,
		monthlyE,
		monthlyF,
		compensation,
		expanded,
		final,
		annualC,
		annualE,
		annualF,
		employee,
		individual,
		annualIndividual,
		quarterlyIndividual,
		micro,
		exemptCorp,
		mixedCorp,
		regularCorp,
		quarterlyCorp,
		stamp,
		vat,
		percentage,
	]
	for (const model of modules) {
		const create = Object.entries(model).find(([name]) =>
			name.startsWith("createBlankBir")
		) as unknown as [string, () => object]
		const validate = Object.entries(model).find(([name]) =>
			name.startsWith("validateBir")
		) as unknown as [string, (data: object) => Record<string, string>]
		const data = create[1]()
		expect(hasInvalidDraftFields(data, validate[1](data)), create[0]).toBe(false)
	}
})

test("legacy 0605 preserves lossless branch codes and rejects unsupported five-digit branches", async () => {
	const form = payment.createBlankBir0605Form()
	form.tin = "12345678900123"
	expect(payment.formatLegacyTin(form.tin)).toBe("123456789123")
	expect(payment.formatLegacyTin("123456789")).toBe("123456789")
	expect(payment.validateBir0605Form(form).tin).toBeUndefined()
	const bytes = await readFile(
		new URL("../public/bir-forms/0605version1999_09.02.2022_copy.pdf", import.meta.url)
	)
	const drawn: Array<{ value: string; x: number; y: number }> = []
	const original = PDFPage.prototype.drawText
	PDFPage.prototype.drawText = function (value, options) {
		if (options?.x !== undefined && options.y !== undefined)
			drawn.push({ value, x: options.x, y: options.y })
		return original.call(this, value, options)
	}
	try {
		await buildFilledBir0605(form, Uint8Array.from(bytes).buffer)
	} finally {
		PDFPage.prototype.drawText = original
	}
	const tinDigits = drawn
		.filter(item => item.y > 660 && item.y < 685 && item.x < 224 && /^\d$/.test(item.value))
		.sort((a, b) => a.x - b.x)
		.map(item => item.value)
		.join("")
	expect(tinDigits).toBe("123456789123")
	form.tin = "12345678912345"
	expect(payment.validateBir0605Form(form).tin).toMatch(/three-digit branch code/)
	await expect(buildFilledBir0605(form)).rejects.toThrow(/cannot be printed without losing digits/)
})

test("individual second installments cannot increase an overpayment or exceed unpaid tax", () => {
	const employeeReturn = employee.createBlankBir1700Form()
	employeeReturn.taxpayerPayable.secondInstallment = "1"
	expect(
		employee.validateBir1700Form(employeeReturn)["taxpayerPayable.secondInstallment"]
	).toBeDefined()
	const annualReturn = annualIndividual.createBlankBir1701AForm()
	annualReturn.taxpayerGraduated.sales = "1000000"
	annualReturn.taxpayerTaxRate = "graduated"
	const due = annualIndividual.calculatePartyTax(annualReturn, "taxpayer").selectedTaxDue
	annualReturn.taxpayerPayable.secondInstallment = String(due)
	expect(
		annualIndividual.validateBir1701AForm(annualReturn)["taxpayerPayable.secondInstallment"]
	).toBeDefined()
	annualReturn.taxpayerPayable.secondInstallment = String(Math.floor(due / 2))
	expect(
		annualIndividual.validateBir1701AForm(annualReturn)["taxpayerPayable.secondInstallment"]
	).toBeUndefined()
	const mixedReturn = individual.createBlankBir1701Form()
	mixedReturn.taxpayerPayable.secondInstallment = "1"
	expect(
		individual.validateBir1701Form(mixedReturn)["taxpayerPayable.secondInstallment"]
	).toBeDefined()
	// Keep the entered amount visible for correction; calculation does not silently clamp it.
	expect(individual.calculatePayable(mixedReturn, "taxpayer").secondInstallment).toBe(1)
})
