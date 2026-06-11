import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import path from "node:path"

import { BillingCollectionsService } from "@/modules/v1/billing-collections/billing-collections.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

function uniqueFundCode() {
	const suffix = Math.abs(Math.floor(Date.now() % 100000))
	return `E2E${suffix}`
}

describe("Billing Collections Service (e2e)", () => {
	let service: BillingCollectionsService

	jest.setTimeout(30_000)

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [BillingCollectionsService],
		}).compile()

		service = moduleFixture.get(BillingCollectionsService)
	})

	it("computes line totals and auto-generates bill/payment references on create", async () => {
		const created = await service.createRecord({
			payeeName: "E2E Payee",
			fundCode: uniqueFundCode(),
			dueDate: "2026-12-31",
			fiscalYear: "2026",
			lineItems: [
				{ description: "Line one", amount: "1000.00" },
				{ description: "Line two", amount: "250.50" },
			],
		})

		expect(created.status).toBe("Draft")
		expect(Number(created.totalAmount)).toBeCloseTo(1250.5, 2)
		expect(Number(created.outstandingBalance)).toBeCloseTo(1250.5, 2)
		expect(created.billNo).toMatch(/^BILL-2026-\d{4}$/)
		expect(created.paymentReferenceNo).toMatch(/^PRN-/)
		expect(created.lineItems).toHaveLength(2)
	})

	it("sends a bill then records a partial collection, moving it to Partially Paid", async () => {
		const created = await service.createRecord({
			payeeName: "E2E Partial Payee",
			fundCode: uniqueFundCode(),
			dueDate: "2026-12-31",
			fiscalYear: "2026",
			lineItems: [{ description: "Service", amount: "1000.00" }],
		})

		const sent = await service.setRecordStatus({ id: created.id, status: "Sent" })
		expect(sent.status).toBe("Sent")

		const collection = await service.createCollection({
			billingRecordId: created.id,
			collectionDate: "2026-06-15",
			amountCollected: "400.00",
			paymentMethod: "Cash",
		})

		expect(collection.billingStatus).toBe("Partially Paid")
		expect(collection.receiptNo).toMatch(/^BC-OR-/)
		expect(Number(collection.amountCollected)).toBeCloseTo(400, 2)

		const afterPartial = await service.getRecord(created.id)
		expect(afterPartial.status).toBe("Partially Paid")
		expect(Number(afterPartial.outstandingBalance)).toBeCloseTo(600, 2)

		const fullCollection = await service.createCollection({
			billingRecordId: created.id,
			collectionDate: "2026-06-16",
			amountCollected: "600.00",
			paymentMethod: "Check",
		})
		expect(fullCollection.billingStatus).toBe("Paid")

		const afterFull = await service.getRecord(created.id)
		expect(afterFull.status).toBe("Paid")
		expect(Number(afterFull.outstandingBalance)).toBeCloseTo(0, 2)
	})

	it("rejects a collection larger than the outstanding balance", async () => {
		const created = await service.createRecord({
			payeeName: "E2E Overpay Payee",
			fundCode: uniqueFundCode(),
			dueDate: "2026-12-31",
			fiscalYear: "2026",
			lineItems: [{ description: "Service", amount: "500.00" }],
		})
		await service.setRecordStatus({ id: created.id, status: "Sent" })

		await expect(
			service.createCollection({
				billingRecordId: created.id,
				collectionDate: "2026-06-15",
				amountCollected: "750.00",
				paymentMethod: "Cash",
			})
		).rejects.toThrow(/exceed the outstanding balance/i)
	})

	it("rejects collecting against a Draft bill", async () => {
		const created = await service.createRecord({
			payeeName: "E2E Draft Payee",
			fundCode: uniqueFundCode(),
			dueDate: "2026-12-31",
			fiscalYear: "2026",
			lineItems: [{ description: "Service", amount: "500.00" }],
		})

		await expect(
			service.createCollection({
				billingRecordId: created.id,
				collectionDate: "2026-06-15",
				amountCollected: "100.00",
				paymentMethod: "Cash",
			})
		).rejects.toThrow(/Send the bill/i)
	})

	it("rejects creating a bill with a zero-amount line item", async () => {
		await expect(
			service.createRecord({
				payeeName: "E2E Invalid Payee",
				fundCode: uniqueFundCode(),
				dueDate: "2026-12-31",
				fiscalYear: "2026",
				lineItems: [{ description: "Zero line", amount: "0.00" }],
			})
		).rejects.toThrow(/amount greater than zero/i)
	})

	it("blocks ordinary edits once a bill is fully paid", async () => {
		const created = await service.createRecord({
			payeeName: "E2E Paid Payee",
			fundCode: uniqueFundCode(),
			dueDate: "2026-12-31",
			fiscalYear: "2026",
			lineItems: [{ description: "Service", amount: "300.00" }],
		})
		await service.setRecordStatus({ id: created.id, status: "Sent" })
		await service.createCollection({
			billingRecordId: created.id,
			collectionDate: "2026-06-15",
			amountCollected: "300.00",
			paymentMethod: "Cash",
		})

		await expect(
			service.updateRecord({
				id: created.id,
				payeeName: "E2E Paid Payee Edited",
				fundCode: "GF",
				dueDate: "2026-12-31",
				fiscalYear: "2026",
				lineItems: [{ description: "Service", amount: "300.00" }],
			})
		).rejects.toThrow(/Paid bills can no longer be edited/i)
	})

	it("lists seeded records and exposes the seeded Overdue example", async () => {
		const records = await service.listRecords({})
		expect(Array.isArray(records)).toBe(true)
		expect(records.length).toBeGreaterThan(0)

		const overdue = await service.listRecords({ status: "Overdue" })
		expect(overdue.length).toBeGreaterThan(0)
		expect(overdue.every(record => record.status === "Overdue")).toBe(true)
		expect(overdue.some(record => record.daysOverdue > 0)).toBe(true)
		expect(overdue.every(record => Number(record.outstandingBalance) > 0)).toBe(true)
	})

	it("lists collections with their linked billing context", async () => {
		const collections = await service.listCollections({})
		expect(Array.isArray(collections)).toBe(true)
		expect(collections.length).toBeGreaterThan(0)
		expect(collections.every(collection => collection.billNo.length > 0)).toBe(true)
	})
})
