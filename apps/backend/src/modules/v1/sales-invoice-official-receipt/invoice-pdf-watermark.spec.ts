import { Logger, ServiceUnavailableException } from "@nestjs/common"
import { readFile } from "node:fs/promises"
import { chromium } from "playwright"

import { calculateInvoiceAmounts } from "@repo/contracts/invoice-calculation"
import { DEFAULT_RECEIPT_TEMPLATE, type ReceiptPreviewData } from "@repo/contracts/receipt-template"

import { buildDocumentSnapshot } from "@/modules/document-archive/archive-snapshot"

import { INVOICE_PDF_TIMEOUT_MESSAGE, INVOICE_PDF_TIMEOUT_MS } from "./invoice-pdf-job"
import { buildInvoicePdfHtml, qlegalReceiptPreview, renderInvoicePdf } from "./qlegal-invoice-pdf"

const mockGetFile = jest.fn()
jest.mock("node:fs/promises", () => ({ readFile: jest.fn(async () => Buffer.from("test-asset")) }))
jest.mock("playwright", () => ({ chromium: { launch: jest.fn() } }))
jest.mock("@/modules/s3/s3.service", () => ({
	S3Service: class {
		getFile(...args: unknown[]) {
			return mockGetFile(...args)
		}
	},
}))

const receipt: ReceiptPreviewData = {
	companyId: "company-a",
	documentNo: "000003",
	documentLabel: "Service Invoice",
	branchId: "",
	terminalId: "",
	customerName: "Customer",
	transactionDate: "2026-10-27",
	salesType: "credit",
	description: "Consultation",
	quantity: 1,
	unitPrice: 100,
	grossAmount: 100,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 0,
	netAmount: 100,
}

/** The buyer's statutory ID label and number printed beside the signature box. */
function printedBeneficiaryId(html: string) {
	const match = html.match(
		/<div class="qb-receipt-beneficiary-id-label">([\s\S]*?)<\/div>\s*<div class="qb-receipt-signature-boxes"><span>([\s\S]*?)<\/span><\/div>/
	)
	return { label: match?.[1], idNo: match?.[2] }
}

const inputTaxNotice = "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"

it.each([
	[
		"naac_20",
		"national_athlete_coach",
		"0.20",
		"preserve_original_vat",
		"net_of_vat",
		920,
		120,
		200,
	],
	["bnpc_general_5", "senior_citizen", "0.05", "discounted_vat", "retail_price", 1064, 114, 56],
	["sc_pwd_20", "pwd", "0.20", "exempt", "net_of_vat", 800, 0, 200],
	["solo_parent_child_goods_10", "solo_parent", "0.10", "exempt", "net_of_vat", 900, 0, 100],
	["mov_20", "medal_of_valor_awardee", "0.20", "discounted_vat", "retail_price", 896, 96, 224],
] as const)(
	"prints the saved %s rate, basis and VAT mode in archived PDF markup",
	async (code, type, rate, vatTreatment, discountBasis, total, vat, discount) => {
		const original = {
			quantity: "1",
			unitPrice: "1120.00",
			discountAmount: "0.00",
			taxType: "vatable" as const,
			taxRate: "0.12",
			vatInclusive: true,
		}
		const result = calculateInvoiceAmounts({
			lines: [
				{
					...original,
					statutoryBenefit: { rate, vatTreatment, discountBasis, eligibleGrossAmount: "1120.00" },
				},
			],
		})
		const line = result.lines[0]!
		const source = {
			invoice: {
				company_id: "company-a",
				invoice_no: "000030",
				status: "posted",
				seller_vat_registration_type: "vat",
				beneficiary_id_type: type,
				beneficiary_id_no: "SAVED-POLICY-ID-00001",
				gross_amount: result.grossAmount,
				discount_amount: result.lineDiscount,
				sc_pwd_discount: result.scPwdDiscount,
				net_amount: result.netAmount,
				vatable_amount: result.vatableSales,
				output_vat_amount: result.vatAmount,
				vat_exempt_amount: result.vatExemptSales,
				zero_rated_amount: result.vatZeroRatedSales,
				statutory_discount_breakdown: [
					{
						lineNo: 1,
						description: "Saved classified item",
						...line.benefit!,
						policyCode: code,
						policyVersion: "2026-11-28",
						beneficiaryType: type,
						categoryCodes: [code],
						...(code === "bnpc_general_5" ? { capEligibleAmount: "1120.00" } : {}),
					},
				],
			},
			company: { legal_name: "Synthetic Policy Seller", business_tax_regime: "vat" },
			lines: [
				{
					description: "Saved classified item",
					quantity: line.quantity,
					unit_price: line.unitPrice,
					discount_amount: line.discountAmount,
					net_amount: line.netAmount,
					output_vat_amount: line.vatAmount,
					tax_type: line.taxType,
					vat_inclusive: line.vatInclusive,
				},
			],
			template: { template_type: "vat_invoice", show_vat_breakdown: true },
		}
		const saved = JSON.stringify(buildDocumentSnapshot(source, "invoice"))
		source.company.business_tax_regime = "non_vat"
		source.invoice.statutory_discount_breakdown[0]!.discountRate = "0.99"
		const snapshot = JSON.parse(saved)
		const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
		expect(snapshot.receipt).toMatchObject({
			calculationComplete: true,
			totalSalesVatInclusive: 1120,
			lessVat: 120,
			amountNetOfVat: 1000,
			netAmount: total,
			outputVat: vat,
		})
		expect(html).toContain(
			`<th>${code === "bnpc_general_5" ? "BNPC discount" : code === "naac_20" ? "NAAC discount" : code === "solo_parent_child_goods_10" ? "Solo Parent discount" : "Discount"} (${Number(rate) * 100}%)</th><td>${discount.toFixed(2)}</td>`
		)
		expect(html).toContain(
			`<th>${code === "bnpc_general_5" ? "Eligible retail purchases" : `Discount base (${discountBasis === "retail_price" ? "retail price" : "net of VAT"})`}</th><td>${discountBasis === "retail_price" ? "1,120.00" : "1,000.00"}</td>`
		)
		if (code === "bnpc_general_5") {
			expect(html).toContain("<strong>BNPC 5% SPECIAL DISCOUNT</strong>")
			expect(html).toContain("Eligible purchases: PHP2,500.00; discount: PHP125.00 maximum.")
			expect(html).toContain("Sunday–Saturday; no carryover.")
			expect(html).toContain(
				"Less: Discount<br /><small>[SC/PWD/NAAC/MOV/SP]</small></th><td>50.00</td>"
			)
		}
		if (code === "naac_20") expect(html).toContain("<strong>NAAC 20% SPECIAL DISCOUNT</strong>")
		if (code === "solo_parent_child_goods_10")
			expect(html).toContain("<strong>SOLO PARENT 10% SPECIAL DISCOUNT</strong>")
		expect(html).toContain(
			`TOTAL AMOUNT DUE</th><td>${total.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>`
		)
		if (vatTreatment !== "exempt") {
			expect(html).toContain("VAT exemption (not applicable)")
			expect(html).not.toContain("VAT exemption (12%)")
		}
		expect(JSON.stringify(snapshot)).toBe(saved)
	}
)

function statutoryArchiveSource() {
	return {
		invoice: {
			company_id: "company-a",
			invoice_no: "000020",
			status: "posted",
			seller_vat_registration_type: "vat",
			gross_amount: "1120.00",
			discount_amount: "320.00",
			sc_pwd_discount: "200.00",
			net_amount: "800.00",
			balance_due: "800.00",
			vatable_amount: "0.00",
			output_vat_amount: "0.00",
			vat_exempt_amount: "800.00",
			zero_rated_amount: "0.00",
			osca_pwd_id_no: "SAVED-PWD-00001",
			statutory_discount_breakdown: [
				{
					lineNo: 1,
					description: "Saved eligible item",
					discountRate: "0.20",
					discountBase: "1000.00",
					discountAmount: "200.00",
					vatExemptionRate: "0.12",
					vatExemptionAmount: "120.00",
				},
			],
		},
		company: { legal_name: "Synthetic Statutory Seller", business_tax_regime: "vat" },
		lines: [
			{
				description: "Saved eligible item",
				quantity: "1",
				unit_price: "1120.00",
				discount_amount: "320.00",
				net_amount: "800.00",
				output_vat_amount: "0.00",
				tax_type: "vat_exempt",
				vat_inclusive: true,
			},
		],
		template: { template_type: "vat_invoice", show_vat_breakdown: true },
	}
}

it("prints saved 20% discount and verified 12% VAT exemption amounts after an archive round trip", async () => {
	const source = statutoryArchiveSource()
	const saved = JSON.stringify(buildDocumentSnapshot(source, "invoice"))
	source.company.business_tax_regime = "non_vat"
	source.invoice.statutory_discount_breakdown[0]!.vatExemptionRate = "0.99"
	const snapshot = JSON.parse(saved)
	const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
	expect(html).toContain("<th>Discount base (net of VAT)</th><td>1,000.00</td>")
	expect(html).toContain("<th>Discount (20%)</th><td>200.00</td>")
	expect(html).toContain("<th>VAT exemption (12%)</th><td>120.00</td>")
	expect(html).not.toContain("VAT exemption (99%)")
	expect(html).toContain("TOTAL AMOUNT DUE</th><td>800.00</td>")
	expect(snapshot.receipt).toMatchObject({
		totalSalesVatInclusive: 1120,
		lessVat: 120,
		amountNetOfVat: 1000,
		statutoryDiscountAmount: 200,
		netAmount: 800,
	})
	expect(JSON.stringify(snapshot)).toBe(saved)
})

it("prints verified legacy discount/VAT amounts without claiming an unrecorded 12% VAT rate", async () => {
	const source = statutoryArchiveSource()
	const snapshot = buildDocumentSnapshot(
		{ ...source, invoice: { ...source.invoice, statutory_discount_breakdown: null } },
		"invoice"
	)
	const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
	expect(html).toContain("<th>Discount (rate not recorded)</th><td>200.00</td>")
	expect(html).toContain("<th>VAT exemption (rate not recorded)</th><td>120.00</td>")
	expect(html).not.toContain("VAT exemption (12%)")
	expect(html).not.toContain("<th>Discount (20%)</th>")
})

it.each(["0.05", "0.10", "0.20"])(
	"prints recorded module discount rate %s and amount without guessing a VAT exemption rate",
	async rate => {
		const source = statutoryArchiveSource()
		const discount = Number(rate) * 1000
		const net = String(1000 - discount)
		const snapshot = buildDocumentSnapshot(
			{
				...source,
				invoice: {
					...source.invoice,
					gross_amount: "1000.00",
					discount_amount: String(discount),
					sc_pwd_discount: "0.00",
					net_amount: net,
					vat_exempt_amount: net,
					statutory_discount_breakdown: null,
					osca_pwd_id_no: "",
				},
				lines: [
					{
						...source.lines[0],
						unit_price: "1000.00",
						discount_amount: String(discount),
						net_amount: net,
					},
				],
				discounts: [
					{
						discount_type: "solo_parent",
						rate,
						amount: String(discount),
						vat_impact_amount: "0.00",
						beneficiary_name: "Saved Beneficiary",
						beneficiary_id_no: "SAVED-ID-00002",
					},
				],
			},
			"invoice"
		)
		const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
		expect(html).toContain(`Discount (${Number(rate) * 100}%): ${discount.toFixed(2)}`)
		expect(html).toContain("VAT adjustment: 0.00")
		expect(html).not.toContain("VAT exemption (12%)")
	}
)

it.each([
	["senior_citizen", "OSCA or SC ID No."],
	["pwd", "PWD ID No."],
	["national_athlete_coach", "Philippine National Sports Team (PNSTM) Identification Card No."],
	["solo_parent", "Solo Parent Identification Card No."],
	["medal_of_valor_awardee", "MOV ID No."],
	["medal_of_valor_dependent", "MOV Dependent ID No."],
] as const)(
	"prints the saved %s identity on the invoice face without applying a discount",
	async (beneficiaryIdType, label) => {
		const source = {
			invoice: {
				company_id: "company-a",
				invoice_no: "000010",
				document_type: "sales_invoice",
				status: "posted",
				seller_vat_registration_type: "vat",
				gross_amount: "1120.00",
				net_amount: "1120.00",
				vatable_amount: "1000.00",
				output_vat_amount: "120.00",
				zero_rated_amount: "0.00",
				vat_exempt_amount: "0.00",
				beneficiary_id_type: beneficiaryIdType as string,
				beneficiary_id_no: "SAVED-ID-00004567",
				discount_amount: "0.00",
				sc_pwd_discount: "0.00",
			},
			company: { legal_name: "Synthetic ID Seller", business_tax_regime: "vat" },
			lines: [
				{
					description: "VAT-inclusive item",
					quantity: "1",
					unit_price: "1120.00",
					net_amount: "1120.00",
					output_vat_amount: "120.00",
					vat_inclusive: true,
					tax_type: "vatable",
				},
			],
		}
		const saved = JSON.stringify(buildDocumentSnapshot(source, "invoice"))
		source.invoice.beneficiary_id_type = "pwd"
		source.invoice.beneficiary_id_no = "CHANGED-LATER"
		const snapshot = JSON.parse(saved)
		const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
		expect(printedBeneficiaryId(html)).toEqual({ label, idNo: "SAVED-ID-00004567" })
		expect(html).not.toContain("CHANGED-LATER")
		expect(snapshot.receipt).toMatchObject({
			netAmount: 1120,
			outputVat: 120,
			discountAmount: 0,
			scPwdDiscount: 0,
		})
		expect(snapshot.receipt.discountDetails).toEqual([])
		expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,120.00</td>")
		expect(JSON.stringify(snapshot)).toBe(saved)
	}
)

it("prints an unknown saved identity as generic and escapes the complete identifier", async () => {
	const snapshot = buildDocumentSnapshot(
		{
			invoice: {
				company_id: "company-a",
				invoice_no: "000011",
				document_type: "sales_invoice",
				status: "posted",
				net_amount: "100.00",
				gross_amount: "100.00",
				beneficiary_id_type: "legacy_other",
				beneficiary_id_no: "PWD-LOOKING-000<&>",
				osca_pwd_id_no: "OTHER-LEGACY-ID",
			},
			company: { legal_name: "Synthetic ID Seller", business_tax_regime: "non_vat" },
			lines: [
				{ description: "Saved sale", quantity: "1", unit_price: "100.00", net_amount: "100.00" },
			],
		},
		"invoice"
	)
	const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
	expect(printedBeneficiaryId(html)).toEqual({
		label: "Beneficiary ID No.",
		idNo: "PWD-LOOKING-000&lt;&amp;&gt;",
	})
	expect(html).not.toContain("PWD ID No.")
	expect(html).not.toContain("OTHER-LEGACY-ID")
})

it("retains an old untyped ID with the grouped legacy label and no guessed category", async () => {
	const snapshot = buildDocumentSnapshot(
		{
			invoice: {
				company_id: "company-a",
				invoice_no: "000012",
				document_type: "sales_invoice",
				status: "posted",
				net_amount: "100.00",
				gross_amount: "100.00",
				osca_pwd_id_no: "LEGACY-ID-0001",
			},
			company: { legal_name: "Synthetic ID Seller", business_tax_regime: "non_vat" },
			lines: [
				{ description: "Saved sale", quantity: "1", unit_price: "100.00", net_amount: "100.00" },
			],
		},
		"invoice"
	)
	const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
	expect(printedBeneficiaryId(html)).toEqual({
		label: "SC/PWD/NAAC/MOV/<br />Solo Parent ID No.:",
		idNo: "LEGACY-ID-0001",
	})
	expect(snapshot.receipt.beneficiaryIdType).toBeNull()
	expect(snapshot.receipt.discountDetails).toEqual([])
})

it.each(["vat", "non_vat", "unconfigured", undefined] as const)(
	"always prints the input-tax notice on archived payment/refund PDFs with %s seller registration",
	async registration => {
		for (const kind of ["payment-receipt", "refund-receipt"] as const) {
			const isVat = registration === "vat"
			const snapshot = JSON.parse(
				JSON.stringify(
					buildDocumentSnapshot(
						{
							invoice: {
								company_id: "company-a",
								invoice_no: "000007",
								document_type: "sales_invoice",
								status: "posted",
								seller_vat_registration_type: registration,
								gross_amount: "500.00",
								vatable_amount: isVat ? "446.43" : "0.00",
								output_vat_amount: isVat ? "53.57" : "0.00",
								zero_rated_amount: "0.00",
								net_amount: "500.00",
								amount_paid: "300.00",
								balance_due: "200.00",
								sales_type: "credit",
							},
							company: { legal_name: "Synthetic Seller", business_tax_regime: registration },
							lines: [
								{
									description: "Original sale",
									quantity: "1",
									unit_price: "500.00",
									net_amount: "500.00",
									tax_type: isVat ? "vatable" : "non_vat",
									output_vat_amount: isVat ? "53.57" : "0.00",
								},
							],
							payment: {
								id: 8,
								status: kind === "refund-receipt" ? "refund" : "posted",
								amount: kind === "refund-receipt" ? "-300.00" : "300.00",
								payment_method: "cash",
								received_at: "2026-11-28T01:00:00Z",
							},
							template: { footer_html: "", show_draft_badge: false },
						},
						kind
					)
				)
			)
			if (registration === undefined) {
				delete snapshot.receipt.sellerVatRegistrationType
				delete snapshot.template.sellerVatRegistrationType
			}
			const saved = JSON.stringify(snapshot)
			const html = await buildInvoicePdfHtml(snapshot.receipt, {
				...snapshot.template,
				footerHtml: "",
				showVatBreakdown: false,
				showDraftBadge: false,
			})
			expect(html).toContain(
				`<div class="qb-receipt-input-tax-notice"><strong>${inputTaxNotice}</strong></div>`
			)
			expect(html).toMatch(/\.qb-receipt-input-tax-notice\s*\{[^}]*font-weight:\s*800/)
			expect(html).toContain(
				`${kind === "refund-receipt" ? "AMOUNT REFUNDED" : "TOTAL PAID AMOUNT"}</th><td>300.00</td>`
			)
			expect(JSON.stringify(snapshot)).toBe(saved)
		}
	}
)

it("keeps an ordinary VAT sales invoice free of the supplementary-document notice", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			sellerVatRegistrationType: "vat",
			taxTreatment: "vatable",
			outputVat: 12,
			netAmount: 112,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(html).not.toContain(inputTaxNotice)
})

it("retains the existing input-tax notice on a Non-VAT sales invoice", async () => {
	const html = await buildInvoicePdfHtml(
		{ ...receipt, sellerVatRegistrationType: "non_vat", taxTreatment: "non_vat", vatableSales: 0 },
		{ ...DEFAULT_RECEIPT_TEMPLATE, footerHtml: "" }
	)
	expect(html).toContain(inputTaxNotice)
})

it("renders all four persisted mixed VAT amounts after an archive snapshot round trip", async () => {
	const source = {
		invoice: {
			company_id: "company-a",
			invoice_no: "000004",
			document_type: "sales_invoice",
			status: "posted",
			transaction_date: "2026-11-28T01:00:00Z",
			gross_amount: "1820.00",
			discount_amount: "0.00",
			vatable_amount: "1000.00",
			output_vat_amount: "120.00",
			vat_exempt_amount: "500.00",
			zero_rated_amount: "200.00",
			net_amount: "1820.00",
			balance_due: "1820.00",
			sales_type: "credit",
		},
		company: { legal_name: "Synthetic Mixed VAT Company", business_tax_regime: "vat" },
		lines: [
			{
				description: "VAT-inclusive item",
				quantity: "1",
				unit_price: "1120.00",
				net_amount: "1120.00",
				output_vat_amount: "120.00",
				vat_inclusive: true,
			},
			{
				description: "Exempt item",
				quantity: "1",
				unit_price: "500.00",
				net_amount: "500.00",
				output_vat_amount: "0.00",
			},
			{
				description: "Zero-rated item",
				quantity: "1",
				unit_price: "200.00",
				net_amount: "200.00",
				output_vat_amount: "0.00",
			},
		],
		taxTypes: ["vatable", "vat_exempt", "zero_rated"],
		template: { template_type: "vat_exempt_invoice", show_vat_breakdown: false },
	}
	const saved = JSON.stringify(buildDocumentSnapshot(source, "invoice"))
	// Rendering uses persisted facts even after the source company and totals change.
	source.company.business_tax_regime = "non_vat"
	source.invoice.vatable_amount = "9999.00"
	source.invoice.vat_exempt_amount = "0.00"
	const snapshot = JSON.parse(saved)
	const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
	const breakdown = html.match(
		/<table class="qb-receipt-small-table qb-receipt-vat-breakdown">([\s\S]*?)<\/table>/
	)?.[1]
	expect(breakdown).toBeDefined()
	expect(breakdown).toContain("<th>VATable Sales</th><td>1,000.00</td>")
	expect(breakdown).toContain("<th>VAT Amount</th><td>120.00</td>")
	expect(breakdown).toContain("<th>VAT Exempt Sales</th><td>500.00</td>")
	expect(breakdown).toContain("<th>Zero-Rated Sales</th><td>200.00</td>")
	expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,820.00</td>")
	expect(JSON.stringify(snapshot)).toBe(saved)
})

it.each([
	["vat_exempt", "VAT Exempt Sales", "500.00"],
	["zero_rated", "Zero-Rated Sale", "200.00"],
] as const)(
	"preserves the separate %s invoice label and VAT registration from its saved snapshot",
	async (taxType, label, saleAmount) => {
		const source = {
			invoice: {
				company_id: "company-a",
				invoice_no: "000005",
				document_type: "sales_invoice",
				status: "posted",
				transaction_date: "2026-11-28T01:00:00Z",
				gross_amount: saleAmount,
				vatable_amount: "0.00",
				output_vat_amount: "0.00",
				vat_exempt_amount: taxType === "vat_exempt" ? saleAmount : "0.00",
				zero_rated_amount: taxType === "zero_rated" ? saleAmount : "0.00",
				net_amount: saleAmount,
				balance_due: saleAmount,
				sales_type: "credit",
			},
			company: {
				legal_name: "Synthetic VAT Company",
				business_tax_regime: "vat",
				tin: "123-456-789-00000",
			},
			lines: [
				{
					description: "Separate sale",
					quantity: "1",
					unit_price: saleAmount,
					net_amount: saleAmount,
					output_vat_amount: "0.00",
				},
			],
			taxTypes: [taxType],
			template: { template_type: "vat_invoice", show_vat_breakdown: false },
		}
		const persisted = JSON.stringify(buildDocumentSnapshot(source, "invoice"))
		source.company.business_tax_regime = "non_vat"
		source.taxTypes = [taxType === "vat_exempt" ? "zero_rated" : "vat_exempt"]
		source.template.template_type = "non_vat_invoice"
		const snapshot = JSON.parse(persisted)
		for (const templateType of [
			"vat_invoice",
			"non_vat_invoice",
			"vat_exempt_invoice",
			"vat_zero_rated_invoice",
		] as const) {
			const html = await buildInvoicePdfHtml(snapshot.receipt, {
				...snapshot.template,
				templateType,
				sellerVatRegistrationType: "non_vat",
			})
			expect(html).toContain(`Tax treatment: ${label}`)
			expect(html).toContain("VAT REG TIN 123-456-789-00000")
			expect(html).not.toContain("NON-VAT REG TIN")
			expect(html).toContain(`TOTAL AMOUNT DUE</th><td>${saleAmount}</td>`)
			for (const match of html.matchAll(/<th>Add: VAT<\/th><td>([^<]+)<\/td>/g))
				expect(match[1]).toBe("0.00")
		}
		expect(snapshot.receipt.outputVat).toBe(0)
		expect(snapshot.receipt.vatableSales).toBe(0)
		expect(JSON.stringify(snapshot)).toBe(persisted)
	}
)

it.each(["invoice", "payment-receipt", "refund-receipt"] as const)(
	"prints the saved both-tax EXEMPT legend on the Non-VAT %s without changing its amount",
	async kind => {
		const source = {
			invoice: {
				company_id: "company-a",
				invoice_no: "000006",
				document_type: "sales_invoice",
				status: "posted",
				seller_vat_registration_type: "non_vat",
				transaction_date: "2026-11-28T01:00:00Z",
				gross_amount: "1000.00",
				vatable_amount: "0.00",
				output_vat_amount: "0.00",
				vat_exempt_amount: "1000.00",
				zero_rated_amount: "0.00",
				net_amount: "1000.00",
				amount_paid: "300.00",
				balance_due: "700.00",
				sales_type: "credit",
			},
			company: {
				legal_name: "Synthetic saved Non-VAT Company",
				business_tax_regime: "vat",
				tin: "123-456-789-00000",
			},
			lines: ["vat_exempt", "out_of_scope"].map(taxType => ({
				description: "Saved fully exempt sale",
				quantity: "1",
				unit_price: "500.00",
				net_amount: "500.00",
				tax_type: taxType,
				output_vat_amount: "0.00",
			})),
			taxTypes: ["vatable"],
			payment: {
				id: 7,
				status: kind === "refund-receipt" ? "refund" : "posted",
				amount: kind === "refund-receipt" ? "-300.00" : "300.00",
				payment_method: "cash",
				received_at: "2026-11-28T02:00:00Z",
			},
		}
		const saved = JSON.stringify(buildDocumentSnapshot(source, kind))
		const snapshot = JSON.parse(saved)
		const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
		expect(snapshot.receipt.vatAndPercentageTaxExempt).toBe(true)
		expect(html).toMatch(/>\s*EXEMPT\s*</)
		if (kind !== "invoice")
			expect(html).toContain(
				`<div class="qb-receipt-input-tax-notice"><strong>${inputTaxNotice}</strong></div>`
			)
		expect(html).toContain("NON-VAT REG TIN 123-456-789-00000")
		expect(html).not.toContain("Tax treatment: VAT Exempt Sales")
		expect(html).not.toContain("<th>Add: VAT</th>")
		expect(snapshot.receipt.netAmount).toBe(kind === "invoice" ? 1000 : 300)
		if (kind === "invoice") expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,000.00</td>")
		else
			expect(html).toContain(
				`${kind === "refund-receipt" ? "AMOUNT REFUNDED" : "TOTAL PAID AMOUNT"}</th><td>300.00</td>`
			)
		expect(JSON.stringify(snapshot)).toBe(saved)
	}
)

it("prints the two saved Non-VAT sales buckets in order without charging VAT or percentage tax", async () => {
	const source = {
		invoice: {
			company_id: "company-a",
			invoice_no: "000008",
			document_type: "sales_invoice",
			status: "posted",
			seller_vat_registration_type: "non_vat",
			gross_amount: "1120.00",
			net_amount: "1120.00",
			vatable_amount: "0.00",
			output_vat_amount: "0.00",
			zero_rated_amount: "0.00",
			vat_exempt_amount: "1120.00",
			balance_due: "1120.00",
			sales_type: "credit",
		},
		company: { legal_name: "Synthetic saved Non-VAT Company", business_tax_regime: "vat" },
		lines: [
			{
				description: "SSPT sale",
				quantity: "1",
				unit_price: "1000.00",
				net_amount: "1000.00",
				tax_type: "non_vat",
				output_vat_amount: "0.00",
			},
			{
				description: "Exempt sale",
				quantity: "1",
				unit_price: "120.00",
				net_amount: "120.00",
				tax_type: "vat_exempt",
				output_vat_amount: "0.00",
			},
		],
		taxTypes: ["vatable"],
		template: { template_type: "vat_invoice", show_vat_breakdown: false },
	}
	const saved = JSON.stringify(buildDocumentSnapshot(source, "invoice"))
	source.lines[0]!.tax_type = "vat_exempt"
	source.invoice.net_amount = "9999.00"
	const snapshot = JSON.parse(saved)
	const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
	const breakdown = html.match(/<table[^>]*qb-receipt-vat-breakdown[^>]*>([\s\S]*?)<\/table>/)?.[1]
	expect(breakdown).toBeDefined()
	expect(
		[...breakdown!.matchAll(/<tr><th>(.*?)<\/th><td>(.*?)<\/td><\/tr>/g)].map(match => [
			match[1]!
				.replace(/<br\s*\/?>/g, " ")
				.replace(/<[^>]*>/g, "")
				.replace(/\s+/g, " ")
				.trim(),
			match[2],
		])
	).toEqual([
		["Sales Subject to Percentage Tax (SSPT)", "1,000.00"],
		["Exempt Sales", "120.00"],
	])
	expect(snapshot.receipt).toMatchObject({
		nonVatSales: 1000,
		exemptSales: 120,
		outputVat: 0,
		netAmount: 1120,
	})
	expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,120.00</td>")
	expect(html).not.toContain("<th>Add: VAT</th>")
	expect(html).not.toMatch(/>\s*EXEMPT\s*</)
	expect(JSON.stringify(snapshot)).toBe(saved)
})

it.each(["vat", "non_vat"] as const)(
	"renders saved CWT separately on a discounted %s invoice and deducts it once",
	async registration => {
		const isVat = registration === "vat"
		const source = {
			invoice: {
				company_id: "company-a",
				invoice_no: "000009",
				document_type: "sales_invoice",
				status: "posted",
				seller_vat_registration_type: registration,
				gross_amount: "1200.00",
				discount_amount: "80.00",
				net_amount: "1120.00",
				withholding_tax: "20.00",
				vatable_amount: isVat ? "1000.00" : "0.00",
				output_vat_amount: isVat ? "120.00" : "0.00",
				zero_rated_amount: "0.00",
				vat_exempt_amount: isVat ? "0.00" : "1120.00",
				balance_due: "1100.00",
				sales_type: "credit",
			},
			company: { legal_name: "Synthetic CWT Seller", business_tax_regime: registration },
			lines: isVat
				? [
						{
							description: "Discounted VAT-inclusive sale",
							quantity: "1",
							unit_price: "1200.00",
							discount_amount: "80.00",
							net_amount: "1120.00",
							output_vat_amount: "120.00",
							vat_inclusive: true,
							tax_type: "vatable",
						},
					]
				: [
						{
							description: "Discounted SSPT sale",
							quantity: "1",
							unit_price: "1050.00",
							discount_amount: "50.00",
							net_amount: "1000.00",
							tax_type: "non_vat",
							output_vat_amount: "0.00",
						},
						{
							description: "Discounted exempt sale",
							quantity: "1",
							unit_price: "150.00",
							discount_amount: "30.00",
							net_amount: "120.00",
							tax_type: "vat_exempt",
							output_vat_amount: "0.00",
						},
					],
			template: { footer_html: "", show_vat_breakdown: false },
		}
		const saved = JSON.stringify(buildDocumentSnapshot(source, "invoice"))
		source.invoice.withholding_tax = "999.00"
		const snapshot = JSON.parse(saved)
		const html = await buildInvoicePdfHtml(snapshot.receipt, snapshot.template)
		expect(html).toContain("Less: Creditable Withholding Tax (CWT)</th><td>20.00</td>")
		expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,100.00</td>")
		expect(snapshot.receipt).toMatchObject({
			netAmount: 1120,
			discountAmount: 80,
			withholdingTax: 20,
			totalAmountDue: 1100,
		})
		expect(JSON.stringify(snapshot)).toBe(saved)
	}
)

describe("draft invoice PDF watermark", () => {
	it.each(["Sales Invoice", "Service Invoice"])(
		"keeps the Non-VAT %s title and seller identity inside the PDF document without an outside heading",
		async documentLabel => {
			const html = await buildInvoicePdfHtml(
				{
					...receipt,
					documentLabel,
					sellerTin: "123-456-789-00000",
					sellerVatRegistrationType: "non_vat",
				},
				DEFAULT_RECEIPT_TEMPLATE
			)
			expect(html).not.toContain('class="qb-receipt-vat-title"')
			expect(html).not.toContain("NON-VAT INVOICE")
			expect(html).toContain("NON-VAT REG TIN 123-456-789-00000")
			expect(html).toContain(
				`<span class="qb-receipt-title-kind">${documentLabel === "Sales Invoice" ? "SALES" : "SERVICE"}</span><span class="qb-receipt-title-main">INVOICE</span>`
			)
		}
	)
	it.each(["vat", "non_vat"] as const)(
		"marks a %s draft review PDF as not issued even when editable template draft badges are disabled",
		async sellerVatRegistrationType => {
			const html = await buildInvoicePdfHtml(
				{ ...receipt, isDraft: true, sellerVatRegistrationType },
				{ ...DEFAULT_RECEIPT_TEMPLATE, showDraftBadge: false }
			)
			expect(html).toContain("DRAFT - NOT ISSUED")
			expect(html.match(/DRAFT - NOT ISSUED/g)).toHaveLength(1)
			expect(html).toContain("position:fixed")
		}
	)
	it("does not put a draft watermark on an issued invoice", async () => {
		const html = await buildInvoicePdfHtml({ ...receipt, isDraft: false }, DEFAULT_RECEIPT_TEMPLATE)
		expect(html).not.toContain("DRAFT - NOT ISSUED")
	})
	it.each([
		["non_vat", "NON-VAT"],
		["out_of_scope", "OUT-OF-SCOPE SALE"],
		["vat_exempt", "VAT Exempt Sales"],
	])("keeps saved %s treatment visible in the PDF", async (taxTreatment, label) => {
		const saved = qlegalReceiptPreview(
			{
				companyId: "company-a",
				primaryDocumentNo: "000003",
				documentType: "sales_invoice",
				status: "posted",
				lineItems: [],
			} as never,
			{
				taxTreatment,
				sellerVatRegistrationType: "vat",
				tin: "123-456-789-00000",
				lineItems: [],
				discountDetails: [],
				payments: [],
				summary: {
					subtotal: "100.00",
					discountTotal: "0.00",
					vatableSales: "0.00",
					vatExemptSales: "100.00",
					zeroRatedSales: "0.00",
					outputVat: "0.00",
					grandTotal: "100.00",
					scPwdDiscount: "0.00",
					withholdingTax: "0.00",
					additionalVat: "0.00",
					totalAmountDue: "100.00",
					balanceDue: "100.00",
				},
			} as never
		)
		const html = await buildInvoicePdfHtml(saved, DEFAULT_RECEIPT_TEMPLATE)
		const header = html.match(/<header class="qb-receipt-header">([\s\S]*?)<\/header>/)?.[1]
		expect(header).toBeDefined()
		const [seller, title] = header!.split('<div class="qb-receipt-title-block">')
		if (taxTreatment === "non_vat") {
			expect(seller).toContain(
				'<div class="qb-receipt-muted">NON-VAT REG TIN 123-456-789-00000</div>'
			)
			expect(seller).not.toContain("Tax treatment:")
		} else {
			expect(seller).toContain(`Tax treatment: ${label}`)
			expect(seller).toContain("VAT REG TIN 123-456-789-00000")
		}
		expect(title).not.toContain(label)
		expect(html).not.toContain('class="qb-receipt-title-subtitle"')
		expect(html).toContain("TOTAL AMOUNT DUE</th><td>100.00</td>")
	})
})

describe("invoice PDF network policy", () => {
	const mode = process.env.DEPLOYMENT_MODE
	const origins = process.env.INVOICE_PDF_ASSET_ORIGINS
	afterEach(() => {
		if (mode === undefined) delete process.env.DEPLOYMENT_MODE
		else process.env.DEPLOYMENT_MODE = mode
		if (origins === undefined) delete process.env.INVOICE_PDF_ASSET_ORIGINS
		else process.env.INVOICE_PDF_ASSET_ORIGINS = origins
	})
	it.each(["onpremise", "cloud"])(
		"enforces %s image access while keeping embedded fonts and logos",
		async deploymentMode => {
			process.env.DEPLOYMENT_MODE = deploymentMode
			process.env.INVOICE_PDF_ASSET_ORIGINS = "https://trusted.example.invalid"
			let intercept: (route: any) => Promise<unknown>
			const route = {
				request: () => ({
					url: () => "https://trusted.example.invalid/logo.png",
					resourceType: () => "image",
				}),
				abort: jest.fn(),
				fetch: jest.fn().mockResolvedValue({ ok: () => true }),
				fulfill: jest.fn(),
			}
			const page = {
				route: jest.fn(async (_pattern, handler) => {
					intercept = handler
				}),
				setContent: jest.fn(async html => {
					expect(html).toContain("data:font/ttf;base64,")
					expect(html).toContain("data:image/png;base64,")
					await intercept(route)
				}),
				evaluate: jest.fn(),
				locator: () => ({ evaluateAll: async () => false }),
				pdf: jest.fn().mockResolvedValue(Buffer.from("%PDF-test")),
			}
			const close = jest.fn()
			jest.mocked(chromium.launch).mockResolvedValue({ newPage: async () => page, close } as never)
			mockGetFile.mockResolvedValueOnce(
				Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
			)
			await expect(
				renderInvoicePdf(receipt, {
					...DEFAULT_RECEIPT_TEMPLATE,
					logoUrl:
						"/upload/file?key=companies%2Fcompany-a%2Fprofile%2F11111111-1111-4111-8111-111111111111.png",
				})
			).resolves.toEqual(Buffer.from("%PDF-test"))
			expect(close).toHaveBeenCalled()
			if (deploymentMode === "onpremise") {
				expect(route.abort).toHaveBeenCalled()
				expect(route.fetch).not.toHaveBeenCalled()
			} else {
				expect(route.fetch).toHaveBeenCalledWith({ maxRedirects: 0, timeout: 10000 })
				expect(route.fulfill).toHaveBeenCalled()
			}
		}
	)
})

it.each(["voided", "refunded", "cancelled"])(
	"clearly marks archived %s invoice snapshots",
	async documentStatus => {
		const html = await buildInvoicePdfHtml(
			{ ...receipt, documentStatus, isDraft: false },
			DEFAULT_RECEIPT_TEMPLATE
		)
		expect(html).toContain(`${documentStatus.toUpperCase()} - NOT VALID FOR COLLECTION`)
	}
)
it("keeps a refund receipt distinct from a closed invoice watermark", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			documentStatus: "refunded",
			documentLabel: "Refund Receipt",
			paymentDetails: {
				kind: "refund",
				invoiceReference: "000003",
				method: "cash",
				reference: "RF-7",
				amountApplied: -100,
				amountTendered: -100,
				change: 0,
				balanceBefore: 0,
				balanceAfter: 100,
			},
		},
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
	)
	expect(html).toContain("REFUND RECEIPT")
	expect(html).toContain("AMOUNT REFUNDED")
	expect(html).toContain("REFUNDED TO:")
	expect(html).toContain("Refund Date:")
	expect(html).toContain("Amount returned:</th><td>100.00</td>")
	expect(html).not.toContain("Amount tendered:")
	expect(html).not.toContain("Change:</th>")
	expect(html).not.toContain("NOT VALID FOR COLLECTION")
})
it("closes Chromium when the document job is cancelled", async () => {
	const controller = new AbortController()
	let rejectPdf!: (error: Error) => void
	const close = jest.fn(async () => {
		rejectPdf?.(new Error("Browser closed"))
	})
	const page = {
		route: async () => {},
		setContent: async () => {},
		evaluate: async () => {},
		locator: () => ({ evaluateAll: async () => false }),
		pdf: jest.fn(
			async () =>
				new Promise<Buffer>((_resolve, reject) => {
					rejectPdf = reject
					controller.abort()
				})
		),
	}
	jest.mocked(chromium.launch).mockResolvedValue({ newPage: async () => page, close } as never)
	await expect(
		renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE, controller.signal)
	).rejects.toMatchObject({ name: "AbortError" })
	expect(close).toHaveBeenCalled()
})

describe("invoice PDF browser availability", () => {
	let logError: jest.SpyInstance
	beforeEach(() => {
		logError = jest.spyOn(Logger.prototype, "error").mockImplementation(() => {})
	})
	afterEach(() => logError.mockRestore())

	it.each([
		"browserType.launch: Executable doesn't exist at /private/local-browser/chrome-headless-shell",
		"browserType.launch: spawn /private/local-browser/chromium EACCES",
	])("returns a safe retryable response for a browser launch failure: %s", async message => {
		const cause = new Error(message)
		jest.mocked(chromium.launch).mockRejectedValueOnce(cause)
		const failure = await renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE).catch(error => error)
		expect(failure).toBeInstanceOf(ServiceUnavailableException)
		expect(failure.getStatus()).toBe(503)
		expect(failure.getResponse()).toMatchObject({
			statusCode: 503,
			message:
				"Invoice PDF generation is temporarily unavailable. Please contact your administrator.",
		})
		expect(JSON.stringify(failure.getResponse())).not.toContain("/private/local-browser")
		expect(failure.cause).toBe(cause)
		expect(logError).toHaveBeenCalled()
		const diagnostic = logError.mock.calls.flat().join(" ")
		expect(diagnostic).toContain("playwright install chromium")
		expect(diagnostic).toContain("INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH")
		expect(diagnostic).toContain(cause.stack)
	})

	it("preserves cancellation when Chromium rejects a launch after the request is aborted", async () => {
		const controller = new AbortController()
		const cancelled = new Error("Client disconnected")
		jest.mocked(chromium.launch).mockImplementationOnce(async () => {
			controller.abort(cancelled)
			throw new Error("Browser launch interrupted")
		})
		await expect(
			renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE, controller.signal)
		).rejects.toBe(cancelled)
		expect(logError).not.toHaveBeenCalled()
	})

	it("preserves template preparation failures before Chromium launches", async () => {
		const failure = new Error("Invoice font could not be read")
		jest.mocked(readFile).mockRejectedValueOnce(failure)
		jest.mocked(chromium.launch).mockClear()
		await expect(renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE)).rejects.toBe(failure)
		expect(chromium.launch).not.toHaveBeenCalled()
		expect(logError).not.toHaveBeenCalled()
	})

	it("preserves later rendering failures and still closes the browser", async () => {
		const failure = new Error("Unable to render document page")
		const close = jest.fn(async () => {})
		const page = {
			route: async () => {},
			setContent: jest.fn().mockRejectedValue(failure),
		}
		jest
			.mocked(chromium.launch)
			.mockResolvedValueOnce({ newPage: async () => page, close } as never)
		await expect(renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE)).rejects.toBe(failure)
		expect(close).toHaveBeenCalledTimes(1)
		expect(logError).not.toHaveBeenCalled()
	})
})

describe("invoice PDF overall deadline", () => {
	const protectedTemplate = {
		...DEFAULT_RECEIPT_TEMPLATE,
		logoUrl:
			"/upload/file?key=companies%2Fcompany-a%2Fprofile%2F11111111-1111-4111-8111-111111111111.png",
	}
	afterEach(() => jest.useRealTimers())

	it("cancels a stalled protected company-logo read before launching Chromium", async () => {
		jest.useFakeTimers()
		let signal: AbortSignal | undefined
		mockGetFile.mockImplementation((_key, _limit, jobSignal: AbortSignal) => {
			signal = jobSignal
			return new Promise((_resolve, reject) =>
				jobSignal.addEventListener("abort", () => reject(jobSignal.reason), { once: true })
			)
		})
		jest.mocked(chromium.launch).mockClear()
		const pending = renderInvoicePdf(receipt, protectedTemplate)
		const rejected = expect(pending).rejects.toThrow(INVOICE_PDF_TIMEOUT_MESSAGE)
		await jest.advanceTimersByTimeAsync(INVOICE_PDF_TIMEOUT_MS)
		await rejected
		expect(signal?.aborted).toBe(true)
		expect(mockGetFile).toHaveBeenLastCalledWith(
			"companies/company-a/profile/11111111-1111-4111-8111-111111111111.png",
			expect.any(Number),
			expect.any(AbortSignal)
		)
		expect(chromium.launch).not.toHaveBeenCalled()
	})

	it("uses the remaining overall budget after logo retrieval and closes a stalled browser job", async () => {
		jest.useFakeTimers()
		mockGetFile.mockImplementation(
			() =>
				new Promise(resolve =>
					setTimeout(
						() => resolve(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
						20_000
					)
				)
		)
		const close = jest.fn(async () => {})
		const page = {
			route: async () => {},
			setContent: async () => {},
			evaluate: async () => {},
			locator: () => ({ evaluateAll: async () => false }),
			pdf: jest.fn(() => new Promise<Buffer>(() => {})),
		}
		jest.mocked(chromium.launch).mockResolvedValue({ newPage: async () => page, close } as never)
		const pending = renderInvoicePdf(receipt, protectedTemplate)
		const rejected = expect(pending).rejects.toThrow(INVOICE_PDF_TIMEOUT_MESSAGE)
		await jest.advanceTimersByTimeAsync(20_000)
		expect(page.pdf).toHaveBeenCalled()
		expect(close).not.toHaveBeenCalled()
		await jest.advanceTimersByTimeAsync(10_000)
		await rejected
		expect(close).toHaveBeenCalledTimes(1)
	})

	it("closes Chromium if a cancelled launch finishes late", async () => {
		const controller = new AbortController()
		let finish!: (browser: never) => void
		const close = jest.fn(async () => {})
		const newPage = jest.fn()
		jest.mocked(chromium.launch).mockImplementation(
			() =>
				new Promise(resolve => {
					finish = resolve
				})
		)
		const pending = renderInvoicePdf(receipt, DEFAULT_RECEIPT_TEMPLATE, controller.signal)
		for (let index = 0; index < 10; index++) await Promise.resolve()
		controller.abort()
		await expect(pending).rejects.toMatchObject({ name: "AbortError" })
		finish({ close, newPage } as never)
		for (let index = 0; index < 10; index++) await Promise.resolve()
		expect(close).toHaveBeenCalledTimes(1)
		expect(newPage).not.toHaveBeenCalled()
	})
})

it("prints explicit NON-VAT sales breakdown without a buyer VAT charge", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "mixed",
			grossAmount: 1120,
			netAmount: 1120,
			vatableSales: 0,
			outputVat: 0,
			nonVatSales: 1000,
			exemptSales: 120,
			withholdingTax: 20,
			totalAmountDue: 1100,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(html).toContain("Sales Subject to<br />Percentage Tax (SSPT)</th><td>1,000.00")
	expect(html).toContain("Exempt Sales</th><td>120.00")
	expect(html).not.toContain("<th>Add: VAT</th>")
	expect(html).toContain("THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX")
	expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,100.00")
})

it("prints EXEMPT when a NON-VAT sale is explicitly exempt from business tax", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "vat_exempt",
			vatAndPercentageTaxExempt: true,
			vatableSales: 0,
			nonVatSales: 0,
			exemptSales: 100,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(html).toContain('<div class="qb-receipt-exempt-legend">EXEMPT</div>')
	expect(html).not.toContain("Tax treatment: VAT Exempt Sales")
})

it("keeps legacy NON-VAT sales separate from withholding without inventing percentage-tax classification", async () => {
	const html = await buildInvoicePdfHtml(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "non_vat",
			grossAmount: 1120,
			netAmount: 1100,
			vatExemptSales: 1120,
			vatableSales: 0,
			withholdingTax: 20,
			totalAmountDue: 1100,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(html).toContain("Non-VAT Sales</th><td>1,120.00")
	expect(html).not.toContain("Sales Subject to<br />Percentage Tax")
	expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,100.00")
})
