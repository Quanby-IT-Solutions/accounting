import type { ThrottlerStorage } from "@nestjs/throttler"

import { DegradationGate } from "./degradation-gate"
import { ResilientThrottlerStorage } from "./resilient-throttler.storage"

const record = (totalHits: number) => ({
	totalHits,
	timeToExpire: 60,
	isBlocked: false,
	timeToBlockExpire: 0,
})
const quietGate = (warn = jest.fn()) =>
	new DegradationGate({ name: "Throttle store", logger: { warn, log: jest.fn() } })

describe("ResilientThrottlerStorage (RED-2)", () => {
	it("uses the shared store while it answers", async () => {
		const shared: ThrottlerStorage = { increment: jest.fn(async () => record(7)) }
		const fallback: ThrottlerStorage = { increment: jest.fn(async () => record(1)) }
		const storage = new ResilientThrottlerStorage(shared, fallback, quietGate())
		await expect(storage.increment("k", 60_000, 600, 60_000, "default")).resolves.toEqual(record(7))
		expect(shared.increment).toHaveBeenCalledWith("k", 60_000, 600, 60_000, "default")
		expect(fallback.increment).not.toHaveBeenCalled()
	})

	it("counts in memory, without failing the request, when Redis errors", async () => {
		const shared: ThrottlerStorage = {
			increment: jest.fn(() => Promise.reject(new Error("Connection is closed."))),
		}
		const warn = jest.fn()
		const storage = new ResilientThrottlerStorage(shared, undefined, quietGate(warn))
		const first = await storage.increment("k", 60_000, 2, 60_000, "default")
		const second = await storage.increment("k", 60_000, 2, 60_000, "default")
		const third = await storage.increment("k", 60_000, 2, 60_000, "default")
		expect([first.totalHits, second.totalHits, third.totalHits]).toEqual([1, 2, 3])
		expect(third.isBlocked).toBe(true)
		expect(warn).toHaveBeenCalledTimes(1)
	})

	it("answers within the timeout when Redis hangs", async () => {
		const shared: ThrottlerStorage = { increment: jest.fn(() => new Promise(() => undefined)) }
		const storage = new ResilientThrottlerStorage(shared, undefined, quietGate())
		const started = Date.now()
		await expect(storage.increment("k", 60_000, 600, 60_000, "default")).resolves.toMatchObject({
			totalHits: 1,
		})
		expect(Date.now() - started).toBeLessThan(400)
	})
})
