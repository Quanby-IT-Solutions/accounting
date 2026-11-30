import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "packages/contracts/src/receipt-template.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{ module, exports: module.exports }
)
const { buildReceiptDocumentMarkup, buildReceiptExportHtml, DEFAULT_RECEIPT_TEMPLATE } =
	module.exports
const proof = {
	lineNo: 1,
	description: "Synthetic eligible necessities",
	discountRate: "0.05",
	discountBase: "1120.00",
	discountAmount: "56.00",
	vatExemptionRate: null,
	vatExemptionAmount: "0.00",
	policyCode: "bnpc_general_5",
	policyVersion: "2026-11-28",
	beneficiaryType: "senior_citizen",
	discountBasis: "retail_price",
	vatTreatment: "discounted_vat",
	eligibleGrossAmount: "1120.00",
	capEligibleAmount: "1120.00",
}
const receipt = {
	documentNo: "SYNTHETIC-005",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "vat",
	taxTreatment: "vatable",
	beneficiaryIdType: "senior_citizen",
	beneficiaryIdNo: "SYNTHETIC-ID",
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Synthetic eligible necessities",
	quantity: 1,
	unitPrice: 1120,
	grossAmount: 1120,
	discountAmount: 56,
	vatableSales: 950,
	vatExemptSales: 0,
	vatZeroRatedSales: 0,
	outputVat: 114,
	netAmount: 1064,
	calculationComplete: true,
	totalSalesVatInclusive: 1120,
	lessVat: 120,
	amountNetOfVat: 1000,
	discountBase: 50,
	statutoryDiscountAmount: 56,
	totalAmountDue: 1064,
	statutoryDiscountBreakdown: [proof],
}

for (const policyCode of ["bnpc_general_5", "bnpc_lpg_5", "bnpc_kerosene_5"]) {
	test(`${policyCode} distinguishes the actual retail discount from statutory weekly limits`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const invoice = { ...receipt, statutoryDiscountBreakdown: [{ ...proof, policyCode }] }
			const saved = JSON.stringify(invoice)
			for (const templateType of [
				"vat_invoice",
				"non_vat_invoice",
				"vat_exempt_invoice",
				"vat_zero_rated_invoice",
				"non_vat_mixed_invoice",
			]) {
				const html = render(invoice, {
					...DEFAULT_RECEIPT_TEMPLATE,
					templateType,
					showVatBreakdown: false,
				})
				assert.ok(html.includes("<strong>BNPC 5% SPECIAL DISCOUNT</strong>"))
				assert.match(html, /Eligible retail purchases<\/th><td>1,120\.00<\/td>/)
				assert.match(html, /BNPC discount \(5%\)<\/th><td>56\.00<\/td>/)
				assert.ok(html.includes("Eligible purchases: PHP2,500.00; discount: PHP125.00 maximum."))
				assert.ok(html.includes("Sunday–Saturday; no carryover."))
				assert.ok(!html.includes("remaining allowance"))
				assert.match(html, /VAT exemption \(not applicable\)<\/th><td>0\.00<\/td>/)
				assert.match(
					html,
					/Less: Discount<br \/><small>\[SC\/PWD\/NAAC\/MOV\/SP\]<\/small><\/th><td>50\.00<\/td>/
				)
				assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,064\.00<\/td>/)
			}
			assert.equal(JSON.stringify(invoice), saved)
		}
	})
}

test("mixed SC/PWD20 and BNPC5 proof retains a general heading and identifies only the BNPC row", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			lineItems: [
				{ description: "Actual BNPC line", quantity: 1, unitPrice: 1120, amount: 1064 },
				{ description: "Actual SC/PWD line", quantity: 1, unitPrice: 1120, amount: 800 },
			],
			statutoryDiscountBreakdown: [
				proof,
				{
					lineNo: 2,
					description: "Synthetic covered personal item",
					discountRate: "0.20",
					discountBase: "1000.00",
					discountAmount: "200.00",
					vatExemptionRate: "0.12",
					vatExemptionAmount: "120.00",
					policyCode: "sc_pwd_20",
					policyVersion: "2026-11-28",
					beneficiaryType: "senior_citizen",
					discountBasis: "net_of_vat",
					vatTreatment: "exempt",
				},
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(html.includes("<strong>DISCOUNT AND VAT EXEMPTION BREAKDOWN</strong>"))
	assert.ok(!html.includes("<strong>BNPC 5% SPECIAL DISCOUNT</strong>"))
	assert.match(html, /BNPC discount \(5%\)<\/th><td>56\.00<\/td>/)
	assert.match(html, /Discount \(20%\)<\/th><td>200\.00<\/td>/)
	assert.equal(html.match(/Statutory weekly limits/g)?.length, 1)
	assert.ok(html.includes("Actual BNPC line"))
	assert.ok(html.includes("Actual SC/PWD line"))
	assert.ok(!html.includes('<tr aria-hidden="true">'))
	assert.ok(html.includes("qb-receipt-compact-benefits"))
})

test("a full weekly purchase budget remains separate from the actual maximum discount", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			statutoryDiscountBreakdown: [
				{
					...proof,
					discountBase: "2500.00",
					eligibleGrossAmount: "2500.00",
					capEligibleAmount: "2500.00",
					discountAmount: "125.00",
				},
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Eligible retail purchases<\/th><td>2,500\.00<\/td>/)
	assert.match(html, /BNPC discount \(5%\)<\/th><td>125\.00<\/td>/)
	assert.ok(html.includes("Statutory weekly limits"))
})

test("a partially available weekly allowance prints only the saved base actually discounted", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			statutoryDiscountBreakdown: [
				{
					...proof,
					discountBase: "100.00",
					eligibleGrossAmount: "100.00",
					capEligibleAmount: "100.00",
					discountAmount: "5.00",
				},
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Eligible retail purchases<\/th><td>100\.00<\/td>/)
	assert.match(html, /BNPC discount \(5%\)<\/th><td>5\.00<\/td>/)
	assert.ok(html.includes("Eligible purchases: PHP2,500.00; discount: PHP125.00 maximum."))
})

test("pending BNPC amounts remain pending while programme limits remain a statutory reference", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, calculationComplete: false },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Eligible retail purchases<\/th><td>Pending<\/td>/)
	assert.match(html, /BNPC discount \(5%\)<\/th><td>Pending<\/td>/)
	assert.ok(html.includes("PHP2,500.00"))
})

test("legacy, contradictory and unknown-version proof never acquires a BNPC programme claim from its rate", () => {
	for (const change of [
		{ policyCode: undefined },
		{ policyVersion: undefined },
		{ policyVersion: "future-policy" },
		{ beneficiaryType: "solo_parent" },
		{ discountBasis: "net_of_vat" },
		{ vatTreatment: "exempt" },
		{ vatExemptionAmount: "120.00" },
		{ discountRate: "0.10" },
		{ capEligibleAmount: undefined },
		{ capEligibleAmount: "2500.01" },
		{ eligibleGrossAmount: "1200.00" },
		{ discountAmount: "125.01" },
	]) {
		const html = buildReceiptDocumentMarkup(
			{ ...receipt, statutoryDiscountBreakdown: [{ ...proof, ...change }] },
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.ok(!html.includes("BNPC"), JSON.stringify(change))
		assert.ok(!html.includes("Statutory weekly limits"), JSON.stringify(change))
	}
	const legacy = buildReceiptDocumentMarkup(
		{ ...receipt, statutoryDiscountBreakdown: null },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(!legacy.includes("BNPC"))
})
