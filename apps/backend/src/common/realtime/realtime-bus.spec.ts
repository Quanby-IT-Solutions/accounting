import { EventEmitter } from "node:events"

import { createDBClient } from "@repo/db/client"

import { RealtimeBusService, realtimeListenerConfig } from "./realtime-bus.service"

const mockClients: Array<EventEmitter & { connect: jest.Mock; query: jest.Mock; end: jest.Mock }> =
	[]
jest.mock("pg", () => ({
	Client: jest.fn().mockImplementation(() => {
		const client = Object.assign(new EventEmitter(), {
			connect: jest.fn().mockResolvedValue(undefined),
			query: jest.fn().mockResolvedValue({ rows: [] }),
			end: jest.fn().mockResolvedValue(undefined),
		})
		mockClients.push(client)
		return client
	}),
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

const event = {
	companyId: "company-a",
	moduleKey: "payments",
	collectionKey: "*",
	updatedAt: "2026-10-23T07:00:00.000Z",
	actorId: "user-a",
}
const flush = () => new Promise(resolve => setImmediate(resolve))

describe("cross-instance realtime bus", () => {
	let services: RealtimeBusService[]
	let query: jest.Mock
	beforeEach(() => {
		mockClients.length = 0
		services = []
		query = jest.fn().mockImplementation(async (_sql: string, [channel, payload]: string[]) => {
			for (const client of mockClients) client.emit("notification", { channel, payload })
			return { rows: [] }
		})
		jest.mocked(createDBClient).mockReturnValue({
			$client: { options: { connectionString: "postgres://localhost/accounting" }, query },
		} as any)
	})
	afterEach(async () => {
		for (const service of services) await service.onModuleDestroy()
		jest.useRealTimers()
	})
	function bus() {
		const service = new RealtimeBusService()
		services.push(service)
		return service
	}
	it("delivers locally once and forwards committed metadata to a different replica", async () => {
		const first = bus()
		const second = bus()
		const local = jest.fn()
		const peer = jest.fn()
		first.subscribe(local)
		second.subscribe(peer)
		first.onModuleInit()
		second.onModuleInit()
		await flush()
		first.publish({ ...event, records: ["must not broadcast"] } as any)
		expect(local).toHaveBeenCalledTimes(1)
		expect(peer).toHaveBeenCalledTimes(1)
		expect(peer).toHaveBeenCalledWith(event)
		expect(query).toHaveBeenCalledWith("SELECT pg_notify($1, $2)", [
			"quanby_workspace_updates_v1",
			expect.not.stringContaining("must not broadcast"),
		])
	})
	it("rejects malformed, oversized, foreign-channel and tenantless messages", async () => {
		const service = bus()
		const receive = jest.fn()
		service.subscribe(receive)
		service.onModuleInit()
		await flush()
		const client = mockClients[0]!
		for (const message of [
			{ channel: "elsewhere", payload: JSON.stringify({ event }) },
			{ channel: "quanby_workspace_updates_v1", payload: "{" },
			{ channel: "quanby_workspace_updates_v1", payload: "a".repeat(7000) },
			{
				channel: "quanby_workspace_updates_v1",
				payload: JSON.stringify({ event: { ...event, companyId: "" } }),
			},
		])
			client.emit("notification", message)
		service.publish({ ...event, companyId: "" })
		expect(receive).not.toHaveBeenCalled()
		expect(query).not.toHaveBeenCalled()
	})
	it("resyncs after listener reconnect and stops retrying on shutdown", async () => {
		const service = bus()
		const resync = jest.fn()
		service.subscribeReconnect(resync)
		service.onModuleInit()
		await flush()
		expect(resync).toHaveBeenCalledTimes(1)
		jest.useFakeTimers()
		mockClients[0]!.emit("error", new Error("connection lost"))
		await jest.advanceTimersByTimeAsync(1000)
		expect(mockClients).toHaveLength(2)
		expect(resync).toHaveBeenCalledTimes(2)
		mockClients[1]!.emit("error", new Error("connection lost"))
		await service.onModuleDestroy()
		await jest.advanceTimersByTimeAsync(30_000)
		expect(mockClients).toHaveLength(2)
	})
	it("keeps local delivery usable if peer publication fails", async () => {
		query.mockRejectedValueOnce(new Error("temporary outage"))
		const service = bus()
		const receive = jest.fn()
		const unsubscribe = service.subscribe(receive)
		service.publish(event)
		await flush()
		expect(receive).toHaveBeenCalledWith(event)
		unsubscribe()
		service.publish(event)
		expect(receive).toHaveBeenCalledTimes(1)
	})
})

describe("listener connection settings", () => {
	it("requires an explicit session/direct URL for known transaction poolers", () => {
		const config = { connectionString: "postgres://user@aws-0-region.pooler.supabase.com:6543/db" }
		expect(() => realtimeListenerConfig(config)).toThrow("REALTIME_DATABASE_URL")
		expect(config.connectionString).toContain(":6543/")
	})
	it("preserves shared certificate verification and explicit session endpoint", () => {
		const config = {
			connectionString: "postgres://user@aws-0-region.pooler.supabase.com:5432/db",
			ssl: { rejectUnauthorized: true, ca: "test certificate" },
		}
		expect(realtimeListenerConfig(config)).toBe(config)
	})
})
