import { PgDialect } from "drizzle-orm/pg-core"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

const actorId = "admin-a"
const input = {
	companyId: "company-a",
	appointmentId: "appointment-b",
	paymentMethod: "ewallet",
	feeBreakdown: {
		convenienceFeePhp: 20,
		notarialFeePhp: 0,
		processingFeePhp: 0,
		vatPhp: 0,
		totalPhp: 20,
	},
}
function fixture() {
	const service = new SalesInvoiceOfficialReceiptService(
		{} as never,
		{} as never,
		{ captureInvoice: jest.fn() } as never
	) as any
	service.post = jest.fn(async () => undefined)
	service.recordIntegratedQlegalPayment = jest.fn(async () => undefined)
	service.get = jest.fn(async () => ({ id: 5 }))
	return service
}
beforeEach(() => {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: actorId, companyId: "company-a", isAdmin: true } as never)
})

describe("QLegal platform-fee company and retry isolation", () => {
	it("rejects another company's known existing appointment before posting, paying or returning it", async () => {
		const service = fixture()
		const row = {
			id: 5,
			companyId: "company-b",
			status: "draft",
			netAmount: "20",
			balanceDue: "20",
		}
		service.findInvoiceByTransactionNo = jest.fn(async () => row)
		await expect(service.recordQlegalPlatformFee(input, actorId)).rejects.toThrow(
			"company workspace"
		)
		expect(service.findInvoiceByTransactionNo).toHaveBeenCalledWith(expect.any(String), "company-a")
		expect(service.post).not.toHaveBeenCalled()
		expect(service.recordIntegratedQlegalPayment).not.toHaveBeenCalled()
		expect(service.get).not.toHaveBeenCalled()
	})

	it("queries the external transaction by company as well as its known identity", async () => {
		const service = fixture()
		let where: any
		service.db = {
			select: () => ({
				from: () => ({
					where: (value: unknown) => {
						where = value
						return { limit: async () => [] }
					},
				}),
			}),
		}
		await service.findInvoiceByTransactionNo("known-transaction", "company-a")
		const compiled = new PgDialect().sqlToQuery(where)
		expect(compiled.sql).toContain('"company_id"')
		expect(compiled.params).toEqual(["known-transaction", "company-a"])
	})

	it("rejects changed parameters and legacy unbound retries before any financial mutation", async () => {
		const service = fixture()
		const row = {
			id: 5,
			companyId: "company-a",
			qlegalRequestHash: "old-hash",
			status: "draft",
			netAmount: "20",
			balanceDue: "20",
		}
		await expect(
			service.completeQlegalPlatformFeeInvoice(row, input, 20, actorId, "changed-hash")
		).rejects.toThrow("different parameters")
		expect(service.post).not.toHaveBeenCalled()
		expect(service.recordIntegratedQlegalPayment).not.toHaveBeenCalled()
	})

	it("passes the authenticated actor through same-company posting, collection and returned record", async () => {
		const service = fixture()
		const row = {
			id: 5,
			companyId: "company-a",
			qlegalRequestHash: "hash",
			status: "draft",
			netAmount: "20",
			balanceDue: "20",
		}
		service.getInvoiceRow = jest.fn(async () => ({ ...row, status: "posted" }))
		await service.completeQlegalPlatformFeeInvoice(row, input, 20, actorId, "hash")
		expect(service.post).toHaveBeenCalledWith(5, actorId)
		expect(service.recordIntegratedQlegalPayment).toHaveBeenCalledWith(
			expect.objectContaining({ id: 5, receivedById: actorId }),
			actorId
		)
		expect(service.get).toHaveBeenCalledWith(5, actorId)
	})

	it("uses a stable full request hash including company and nested fees", () => {
		const service = fixture()
		const hash = service.qlegalPlatformFeeRequestHash(input, "company-a")
		expect(
			service.qlegalPlatformFeeRequestHash(
				{ ...input, feeBreakdown: { ...input.feeBreakdown } },
				"company-a"
			)
		).toBe(hash)
		expect(service.qlegalPlatformFeeRequestHash(input, "company-b")).not.toBe(hash)
		expect(
			service.qlegalPlatformFeeRequestHash(
				{ ...input, feeBreakdown: { ...input.feeBreakdown, notarialFeePhp: 5 } },
				"company-a"
			)
		).not.toBe(hash)
	})
})
