import { GamStateService } from "./gam-state.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

describe("reserved offline sync receipt namespace", () => {
	it("refuses generic collection reads, writes, and deletes before any database query", async () => {
		const service = new GamStateService()
		const query = jest.fn()
		Object.defineProperty(service, "db", { value: { select: query, insert: query, delete: query } })
		await expect(service.getCollection("offline-sync-receipts", "operation")).rejects.toMatchObject(
			{ status: 403 }
		)
		await expect(
			service.upsertCollection({
				moduleKey: "offline-sync-receipts",
				collectionKey: "operation",
				payload: {},
			})
		).rejects.toMatchObject({ status: 403 })
		await expect(
			service.deleteCollection({ moduleKey: "offline-sync-receipts", collectionKey: "operation" })
		).rejects.toMatchObject({ status: 403 })
		expect(query).not.toHaveBeenCalled()
	})
})
