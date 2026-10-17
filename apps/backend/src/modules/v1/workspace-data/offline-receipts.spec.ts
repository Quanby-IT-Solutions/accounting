import { findOfflineReceipt, writeOfflineReceipt } from "./offline-receipts"

describe("durable offline receipts", () => {
	const identity = {
		userId: "u",
		companyId: "c",
		mutationId: "b8d1b910-ccf7-41cd-926f-52a376388e11",
		requestHash: "a".repeat(64),
	}
	const result = {
		mutationId: identity.mutationId,
		kind: "schedule" as const,
		recordId: "record",
		referenceNo: "SCH-2026-123",
		syncedAt: "2026-10-17T01:00:00.000Z",
	}
	function database(payload: unknown) {
		return {
			select: () => ({
				from: () => ({
					where: () => ({ limit: async () => (payload === undefined ? [] : [{ payload }]) }),
				}),
			}),
		} as never
	}

	it("returns the exact first committed result for retries", async () => {
		const db = database({ version: 1, requestHash: identity.requestHash, result })
		expect(await findOfflineReceipt(db, identity)).toEqual(result)
		expect(await findOfflineReceipt(db, identity)).toEqual(result)
	})

	it("conflicts instead of accepting the same UUID with different details or kinds", async () => {
		const db = database({ version: 1, requestHash: identity.requestHash, result })
		await expect(
			findOfflineReceipt(db, { ...identity, requestHash: "b".repeat(64) })
		).rejects.toMatchObject({ status: 409 })
	})

	it("does not silently replace invalid receipts or fabricate uncommitted results", async () => {
		expect(await findOfflineReceipt(database(undefined), identity)).toBeNull()
		await expect(
			findOfflineReceipt(database({ version: 1, result }), identity)
		).rejects.toMatchObject({ status: 500 })
	})

	it("uses an INSERT without overwriting a racing receipt; the surrounding transaction must roll back", async () => {
		const values = jest
			.fn()
			.mockRejectedValue(Object.assign(new Error("duplicate key"), { code: "23505" }))
		const tx = { insert: jest.fn(() => ({ values })) }
		await expect(writeOfflineReceipt(tx as never, identity, result)).rejects.toMatchObject({
			code: "23505",
		})
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({
				moduleKey: "offline-sync-receipts",
				updatedBy: "u",
				payload: { version: 1, requestHash: identity.requestHash, result },
			})
		)
	})
})
