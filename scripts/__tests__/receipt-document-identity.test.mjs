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
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module, exports: module.exports }
)
const {
	buildReceiptDocumentMarkup,
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
	registeredSellerTin,
} = module.exports
const types = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
	"payment_receipt",
]
const receipt = {
	documentNo: "SI-123",
	companyId: "company-a",
	branchId: "branch-a",
	terminalId: "terminal-a",
	sellerTin: "123-456-789-00000",
	sellerAddress: "Saved business address",
	customerName: "Sample Customer",
	transactionDate: "2026-10-27",
	salesType: "cash",
	description: "Sample sale",
	quantity: 1,
	unitPrice: 112,
	grossAmount: 112,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 12,
	netAmount: 112,
}

for (const templateType of types.filter(type => type !== "payment_receipt")) {
	test(`${templateType} omits paper ATP only for an explicit new electronic invoice and retains its series and permits`, () => {
		const source = Object.freeze({
			...receipt,
			isElectronicInvoice: true,
			atpNo: "PAPER-ATP-ONLY",
			atpIssuedAt: "2024-02-23",
			atpValidUntil: "2028-02-23",
			approvedInclusiveSeries: "5000001 to 5000500",
			looseLeafPermitNo: "LL-PERMIT-RETAINED",
			eInvoicePermitNo: "E-PERMIT-RETAINED",
		})
		const template = Object.freeze({ ...DEFAULT_RECEIPT_TEMPLATE, templateType })
		const before = JSON.stringify({ source, template })
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(source, template)
			assert.doesNotMatch(html, /AUTHORITY TO PRINT|PAPER-ATP-ONLY|02\/23\/2024|02\/23\/2028/)
			assert.match(html, /APPROVED SERIES: 5000001 to 5000500/)
			assert.match(html, /LL-PERMIT-RETAINED/)
			assert.match(html, /E-PERMIT-RETAINED/)
		}
		assert.equal(JSON.stringify({ source, template }), before)
	})

	test(`${templateType} preserves the exact legacy ATP rendering when the electronic marker is absent or false`, () => {
		const source = {
			...receipt,
			atpNo: "LEGACY-PAPER-ATP",
			atpIssuedAt: "2024-02-23",
			approvedInclusiveSeries: "1 to 100",
		}
		const template = { ...DEFAULT_RECEIPT_TEMPLATE, templateType }
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const legacy = render(source, template)
			assert.match(legacy, /BIR AUTHORITY TO PRINT: LEGACY-PAPER-ATP/)
			assert.equal(render({ ...source, isElectronicInvoice: false }, template), legacy)
			assert.equal(render({ ...source, isElectronicInvoice: undefined }, template), legacy)
		}
	})
}

test("an electronic marker on a payment receipt never suppresses its legacy paper footer", () => {
	const source = {
		...receipt,
		atpNo: "PAYMENT-ATP",
		atpIssuedAt: "2024-02-23",
		approvedInclusiveSeries: "1 to 100",
	}
	const template = { ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
	assert.equal(
		buildReceiptDocumentMarkup({ ...source, isElectronicInvoice: true }, template),
		buildReceiptDocumentMarkup(source, template)
	)
	assert.equal(
		buildReceiptExportHtml({ ...source, isElectronicInvoice: true }, template),
		buildReceiptExportHtml(source, template)
	)
})

for (const [companyTin, suffix, expected] of [
	["123-456-789-00000", "09876", "123-456-789-09876"],
	["123456789000", "987", "123-456-789-00987"],
	["123-456-789", "9876", "123-456-789-09876"],
	["123409876", "09876", "123-409-876-09876"],
]) {
	test(`a new invoice uses the registered suffix ${suffix} exactly once for company TIN ${companyTin}`, () => {
		const source = { ...receipt, sellerTin: companyTin }
		const before = JSON.stringify(source)
		const tin = registeredSellerTin(companyTin, suffix)
		assert.equal(tin, expected)
		const html = buildReceiptDocumentMarkup(
			{ ...source, sellerTin: tin, sellerBranchCode: suffix.padStart(5, "0") },
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.ok(html.includes(expected))
		assert.ok(!html.includes(`${expected}-${suffix.padStart(5, "0")}`))
		assert.equal(JSON.stringify(source), before)
	})
}

test("new TIN qualification preserves unrecognized source text and rejects inferred suffixes", () => {
	assert.equal(registeredSellerTin(" LEGACY-REFERENCE ", "09876"), "LEGACY-REFERENCE")
	assert.equal(registeredSellerTin("123-456-789-00000", "BR001"), "123-456-789-00000")
})

for (const [totals, expected] of [
	[
		{ vatableSales: 1000, outputVat: 120, vatExemptSales: 500, vatZeroRatedSales: 200 },
		["1,000.00", "120.00", "500.00", "200.00"],
	],
	[
		{ vatableSales: 100, outputVat: 12, vatExemptSales: 50, vatZeroRatedSales: 0 },
		["100.00", "12.00", "50.00", "0.00"],
	],
	[
		{ vatableSales: 0, outputVat: 0, vatExemptSales: 50, vatZeroRatedSales: 200 },
		["0.00", "0.00", "50.00", "200.00"],
	],
]) {
	test(`mixed VAT preview and print keep all four tax rows, including ${expected.join(" / ")}`, () => {
		const mixed = { ...receipt, ...totals, sellerVatRegistrationType: "vat" }
		const before = JSON.stringify(mixed)
		for (const templateType of types.filter(type => type !== "payment_receipt")) {
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				const html = render(mixed, {
					...DEFAULT_RECEIPT_TEMPLATE,
					templateType,
					showVatBreakdown: false,
				})
				const breakdown = html.match(
					/<table class="qb-receipt-small-table qb-receipt-vat-breakdown">([\s\S]*?)<\/table>/
				)?.[1]
				assert.ok(breakdown, `${templateType} must not hide a mixed invoice's tax breakdown`)
				assert.deepEqual(
					[...breakdown.matchAll(/<tr><th>(.*?)<\/th><td>(.*?)<\/td><\/tr>/g)].map(match => [
						match[1],
						match[2],
					]),
					["VATable Sales", "VAT Amount", "VAT Exempt Sales", "Zero-Rated Sales"].map(
						(label, index) => [label, expected[index]]
					)
				)
			}
		}
		assert.equal(JSON.stringify(mixed), before)
	})
}

test("an incomplete mixed draft shows pending tax categories rather than fabricated zero values", () => {
	const pending = {
		...receipt,
		sellerVatRegistrationType: "vat",
		taxTreatment: "mixed",
		calculationComplete: false,
		vatableSales: 0,
		outputVat: 0,
		vatExemptSales: 0,
		vatZeroRatedSales: 0,
	}
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(pending, {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType: "vat_exempt_invoice",
			showVatBreakdown: false,
		})
		const breakdown = html.match(
			/<table class="qb-receipt-small-table qb-receipt-vat-breakdown">([\s\S]*?)<\/table>/
		)?.[1]
		assert.ok(breakdown)
		for (const label of ["VATable Sales", "VAT Amount", "VAT Exempt Sales", "Zero-Rated Sales"])
			assert.ok(breakdown.includes(`<th>${label}</th><td>Pending</td>`))
		assert.doesNotMatch(breakdown, /<td>0\.00<\/td>/)
		assert.match(html, /TOTAL AMOUNT DUE<\/th><td>Pending<\/td>/)
	}
})

for (const templateType of types) {
	test(`${templateType} retains separate brand and seller names without a subtitle or duplicated branch suffix`, () => {
		const template = {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType,
			brandName: "Business Brand & Store",
			brandSubtitle: "Hidden Legacy Subtitle",
			sellerRegisteredName: "Registered Taxpayer Name",
		}
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerRegisteredName: "Registered Taxpayer Name", sellerBranchCode: "00000" },
				template
			)
			assert.match(html, /<div class="qb-receipt-brand">Business Brand &amp; Store<\/div>/)
			assert.match(html, /<div class="qb-receipt-strong">Registered Taxpayer Name<\/div>/)
			assert.doesNotMatch(html, /Hidden Legacy Subtitle|<div class="qb-receipt-brand-subtitle">/)
			assert.match(html, /REG(?:ISTERED)? TIN 123-456-789-00000/)
			assert.doesNotMatch(html, / · BRANCH 00000/)
			assert.match(html, /Saved business address/)
		}
	})

	test(`${templateType} cannot reuse a hidden subtitle as a missing seller name`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerRegisteredName: "", sellerBranchCode: "00000" },
				{
					...DEFAULT_RECEIPT_TEMPLATE,
					templateType,
					brandName: "Business Brand Name",
					brandSubtitle: "Hidden Subtitle Cannot Become Seller",
					sellerRegisteredName: "",
				}
			)
			assert.doesNotMatch(
				html,
				/Hidden Subtitle Cannot Become Seller|<div class="qb-receipt-brand-subtitle">/
			)
			assert.match(html, /<div class="qb-receipt-brand">Business Brand Name<\/div>/)
			assert.match(html, /<div class="qb-receipt-strong">Business Brand Name<\/div>/)
			assert.match(html, /123-456-789-00000/)
			assert.doesNotMatch(html, / · BRANCH 00000/)
		}
	})
}

for (const templateType of types) {
	test(`${templateType} uses the explicit Non-VAT seller registration in document and export`, () => {
		const settings = {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType,
			sellerVatRegistrationType: "non_vat",
		}
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render({ ...receipt, outputVat: 0 }, settings)
			assert.match(html, /NON-VAT REG TIN 123-456-789-00000/)
			assert.doesNotMatch(html, /(?:^|[>\s])VAT REG TIN/)
			if (templateType === "payment_receipt") assert.match(html, /OFFICIAL RECEIPT/)
			else {
				assert.doesNotMatch(html, /class="qb-receipt-vat-title"/)
				assert.doesNotMatch(html, /VAT INVOICE - (?:ZERO-RATED|VAT EXEMPT) SALE/)
			}
		}
	})

	test(`${templateType} does not claim VAT registration when the company is explicitly unconfigured`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerVatRegistrationType: "unconfigured" },
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType, sellerVatRegistrationType: "vat" }
			)
			assert.match(html, />TIN 123-456-789-00000</)
			assert.doesNotMatch(html, /(?:NON-VAT|VAT) REGISTERED TIN/)
			const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)?.[1]
			assert.ok(header)
			assert.doesNotMatch(header, /VAT INVOICE|VAT Exempt Sales|Zero-Rated Sale/)
		}
	})
}

for (const templateType of types.filter(type => type !== "payment_receipt")) {
	for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
		test(`${templateType} keeps ${documentLabel} and seller registration inside the document without an outside heading`, () => {
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				const html = render(
					{ ...receipt, documentLabel, sellerVatRegistrationType: "non_vat" },
					{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
				)
				assert.match(
					html,
					/<article class="qb-receipt-document"[^>]*>\s*<section class="qb-receipt-form">/
				)
				assert.doesNotMatch(html, /class="qb-receipt-vat-title"|NON-VAT INVOICE/)
				assert.match(html, /NON-VAT REG TIN 123-456-789-00000/)
				assert.match(
					html,
					new RegExp(
						`<span class="qb-receipt-title-kind">${documentLabel === "Sales Invoice" ? "SALES" : "SERVICE"}</span><span class="qb-receipt-title-main">INVOICE</span>`
					)
				)
			}
		})
	}
}

for (const templateType of ["vat_invoice", "vat_exempt_invoice", "vat_zero_rated_invoice"]) {
	test(`${templateType} keeps VAT-registered seller identity when this sale has zero VAT`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, outputVat: 0, sellerVatRegistrationType: "vat" },
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType, sellerVatRegistrationType: "non_vat" }
			)
			assert.match(html, /VAT REG TIN 123-456-789-00000/)
			assert.doesNotMatch(html, /NON-VAT REG TIN/)
		}
	})
}

test("the issued receipt's registration overrides a stale saved template in both directions", () => {
	for (const [issued, configured, expected] of [
		["non_vat", "vat", "NON-VAT REG TIN"],
		["vat", "non_vat", "VAT REG TIN"],
	]) {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerVatRegistrationType: issued },
				{ ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: configured }
			)
			assert.ok(html.includes(`${expected} 123-456-789-00000`))
			if (issued === "vat") assert.doesNotMatch(html, /NON-VAT REG TIN/)
		}
	}
})

test("changing the seller's registration presentation never recalculates or mutates posted totals", () => {
	const posted = {
		...receipt,
		sellerVatRegistrationType: "non_vat",
		grossAmount: 222.34,
		discountAmount: 8.76,
		vatableSales: 198.76,
		outputVat: 9.99,
		netAmount: 198.76,
		additionalVat: 12.34,
		withholdingTax: 5.43,
		totalAmountDue: 162.11,
	}
	const settings = { ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: "vat" }
	const beforeReceipt = JSON.stringify(posted)
	const beforeSettings = JSON.stringify(settings)
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(posted, settings)
		assert.match(html, /NON-VAT REG TIN/)
		assert.match(html, /TOTAL AMOUNT DUE<\/th><td>162\.11<\/td>/)
		assert.match(html, /Add: VAT<\/th><td>9\.99<\/td>/)
		assert.equal(JSON.stringify(posted), beforeReceipt)
		assert.equal(JSON.stringify(settings), beforeSettings)
	}
})

test("legacy templates without registration metadata preserve their previous seller labeling", () => {
	for (const templateType of types) {
		const legacySettings = { ...DEFAULT_RECEIPT_TEMPLATE, templateType }
		delete legacySettings.sellerVatRegistrationType
		const html = buildReceiptDocumentMarkup(receipt, legacySettings)
		if (templateType === "payment_receipt") assert.match(html, /REG TIN 123-456-789-00000/)
		else if (["non_vat_invoice", "non_vat_mixed_invoice"].includes(templateType))
			assert.match(html, /NON-VAT REG TIN 123-456-789-00000/)
		else {
			assert.match(html, /VAT REG TIN 123-456-789-00000/)
			assert.doesNotMatch(html, /NON-VAT REG TIN/)
		}
	}
})

test("an unsaved company preview maps its tax registration independently of its template variant", () => {
	const source = readFileSync(resolve(root, "apps/web/core/lib/setup-progress.ts"), "utf8")
	const setupModule = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(source, {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{ module: setupModule, exports: setupModule.exports }
	)
	for (const [businessTaxRegime, expected] of [
		["VAT registered", "vat"],
		["Non-VAT", "non_vat"],
		["Unconfigured", "unconfigured"],
		["vat", "vat"],
		["non_vat", "non_vat"],
		["", "unconfigured"],
	]) {
		const draft = { tradeName: "Unsaved Business", businessTaxRegime }
		const before = JSON.stringify(draft)
		assert.equal(
			setupModule.exports.companyDraftTemplateDefaults(draft).sellerVatRegistrationType,
			expected
		)
		assert.equal(JSON.stringify(draft), before)
	}
})

for (const [taxTreatment, expected] of [
	["vatable", "VAT"],
	["non_vat", "NON-VAT"],
	["vat_exempt", "VAT Exempt Sales"],
	["zero_rated", "Zero-Rated Sale"],
	["out_of_scope", "OUT-OF-SCOPE SALE"],
	["mixed", "MIXED TAX TREATMENTS"],
]) {
	test(`selected ${taxTreatment} treatment appears in the seller header without an invoice-title subtitle`, () => {
		const selected = {
			...receipt,
			documentLabel: "Sales Invoice",
			taxTreatment,
			sellerVatRegistrationType: "vat",
			outputVat: taxTreatment === "vatable" ? 12 : 0,
		}
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(selected, { ...DEFAULT_RECEIPT_TEMPLATE, templateType: "vat_invoice" })
			const header = html.match(/<header class="qb-receipt-header">([\s\S]*?)<\/header>/)?.[1]
			assert.ok(header)
			const [seller, title] = header.split('<div class="qb-receipt-title-block">')
			if (taxTreatment === "non_vat")
				assert.match(seller, />NON-VAT REG TIN 123-456-789-00000<\/div>/)
			else assert.match(seller, /VAT REG TIN 123-456-789-00000/)
			if (taxTreatment === "vatable" || taxTreatment === "non_vat")
				assert.doesNotMatch(seller, /Tax treatment:/)
			else assert.ok(seller.includes(`Tax treatment: ${expected}`))
			assert.doesNotMatch(html, /class="qb-receipt-title-subtitle"/)
			assert.doesNotMatch(title, /Tax treatment:|VAT Exempt Sales|Zero-Rated Sale|NON-VAT/)
			if (taxTreatment !== "non_vat") assert.doesNotMatch(html, /NON-VAT REG TIN/)
			assert.match(html, /<span class="qb-receipt-title-kind">SALES<\/span>/)
			assert.doesNotMatch(html, /class="qb-receipt-vat-title"/)
		}
	})
}

for (const [totals, expected] of [
	[{ vatableSales: 100, vatExemptSales: 0, vatZeroRatedSales: 0, outputVat: 12 }, "VAT"],
	[
		{ vatableSales: 0, vatExemptSales: 100, vatZeroRatedSales: 0, outputVat: 0 },
		"VAT Exempt Sales",
	],
	[{ vatableSales: 0, vatExemptSales: 0, vatZeroRatedSales: 100, outputVat: 0 }, "Zero-Rated Sale"],
	[
		{ vatableSales: 50, vatExemptSales: 50, vatZeroRatedSales: 0, outputVat: 6 },
		"MIXED TAX TREATMENTS",
	],
]) {
	test(`saved invoice totals show ${expected} without an explicit selected treatment`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, ...totals, sellerVatRegistrationType: "vat" },
				DEFAULT_RECEIPT_TEMPLATE
			)
			const sellerHeader = html
				.match(/<header class="qb-receipt-header">([\s\S]*?)<\/header>/)?.[1]
				.split('<div class="qb-receipt-title-block">')[0]
			assert.ok(sellerHeader)
			assert.match(sellerHeader, /VAT REG TIN 123-456-789-00000/)
			if (expected === "VAT") assert.doesNotMatch(sellerHeader, /Tax treatment:/)
			else assert.ok(sellerHeader.includes(`Tax treatment: ${expected}`))
			assert.doesNotMatch(html, /class="qb-receipt-title-subtitle"/)
			assert.doesNotMatch(html, /NON-VAT REG TIN/)
		}
	})
}

for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
	for (const [taxTreatment, label, oppositeLabel] of [
		["vat_exempt", "VAT Exempt Sales", "Zero-Rated Sale"],
		["zero_rated", "Zero-Rated Sale", "VAT Exempt Sales"],
	]) {
		test(`${documentLabel} prints the separate ${label} legend from saved facts across stale layouts`, () => {
			const selected = {
				...receipt,
				documentLabel,
				taxTreatment,
				sellerVatRegistrationType: "vat",
				vatableSales: 0,
				vatExemptSales: taxTreatment === "vat_exempt" ? 100 : 0,
				vatZeroRatedSales: taxTreatment === "zero_rated" ? 100 : 0,
				outputVat: 0,
				grossAmount: 100,
				netAmount: 100,
				additionalVat: 0,
				totalAmountDue: 100,
			}
			const before = JSON.stringify(selected)
			for (const templateType of types.filter(type => type !== "payment_receipt")) {
				for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
					const html = render(selected, {
						...DEFAULT_RECEIPT_TEMPLATE,
						templateType,
						sellerVatRegistrationType: "non_vat",
						showVatBreakdown: false,
					})
					const header = html.match(/<header class="qb-receipt-header">([\s\S]*?)<\/header>/)?.[1]
					assert.ok(header?.includes(`Tax treatment: ${label}`))
					assert.ok(!header.includes(`Tax treatment: ${oppositeLabel}`))
					assert.match(header, /VAT REG TIN/)
					assert.doesNotMatch(header, /NON-VAT REG TIN/)
					assert.doesNotMatch(html, /<th>(?:Total Zero-rated Sales|Total VAT-Exempt Sales)<\/th>/)
					assert.match(html, /TOTAL AMOUNT DUE<\/th><td>100\.00<\/td>/)
					if (taxTreatment === "vat_exempt" && templateType !== "vat_invoice")
						assert.ok(html.includes("<th>VAT Exempt Sales</th><td>100.00</td>"))
				}
			}
			assert.equal(JSON.stringify(selected), before)
		})
	}
}

test("a zero-valued VATable invoice cannot inherit an exempt or zero-rated label from its layout", () => {
	for (const templateType of ["vat_exempt_invoice", "vat_zero_rated_invoice"]) {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{
					...receipt,
					sellerVatRegistrationType: "vat",
					taxTreatment: "vatable",
					vatableSales: 0,
					vatExemptSales: 0,
					vatZeroRatedSales: 0,
					outputVat: 0,
					grossAmount: 0,
					netAmount: 0,
				},
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
			)
			assert.match(html, /<th>Total Sales<\/th><td>0\.00<\/td>/)
			assert.doesNotMatch(
				html,
				/VAT Exempt Sales|Zero-Rated Sale|Total Zero-rated Sales|Total VAT-Exempt Sales/
			)
		}
	}
})

test("NON-VAT sellers cannot acquire a separate VAT component label from a stale layout", () => {
	for (const templateType of ["vat_exempt_invoice", "vat_zero_rated_invoice"]) {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{
					...receipt,
					sellerVatRegistrationType: "non_vat",
					taxTreatment: "vat_exempt",
					vatableSales: 0,
					vatExemptSales: 100,
					vatZeroRatedSales: 0,
					outputVat: 0,
					grossAmount: 100,
					netAmount: 100,
				},
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
			)
			assert.match(html, /NON-VAT REG TIN/)
			assert.match(html, /<th>Total Sales<\/th><td>100\.00<\/td>/)
			assert.doesNotMatch(
				html,
				/VAT Exempt Sales|Zero-Rated Sale|Total Zero-rated Sales|Total VAT-Exempt Sales/
			)
		}
	}
})

test("a Non-VAT seller's existing invoice remains visibly Non-VAT without changing its source totals", () => {
	const posted = { ...receipt, sellerVatRegistrationType: "non_vat", outputVat: 0 }
	const before = JSON.stringify(posted)
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(posted, DEFAULT_RECEIPT_TEMPLATE)
		assert.match(html, /NON-VAT REG TIN 123-456-789-00000/)
		assert.doesNotMatch(html, /class="qb-receipt-title-subtitle"|Tax treatment:/)
		assert.equal(JSON.stringify(posted), before)
	}
})

for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
	for (const [taxTreatment, sellerVatRegistrationType, expected] of [
		["non_vat", "vat", "NON-VAT"],
		["vatable", "non_vat", "VAT"],
	]) {
		test(`${documentLabel} uses the selected ${expected} prefix on the TIN line without mutating registration`, () => {
			const selected = { ...receipt, documentLabel, taxTreatment, sellerVatRegistrationType }
			const settings = { ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType }
			const beforeReceipt = JSON.stringify(selected)
			const beforeSettings = JSON.stringify(settings)
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				const html = render(selected, settings)
				assert.ok(
					html.includes(`<div class="qb-receipt-muted">${expected} REG TIN 123-456-789-00000</div>`)
				)
				assert.doesNotMatch(html, /Tax treatment:|class="qb-receipt-title-subtitle"/)
				assert.match(
					html,
					new RegExp(
						`<span class="qb-receipt-title-kind">${documentLabel === "Sales Invoice" ? "SALES" : "SERVICE"}</span><span class="qb-receipt-title-main">INVOICE</span>`
					)
				)
			}
			assert.equal(JSON.stringify(selected), beforeReceipt)
			assert.equal(JSON.stringify(settings), beforeSettings)
		})
	}
}

for (const [taxTreatment, sellerVatRegistrationType, expected] of [
	["non_vat", "vat", "VAT"],
	["vatable", "non_vat", "NON-VAT"],
]) {
	test(`payment receipts retain saved ${expected} registration regardless of invoice tax selection`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, taxTreatment, sellerVatRegistrationType },
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
			)
			assert.ok(
				html.includes(`<div class="qb-receipt-muted">${expected} REG TIN 123-456-789-00000</div>`)
			)
			assert.doesNotMatch(html, /Tax treatment:/)
		}
	})
}

for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
	test(`${documentLabel} prints separate loose-leaf and ATP references with their own issue dates`, () => {
		const values = {
			...receipt,
			documentLabel,
			looseLeafPermitNo: "LL-PERMIT-123",
			looseLeafPermitIssuedAt: "2024-02-06",
			atpNo: "ATP-456",
			atpIssuedAt: "2024-02-23",
			approvedInclusiveSeries: "5000001 to 5000500",
			ptuNo: "LEGACY-POS-PERMIT",
			dateIssued: "2020-01-01",
			min: "LEGACY-MIN",
			serialNo: "LEGACY-SERIAL",
			posSupplierName: "LEGACY-SUPPLIER",
		}
		const before = JSON.stringify(values)
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(values, DEFAULT_RECEIPT_TEMPLATE)
			const footer = html.match(
				/<section class="qb-receipt-compliance qb-receipt-invoice-compliance qb-receipt-loose-leaf-compliance">([\s\S]*?)<\/section>/
			)?.[1]
			assert.ok(footer)
			const columns = [...footer.matchAll(/<div>([\s\S]*?)<\/div>/g)].map(match => match[1])
			assert.equal(columns.length, 2)
			assert.equal(
				columns[0],
				"PERMIT TO USE LOOSE LEAF NO.: LL-PERMIT-123<br />DATE ISSUED: 02/06/2024"
			)
			assert.equal(
				columns[1],
				"BIR AUTHORITY TO PRINT: ATP-456<br />DATE ISSUED: 02/23/2024<br />APPROVED SERIES: 5000001 to 5000500"
			)
			assert.doesNotMatch(footer, /MIN:|POS SERIAL|TERMINAL:|BIR FINAL|ACCREDITED POS|LEGACY/)
		}
		assert.equal(JSON.stringify(values), before)
	})
}

test("invoice footer leaves missing loose-leaf and ATP dates blank instead of borrowing POS dates", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			ptuNo: "LEGACY-PTU",
			dateIssued: "2020-01-01",
			posSupplierAccreditationIssuedAt: "2021-02-03",
			atpNo: "ATP-ONLY",
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	const footer = html.match(
		/<section class="qb-receipt-compliance qb-receipt-invoice-compliance qb-receipt-loose-leaf-compliance">([\s\S]*?)<\/section>/
	)?.[1]
	assert.ok(footer)
	assert.match(footer, /PERMIT TO USE LOOSE LEAF NO\.: <br \/>DATE ISSUED: <\/div>/)
	assert.match(
		footer,
		/BIR AUTHORITY TO PRINT: ATP-ONLY<br \/>DATE ISSUED: <br \/>APPROVED SERIES: <\/div>/
	)
	assert.doesNotMatch(footer, /LEGACY|2020|2021|01\/01|02\/03/)
})

test("invoice permit and ATP values are escaped before document and export rendering", () => {
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(
			{ ...receipt, looseLeafPermitNo: "<script>permit</script>", atpNo: 'ATP & "print"' },
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.ok(html.includes("&lt;script&gt;permit&lt;/script&gt;"))
		assert.ok(html.includes("ATP &amp; &quot;print&quot;"))
		assert.doesNotMatch(html, /<script>permit<\/script>/)
	}
})

test("invoice product rows show entered lines only, without blank or placeholder products", () => {
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(
			{
				...receipt,
				description: "Product / Service",
				quantity: 1,
				unitPrice: 0,
				netAmount: 0,
				lineItems: [
					{ description: "", unit: "unit", quantity: 1, unitPrice: 0, amount: 0 },
					{
						description: "Entered service",
						unit: "hour",
						quantity: 2,
						unitPrice: 112,
						amount: 224,
					},
					{ description: "   ", quantity: 1, unitPrice: 0, amount: 0 },
				],
			},
			DEFAULT_RECEIPT_TEMPLATE
		)
		const lines = html.match(/<table class="qb-receipt-lines">[\s\S]*?<\/tbody>/)?.[0] ?? ""
		assert.match(lines, /Entered service/)
		assert.match(lines, />hour</)
		assert.equal((lines.match(/<tr>/g) ?? []).length, 2)
		assert.doesNotMatch(lines, /Product \/ Service|No items entered|<td>&nbsp;<\/td>|>unit</)
	}
})

test("an invoice with no entered lines states that instead of inventing a product", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, description: "Product / Service", quantity: 1, unitPrice: 0, lineItems: [] },
		DEFAULT_RECEIPT_TEMPLATE
	)
	const lines = html.match(/<table class="qb-receipt-lines">[\s\S]*?<\/tbody>/)?.[0] ?? ""
	assert.match(lines, /No items entered/)
	assert.doesNotMatch(lines, /Product \/ Service|Sample sale|<td>&nbsp;<\/td>/)
})

test("Commercial Invoice prints COMMERCIAL above the larger INVOICE word", () => {
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(
			{ ...receipt, documentLabel: "Commercial Invoice", sellerVatRegistrationType: "vat" },
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.match(
			html,
			/<span class="qb-receipt-title-kind">COMMERCIAL<\/span><span class="qb-receipt-title-main">INVOICE<\/span>/
		)
	}
})

test("annex invoice faces print the branch code, enlarged INVOICE, and standing discount and beneficiary lines", () => {
	const face = {
		...receipt,
		sellerTin: "123-456-789",
		sellerBranchCode: "00012",
		sellerVatRegistrationType: "vat",
		documentLabel: "Invoice",
		outputVat: 0,
		vatableSales: 0,
		vatExemptSales: 112,
		netAmount: 112,
	}
	const html = buildReceiptDocumentMarkup(face, {
		...DEFAULT_RECEIPT_TEMPLATE,
		templateType: "vat_invoice",
	})
	assert.match(html, /VAT REG TIN 123-456-789-00012/)
	assert.match(html, /<span class="qb-receipt-title-main">INVOICE<\/span>/)
	assert.match(html, /Less: Discount<br \/><small>\[SC\/PWD\/NAAC\/MOV\/SP\]<\/small>/)
	assert.match(html, /SC\/PWD\/NAAC\/MOV\/<br \/>Solo Parent ID No\.:/)
	assert.match(html, /SC\/PWD\/NAAC\/MOV\/<br \/>Solo Parent Signature:/)
	assert.doesNotMatch(html, /THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX/)
})

test("vat exempt and zero-rated invoices use their annex subtitles and omit a zero VAT line", () => {
	const face = {
		...receipt,
		sellerVatRegistrationType: "vat",
		outputVat: 0,
		vatableSales: 0,
		vatExemptSales: 112,
		netAmount: 112,
	}
	const exempt = buildReceiptDocumentMarkup(face, {
		...DEFAULT_RECEIPT_TEMPLATE,
		templateType: "vat_exempt_invoice",
	})
	assert.match(exempt, /qb-receipt-title-subtitle">VAT-EXEMPT SALE/)
	assert.match(exempt, /THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX/)
	assert.doesNotMatch(exempt, /<th>Add: VAT<\/th>/)
	const zeroRated = buildReceiptDocumentMarkup(
		{ ...face, vatExemptSales: 0, vatZeroRatedSales: 112 },
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "vat_zero_rated_invoice" }
	)
	assert.match(zeroRated, /qb-receipt-title-subtitle">ZERO-RATED SALE/)
	assert.doesNotMatch(zeroRated, /THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX/)
	assert.doesNotMatch(zeroRated, /<th>Add: VAT<\/th>/)
})

test("a non-VAT invoice prints the input-tax legend in bold on the face", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, sellerVatRegistrationType: "non_vat", outputVat: 0 },
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "non_vat_invoice" }
	)
	assert.match(html, /NON-VAT REG TIN/)
	assert.match(
		html,
		/<div class="qb-receipt-input-tax-notice"><strong>THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX<\/strong><\/div>/
	)
	assert.ok(html.indexOf("qb-receipt-form") < html.indexOf("qb-receipt-input-tax-notice"))
})

test("a mixed non-VAT invoice always shows percentage-tax and exempt rows", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, sellerVatRegistrationType: "non_vat", outputVat: 0, vatableSales: 0 },
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "non_vat_mixed_invoice" }
	)
	assert.match(html, /qb-receipt-title-subtitle">MIXED SALES TRANSACTION/)
	assert.match(html, /Sales Subject to<br \/>Percentage Tax \(SSPT\)<\/th><td>0\.00<\/td>/)
	assert.match(html, /Exempt Sales<\/th><td>0\.00<\/td>/)
})

test("a payment receipt uses the customer account and the loose-leaf footer until CAS or POS is configured", () => {
	const looseLeaf = buildReceiptDocumentMarkup(
		{
			...receipt,
			customerAccountNo: "CUST-42",
			terminalCode: "POS-1",
			min: "",
			looseLeafPermitNo: "LL-77",
			atpNo: "ATP-77",
			approvedInclusiveSeries: "6000001-6000500",
		},
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
	)
	assert.match(looseLeaf, /Account No\.:<\/span><strong>CUST-42<\/strong>/)
	assert.doesNotMatch(looseLeaf, /POS-1/)
	assert.match(looseLeaf, /PERMIT TO USE LOOSE LEAF NO\.: LL-77/)
	assert.match(looseLeaf, /BIR AUTHORITY TO PRINT: ATP-77/)
	assert.match(looseLeaf, /APPROVED SERIES: 6000001-6000500/)
	assert.doesNotMatch(looseLeaf, /BIR FINAL PERMIT TO USE/)
	const cas = buildReceiptDocumentMarkup(
		{ ...receipt, customerAccountNo: "CUST-42", min: "MIN-1", ptuNo: "PTU-1" },
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
	)
	assert.match(cas, /Account No\.:<\/span><strong>CUST-42<\/strong>/)
	assert.match(cas, /BIR FINAL PERMIT TO USE NO\.: PTU-1/)
	assert.match(cas, /MIN: MIN-1/)
})

for (const templateType of types) {
	test(`${templateType} omits the logo mark until a company logo is uploaded`, () => {
		const titles =
			templateType === "payment_receipt"
				? ["Official Receipt", "Acknowledgement Receipt", "Collection Receipt"]
				: ["Sales Invoice"]
		for (const documentLabel of titles) {
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				const html = render(
					{ ...receipt, documentLabel },
					{ ...DEFAULT_RECEIPT_TEMPLATE, templateType, logoUrl: "", documentTitle: documentLabel }
				)
				assert.doesNotMatch(html, /<div class="qb-receipt-logo"|<img\b|<svg\b/)
			}
		}
		if (templateType === "payment_receipt") {
			const refund = buildReceiptExportHtml(
				{
					...receipt,
					documentLabel: "Refund Receipt",
					paymentDetails: {
						kind: "refund",
						invoiceReference: "SI-123",
						method: "cash",
						reference: "",
						amountApplied: 112,
						amountTendered: 112,
						change: 0,
						balanceBefore: 112,
						balanceAfter: 0,
					},
				},
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType, logoUrl: "" }
			)
			assert.match(refund, /REFUND RECEIPT/)
			assert.doesNotMatch(refund, /<div class="qb-receipt-logo"|<img\b|<svg\b/)
		}
		const uploaded = buildReceiptDocumentMarkup(
			{ ...receipt, documentLabel: titles[0] },
			{
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType,
				logoUrl: "/company-logo.png",
				logoAlt: "Uploaded company logo",
				documentTitle: titles[0],
			}
		)
		assert.match(
			uploaded,
			/<img class="qb-receipt-logo-image" src="\/company-logo\.png" alt="Uploaded company logo" \/>/
		)
		assert.doesNotMatch(uploaded, /class="qb-receipt-logo"/)
	})
}

test("a layout sample without an invoice line list still shows its single description", () => {
	const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
	const lines = html.match(/<table class="qb-receipt-lines">[\s\S]*?<\/tbody>/)?.[0] ?? ""
	assert.match(lines, /Sample sale/)
	assert.doesNotMatch(lines, /<td>&nbsp;<\/td>/)
	assert.equal((lines.match(/<tr>/g) ?? []).length, 2)
})
