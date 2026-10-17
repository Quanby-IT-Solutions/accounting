import { expect, test } from "@playwright/test"

import * as payment from "../app/(site)/(workspace)/accounting/bir-forms/0605-model"
import * as monthlyE from "../app/(site)/(workspace)/accounting/bir-forms/0619-e-model"
import * as monthlyF from "../app/(site)/(workspace)/accounting/bir-forms/0619-f-model"
import * as compensation from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-model"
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
import * as exemptCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702-ex-model"
import * as mixedCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702-mx-model"
import * as regularCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702-rt-model"
import * as quarterlyCorp from "../app/(site)/(workspace)/accounting/bir-forms/1702q-model"
import * as stamp from "../app/(site)/(workspace)/accounting/bir-forms/2000-dst-model"
import * as vat from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import * as percentage from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"
import { addTaxAmounts } from "../features/bir-compliance/lib/tax-arithmetic"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

const models = {
	"0605": payment,
	"0619-e": monthlyE,
	"0619-f": monthlyF,
	"1601-c": compensation,
	"1601-eq": expanded,
	"1601-fq": final,
	"1604-c": annualC,
	"1604-e": annualE,
	"1604-f": annualF,
	"2550q": vat,
	"2551q": percentage,
	"1700": employee,
	"1701": individual,
	"1701a": annualIndividual,
	"1701q": quarterlyIndividual,
	"1701-ms": micro,
	"1702-ex": exemptCorp,
	"1702-mx": mixedCorp,
	"1702-rt": regularCorp,
	"1702q": quarterlyCorp,
	"2000-dst": stamp,
}

const payableCalculators: Record<string, string> = {
	"0605": "calculateTotalAmount",
	"0619-e": "calculateTotalRemittance",
	"0619-f": "calculateTotalRemittance",
	"1601-c": "calculateTotalAmountDue",
	"1601-eq": "calculateTotalAmountDue",
	"1601-fq": "calculateTotalAmountDue",
	"2550q": "calculateBir2550Q",
	"2551q": "calculateBir2551Q",
	"1700": "calculateAggregatePayable",
	"1701": "calculateAggregatePayable",
	"1701a": "calculateAggregatePayable",
	"1701q": "calculateAggregatePayable",
	"1701-ms": "calculateAggregatePayable",
	"1702-ex": "calculateTotalAmountPayable",
	"1702-mx": "calculateTotalAmountPayable",
	"1702-rt": "calculateTotalAmountPayable",
	"1702q": "calculateBir1702Q",
	"2000-dst": "calculateBir2000Dst",
}

for (const [slug, data] of Object.entries(samples)) {
	test(`${slug} printable test fixture passes monetary and cross-field validators`, () => {
		const model = models[slug as keyof typeof models]
		const validate = Object.entries(model).find(([name]) =>
			name.startsWith("validateBir")
		) as unknown as [string, (data: object) => Record<string, string>]
		expect(validate[1](data)).toEqual({})
		const name = payableCalculators[slug]
		if (!name) return
		const calculate = (model as unknown as Record<string, unknown>)[name] as (
			data: object
		) => number | { totalAmountPayable: number }
		const result = calculate(data)
		const payable = typeof result === "number" ? result : result.totalAmountPayable
		const fields = data as unknown as Record<string, unknown>
		const paid = Array.isArray(fields.paymentRows)
			? addTaxAmounts(
					...fields.paymentRows.map(row => String((row as Record<string, unknown>).amount ?? "0")),
					String(fields.otherPaymentAmount ?? "0")
				)
			: addTaxAmounts(
					...["cashAmount", "checkAmount", "taxDebitMemoAmount", "othersAmount"].map(key =>
						String(fields[key] ?? "0")
					)
				)
		expect(paid).toBe(Math.max(0, payable))
	})
}
