import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function load(file) {
	if (file === "packages/contracts/src/receipt-template.ts")
		return loadContractModule("receipt-template.ts")
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, file), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{ module, exports: module.exports }
	)
	return module.exports
}
const { buildReceiptDocumentMarkup, buildReceiptExportHtml, DEFAULT_RECEIPT_TEMPLATE } = load(
	"packages/contracts/src/receipt-template.ts"
)
const { calculateInvoiceAmounts } = load("packages/contracts/src/invoice-calculation.ts")
const ordinary = {
	quantity: "1",
	unitPrice: "1120.00",
	discountAmount: "0.00",
	taxType: "vatable",
	taxRate: "0.12",
	vatInclusive: true,
}
const programmes = [
	["naac_20", "national_athlete_coach", "0.20", "preserve_original_vat", "NAAC", 200, 1928, 228],
	["solo_parent_child_goods_10", "solo_parent", "0.10", "exempt", "Solo Parent", 100, 1908, 108],
]
function makeReceipt(lines, code = "naac_20", beneficiaryType = "national_athlete_coach") {
	const result = calculateInvoiceAmounts({ lines })
	assert.equal(result.isComplete, true, result.errors.join("; "))
	return {
		documentNo: "SYNTHETIC-006",
		companyId: "synthetic-company",
		branchId: "1",
		terminalId: "1",
		sellerVatRegistrationType: "vat",
		taxTreatment: "mixed",
		customerName: "Synthetic Customer",
		transactionDate: "2026-11-28",
		salesType: "credit",
		description: "Synthetic sale",
		quantity: 1,
		unitPrice: Number(lines[0].unitPrice),
		grossAmount: Number(result.grossAmount),
		discountAmount: Number(result.lineDiscount),
		vatableSales: Number(result.vatableSales),
		vatExemptSales: Number(result.vatExemptSales),
		vatZeroRatedSales: Number(result.vatZeroRatedSales),
		outputVat: Number(result.vatAmount),
		netAmount: Number(result.netAmount),
		calculationComplete: true,
		totalSalesVatInclusive: Number(result.totalSalesVatInclusive),
		lessVat: Number(result.lessVat),
		amountNetOfVat: Number(result.amountNetOfVat),
		discountBase: Number(result.discountBase),
		statutoryDiscountAmount: Number(result.scPwdDiscount),
		scPwdDiscount: Number(result.scPwdDiscount),
		totalAmountDue: Number(result.netAmount),
		beneficiaryIdType: beneficiaryType,
		beneficiaryIdNo: "SYNTHETIC-ID",
		lineItems: result.lines.map((line, index) => ({
			description: `Synthetic line ${index + 1}`,
			quantity: Number(line.quantity),
			unitPrice: Number(line.unitPrice),
			amount: Number(line.netAmount),
			discountAmount: Number(line.discountAmount),
			vatAmount: Number(line.vatAmount),
			vatInclusive: line.vatInclusive,
		})),
		statutoryDiscountBreakdown: result.lines.flatMap((line, index) =>
			line.benefit
				? [
						{
							lineNo: index + 1,
							description: `Synthetic line ${index + 1}`,
							...line.benefit,
							policyCode: code,
							policyVersion: "2026-11-28",
							beneficiaryType,
							categoryCodes: [code],
							...(code.startsWith("bnpc_")
								? { capEligibleAmount: line.benefit.eligibleGrossAmount }
								: {}),
						},
					]
				: []
		),
	}
}
function benefit(rate, vatTreatment) {
	return { rate, vatTreatment, discountBasis: "net_of_vat", eligibleGrossAmount: "1120.00" }
}

for (const [code, category, rate, mode, label, amount, total, vat] of programmes) {
	test(`${label} is explicitly identified while regular and statutory discounts remain separate`, () => {
		const receipt = makeReceipt(
			[
				{ ...ordinary, statutoryBenefit: benefit(rate, mode) },
				{ ...ordinary, discountAmount: "112.00" },
			],
			code,
			category
		)
		const saved = JSON.stringify(receipt)
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(receipt, DEFAULT_RECEIPT_TEMPLATE)
			assert.ok(html.includes(`${label.toUpperCase()} ${Number(rate) * 100}% SPECIAL DISCOUNT`))
			assert.match(
				html,
				new RegExp(
					`${label} discount \\(${Number(rate) * 100}%\\)<\\/th><td>${amount.toFixed(2)}<\\/td>`
				)
			)
			assert.match(html, /Regular discount \(10%, VAT-inclusive\)<\/th><td>112\.00<\/td>/)
			assert.match(
				html,
				/Less: Regular discount \(10%\)<br \/><small>\(net of VAT\)<\/small><\/th><td>100\.00<\/td>/
			)
			assert.match(
				html,
				new RegExp(
					`Less: Statutory discount<br \\/><small>\\(net of VAT\\)<\\/small><\\/th><td>${amount.toFixed(2)}<\\/td>`
				)
			)
			assert.ok(
				html.includes(
					`TOTAL AMOUNT DUE</th><td>${total.toLocaleString("en-PH", { minimumFractionDigits: 2 })}</td>`
				)
			)
			assert.equal(receipt.outputVat, vat)
		}
		assert.equal(JSON.stringify(receipt), saved)
	})
}

test("a regular invoice prints a rate only when the saved discount is exactly that percentage", () => {
	const exact = makeReceipt([{ ...ordinary, discountAmount: "112.00" }])
	const exactHtml = buildReceiptDocumentMarkup(exact, DEFAULT_RECEIPT_TEMPLATE)
	assert.ok(exactHtml.includes("REGULAR DISCOUNTS"))
	assert.match(exactHtml, /Regular discount \(10%, VAT-inclusive\)<\/th><td>112\.00<\/td>/)
	assert.match(
		exactHtml,
		/Less: Regular discount \(10%\)<br \/><small>\(net of VAT\)<\/small><\/th><td>100\.00<\/td>/
	)
	assert.ok(!exactHtml.includes("Less: Statutory discount"))
	assert.match(exactHtml, /TOTAL AMOUNT DUE<\/th><td>1,008\.00<\/td>/)
	const uneven = makeReceipt([{ ...ordinary, discountAmount: "113.00" }])
	const unevenHtml = buildReceiptDocumentMarkup(uneven, DEFAULT_RECEIPT_TEMPLATE)
	assert.match(unevenHtml, /Regular discount \(VAT-inclusive\)<\/th><td>113\.00<\/td>/)
	assert.ok(!unevenHtml.includes("Regular discount (10"))
})

test("VAT-inclusive and exclusive regular amounts retain their own saved price bases", () => {
	const receipt = makeReceipt([
		{ ...ordinary, statutoryBenefit: benefit("0.20", "preserve_original_vat") },
		{ ...ordinary, discountAmount: "112.00" },
		{ ...ordinary, unitPrice: "1000.00", discountAmount: "100.00", vatInclusive: false },
	])
	const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
	assert.match(html, /Regular discount \(10%, VAT-inclusive\)<\/th><td>112\.00<\/td>/)
	assert.match(html, /Regular discount \(10%, VAT-exclusive\)<\/th><td>100\.00<\/td>/)
	assert.match(
		html,
		/Less: Regular discount \(10%\)<br \/><small>\(net of VAT\)<\/small><\/th><td>200\.00<\/td>/
	)
	assert.match(
		html,
		/Less: Statutory discount<br \/><small>\(net of VAT\)<\/small><\/th><td>200\.00<\/td>/
	)
	assert.match(html, /TOTAL AMOUNT DUE<\/th><td>2,936\.00<\/td>/)
})

test("a losing regular promotion is not restored beside the statutory discount", () => {
	const receipt = makeReceipt([
		{
			...ordinary,
			discountAmount: "100.00",
			statutoryBenefit: benefit("0.20", "preserve_original_vat"),
		},
	])
	assert.equal(receipt.statutoryDiscountBreakdown[0].originalDiscountAmount, "100.00")
	const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
	assert.ok(!html.includes("REGULAR DISCOUNTS"))
	assert.ok(!html.includes("Less: Regular discount"))
	assert.match(html, /NAAC discount \(20%\)<\/th><td>200\.00<\/td>/)
	assert.match(html, /TOTAL AMOUNT DUE<\/th><td>920\.00<\/td>/)
})

test("a higher regular promotion on an NAAC-covered line is printed once as the applied ordinary discount", () => {
	const receipt = makeReceipt([
		{
			...ordinary,
			discountAmount: "300.00",
			statutoryBenefit: benefit("0.20", "preserve_original_vat"),
		},
		{ ...ordinary, statutoryBenefit: benefit("0.20", "preserve_original_vat") },
	])
	assert.equal(receipt.statutoryDiscountBreakdown.length, 1)
	assert.equal(receipt.statutoryDiscountBreakdown[0].lineNo, 2)
	const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
	assert.match(html, /Regular discount \(VAT-inclusive\)<\/th><td>300\.00<\/td>/)
	assert.match(
		html,
		/Less: Regular discount<br \/><small>\(net of VAT\)<\/small><\/th><td>267\.86<\/td>/
	)
	assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,740\.00<\/td>/)
})

test("incomplete, legacy or conflicting saved facts retain the unsplit recorded summary", () => {
	const original = makeReceipt([
		{ ...ordinary, statutoryBenefit: benefit("0.20", "preserve_original_vat") },
		{ ...ordinary, discountAmount: "112.00" },
	])
	const changes = [
		receipt => {
			receipt.calculationComplete = false
		},
		receipt => {
			receipt.statutoryDiscountBreakdown[0].sourceDiscountAmount = "199.99"
		},
		receipt => {
			delete receipt.statutoryDiscountBreakdown[0].discountBaseNetOfVat
		},
		receipt => {
			delete receipt.statutoryDiscountBreakdown[0].policyCode
		},
		receipt => {
			receipt.discountAmount += 1
		},
		receipt => {
			receipt.lineItems[1].amount -= 1
		},
		receipt => {
			receipt.discountBase += 1
		},
	]
	for (const change of changes) {
		const receipt = JSON.parse(JSON.stringify(original))
		change(receipt)
		const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
		assert.ok(!html.includes("REGULAR DISCOUNTS"))
		assert.ok(!html.includes("Less: Regular discount"))
	}
})

test("NAAC and Solo Parent programme names require their own saved rate, basis and VAT evidence", () => {
	for (const [code, category, rate, mode, label] of programmes) {
		const original = makeReceipt(
			[{ ...ordinary, statutoryBenefit: benefit(rate, mode) }],
			code,
			category
		)
		for (const change of [
			{ policyCode: undefined },
			{ policyVersion: undefined },
			{ policyVersion: "unknown" },
			{ beneficiaryType: "medal_of_valor_awardee" },
			{ discountRate: "0.05" },
			{ discountBasis: "retail_price" },
			{ vatTreatment: "discounted_vat" },
			{ outputVat: "1.00" },
		]) {
			const receipt = {
				...original,
				statutoryDiscountBreakdown: [{ ...original.statutoryDiscountBreakdown[0], ...change }],
			}
			const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
			assert.ok(!html.includes(`${label} discount (`), JSON.stringify(change))
			assert.ok(!html.includes(`${label.toUpperCase()} ${Number(rate) * 100}% SPECIAL DISCOUNT`))
		}
	}
})

for (const [code, category, minimum] of [
	["sc_pwd_20", "pwd", "0.20"],
	["solo_parent_child_goods_10", "solo_parent", "0.10"],
]) {
	test(`${category} higher-promotion proof prints its actual amount without inventing an actual rate or losing the exemption`, () => {
		const receipt = makeReceipt(
			[
				{ ...ordinary, discountAmount: "500.00", statutoryBenefit: benefit(minimum, "exempt") },
				{ ...ordinary, discountAmount: "112.00" },
			],
			code,
			category
		)
		const proof = receipt.statutoryDiscountBreakdown[0]
		assert.equal(proof.discountSource, "regular_promotion")
		assert.equal(proof.discountRate, null)
		assert.equal(proof.discountAmount, "446.43")
		assert.equal(proof.sourceDiscountAmount, "566.43")
		assert.equal(proof.vatExemptionAmount, "120.00")
		const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
		assert.match(html, /Regular promotional discount<\/th><td>446\.43<\/td>/)
		assert.ok(html.includes(`Statutory minimum: ${Number(minimum) * 100}% (reference)`))
		assert.match(html, /VAT exemption \(12%\)<\/th><td>120\.00<\/td>/)
		assert.match(html, /Regular discount \(10%, VAT-inclusive\)<\/th><td>112\.00<\/td>/)
		assert.match(
			html,
			/Less: Regular discount<br \/><small>\(net of VAT\)<\/small><\/th><td>546\.43<\/td>/
		)
		assert.ok(!html.includes("Less: Statutory discount"))
		assert.ok(!html.includes(`promotional discount (${Number(minimum) * 100}%)`))
		assert.ok(!html.includes("<td>566.43</td>"))
		assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,561\.57<\/td>/)
	})
}
