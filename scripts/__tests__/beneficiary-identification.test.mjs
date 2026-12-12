import assert from "node:assert/strict"
import test from "node:test"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const module = { exports: loadContractModule("receipt-template.ts") }
const {
	BENEFICIARY_ID_TYPES,
	getBeneficiaryIdLabel,
	buildReceiptDocumentMarkup,
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
} = module.exports
const categories = [
	["senior_citizen", "OSCA or SC ID No."],
	["pwd", "PWD ID No."],
	["national_athlete_coach", "Philippine National Sports Team (PNSTM) Identification Card No."],
	["solo_parent", "Solo Parent Identification Card No."],
	["medal_of_valor_awardee", "MOV ID No."],
	["medal_of_valor_dependent", "MOV Dependent ID No."],
]
const templateTypes = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]
const receipt = {
	documentNo: "000001",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "vat",
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Synthetic identification sample",
	quantity: 1,
	unitPrice: 1120,
	grossAmount: 1120,
	discountAmount: 0,
	vatableSales: 1000,
	vatExemptSales: 0,
	vatZeroRatedSales: 0,
	outputVat: 120,
	netAmount: 1120,
	withholdingTax: 20,
	totalAmountDue: 1100,
}
const idSection = html =>
	html.match(
		/<div class="qb-receipt-beneficiary-id-label">([\s\S]*?)<\/div>\s*<div class="qb-receipt-signature-boxes"><span>([\s\S]*?)<\/span><\/div>/
	)
const soldToSection = html =>
	html.match(/<section class="qb-receipt-sold-to">([\s\S]*?)<\/section>/)?.[1]

test("the supported identity categories cover all six beneficiary card types", () => {
	assert.deepEqual(
		Array.from(BENEFICIARY_ID_TYPES),
		categories.map(([type]) => type)
	)
})

for (const [beneficiaryIdType, label] of categories) {
	test(`${beneficiaryIdType} prints its recorded ID on the invoice face without changing taxes`, () => {
		assert.equal(getBeneficiaryIdLabel(beneficiaryIdType), label)
		for (const sellerVatRegistrationType of ["vat", "non_vat"]) {
			const invoice = {
				...receipt,
				sellerVatRegistrationType,
				beneficiaryIdType,
				beneficiaryIdNo: "000001 / A-B",
				...(sellerVatRegistrationType === "non_vat"
					? {
							vatableSales: 0,
							outputVat: 0,
							vatExemptSales: 1120,
							nonVatSales: 1120,
							exemptSales: 0,
						}
					: {}),
			}
			const before = JSON.stringify(invoice)
			for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
				for (const templateType of templateTypes) {
					for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
						const html = render(
							{ ...invoice, documentLabel },
							{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
						)
						assert.equal(idSection(html)?.[1], label)
						assert.equal(idSection(html)?.[2], "000001 / A-B")
						assert.doesNotMatch(soldToSection(html), /000001 \/ A-B|Identification Card|ID No\./)
						assert.ok(
							html.indexOf('class="qb-receipt-beneficiary-id-label"') >
								html.indexOf('class="qb-receipt-lines"')
						)
						assert.ok(html.includes("TOTAL AMOUNT DUE</th><td>1,100.00</td>"))
						assert.ok(!html.includes('class="qb-receipt-exempt-legend"'))
					}
				}
			}
			assert.equal(JSON.stringify(invoice), before)
		}
	})

	test(`saved ${beneficiaryIdType} discount evidence uses the same ID wording`, () => {
		const html = buildReceiptDocumentMarkup(
			{
				...receipt,
				discountDetails: [
					{
						discountType: beneficiaryIdType,
						beneficiaryIdNo: "RECORDED-ID-0001",
						rate: 0,
						amount: 0,
						vatImpactAmount: 0,
					},
				],
			},
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.ok(html.includes(`${label}: RECORDED-ID-0001`))
	})
}

test("an untyped legacy ID is printed without inferring its category from its prefix", () => {
	for (const legacy of ["PWD-0001", "PNSTM-0001", "MOV-0001"]) {
		const html = buildReceiptDocumentMarkup(
			{ ...receipt, oscaPwdIdNo: legacy },
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.equal(idSection(html)?.[2], legacy)
		assert.doesNotMatch(soldToSection(html), /PWD-0001|PNSTM-0001|MOV-0001/)
	}
})

test("unknown category metadata and manual discounts retain a generic identity label", () => {
	assert.equal(getBeneficiaryIdLabel("future-category"), "Beneficiary ID No.")
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			beneficiaryIdType: "future-category",
			beneficiaryIdNo: "PWD-0001",
			discountDetails: [
				{
					discountType: "manual",
					beneficiaryIdNo: "MOV-0001",
					rate: 0,
					amount: 0,
					vatImpactAmount: 0,
				},
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.equal(idSection(html)?.[1], "Beneficiary ID No.")
	assert.equal(idSection(html)?.[2], "PWD-0001")
	assert.ok(html.includes("Beneficiary ID No.: MOV-0001"))
	assert.ok(!html.includes("MOV ID No."))
})

test("the recorded ID preserves leading zeroes and escapes HTML without truncation", () => {
	const id = "0000-" + "A".repeat(105) + "<&>\"'12345"
	const html = buildReceiptExportHtml(
		{ ...receipt, beneficiaryIdType: "pwd", beneficiaryIdNo: id },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(idSection(html)[2].includes("0000-" + "A".repeat(105)))
	assert.ok(idSection(html)[2].includes("&lt;&amp;&gt;&quot;&#039;12345"))
	assert.ok(!idSection(html)[2].includes("<&>"))
})

test("ordinary invoices do not fabricate a beneficiary number", () => {
	assert.equal(idSection(buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE))?.[2], "")
	assert.equal(
		idSection(
			buildReceiptDocumentMarkup({ ...receipt, beneficiaryIdType: "pwd" }, DEFAULT_RECEIPT_TEMPLATE)
		)?.[2],
		""
	)
})
