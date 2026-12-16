import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { writeOfflineReceipt } from "../workspace-data/offline-receipts"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({
	createDBClient: () => ({
		select: () => ({
			from: () => ({
				where: () => ({
					limit: async () => [
						{ id: "user", companyId: "company", branchId: 3, role: "accountant" },
					],
				}),
			}),
		}),
	}),
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))
jest.mock("../workspace-data/offline-receipts", () => ({ writeOfflineReceipt: jest.fn() }))

describe("offline sales drafts", () => {
	function fixture() {
		const service = new SalesInvoiceOfficialReceiptService(
			{} as never,
			{} as never,
			{ captureInvoice: jest.fn() } as never
		)
		let inTransaction = false
		const invoice = {
			id: 71,
			companyId: "company",
			branchId: 3,
			status: "draft",
			invoiceNo: "SI-100",
			createdAt: new Date(),
		}
		const values = jest.fn(() => ({ returning: jest.fn().mockResolvedValue([invoice]) }))
		const tx = {
			execute: jest
				.fn()
				.mockResolvedValue({ rows: [{ id: 1, prefix: "SI-", nextNo: 100, endNo: 1000 }] }),
			update: jest.fn(() => ({ set: () => ({ where: jest.fn().mockResolvedValue(undefined) }) })),
			insert: jest.fn(() => ({ values })),
		}
		Object.defineProperty(service, "db", {
			value: {
				execute: async () => ({ rows: [{ id: 3 }] }),
				insert: () => ({ values: () => ({ returning: async () => [{ id: 1 }] }) }),
				transaction: async (operation: (value: typeof tx) => Promise<unknown>) => {
					inTransaction = true
					try {
						return await operation(tx)
					} finally {
						inTransaction = false
					}
				},
			},
		})
		jest.spyOn(service as any, "assertCompany").mockResolvedValue(undefined)
		jest.spyOn(service as any, "assertCreateUpdatePreconditions").mockResolvedValue(undefined)
		jest
			.spyOn(service as any, "computeTotals")
			.mockResolvedValue({ lines: [], grossAmount: "100.00", netAmount: "100.00" })
		jest.spyOn(service, "get").mockResolvedValue(invoice as never)
		const post = jest
			.spyOn(service as any, "postWithinTransaction")
			.mockImplementation(async () => {
				expect(inTransaction).toBe(true)
			})
		const input = {
			companyId: "company",
			customerId: 2,
			salesType: "cash",
			documentType: "sales_invoice",
			transactionDate: "2026-10-17",
			lineItems: [],
		} as never
		return { service, post, input, tx, values, inTransaction: () => inTransaction }
	}

	beforeEach(() => jest.clearAllMocks())

	it("saves cash sales as drafts without calling posting or collection workflows", async () => {
		const { service, input, post } = fixture()
		const result = await service.create(input, { draftOnly: true }, "user")
		expect(result.status).toBe("draft")
		expect(post).not.toHaveBeenCalled()
	})

	it("preserves normal online cash sale posting", async () => {
		const { service, input, post } = fixture()
		await service.create(input, {}, "user")
		expect(post).toHaveBeenCalledWith(expect.anything(), 71, "user")
	})

	it("writes the idempotency receipt inside the invoice transaction", async () => {
		const { service, input, tx, inTransaction, post } = fixture()
		const identity = {
			companyId: "company",
			userId: "user",
			mutationId: "b8d1b910-ccf7-41cd-926f-52a376388e11",
			requestHash: "a".repeat(64),
		}
		jest.mocked(writeOfflineReceipt).mockImplementation(async (transaction, supplied, result) => {
			expect(inTransaction()).toBe(true)
			expect(transaction).toBe(tx)
			expect(supplied).toEqual(identity)
			return result
		})
		await service.create(
			input,
			{ draftOnly: true, offlineReceipt: identity, qlegalRequestHash: identity.requestHash },
			"user"
		)
		expect(writeOfflineReceipt).toHaveBeenCalledWith(
			tx,
			identity,
			expect.objectContaining({ kind: "sales-draft", recordId: "71", referenceNo: "Draft #71" })
		)
		expect(post).not.toHaveBeenCalled()
	})

	it("persists device capture provenance without an invoice number, with its acknowledgement, atomically", async () => {
		const { service, input, tx, values, inTransaction, post } = fixture()
		const offlineCreatedAt = "2026-11-28T07:30:45.123Z"
		const mutationId = "b8d1b910-ccf7-41cd-926f-52a376388e11"
		const offlineReference = formatOfflineInvoiceReference(offlineCreatedAt, mutationId)
		const identity = {
			companyId: "company",
			userId: "user",
			mutationId,
			requestHash: "a".repeat(64),
			offlineCreatedAt,
			offlineReference,
		}
		jest.mocked(writeOfflineReceipt).mockImplementation(async (transaction, _identity, result) => {
			expect(inTransaction()).toBe(true)
			expect(transaction).toBe(tx)
			return result
		})
		await service.create(
			input,
			{
				draftOnly: true,
				transactionNo: `OFFLINE-${mutationId}`,
				offlineReceipt: identity,
				qlegalRequestHash: identity.requestHash,
			},
			"user"
		)
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({
				offlineReference,
				offlineCreatedAt: new Date(offlineCreatedAt),
				invoiceNo: null,
				status: "draft",
			})
		)
		expect(writeOfflineReceipt).toHaveBeenCalledWith(
			tx,
			identity,
			expect.objectContaining({ referenceNo: "Draft #71", offlineReference, offlineCreatedAt })
		)
		expect(post).not.toHaveBeenCalled()
	})

	it("keeps legacy offline provenance unknown and refuses forged new provenance before any insert", async () => {
		const { service, input, values } = fixture()
		await service.create(input, { draftOnly: true }, "user")
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({ offlineReference: null, offlineCreatedAt: null })
		)
		values.mockClear()
		await expect(
			service.create(
				input,
				{
					draftOnly: true,
					qlegalRequestHash: "a".repeat(64),
					offlineReceipt: {
						companyId: "company",
						userId: "user",
						mutationId: "b8d1b910-ccf7-41cd-926f-52a376388e11",
						requestHash: "a".repeat(64),
						offlineReference: "OFF-forged",
						offlineCreatedAt: "2026-11-28T07:30:45.123Z",
					},
				},
				"user"
			)
		).rejects.toThrow("Invalid offline invoice creation time or reference.")
		expect(values).not.toHaveBeenCalled()
	})

	it("returns saved capture time independently of server creation time without renumbering issued invoices", async () => {
		const target = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
		target.db = {
			execute: jest.fn(async () => ({ rows: [] })),
			select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [] }) }) }),
		}
		const captured = new Date("2026-11-28T07:30:45.123Z")
		const accepted = new Date("2026-11-29T01:00:00.000Z")
		const invoice = {
			id: 71,
			receiptNo: "000100",
			invoiceNo: "000100",
			transactionNo: "OFFLINE-b8d1b910-ccf7-41cd-926f-52a376388e11",
			status: "posted",
			offlineReference: formatOfflineInvoiceReference(
				captured.toISOString(),
				"b8d1b910-ccf7-41cd-926f-52a376388e11"
			),
			offlineCreatedAt: captured,
			createdAt: accepted,
			updatedAt: accepted,
		}
		expect((await target.hydrateInvoices([invoice]))[0]).toMatchObject({
			primaryDocumentNo: "000100",
			invoiceNo: "000100",
			offlineReference: invoice.offlineReference,
			offlineCreatedAt: captured.toISOString(),
			createdAt: accepted.toISOString(),
		})
		expect(
			(
				await target.hydrateInvoices([
					{ ...invoice, offlineReference: undefined, offlineCreatedAt: undefined },
				])
			)[0]
		).toMatchObject({ offlineReference: null, offlineCreatedAt: null })
	})

	it("rejects an offline receipt unless draft-only mode and the verified actor are provided", async () => {
		const { service, input, tx } = fixture()
		const identity = {
			companyId: "company",
			userId: "other-user",
			mutationId: "b8d1b910-ccf7-41cd-926f-52a376388e11",
			requestHash: "a".repeat(64),
		}
		await expect(service.create(input, { offlineReceipt: identity }, "user")).rejects.toThrow(
			"Invalid offline"
		)
		expect(tx.insert).not.toHaveBeenCalled()
	})
})
