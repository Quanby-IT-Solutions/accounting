import { writeOfflineReceipt } from "../workspace-data/offline-receipts"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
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
		const invoice = { id: 71, status: "draft", invoiceNo: "SI-100", createdAt: new Date() }
		const tx = {
			execute: jest
				.fn()
				.mockResolvedValue({ rows: [{ id: 1, prefix: "SI-", nextNo: 100, endNo: 1000 }] }),
			update: jest.fn(() => ({ set: () => ({ where: jest.fn().mockResolvedValue(undefined) }) })),
			insert: jest.fn(() => ({
				values: () => ({ returning: jest.fn().mockResolvedValue([invoice]) }),
			})),
		}
		Object.defineProperty(service, "db", {
			value: {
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
		return { service, post, input, tx, inTransaction: () => inTransaction }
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
			expect.objectContaining({ kind: "sales-draft", recordId: "71", referenceNo: "000100" })
		)
		expect(post).not.toHaveBeenCalled()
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
