import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { OfflineService } from "./offline"
import { findOfflineReceipt } from "./offline-receipts"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))
jest.mock("../sales-invoice-official-receipt/sales-invoice-official-receipt.service", () => ({
	SalesInvoiceOfficialReceiptService: class {},
}))
jest.mock("./offline-receipts", () => ({ findOfflineReceipt: jest.fn() }))

describe("authenticated offline sync", () => {
	const mutationId = "b8d1b910-ccf7-41cd-926f-52a376388e11"
	const body = {
		companyId: "company",
		mutationId,
		kind: "sales-draft",
		payload: {
			companyId: "company",
			customerId: 2,
			salesType: "cash",
			transactionDate: "2026-10-17",
			lineItems: [{ quantity: "1", unitPrice: "100" }],
		},
	}
	const result = {
		mutationId,
		kind: "sales-draft" as const,
		recordId: "71",
		referenceNo: "000100",
		syncedAt: "2026-10-17T01:00:00.000Z",
	}
	function fixture(routes = ["/accounting/sales-invoice"]) {
		const create = jest.fn().mockResolvedValue({ id: 71 })
		const get = jest.fn().mockResolvedValue({ id: 71, companyId: "company", branchId: 1 })
		const service = new OfflineService({ create, get } as never)
		const workspace = jest.spyOn(service as any, "workspace").mockResolvedValue({
			actor: { id: "user" },
			companyId: "company",
			allowedRoutes: routes,
			role: "super_administrator",
		})
		jest.spyOn(service as any, "findSalesDraft").mockResolvedValue(null)
		return { service, create, get, workspace }
	}
	beforeEach(() => {
		jest.resetAllMocks()
		jest
			.mocked(requireCompanyBranchScope)
			.mockResolvedValue({ companyId: "company", branchId: 1, actor: { id: "user" } } as never)
	})

	it.each(["schedule", "backup-plan"])(
		"rejects retired %s operations before accessing receipts or invoices",
		async kind => {
			const { service, create, get } = fixture()
			await expect(service.sync({ user: { id: "user" } }, { ...body, kind })).rejects.toThrow(
				"Unsupported offline operation"
			)
			expect(findOfflineReceipt).not.toHaveBeenCalled()
			expect(create).not.toHaveBeenCalled()
			expect(get).not.toHaveBeenCalled()
		}
	)

	it("rechecks branch authority before returning a completed offline acknowledgement", async () => {
		const { service, get } = fixture()
		jest.mocked(findOfflineReceipt).mockResolvedValue(result)
		await expect(service.sync({ user: { id: "user" } }, body)).resolves.toEqual(result)
		expect(get).toHaveBeenCalledWith(71, "user")
	})
	it("denies a draft from another selected branch before any receipt or invoice write", async () => {
		const { service, create } = fixture()
		jest.mocked(requireCompanyBranchScope).mockRejectedValue(new Error("Branch workspace changed"))
		await expect(service.sync({ user: { id: "user" } }, body)).rejects.toThrow(
			"Branch workspace changed"
		)
		expect(findOfflineReceipt).not.toHaveBeenCalled()
		expect(create).not.toHaveBeenCalled()
	})

	it("passes verified actor identity and a server-only draft flag for cash sales", async () => {
		const { service, create } = fixture()
		jest.mocked(findOfflineReceipt).mockResolvedValueOnce(null).mockResolvedValueOnce(result)
		expect(await service.sync({ user: { id: "user" } }, body)).toEqual(result)
		expect(create).toHaveBeenCalledWith(
			expect.objectContaining({ cashierId: "user", salesType: "cash" }),
			expect.objectContaining({ draftOnly: true, transactionNo: `OFFLINE-${mutationId}` }),
			"user"
		)
	})

	it("binds new offline capture provenance to the atomic draft and returns its final server-number mapping", async () => {
		const { service, create } = fixture()
		const createdAt = "2026-11-28T07:30:45.123Z"
		const offlineReference = formatOfflineInvoiceReference(createdAt, mutationId)
		const mapped = { ...result, offlineReference, offlineCreatedAt: createdAt }
		jest.mocked(findOfflineReceipt).mockResolvedValueOnce(null).mockResolvedValueOnce(mapped)
		expect(
			await service.sync({ user: { id: "user" } }, { ...body, createdAt, offlineReference })
		).toEqual(mapped)
		expect(create).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				draftOnly: true,
				transactionNo: `OFFLINE-${mutationId}`,
				offlineReceipt: expect.objectContaining({
					userId: "user",
					companyId: "company",
					offlineReference,
					offlineCreatedAt: createdAt,
				}),
			}),
			"user"
		)
	})

	it("does not create an invoice for capture metadata that does not match the operation", async () => {
		const { service, create } = fixture()
		await expect(
			service.sync(
				{ user: { id: "user" } },
				{ ...body, createdAt: "2026-11-28T07:30:45.123Z", offlineReference: "OFF-forged" }
			)
		).rejects.toMatchObject({ status: 400 })
		expect(create).not.toHaveBeenCalled()
		expect(findOfflineReceipt).not.toHaveBeenCalled()
	})

	it("replays persisted capture metadata when the acknowledgement record is unavailable", async () => {
		const { service } = fixture()
		const createdAt = "2026-11-28T07:30:45.123Z"
		const offlineReference = formatOfflineInvoiceReference(createdAt, mutationId)
		const invoice = {
			id: 71,
			companyId: "company",
			cashierId: "user",
			requestHash: "a".repeat(64),
			invoiceNo: "000100",
			receiptNo: "000100",
			createdAt: new Date(result.syncedAt),
			offlineReference,
			offlineCreatedAt: new Date(createdAt),
		}
		Object.defineProperty(service, "db", {
			value: {
				select: () => ({ from: () => ({ where: () => ({ limit: async () => [invoice] }) }) }),
			},
		})
		;(service as any).findSalesDraft.mockRestore()
		const identity = {
			userId: "user",
			companyId: "company",
			mutationId,
			requestHash: invoice.requestHash,
			offlineReference,
			offlineCreatedAt: createdAt,
		}
		expect(await (service as any).findSalesDraft(`OFFLINE-${mutationId}`, identity)).toEqual({
			...result,
			offlineReference,
			offlineCreatedAt: createdAt,
		})
		await expect(
			(service as any).findSalesDraft(`OFFLINE-${mutationId}`, {
				...identity,
				offlineCreatedAt: "2026-11-28T07:30:45.124Z",
			})
		).rejects.toMatchObject({ status: 409 })
	})

	it("replays committed results without calling invoice create again", async () => {
		const { service, create } = fixture()
		jest.mocked(findOfflineReceipt).mockResolvedValue(result)
		expect(await service.sync({ user: { id: "user" } }, body)).toEqual(result)
		expect(create).not.toHaveBeenCalled()
	})

	it("recovers the committed result when the connection is lost after saving", async () => {
		const { service, create } = fixture()
		create.mockRejectedValueOnce(new Error("connection closed after COMMIT"))
		jest.mocked(findOfflineReceipt).mockResolvedValueOnce(null).mockResolvedValueOnce(result)
		expect(await service.sync({ user: { id: "user" } }, body)).toEqual(result)
		expect(create).toHaveBeenCalledTimes(1)
	})

	it("checks current page permissions before any receipt replay", async () => {
		const { service, create } = fixture([])
		await expect(service.sync({ user: { id: "user" } }, body)).rejects.toMatchObject({
			status: 403,
		})
		expect(findOfflineReceipt).not.toHaveBeenCalled()
		expect(create).not.toHaveBeenCalled()
	})

	it("refuses a switched company and existing-record payloads", async () => {
		const { service, create } = fixture()
		await expect(
			service.sync({ user: { id: "user" } }, { ...body, companyId: "other" })
		).rejects.toMatchObject({ status: 403 })
		await expect(
			service.sync({ user: { id: "user" } }, { ...body, payload: { ...body.payload, id: 71 } })
		).rejects.toMatchObject({ status: 400 })
		expect(create).not.toHaveBeenCalled()
	})

	it("rejects missing sessions, expired sessions, and disabled accounts before issuing an offline context", async () => {
		const service = new OfflineService({} as never)
		const limit = jest.fn()
		const select = jest.fn(() => ({ from: () => ({ where: () => ({ limit }) }) }))
		Object.defineProperty(service, "db", { value: { select } })
		await expect(service.context(null)).rejects.toMatchObject({ status: 401 })
		await expect(
			service.context({ user: { id: "u" }, session: { expiresAt: new Date(0) } })
		).rejects.toMatchObject({ status: 401 })
		expect(select).not.toHaveBeenCalled()
		limit.mockResolvedValueOnce([
			{ id: "u", companyId: "c", role: "super_administrator", suspended: true, lockedAt: null },
		])
		await expect(service.context({ user: { id: "u" } })).rejects.toMatchObject({ status: 403 })
		limit.mockResolvedValueOnce([
			{
				id: "u",
				companyId: "c",
				role: "super_administrator",
				suspended: false,
				lockedAt: new Date(),
			},
		])
		await expect(service.context({ user: { id: "u" } })).rejects.toMatchObject({ status: 403 })
	})

	it("uses current stored page grants for restricted users", async () => {
		const service = new OfflineService({} as never)
		const select = jest.fn()
		select.mockReturnValueOnce({
			from: () => ({
				where: () => ({
					limit: async () => [
						{
							id: "u",
							name: "Accountant",
							companyId: "c",
							role: "accounting_officer",
							suspended: false,
							lockedAt: null,
						},
					],
				}),
			}),
		})
		select.mockReturnValueOnce({
			from: () => ({ where: async () => [{ routePath: "/accounting/customers" }] }),
		})
		Object.defineProperty(service, "db", { value: { select } })
		const context = await service.context({ user: { id: "u" } })
		expect(context).toEqual(
			expect.objectContaining({ userId: "u", companyId: "c", name: "Accountant" })
		)
		expect(context.allowedRoutes).toContain("/accounting/customers")
		expect(context.allowedRoutes).not.toContain("/accounting/sales-invoice")
	})
})
