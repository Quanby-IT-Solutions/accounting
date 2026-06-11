import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import path from "node:path"

import { PaymentsService } from "@/modules/v1/payments/payments.service"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

describe("Payments Service (e2e)", () => {
	let paymentsService: PaymentsService
	let invoicesService: SalesInvoiceOfficialReceiptService

	jest.setTimeout(20_000)

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [PaymentsService, SalesInvoiceOfficialReceiptService],
		}).compile()

		paymentsService = moduleFixture.get(PaymentsService)
		invoicesService = moduleFixture.get(SalesInvoiceOfficialReceiptService)
	})

	it("creates payment, computes change/balance, then reverses", async () => {
		const invoices = await invoicesService.list({ status: "posted" })
		expect(invoices.length).toBeGreaterThan(0)

		const target = invoices.find(invoice => Number(invoice.balanceDue) > 0) ?? invoices[0]
		expect(target).toBeDefined()

		const beforeBalance = Number(target.balanceDue)
		const applied = Math.min(100, beforeBalance)
		const tendered = applied + 25

		const created = await paymentsService.create({
			salesInvoiceId: target.id,
			tenderType: "cash",
			amountTendered: tendered.toFixed(2),
			amountApplied: applied.toFixed(2),
			notes: "e2e payment create",
		})

		expect(created.status).toBe("posted")
		expect(Number(created.amountApplied)).toBeCloseTo(applied, 2)
		expect(Number(created.changeAmount)).toBeCloseTo(25, 2)

		const updatedInvoice = await invoicesService.get(target.id)
		expect(Number(updatedInvoice.balanceDue)).toBeCloseTo(beforeBalance - applied, 2)

		const reversed = await paymentsService.reverse({ id: created.id, reason: "e2e reverse" })
		expect(reversed.status).toBe("reversed")

		const restoredInvoice = await invoicesService.get(target.id)
		expect(Number(restoredInvoice.balanceDue)).toBeCloseTo(beforeBalance, 2)
	})
})
