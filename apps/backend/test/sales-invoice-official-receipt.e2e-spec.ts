import { Test, type TestingModule } from "@nestjs/testing"
import path from "node:path"
import { config as loadEnv } from "dotenv"

import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

describe("Sales Invoice / OR Service (e2e)", () => {
	let service: SalesInvoiceOfficialReceiptService

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [SalesInvoiceOfficialReceiptService],
		}).compile()

		service = moduleFixture.get(SalesInvoiceOfficialReceiptService)
	})

	it("lists invoices and can create/post a draft", async () => {
		const list = await service.list({})
		expect(Array.isArray(list)).toBe(true)
		expect(list.length).toBeGreaterThan(0)

		const seedInvoice = list[0]
		const seedDetail = await service.get(seedInvoice.id)
		expect(seedDetail.id).toBe(seedInvoice.id)
		expect(seedDetail.lineItems.length).toBeGreaterThan(0)

		const seedLine = seedDetail.lineItems[0]
		expect(seedLine.productServiceId).not.toBeNull()
		expect(seedDetail.customerId).not.toBeNull()

		const created = await service.create({
			companyId: seedDetail.companyId,
			branchId: seedDetail.branchId,
			terminalId: seedDetail.terminalId,
			customerId: seedDetail.customerId!,
			transactionDate: new Date().toISOString().slice(0, 10),
			lineItems: [
				{
					productServiceId: seedLine.productServiceId!,
					description: seedLine.description,
					quantity: "1",
					unitPrice: seedLine.unitPrice,
					discountAmount: "0",
				},
			],
		})

		expect(created.status).toBe("draft")
		expect(created.receiptNo).toContain("DRAFT")

		const posted = await service.post(created.id)
		expect(["posted", "paid"]).toContain(posted.status)
		expect(posted.receiptNo).not.toContain("DRAFT")
	})

	it("records only the QLegal convenience fee as a paid sales invoice", async () => {
		const [seedInvoice] = await service.list({})
		expect(seedInvoice).toBeDefined()

		const payload = {
			companyId: seedInvoice.companyId,
			appointmentId: `e2e-qlegal-platform-fee-${Date.now()}`,
			appointmentTitle: "test 4",
			generatedAt: "2026-06-22T00:56:42.562Z",
			paymentMethod: "ewallet",
			paymentReferenceNo: "QLEGAL-PAY-E2E",
			feeBreakdown: {
				notarialFeePhp: 200,
				convenienceFeePhp: 10,
				processingFeePhp: 20,
				vatPhp: 28,
				totalPhp: 258,
			},
		} as const

		const recorded = await service.recordQlegalPlatformFee(payload)

		expect(recorded.transactionNo).toBe(`QUANBY-${payload.appointmentId}`)
		expect(recorded.status).toBe("paid")
		expect(recorded.netAmount).toBe("10.00")
		expect(recorded.amountPaid).toBe("10.00")
		expect(recorded.balanceDue).toBe("0.00")
		expect(recorded.lineItems).toHaveLength(1)
		expect(recorded.lineItems[0]?.description).toContain("Quanby Platform Fee")
		expect(recorded.lineItems[0]?.unitPrice).toBe("10.00")

		const repeated = await service.recordQlegalPlatformFee(payload)
		expect(repeated.id).toBe(recorded.id)
		expect(repeated.netAmount).toBe("10.00")
	})

	it("creates an idempotent posted QLegal sales invoice", async () => {
		const [seedInvoice] = await service.list({})
		expect(seedInvoice).toBeDefined()
		const seedDetail = await service.get(seedInvoice.id)
		const seedLine = seedDetail.lineItems[0]
		expect(seedLine?.productServiceId).not.toBeNull()
		expect(seedDetail.customerId).not.toBeNull()

		const payload = {
			companyId: seedDetail.companyId,
			externalInvoiceId: `e2e-qlegal-sales-invoice-${Date.now()}`,
			customerId: seedDetail.customerId!,
			branchId: seedDetail.branchId,
			terminalId: seedDetail.terminalId,
			transactionDate: new Date().toISOString().slice(0, 10),
			salesType: "credit",
			notes: "Created from QLegal",
			lineItems: [
				{
					productServiceId: seedLine!.productServiceId!,
					description: "QLegal service invoice",
					quantity: "1",
					unitPrice: "1250.00",
					discountAmount: "0.00",
				},
			],
		} as const

		const created = await service.recordQlegalSalesInvoice(payload)

		expect(created.transactionNo).toBe(`QLEGAL-SI-${payload.externalInvoiceId}`)
		expect(created.status).toBe("posted")
		expect(created.netAmount).toBe("1250.00")
		expect(created.balanceDue).toBe("1250.00")
		expect(created.primaryDocumentNo).not.toContain("DRAFT")

		const repeated = await service.recordQlegalSalesInvoice(payload)
		expect(repeated.id).toBe(created.id)
		expect(repeated.netAmount).toBe("1250.00")
	})
})
