import { SecurityEventsService } from "@/modules/v1/security-events/security-events.service"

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

describe("scheduled security reviews", () => {
	const originalJobSetting = process.env.BACKGROUND_JOBS_ENABLED
	beforeEach(() => {
		delete process.env.BACKGROUND_JOBS_ENABLED
	})
	afterEach(() => {
		if (originalJobSetting === undefined) delete process.env.BACKGROUND_JOBS_ENABLED
		else process.env.BACKGROUND_JOBS_ENABLED = originalJobSetting
	})

	it("skips security reviews and notifications on a secondary instance", async () => {
		process.env.BACKGROUND_JOBS_ENABLED = "false"
		const realtime = { emitCollectionUpdated: jest.fn() }
		const notifications = { publishSystem: jest.fn() }
		const security = new SecurityEventsService(notifications as any, realtime as any) as any
		const select = jest.fn()
		security.db = { select }
		security.log = jest.fn()
		expect(await security.reviewDormantAccounts()).toEqual({ flaggedCount: 0, skipped: true })
		expect(select).not.toHaveBeenCalled()
		expect(security.log).not.toHaveBeenCalled()
		expect(notifications.publishSystem).not.toHaveBeenCalled()
		expect(realtime.emitCollectionUpdated).not.toHaveBeenCalled()
	})

	it("runs security reviews on the selected owner", async () => {
		process.env.BACKGROUND_JOBS_ENABLED = "true"
		const security = new SecurityEventsService({} as any, {} as any) as any
		const select = jest.fn(() => ({ from: async () => [] }))
		security.db = { select }
		expect(await security.reviewDormantAccounts()).toEqual({ flaggedCount: 0 })
		expect(select).toHaveBeenCalledTimes(1)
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
