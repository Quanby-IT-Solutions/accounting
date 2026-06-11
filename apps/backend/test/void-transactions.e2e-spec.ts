import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import path from "node:path"

import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"
import { VoidTransactionsService } from "@/modules/v1/void-transactions/void-transactions.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

describe("Void Transactions Service (e2e)", () => {
	let voidService: VoidTransactionsService
	let invoicesService: SalesInvoiceOfficialReceiptService

	jest.setTimeout(20_000)

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [VoidTransactionsService, SalesInvoiceOfficialReceiptService],
		}).compile()

		voidService = moduleFixture.get(VoidTransactionsService)
		invoicesService = moduleFixture.get(SalesInvoiceOfficialReceiptService)
	})

	it("requests, approves, posts a void, and prevents duplicates", async () => {
		const invoices = await invoicesService.list({ status: "posted" })
		expect(invoices.length).toBeGreaterThan(0)

		let target = invoices.find(invoice => Number(invoice.balanceDue) > 0)
		if (target) {
			const existing = await voidService.list({ salesInvoiceId: target.id })
			if (existing.length > 0) target = undefined
		}
		if (!target) {
			for (const invoice of invoices) {
				const existing = await voidService.list({ salesInvoiceId: invoice.id })
				if (existing.length === 0) {
					target = invoice
					break
				}
			}
		}
		if (!target) return

		const requested = await voidService.request({
			salesInvoiceId: target.id,
			voidReason: "e2e void request",
			notes: "e2e",
		})
		expect(requested.approvalStatus).toBe("pending")
		expect(requested.originalReceiptNo).toBe(target.receiptNo)

		await expect(
			voidService.request({
				salesInvoiceId: target.id,
				voidReason: "duplicate should fail",
			})
		).rejects.toThrow(/Duplicate voids/i)

		const approved = await voidService.approve({ id: requested.id })
		expect(approved.approvalStatus).toBe("approved")

		const posted = await voidService.post({ id: requested.id })
		expect(posted.approvalStatus).toBe("posted")
		expect(posted.reversalJournalEntryId).toBeTruthy()
		expect(posted.originalReceiptNo).toBe(target.receiptNo)

		const invoiceAfter = await invoicesService.get(target.id)
		expect(invoiceAfter.status).toBe("voided")
		expect(invoiceAfter.receiptNo).toBe(target.receiptNo)
	})
})
