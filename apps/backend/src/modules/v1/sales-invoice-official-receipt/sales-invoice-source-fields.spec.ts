import {
	buildReceiptDocumentMarkup,
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
} from "@repo/contracts/receipt-template"

import { CreateSalesInvoiceSchema } from "../../../../../../packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

describe("sales invoice source-document contract", () => {
	const validInput = {
		companyId: "quanby-company-demo",
		branchId: 1,
		terminalId: 1,
		customerId: 1,
		transactionDate: "2026-07-30",
		salesType: "credit" as const,
		businessStyle: "Software Services",
		terms: "30 days",
		oscaPwdIdNo: "PWD-12345",
		cardholderSignature: "Juan Dela Cruz",
		scPwdDiscount: "100.00",
		withholdingTax: "50.00",
		additionalVat: "25.00",
		lineItems: [
			{
				productServiceId: 1,
				unit: "unit",
				description: "Computer monitor",
				quantity: "2",
				unitPrice: "15000.00",
				discountAmount: "0.00",
			},
			{
				productServiceId: 2,
				unit: "box",
				description: "HDMI cable",
				quantity: "4",
				unitPrice: "500.00",
				discountAmount: "0.00",
			},
		],
	}

	it("preserves the printed invoice header, adjustments, and line units", () => {
		const result = CreateSalesInvoiceSchema.parse(validInput)

		expect(result).toMatchObject({
			businessStyle: "Software Services",
			terms: "30 days",
			oscaPwdIdNo: "PWD-12345",
			cardholderSignature: "Juan Dela Cruz",
			scPwdDiscount: "100.00",
			withholdingTax: "50.00",
			additionalVat: "25.00",
		})
		expect(result.lineItems).toHaveLength(2)
		expect(result.lineItems[0]?.unit).toBe("unit")
		expect(result.lineItems[1]?.unit).toBe("box")
	})

	it.each(["scPwdDiscount", "withholdingTax", "additionalVat"] as const)(
		"rejects a negative %s adjustment",
		field => {
			const result = CreateSalesInvoiceSchema.safeParse({ ...validInput, [field]: "-0.01" })

			expect(result.success).toBe(false)
		}
	)
	it("accepts exact withholding amounts for the supported invoice tax classes", () => {
		const withholdingTaxAllocation = { vatable: "40.01", zero_rated: "0.00", vat_exempt: "9.99" }
		expect(
			CreateSalesInvoiceSchema.parse({ ...validInput, withholdingTaxAllocation })
		).toMatchObject({
			withholdingTaxAllocation,
		})
	})
	it.each([{ vatable: "-0.01" }, { zero_rated: "0.001" }, { out_of_scope: "0.01" }])(
		"rejects unsupported or inexact withholding allocation %j",
		withholdingTaxAllocation => {
			expect(
				CreateSalesInvoiceSchema.safeParse({ ...validInput, withholdingTaxAllocation }).success
			).toBe(false)
		}
	)

	it("prints the applicable invoice and payment-receipt evidence from record data", () => {
		const record: ReceiptPreviewData = {
			documentNo: "SI-000001",
			companyId: "quanby-company-demo",
			sellerRegisteredName: "Demo Taxpayer Inc.",
			sellerTin: "123-456-789-000",
			sellerAddress: "Pasig City",
			sellerBranchCode: "0001",
			posSupplierName: "Demo POS Supplier",
			posSupplierTin: "987-654-321-000",
			posSupplierAddress: "Makati City",
			posSupplierAccreditationNo: "ACC-POS-1",
			posSupplierAccreditationIssuedAt: "2026-01-01",
			posSupplierAccreditationValidUntil: "2031-01-01",
			branchId: "1",
			terminalId: "1",
			terminalCode: "POS-01",
			min: "MIN-01",
			serialNo: "SERIAL-01",
			ptuNo: "PTU-01",
			dateIssued: "2026-01-01",
			looseLeafPermitNo: "LL-01",
			looseLeafPermitIssuedAt: "2026-01-01",
			atpNo: "ATP-01",
			atpIssuedAt: "2026-01-01",
			approvedInclusiveSeries: "SI-000001 to SI-999999",
			customerName: "Maria Santos",
			customerTin: "111-222-333-000",
			transactionDate: "2026-08-28",
			salesType: "cash",
			description: "Demo sale",
			quantity: 1,
			unitPrice: 1000,
			grossAmount: 1000,
			discountAmount: 200,
			vatableSales: 800,
			outputVat: 96,
			netAmount: 800,
			scPwdDiscount: 200,
			additionalVat: 96,
			totalAmountDue: 800,
			lineItems: [
				{ unit: "item", description: "Demo goods", quantity: 1, unitPrice: 900, amount: 900 },
				{
					unit: "charge",
					description: "Delivery Charge",
					quantity: 1,
					unitPrice: 100,
					amount: 100,
				},
			],
			discountDetails: [
				{
					discountType: "senior_citizen",
					beneficiaryName: "Maria Santos",
					beneficiaryIdNo: "OSCA-001",
					rate: 0.2,
					amount: 200,
					vatImpactAmount: 96,
				},
			],
		}
		const html = buildReceiptDocumentMarkup(record, DEFAULT_RECEIPT_TEMPLATE)
		const paymentHtml = buildReceiptDocumentMarkup(record, {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType: "payment_receipt",
			documentTitle: "Payment Receipt",
		})

		expect(html).toContain("PERMIT TO USE LOOSE LEAF NO.: LL-01")
		expect(html).toContain("BIR AUTHORITY TO PRINT: ATP-01")
		expect(html).not.toContain("MIN-01")
		expect(html).not.toContain("Demo POS Supplier")
		expect(paymentHtml).toContain("MIN-01")
		expect(paymentHtml).toContain("Demo POS Supplier")
		expect(html).toContain("SENIOR CITIZEN")
		expect(html).toContain("Delivery Charge")
		for (const document of [html, paymentHtml])
			expect(document).not.toContain("THIS INVOICE/RECEIPT SHALL BE VALID FOR FIVE (5) YEARS")
	})
})
