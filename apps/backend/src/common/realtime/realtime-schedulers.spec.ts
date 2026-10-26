import { SecurityEventsService } from "@/modules/v1/security-events/security-events.service"
import { XReadingsService } from "@/modules/v1/x-readings/x-readings.service"
import { ZReadingsService } from "@/modules/v1/z-readings/z-readings.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/contracts", () => ({
	APP_ROLE_LABELS: { super_administrator: "Super Administrator" },
	APP_ROLES: ["super_administrator"],
	ROLE_CAPABILITY_MAP: {},
}))
jest.mock("./realtime.service", () => ({ RealtimeService: class {} }))
jest.mock("@/modules/v1/notifications/notifications.service", () => ({
	NotificationsService: class {},
}))

const totals = {
	transactionCount: 1,
	grossSales: 112,
	discounts: 0,
	voids: 0,
	refunds: 0,
	returns: 0,
	outputVat: 12,
	vatableSales: 100,
	vatExemptSales: 0,
	zeroRatedSales: 0,
	netSales: 112,
	tenderBreakdown: { cash: 112 },
}

describe("scheduled company data invalidation", () => {
	function xFixture(options: { failure?: boolean; noActivity?: boolean } = {}) {
		let committed = false
		const realtime = { emitCollectionUpdated: jest.fn(() => expect(committed).toBe(true)) }
		const service = new XReadingsService(realtime as any) as any
		const query: any = {}
		for (const name of ["from", "where", "orderBy"]) query[name] = () => query
		query.limit = async () => [{ id: 3 }]
		const write = jest.fn(async () => {
			if (options.failure) throw new Error("write failed")
			committed = true
		})
		service.db = {
			select: () => query,
			update: () => ({ set: () => ({ where: write }) }),
		}
		service.getBranch = jest.fn(async () => ({ id: 2, companyId: "company-a" }))
		service.computeTotals = jest.fn(async () => ({
			...totals,
			...(options.noActivity ? { transactionCount: 0 } : {}),
		}))
		service.resolveShift = jest.fn(async () => ({ id: 5, openingCash: "0" }))
		return { service, realtime, write }
	}

	it("refreshes the company after an automatic X-reading update commits", async () => {
		const { service, realtime, write } = xFixture()
		await service.syncAutomatedReading({ id: 1, branchId: 2 }, new Date(), new Date())
		expect(write).toHaveBeenCalledTimes(1)
		expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith({
			moduleKey: "x-readings",
			collectionKey: "*",
			companyId: "company-a",
			updatedAt: expect.any(String),
		})
	})

	it("does not announce failed X writes or a terminal without activity", async () => {
		const failed = xFixture({ failure: true })
		await expect(
			failed.service.syncAutomatedReading({ id: 1, branchId: 2 }, new Date(), new Date())
		).rejects.toThrow("write failed")
		expect(failed.realtime.emitCollectionUpdated).not.toHaveBeenCalled()
		const idle = xFixture({ noActivity: true })
		expect(
			await idle.service.syncAutomatedReading({ id: 1, branchId: 2 }, new Date(), new Date())
		).toBe(false)
		expect(idle.write).not.toHaveBeenCalled()
		expect(idle.realtime.emitCollectionUpdated).not.toHaveBeenCalled()
	})

	function zFixture(failure = false) {
		let committed = false
		const realtime = { emitCollectionUpdated: jest.fn(() => expect(committed).toBe(true)) }
		const service = new ZReadingsService(realtime as any) as any
		const tx = {
			insert: () => ({ values: () => ({ returning: async () => [{ id: 6 }] }) }),
			update: () => ({ set: () => ({ where: async () => {} }) }),
		}
		service.db = {
			transaction: async (work: (tx: unknown) => Promise<unknown>) => {
				const result = await work(tx)
				if (failure) throw new Error("commit failed")
				committed = true
				return result
			},
		}
		service.getTerminal = jest.fn(async () => ({
			id: 1,
			branchId: 2,
			isActive: true,
			status: "active",
		}))
		service.getBranch = jest.fn(async () => ({ id: 2, companyId: "company-a" }))
		service.assertNoDuplicate = jest.fn(async () => {})
		service.collectPeriod = jest.fn(async () => ({ invoices: [], invoiceIds: [] }))
		service.assertBalanced = jest.fn()
		service.assertNoPendingCriticalState = jest.fn(async () => {})
		service.computeTotals = jest.fn(() => totals)
		service.resolveOpeningCash = jest.fn(async () => 0)
		service.countTerminalReadings = jest.fn(async () => 0)
		service.writeAudit = jest.fn(async () => {})
		service.get = jest.fn(async () => ({ id: 6 }))
		return { service, realtime }
	}

	it("announces a Z close only after its full accounting transaction commits", async () => {
		const { service, realtime } = zFixture()
		await service.close({ terminalId: 1, generatedById: "actor-a" })
		expect(realtime.emitCollectionUpdated).toHaveBeenCalledWith({
			moduleKey: "z-readings",
			collectionKey: "*",
			companyId: "company-a",
			updatedAt: expect.any(String),
		})
		const failed = zFixture(true)
		await expect(failed.service.close({ terminalId: 1, generatedById: "actor-a" })).rejects.toThrow(
			"commit failed"
		)
		expect(failed.realtime.emitCollectionUpdated).not.toHaveBeenCalled()
	})

	it("scopes dormant-account changes to each affected company after suspension saves", async () => {
		let committed = false
		const realtime = { emitCollectionUpdated: jest.fn(() => expect(committed).toBe(true)) }
		const notifications = { publishSystem: jest.fn(async () => {}) }
		const service = new SecurityEventsService(notifications as any, realtime as any) as any
		service.db = {
			select: () => ({
				from: async () => [
					{ id: "u-a", companyId: "company-a", createdAt: new Date(0) },
					{ id: "u-b", companyId: "company-b", createdAt: new Date(0) },
				],
			}),
			update: () => ({
				set: () => ({
					where: async () => {
						committed = true
					},
				}),
			}),
		}
		service.log = jest.fn(async () => {})
		await service.reviewDormantAccounts()
		expect(
			realtime.emitCollectionUpdated.mock.calls.map(([event]: any) => event.companyId)
		).toEqual(["company-a", "company-b"])
	})
})
