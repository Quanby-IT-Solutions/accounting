import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { OfflineService } from "./offline"
import { findOfflineReceipt } from "./offline-receipts"

/**
 * RON-355: the offline sync hands the invoice service the draft's creation-time
 * claim, bounded by the server's receive time, and a repeated operation never
 * creates, renumbers or audits again.
 */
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

const mutationId = "c0a8f2de-5b1e-4f3a-9d77-0e6b2c4d8a10"
const received = new Date("2026-12-15T01:40:00.000Z")

function body(createdAt: string, extra: Record<string, unknown> = {}) {
	return {
		companyId: "company",
		mutationId,
		kind: "sales-draft",
		createdAt,
		offlineReference: formatOfflineInvoiceReference(createdAt, mutationId),
		payload: {
			companyId: "company",
			branchId: 1,
			customerId: 2,
			salesType: "cash",
			transactionDate: "2026-12-15",
			lineItems: [{ quantity: "1", unitPrice: "100" }],
		},
		...extra,
	}
}

function fixture(current: { invoiceNo?: string } = {}) {
	const create = jest.fn().mockResolvedValue({ id: 71 })
	const get = jest.fn().mockResolvedValue({ id: 71, companyId: "company", ...current })
	const service = new OfflineService({ create, get } as never)
	jest.spyOn(service as any, "workspace").mockResolvedValue({
		actor: { id: "user" },
		companyId: "company",
		allowedRoutes: ["/accounting/sales-invoice"],
		role: "super_administrator",
	})
	jest.spyOn(service as any, "findSalesDraft").mockResolvedValue(null)
	return { service, create, get }
}

beforeEach(() => {
	jest.resetAllMocks()
	jest.useFakeTimers({ now: received, doNotFake: ["nextTick", "setImmediate"] })
	jest
		.mocked(requireCompanyBranchScope)
		.mockResolvedValue({ companyId: "company", branchId: 1, actor: { id: "user" } } as never)
	delete process.env.OFFLINE_CREATED_AT_MAX_SKEW_HOURS
})
afterEach(() => jest.useRealTimers())

const result = (referenceNo: string) => ({
	mutationId,
	kind: "sales-draft" as const,
	recordId: "71",
	referenceNo,
	syncedAt: received.toISOString(),
})

it("passes the phone's creation time as the claim when it is within the limit", async () => {
	const { service, create } = fixture()
	jest
		.mocked(findOfflineReceipt)
		.mockResolvedValueOnce(null)
		.mockResolvedValueOnce(result("0000010"))
	await service.sync(
		{ user: { id: "user" } },
		body("2026-12-15T01:30:00.000Z", { deviceId: "phone-7" })
	)
	expect(create.mock.calls[0]![1].offlineNumberClaim).toEqual({
		claimedCreatedAt: "2026-12-15T01:30:00.000Z",
		receivedAt: received.toISOString(),
		effectiveCreatedAt: "2026-12-15T01:30:00.000Z",
		clockSkewIgnored: false,
		maxSkewMs: 24 * 60 * 60 * 1000,
		deviceId: "phone-7",
	})
})

it("ignores a creation time beyond the limit and flags it: the draft counts as received now", async () => {
	process.env.OFFLINE_CREATED_AT_MAX_SKEW_HOURS = "1"
	const { service, create } = fixture()
	jest
		.mocked(findOfflineReceipt)
		.mockResolvedValueOnce(null)
		.mockResolvedValueOnce(result("0000011"))
	await service.sync({ user: { id: "user" } }, body("2026-12-15T00:39:59.000Z"))
	expect(create.mock.calls[0]![1].offlineNumberClaim).toMatchObject({
		claimedCreatedAt: "2026-12-15T00:39:59.000Z",
		effectiveCreatedAt: received.toISOString(),
		clockSkewIgnored: true,
		deviceId: null,
	})
})

it("makes no claim for a draft without capture provenance (today's behaviour)", async () => {
	const { service, create } = fixture()
	jest
		.mocked(findOfflineReceipt)
		.mockResolvedValueOnce(null)
		.mockResolvedValueOnce(result("0000012"))
	const legacy: Record<string, unknown> = body("2026-12-15T01:30:00.000Z")
	delete legacy.createdAt
	delete legacy.offlineReference
	await service.sync({ user: { id: "user" } }, legacy)
	expect(create.mock.calls[0]![1]).not.toHaveProperty("offlineNumberClaim")
})

it("the same operation again: the same draft, no second create, renumber or audit row", async () => {
	const { service, create } = fixture({ invoiceNo: "0000010" })
	jest.mocked(findOfflineReceipt).mockResolvedValue(result("0000010"))
	const first = await service.sync({ user: { id: "user" } }, body("2026-12-15T01:30:00.000Z"))
	const again = await service.sync({ user: { id: "user" } }, body("2026-12-15T01:30:00.000Z"))
	expect(again).toEqual(first)
	expect(first.referenceNo).toBe("0000010")
	expect(create).not.toHaveBeenCalled()
})

it("a draft moved by an earlier one replays with its current number", async () => {
	const { service, create } = fixture({ invoiceNo: "0000011" })
	jest.mocked(findOfflineReceipt).mockResolvedValue(result("0000010"))
	const replay = await service.sync({ user: { id: "user" } }, body("2026-12-15T01:31:00.000Z"))
	expect(replay).toEqual({ ...result("0000010"), referenceNo: "0000011" })
	expect(create).not.toHaveBeenCalled()
})
