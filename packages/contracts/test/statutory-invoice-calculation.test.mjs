import assert from "node:assert/strict"
import test from "node:test"

import {
	calculateInvoiceAmounts,
	calculateRecordedInvoiceSummary,
} from "../dist/invoice-calculation.js"

const original = {
	quantity: "1",
	unitPrice: "1120.00",
	taxType: "vatable",
	taxRate: "0.12",
	vatInclusive: true,
}
const policies = [
	["SC/PWD20", "0.20", "exempt", "net_of_vat", "800.00", "0.00", "200.00", "320.00"],
	["BNPC5", "0.05", "discounted_vat", "retail_price", "1064.00", "114.00", "56.00", "56.00"],
	["NAAC20", "0.20", "preserve_original_vat", "net_of_vat", "920.00", "120.00", "200.00", "200.00"],
	["Solo10", "0.10", "exempt", "net_of_vat", "900.00", "0.00", "100.00", "220.00"],
	["MOV20", "0.20", "discounted_vat", "retail_price", "896.00", "96.00", "224.00", "224.00"],
]

for (const [name, rate, vatTreatment, discountBasis, net, vat, discount, face] of policies) {
	test(`${name}: the eligible line uses its own discount basis and VAT policy`, () => {
		const result = calculateInvoiceAmounts({
			lines: [
				{
					...original,
					statutoryBenefit: { rate, vatTreatment, discountBasis, eligibleGrossAmount: "1120.00" },
				},
			],
		})
		assert.equal(result.isComplete, true)
		assert.equal(result.netAmount, net)
		assert.equal(result.vatAmount, vat)
		assert.equal(result.scPwdDiscount, discount)
		assert.equal(result.lineDiscount, face)
		assert.equal(result.lines[0].benefit.discountAmount, discount)
		assert.equal(result.lines[0].benefit.outputVat, vat)
		assert.equal(result.lines[0].benefit.netAmount, net)
		assert.equal(
			result.lines[0].benefit.vatExemptionAmount,
			vatTreatment === "exempt" ? "120.00" : "0.00"
		)
	})
	test(`${name}: saved proof replays without today's catalogue or tax rate`, () => {
		const result = calculateInvoiceAmounts({
			lines: [
				{
					...original,
					statutoryBenefit: { rate, vatTreatment, discountBasis, eligibleGrossAmount: "1120.00" },
				},
			],
		})
		const saved = result.lines[0]
		const input = {
			lines: [
				{
					quantity: saved.quantity,
					unitPrice: saved.unitPrice,
					discountAmount: saved.discountAmount,
					taxType: saved.taxType,
					taxRate: "0.30",
					vatInclusive: saved.vatInclusive,
					recordedVatAmount: saved.vatAmount,
				},
			],
			netAmount: result.netAmount,
			statutoryDiscountAmount: result.scPwdDiscount,
			statutoryDiscountBreakdown: [{ lineNo: 1, ...saved.benefit }],
		}
		const before = JSON.stringify(input)
		const summary = calculateRecordedInvoiceSummary(input)
		assert.equal(summary.calculationComplete, true)
		assert.equal(summary.totalSalesVatInclusive, 1120)
		assert.equal(summary.lessVat, 120)
		assert.equal(summary.amountNetOfVat, 1000)
		assert.equal(summary.discountBase, Number(result.discountBase))
		assert.equal(summary.statutoryDiscountAmount, Number(discount))
		assert.equal(JSON.stringify(input), before)
		const corrupted = structuredClone(input)
		corrupted.statutoryDiscountBreakdown[0].netAmount = "9999.99"
		assert.deepEqual(calculateRecordedInvoiceSummary(corrupted), {})
	})
}

for (const vatInclusive of [true, false]) {
	test(`saved exemption proof rejects a changed price basis (original inclusive: ${vatInclusive})`, () => {
		const result = calculateInvoiceAmounts({
			lines: [
				{
					...original,
					unitPrice: vatInclusive ? "1120.00" : "1000.00",
					vatInclusive,
					statutoryBenefit: {
						rate: "0.20",
						vatTreatment: "exempt",
						discountBasis: "net_of_vat",
						eligibleGrossAmount: "1120.00",
					},
				},
			],
		})
		const saved = result.lines[0]
		assert.equal(result.isComplete, true)
		assert.deepEqual(
			calculateRecordedInvoiceSummary({
				lines: [
					{
						quantity: saved.quantity,
						unitPrice: saved.unitPrice,
						discountAmount: saved.discountAmount,
						taxType: saved.taxType,
						vatInclusive: !vatInclusive,
						recordedVatAmount: saved.vatAmount,
					},
				],
				netAmount: result.netAmount,
				statutoryDiscountAmount: result.scPwdDiscount,
				statutoryDiscountBreakdown: [{ lineNo: 1, ...saved.benefit }],
			}),
			{}
		)
	})
}

test("NAAC uses the original taxable base and VAT, rather than recalculating VAT after the benefit", () => {
	const result = calculateInvoiceAmounts({
		lines: [
			{
				...original,
				statutoryBenefit: {
					rate: "0.20",
					vatTreatment: "preserve_original_vat",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
				},
			},
		],
	})
	assert.equal(result.vatableSales, "1000.00")
	assert.equal(result.vatAmount, "120.00")
	assert.equal(result.lines[0].revenueAmount, "800.00")
	assert.equal(result.netAmount, "920.00")
})

test("a weekly BNPC remainder limits only the eligible retail amount", () => {
	const result = calculateInvoiceAmounts({
		lines: [
			{
				...original,
				statutoryBenefit: {
					rate: "0.05",
					vatTreatment: "discounted_vat",
					discountBasis: "retail_price",
					eligibleGrossAmount: "100.00",
				},
			},
		],
	})
	assert.equal(result.scPwdDiscount, "5.00")
	assert.equal(result.netAmount, "1115.00")
	assert.equal(result.vatAmount, "119.46")
	assert.equal(result.lines[0].benefit.eligibleGrossAmount, "100.00")
})

test("a mixed basket leaves ordinary goods and VAT intact", () => {
	const result = calculateInvoiceAmounts({
		lines: [
			{
				...original,
				statutoryBenefit: {
					rate: "0.20",
					vatTreatment: "exempt",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
				},
			},
			{
				...original,
				statutoryBenefit: {
					rate: "0.05",
					vatTreatment: "discounted_vat",
					discountBasis: "retail_price",
					eligibleGrossAmount: "1120.00",
				},
			},
			original,
		],
		withholdingTax: "20.00",
	})
	assert.equal(result.isComplete, true)
	assert.equal(result.netAmount, "2984.00")
	assert.equal(result.totalAmountDue, "2964.00")
	assert.equal(result.vatAmount, "234.00")
	assert.equal(result.vatableSales, "1950.00")
	assert.equal(result.vatExemptSales, "800.00")
	assert.equal(result.lines[2].benefit, null)
	assert.equal(result.lines[2].totalAmount, "1120.00")
})

test("a higher promotion replaces the statutory percentage while preserving the covered VAT exemption", () => {
	const result = calculateInvoiceAmounts({
		lines: [
			{
				...original,
				discountAmount: "500.00",
				statutoryBenefit: {
					rate: "0.20",
					vatTreatment: "exempt",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
				},
			},
		],
	})
	assert.equal(result.netAmount, "553.57")
	assert.equal(result.scPwdDiscount, "446.43")
	assert.equal(result.vatAmount, "0.00")
	assert.equal(result.lines[0].benefit.discountSource, "regular_promotion")
	assert.equal(result.lines[0].benefit.discountRate, null)
	assert.equal(result.lines[0].benefit.statutoryDiscountRate, "0.2")
	assert.equal(result.lines[0].benefit.vatExemptionAmount, "120.00")
	assert.equal(result.lines[0].taxType, "vat_exempt")
})

for (const [programme, rate] of [
	["SC/PWD", "0.20"],
	["Solo Parent", "0.10"],
]) {
	for (const vatInclusive of [true, false]) {
		test(`${programme} higher promotion retains exemption and replays its recorded choice (${vatInclusive ? "inclusive" : "exclusive"})`, () => {
			const result = calculateInvoiceAmounts({
				lines: [
					{
						...original,
						unitPrice: vatInclusive ? "1120.00" : "1000.00",
						vatInclusive,
						discountAmount: vatInclusive ? "560.00" : "500.00",
						statutoryBenefit: {
							rate,
							vatTreatment: "exempt",
							discountBasis: "net_of_vat",
							eligibleGrossAmount: "1120.00",
						},
					},
				],
			})
			const saved = result.lines[0]
			assert.equal(result.isComplete, true)
			assert.equal(result.netAmount, "500.00")
			assert.equal(result.scPwdDiscount, "500.00")
			assert.equal(result.vatAmount, "0.00")
			assert.equal(saved.benefit.discountSource, "regular_promotion")
			assert.equal(saved.benefit.discountRate, null)
			assert.equal(saved.benefit.statutoryDiscountRate, String(Number(rate)))
			const replay = {
				lines: [
					{
						quantity: saved.quantity,
						unitPrice: saved.unitPrice,
						discountAmount: saved.discountAmount,
						taxType: saved.taxType,
						vatInclusive,
						recordedVatAmount: saved.vatAmount,
					},
				],
				netAmount: result.netAmount,
				statutoryDiscountAmount: result.scPwdDiscount,
				statutoryDiscountBreakdown: [{ lineNo: 1, ...saved.benefit }],
			}
			const summary = calculateRecordedInvoiceSummary(replay)
			assert.equal(summary.calculationComplete, true)
			assert.equal(summary.discountBase, 500)
			assert.equal(summary.lessVat, 120)
			const corrupt = structuredClone(replay)
			corrupt.statutoryDiscountBreakdown[0].discountSource = "statutory"
			assert.deepEqual(calculateRecordedInvoiceSummary(corrupt), {})
		})
	}
}

test("a legacy saved statutory choice is not repriced by a corrected promotion comparison", () => {
	const result = calculateInvoiceAmounts({
		lines: [
			{
				...original,
				discountAmount: "300.00",
				statutoryBenefit: {
					rate: "0.20",
					vatTreatment: "exempt",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
					recordedDiscountSelection: "statutory",
				},
			},
		],
	})
	const saved = result.lines[0]
	assert.equal(result.netAmount, "800.00")
	const proof = { lineNo: 1, ...saved.benefit }
	delete proof.discountSource
	delete proof.statutoryDiscountRate
	proof.discountRate = "0.2000"
	const summary = calculateRecordedInvoiceSummary({
		lines: [
			{
				quantity: saved.quantity,
				unitPrice: saved.unitPrice,
				discountAmount: saved.discountAmount,
				taxType: saved.taxType,
				vatInclusive: true,
				recordedVatAmount: saved.vatAmount,
			},
		],
		netAmount: result.netAmount,
		statutoryDiscountAmount: result.scPwdDiscount,
		statutoryDiscountBreakdown: [proof],
	})
	assert.equal(summary.calculationComplete, true)
	assert.equal(summary.statutoryDiscountAmount, 200)
})

test("BNPC and NAAC ordinary promotions keep ordinary VAT without stacking the programme discount", () => {
	for (const [rate, vatTreatment, discountBasis] of [
		["0.05", "discounted_vat", "retail_price"],
		["0.20", "preserve_original_vat", "net_of_vat"],
	]) {
		const result = calculateInvoiceAmounts({
			lines: [
				{
					...original,
					discountAmount: "560.00",
					statutoryBenefit: { rate, vatTreatment, discountBasis, eligibleGrossAmount: "1120.00" },
				},
			],
		})
		assert.equal(result.netAmount, "560.00")
		assert.equal(result.vatAmount, "60.00")
		assert.equal(result.scPwdDiscount, "0.00")
		assert.equal(result.lines[0].benefit, null)
	}
})

test("regular discounts use their source price basis and reduce ordinary VAT consistently", () => {
	for (const vatInclusive of [true, false]) {
		const result = calculateInvoiceAmounts({
			lines: [
				{
					...original,
					unitPrice: vatInclusive ? "1120.00" : "1000.00",
					vatInclusive,
					discountAmount: vatInclusive ? "112.00" : "100.00",
				},
			],
		})
		assert.equal(result.netAmount, "1008.00")
		assert.equal(result.vatAmount, "108.00")
		assert.equal(result.discountBase, "100.00")
		assert.equal(result.scPwdDiscount, "0.00")
		assert.equal(result.lines[0].benefit, null)
	}
})

test("regular, NAAC and BNPC discounts reconcile without stacking or sharing VAT treatment", () => {
	const result = calculateInvoiceAmounts({
		lines: [
			{ ...original, discountAmount: "112.00" },
			{
				...original,
				statutoryBenefit: {
					rate: "0.20",
					vatTreatment: "preserve_original_vat",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
				},
			},
			{
				...original,
				statutoryBenefit: {
					rate: "0.05",
					vatTreatment: "discounted_vat",
					discountBasis: "retail_price",
					eligibleGrossAmount: "1120.00",
				},
			},
		],
	})
	assert.equal(result.netAmount, "2992.00")
	assert.equal(result.vatAmount, "342.00")
	assert.equal(result.scPwdDiscount, "256.00")
	assert.equal(result.discountBase, "350.00")
	assert.equal(result.lines[0].benefit, null)
	assert.equal(result.lines[1].benefit.discountAmount, "200.00")
	assert.equal(result.lines[2].benefit.discountAmount, "56.00")
})

test("a covered NON-VAT promotion does not exempt the sale from percentage tax", () => {
	const result = calculateInvoiceAmounts({
		sellerIsNonVat: true,
		lines: [
			{
				...original,
				taxType: "non_vat",
				taxRate: "0",
				vatInclusive: false,
				discountAmount: "560.00",
				statutoryBenefit: {
					rate: "0.10",
					vatTreatment: "exempt",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
				},
			},
		],
	})
	assert.equal(result.netAmount, "560.00")
	assert.equal(result.nonVatSales, "560.00")
	assert.equal(result.exemptSales, "0.00")
	assert.equal(result.lines[0].benefit.discountSource, "regular_promotion")
	assert.equal(result.lines[0].benefit.vatExemptionAmount, "0.00")
})

test("a smaller promotion is saved as evidence and can be restored after re-verification", () => {
	const result = calculateInvoiceAmounts({
		lines: [
			{
				...original,
				discountAmount: "20.00",
				statutoryBenefit: {
					rate: "0.20",
					vatTreatment: "exempt",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
				},
			},
		],
	})
	assert.equal(result.netAmount, "800.00")
	assert.equal(result.lines[0].benefit.originalDiscountAmount, "20.00")
})

for (const [name, rate, vatTreatment, discountBasis, net, vat] of policies) {
	test(`${name}: VAT-exclusive source prices preserve correct line and invoice totals`, () => {
		const result = calculateInvoiceAmounts({
			lines: [
				{
					...original,
					unitPrice: "1000.00",
					vatInclusive: false,
					statutoryBenefit: { rate, vatTreatment, discountBasis, eligibleGrossAmount: "1120.00" },
				},
			],
		})
		assert.equal(result.isComplete, true)
		assert.equal(result.netAmount, net)
		assert.equal(result.vatAmount, vat)
		assert.equal(Number(result.lines[0].netAmount) + Number(vat), Number(net))
		const summary = calculateRecordedInvoiceSummary({
			lines: [
				{
					quantity: "1",
					unitPrice: "1000.00",
					discountAmount: result.lines[0].discountAmount,
					vatInclusive: false,
					taxType: result.lines[0].taxType,
					recordedVatAmount: vat,
				},
			],
			netAmount: net,
			statutoryDiscountAmount: result.scPwdDiscount,
			statutoryDiscountBreakdown: [{ lineNo: 1, ...result.lines[0].benefit }],
		})
		assert.equal(summary.calculationComplete, true)
		assert.equal(summary.totalSalesVatInclusive, 1120)
		assert.equal(summary.lessVat, 120)
	})
}

test("NON-VAT benefit sales keep their SSPT classification instead of becoming exempt from both taxes", () => {
	const result = calculateInvoiceAmounts({
		sellerIsNonVat: true,
		lines: [
			{
				...original,
				taxType: "non_vat",
				taxRate: "0",
				statutoryBenefit: {
					rate: "0.20",
					vatTreatment: "exempt",
					discountBasis: "net_of_vat",
					eligibleGrossAmount: "1120.00",
				},
			},
		],
	})
	assert.equal(result.isComplete, true)
	assert.equal(result.netAmount, "896.00")
	assert.equal(result.nonVatSales, "896.00")
	assert.equal(result.exemptSales, "0.00")
	assert.equal(result.lines[0].taxType, "non_vat")
	assert.equal(result.lines[0].benefit.vatExemptionAmount, "0.00")
})

test("unsupported or partial exemption instructions stay unconfirmed", () => {
	for (const statutoryBenefit of [
		{
			rate: "0.30",
			vatTreatment: "exempt",
			discountBasis: "net_of_vat",
			eligibleGrossAmount: "1120.00",
		},
		{
			rate: "0.20",
			vatTreatment: "exempt",
			discountBasis: "net_of_vat",
			eligibleGrossAmount: "100.00",
		},
		{
			rate: "0.05",
			vatTreatment: "discounted_vat",
			discountBasis: "retail_price",
			eligibleGrossAmount: "1121.00",
		},
	]) {
		const result = calculateInvoiceAmounts({ lines: [{ ...original, statutoryBenefit }] })
		assert.equal(result.isComplete, false)
		assert.equal(result.totalAmountDue, "")
	}
})
