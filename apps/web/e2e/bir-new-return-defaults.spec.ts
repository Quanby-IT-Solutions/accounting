import { expect, test } from "@playwright/test"

import {
	calculateTotalRemittance,
	createBlankBir0619EForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/0619-e-model"
import {
	calculateTotalRemittance as calculateFinalRemittance,
	createBlankBir0619FForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/0619-f-model"
import {
	calculateTotalAmountDue,
	createBlankBir1601CForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-model"
import {
	calculateTotalAmountDue as calculateExpandedDue,
	createBlankBir1601EQForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/1601-eq-model"
import {
	calculateTotalAmountDue as calculateFinalDue,
	createBlankBir1601FQForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/1601-fq-model"
import {
	calculateTotalAmountRemitted,
	createBlankBir1604CForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/1604-c-model"
import { createBlankBir1604EForm } from "../app/(site)/(workspace)/accounting/bir-forms/1604-e-model"
import { createBlankBir1604FForm } from "../app/(site)/(workspace)/accounting/bir-forms/1604-f-model"
import {
	calculateBir2550Q,
	createBlankBir2550QForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import {
	calculateBir2551Q,
	createBlankBir2551QForm,
	validateBir2551QForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"

test("new requested returns contain no fictional taxpayer, remittance, or signatory data", () => {
	const drafts = [
		createBlankBir0619EForm(),
		createBlankBir0619FForm(),
		createBlankBir1601CForm(),
		createBlankBir1601EQForm(),
		createBlankBir1601FQForm(),
		createBlankBir1604CForm(),
		createBlankBir1604EForm(),
		createBlankBir1604FForm(),
		createBlankBir2550QForm(),
		createBlankBir2551QForm(),
	]
	for (const draft of drafts) {
		expect(JSON.stringify(draft)).not.toMatch(/QUANBY|TEST BANK|DELA CRUZ|SANTOS|123456789/)
		if ("withholdingAgentName" in draft) expect(draft.withholdingAgentName).toBe("")
		if ("taxpayerName" in draft) expect(draft.taxpayerName).toBe("")
		if ("year" in draft) expect(draft.year).toBe(String(new Date().getFullYear()))
	}
	expect(calculateTotalRemittance(createBlankBir0619EForm())).toBe(0)
	expect(calculateFinalRemittance(createBlankBir0619FForm())).toBe(0)
	expect(calculateTotalAmountDue(createBlankBir1601CForm())).toBe(0)
	expect(calculateExpandedDue(createBlankBir1601EQForm())).toBe(0)
	expect(calculateFinalDue(createBlankBir1601FQForm())).toBe(0)
	expect(calculateTotalAmountRemitted(createBlankBir1604CForm())).toBe(0)
	expect(calculateBir2550Q(createBlankBir2550QForm()).totalAmountPayable).toBe(0)
	expect(calculateBir2551Q(createBlankBir2551QForm()).totalAmountPayable).toBe(0)
})

test("new schedule rows are independent and unused percentage-tax rows are allowed", () => {
	const form = createBlankBir2551QForm()
	expect(validateBir2551QForm(form).scheduleRows).toBeUndefined()
	form.scheduleRows[0]!.atc = "PT 010"
	expect(form.scheduleRows[1]!.atc).toBe("")
	expect(createBlankBir2551QForm().scheduleRows[0]!.atc).toBe("")
	expect(validateBir2551QForm(form).scheduleRows).toBeDefined()
	Object.assign(form.scheduleRows[0]!, { taxableAmount: "10000", taxRate: "3", taxDue: "300" })
	expect(validateBir2551QForm(form).scheduleRows).toBeUndefined()
	expect(calculateBir2551Q(form).totalAmountPayable).toBe(300)
})

test("new VAT schedules fit the two printed rows and attachment counts fit two cells", () => {
	const vat = createBlankBir2550QForm()
	expect(vat.withholdingRows).toHaveLength(2)
	expect(vat.advanceVatRows).toHaveLength(2)
	const percentage = createBlankBir2551QForm()
	percentage.numberOfSheets = "100"
	expect(validateBir2551QForm(percentage).numberOfSheets).toBeDefined()
	percentage.numberOfSheets = "99"
	expect(validateBir2551QForm(percentage).numberOfSheets).toBeUndefined()
})
